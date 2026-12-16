<?php
header('Content-Type: application/json');

$audioDir = __DIR__ . '/../assets/audio/';
$allowedExt = ['mp3', 'wav', 'ogg', 'm4a'];
$tracks = [];

if (is_dir($audioDir)) {
    foreach (scandir($audioDir) as $file) {
        if ($file === '.' || $file === '..') continue;
        $ext = strtolower(pathinfo($file, PATHINFO_EXTENSION));
        if (in_array($ext, $allowedExt, true)) {
            $rawTitle = pathinfo($file, PATHINFO_FILENAME);
            $cleanTitle = ucwords(trim(preg_replace('/[-_]+/', ' ', $rawTitle)));
            $tracks[] = [
                'title'  => $cleanTitle,
                'artist' => 'Aurelia Lounge',
                'src'    => 'assets/audio/' . rawurlencode($file),
            ];
        }
    }
}

echo json_encode([
    'success' => true,
    'tracks'  => $tracks,
]);
