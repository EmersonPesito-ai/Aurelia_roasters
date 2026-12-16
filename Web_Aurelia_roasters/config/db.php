<?php
// ============================================================================
// Aurelia Roasters — Database Connection (PDO) & Session Security
// ============================================================================

if (session_status() === PHP_SESSION_NONE) {
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    $isHttps = isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== '' && strtolower($_SERVER['HTTPS']) !== 'off';
    session_set_cookie_params([
        'lifetime' => 0,
        'path'     => '/',
        'secure'   => $isHttps,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
}

if (empty($_SESSION['csrf_token'])) {
    $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
}

$host = getenv('AURELIA_DB_HOST') ?: '127.0.0.1';
$db = getenv('AURELIA_DB_NAME') ?: 'aurelia_roasters';
$user = getenv('AURELIA_DB_USER') ?: 'root';
$environmentPassword = getenv('AURELIA_DB_PASSWORD');
$pass = $environmentPassword === false ? '' : $environmentPassword;
$charset = 'utf8mb4';

$dsn = "mysql:host={$host};dbname={$db};charset={$charset}";
$options = [
    PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    PDO::ATTR_EMULATE_PREPARES   => false,
];

try {
    $pdo = new PDO($dsn, $user, $pass, $options);
} catch (PDOException $e) {
    header('Content-Type: application/json');
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'message' => 'Database connection failed. Make sure MySQL is running in XAMPP and aurelia_roasters.sql has been imported.',
    ]);
    exit;
}

// Initialize genuine PHP bcrypt hashes for seeded demo accounts on first connection
try {
    $seedCheck = $pdo->prepare("SELECT id, password_hash FROM users WHERE email = ?");
    $seedCheck->execute(['admin@aurelia.coffee']);
    $adminRow = $seedCheck->fetch();
    if ($adminRow && $adminRow['password_hash'] === 'SETUP_DEFAULT_ADMIN') {
        $pdo->prepare("UPDATE users SET password_hash = ? WHERE id = ?")
            ->execute([password_hash('admin123', PASSWORD_DEFAULT), $adminRow['id']]);
    }

    $seedCheck->execute(['alex@example.com']);
    $custRow = $seedCheck->fetch();
    if ($custRow && $custRow['password_hash'] === 'SETUP_DEFAULT_CUST') {
        $pdo->prepare("UPDATE users SET password_hash = ? WHERE id = ?")
            ->execute([password_hash('customer123', PASSWORD_DEFAULT), $custRow['id']]);
    }
} catch (Throwable $ignore) {
    // Table not created yet before SQL import
}

function verify_csrf(array $input = []): void {
    $headerToken = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    $bodyToken   = $input['csrf_token'] ?? '';
    $token       = $headerToken !== '' ? $headerToken : $bodyToken;

    if (empty($_SESSION['csrf_token']) || !hash_equals($_SESSION['csrf_token'], (string)$token)) {
        header('Content-Type: application/json');
        http_response_code(403);
        echo json_encode([
            'success' => false,
            'message' => 'Security token expired. Please refresh the page and try again.',
        ]);
        exit;
    }
}
