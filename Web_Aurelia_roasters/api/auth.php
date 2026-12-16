<?php
require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/business_rules.php';
header('Content-Type: application/json');

function request_string(array $input, string $key, bool $trim = false): string
{
    $value = $input[$key] ?? null;
    if (!is_string($value)) {
        return '';
    }

    return $trim ? trim($value) : $value;
}

function get_loyalty_points(PDO $pdo, int $userId): int
{
    $pdo->prepare('INSERT IGNORE INTO loyalty_accounts (user_id) VALUES (?)')->execute([$userId]);
    $stmt = $pdo->prepare('SELECT points FROM loyalty_accounts WHERE user_id = ?');
    $stmt->execute([$userId]);

    return (int)$stmt->fetchColumn();
}

function auth_error(string $message, int $status): void
{
    http_response_code($status);
    echo json_encode(['success' => false, 'message' => $message]);
    exit;
}

function login_lock_remaining(PDO $pdo, string $ipHash, int $now): int
{
    $stmt = $pdo->prepare('SELECT locked_until FROM auth_login_attempts WHERE ip_hash = ?');
    $stmt->execute([$ipHash]);
    $lockedUntil = $stmt->fetchColumn();

    return $lockedUntil === false || $lockedUntil === null
        ? 0
        : max(0, (int)$lockedUntil - $now);
}

function record_failed_login(PDO $pdo, string $ipHash, int $now): int
{
    $pdo->beginTransaction();
    try {
        $pdo->prepare(
            'INSERT IGNORE INTO auth_login_attempts (ip_hash, failed_attempts, window_started_at, locked_until) VALUES (?, 0, ?, NULL)'
        )->execute([$ipHash, $now]);

        $stmt = $pdo->prepare('SELECT failed_attempts, window_started_at FROM auth_login_attempts WHERE ip_hash = ? FOR UPDATE');
        $stmt->execute([$ipHash]);
        $attempt = $stmt->fetch();
        if (!$attempt) {
            throw new RuntimeException('Unable to record the login attempt.');
        }

        $windowStartedAt = (int)$attempt['window_started_at'];
        $failedAttempts = (int)$attempt['failed_attempts'];
        if ($now - $windowStartedAt >= 900) {
            $windowStartedAt = $now;
            $failedAttempts = 0;
        }

        $failedAttempts++;
        $lockSeconds = $failedAttempts >= 5
            ? min(300, 30 * 2 ** min($failedAttempts - 5, 4))
            : 0;
        $lockedUntil = $lockSeconds > 0 ? $now + $lockSeconds : null;
        $update = $pdo->prepare(
            'UPDATE auth_login_attempts SET failed_attempts = ?, window_started_at = ?, locked_until = ? WHERE ip_hash = ?'
        );
        $update->execute([$failedAttempts, $windowStartedAt, $lockedUntil, $ipHash]);
        $cleanup = $pdo->prepare(
            'DELETE FROM auth_login_attempts WHERE window_started_at < ? AND (locked_until IS NULL OR locked_until < ?)'
        );
        $cleanup->execute([$now - 86400, $now]);
        $pdo->commit();

        return $lockedUntil ?? 0;
    } finally {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
    }
}

if ($_SERVER['REQUEST_METHOD'] === 'GET' && ($_GET['action'] ?? '') === 'session') {
    if (isset($_SESSION['user'])) {
        $_SESSION['user']['loyalty_points'] = get_loyalty_points($pdo, (int)$_SESSION['user']['id']);
    }
    echo json_encode([
        'logged_in'  => isset($_SESSION['user']),
        'user'       => $_SESSION['user'] ?? null,
        'csrf_token' => $_SESSION['csrf_token'],
    ]);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: GET, POST');
    auth_error('This request method is not supported.', 405);
}

$rawBody = file_get_contents('php://input');
$decodedInput = $rawBody !== '' ? json_decode($rawBody, true) : null;
if ($rawBody !== '' && json_last_error() !== JSON_ERROR_NONE && empty($_POST)) {
    auth_error('Request body must contain valid JSON.', 400);
}
if ($rawBody !== '' && json_last_error() === JSON_ERROR_NONE && !is_array($decodedInput)) {
    auth_error('Request body must be a JSON object.', 400);
}

$input = is_array($decodedInput) ? $decodedInput : $_POST;
if (!is_array($input)) {
    auth_error('Invalid authentication request.', 400);
}

$action = request_string($input, 'action');
if ($action === '') {
    auth_error('Authentication action is required.', 400);
}
if (in_array($action, ['login', 'signup', 'logout'], true)) {
    verify_csrf($input);
}

if ($action === 'signup') {
    $name     = request_string($input, 'full_name', true);
    $emailInput = request_string($input, 'email', true);
    $email    = filter_var($emailInput, FILTER_VALIDATE_EMAIL);
    $phone    = request_string($input, 'phone', true);
    $password = request_string($input, 'password');

    if (!is_text_length_valid($name, 2, 120)) {
        echo json_encode(['success' => false, 'message' => 'Full name must be between 2 and 120 characters.']);
        exit;
    }
    if (!$email || !is_text_length_valid($emailInput, 1, 160)) {
        echo json_encode(['success' => false, 'message' => 'Please enter a valid email address (maximum 160 characters).']);
        exit;
    }
    if (!is_text_length_valid($phone, 0, 40)) {
        echo json_encode(['success' => false, 'message' => 'Phone number must be 40 characters or fewer.']);
        exit;
    }
    if (!password_meets_requirements($password)) {
        echo json_encode(['success' => false, 'message' => 'Password must be 8–64 characters long, include at least one special character, contain no spaces, and stay within 72 UTF-8 bytes.']);
        exit;
    }

    $exists = $pdo->prepare("SELECT id FROM users WHERE email = ?");
    $exists->execute([$email]);
    if ($exists->fetch()) {
        auth_error('An account with this email address already exists.', 409);
    }

    $hash = password_hash($password, PASSWORD_DEFAULT);
    $stmt = $pdo->prepare("INSERT INTO users (full_name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, 'customer')");
    try {
        $stmt->execute([$name, $email, $phone, $hash]);
    } catch (PDOException $e) {
        if (($e->errorInfo[1] ?? null) == 1062) {
            auth_error('An account with this email address already exists.', 409);
        }
        throw $e;
    }

    $userId = (int)$pdo->lastInsertId();
    $points = get_loyalty_points($pdo, $userId);
    session_regenerate_id(true);
    $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    $_SESSION['user'] = [
        'id'            => $userId,
        'full_name'     => $name,
        'email'         => $email,
        'phone'         => $phone,
        'saved_address' => '',
        'role'          => 'customer',
        'loyalty_points' => $points,
    ];

    echo json_encode([
        'success'    => true,
        'message'    => 'Welcome to Aurelia Roasters!',
        'user'       => $_SESSION['user'],
        'csrf_token' => $_SESSION['csrf_token'],
    ]);
    exit;
}

if ($action === 'login') {
    $email = request_string($input, 'email', true);
    $password = request_string($input, 'password');
    if ($email === '' || !is_text_length_valid($email, 1, 160) || $password === '' || strlen($password) > 72) {
        auth_error('Please enter both email and password.', 400);
    }

    $now = time();
    $ipHash = hash('sha256', $_SERVER['REMOTE_ADDR'] ?? 'unknown');
    $wait = login_lock_remaining($pdo, $ipHash, $now);
    if ($wait > 0) {
        auth_error("Too many failed attempts. Please wait {$wait}s before trying again.", 429);
    }

    $stmt = $pdo->prepare("SELECT id, full_name, email, phone, saved_address, password_hash, role FROM users WHERE email = ?");
    $stmt->execute([$email]);
    $user = $stmt->fetch();

    if (!$user || !password_verify($password, $user['password_hash'])) {
        record_failed_login($pdo, $ipHash, $now);
        echo json_encode(['success' => false, 'message' => 'Invalid email or password.']);
        exit;
    }

    $pdo->prepare('DELETE FROM auth_login_attempts WHERE ip_hash = ?')->execute([$ipHash]);

    session_regenerate_id(true);
    $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    $_SESSION['user'] = [
        'id'            => (int)$user['id'],
        'full_name'     => $user['full_name'],
        'email'         => $user['email'],
        'phone'         => $user['phone'] ?? '',
        'saved_address' => $user['saved_address'] ?? '',
        'role'          => $user['role'],
        'loyalty_points' => get_loyalty_points($pdo, (int)$user['id']),
    ];

    $redirect = ($user['role'] === 'admin') ? 'admin.html' : null;
    echo json_encode([
        'success'    => true,
        'message'    => 'Signed in as ' . $user['full_name'],
        'user'       => $_SESSION['user'],
        'csrf_token' => $_SESSION['csrf_token'],
        'redirect'   => $redirect,
    ]);
    exit;
}

if ($action === 'update_profile') {
    if (!isset($_SESSION['user'])) {
        http_response_code(401);
        echo json_encode(['success' => false, 'message' => 'Please sign in first.']);
        exit;
    }
    verify_csrf($input);

    $name    = request_string($input, 'full_name', true);
    $phone   = request_string($input, 'phone', true);
    $address = request_string($input, 'saved_address', true);

    if (!is_text_length_valid($name, 2, 120)) {
        echo json_encode(['success' => false, 'message' => 'Full name must be between 2 and 120 characters.']);
        exit;
    }
    if (!is_text_length_valid($phone, 0, 40)) {
        echo json_encode(['success' => false, 'message' => 'Phone number must be 40 characters or fewer.']);
        exit;
    }
    if (!is_text_length_valid($address, 0, 255)) {
        echo json_encode(['success' => false, 'message' => 'Saved address must be 255 characters or fewer.']);
        exit;
    }

    $stmt = $pdo->prepare("UPDATE users SET full_name = ?, phone = ?, saved_address = ? WHERE id = ?");
    $stmt->execute([$name, $phone, $address, (int)$_SESSION['user']['id']]);

    $_SESSION['user']['full_name']     = $name;
    $_SESSION['user']['phone']         = $phone;
    $_SESSION['user']['saved_address'] = $address;

    echo json_encode([
        'success' => true,
        'message' => 'Profile and default delivery address saved.',
        'user'    => $_SESSION['user'],
    ]);
    exit;
}

if ($action === 'change_password') {
    if (!isset($_SESSION['user'])) {
        http_response_code(401);
        echo json_encode(['success' => false, 'message' => 'Please sign in first.']);
        exit;
    }
    verify_csrf($input);

    $currentPw = request_string($input, 'current_password');
    $newPw     = request_string($input, 'new_password');

    if (!password_meets_requirements($newPw)) {
        echo json_encode(['success' => false, 'message' => 'Password must be 8–64 characters long, include at least one special character, contain no spaces, and stay within 72 UTF-8 bytes.']);
        exit;
    }

    $stmt = $pdo->prepare("SELECT password_hash FROM users WHERE id = ?");
    $stmt->execute([(int)$_SESSION['user']['id']]);
    $hash = $stmt->fetchColumn();

    if (!$hash || !password_verify($currentPw, $hash)) {
        echo json_encode(['success' => false, 'message' => 'Current password is incorrect.']);
        exit;
    }

    $newHash = password_hash($newPw, PASSWORD_DEFAULT);
    $pdo->prepare("UPDATE users SET password_hash = ? WHERE id = ?")->execute([$newHash, (int)$_SESSION['user']['id']]);

    echo json_encode(['success' => true, 'message' => 'Password updated successfully!']);
    exit;
}

if ($action === 'logout') {
    $_SESSION = [];
    session_regenerate_id(true);
    $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    echo json_encode([
        'success'    => true,
        'message'    => 'You have been logged out.',
        'csrf_token' => $_SESSION['csrf_token'],
    ]);
    exit;
}

auth_error('Invalid authentication request.', 400);
