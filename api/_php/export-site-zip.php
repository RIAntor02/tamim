<?php
require_once __DIR__ . '/bootstrap.php';

define('SITE_ROOT', dirname(__DIR__));

if ($_SERVER['REQUEST_METHOD'] !== 'GET' && $_SERVER['REQUEST_METHOD'] !== 'POST') {
    json_response(array('error' => 'Method not allowed'), 405);
}

$current = read_site_data();
$token = get_admin_token_from_request();
if (empty($token) && !empty($_GET['token'])) {
    $token = trim((string)$_GET['token']);
}

if (!verify_admin_token($token, $current)) {
    json_response(array('error' => 'Unauthorized — session expired, please login again'), 401);
}

if (!class_exists('ZipArchive')) {
    json_response(array('error' => 'PHP ZipArchive extension is not enabled on this server. Enable php-zip in cPanel Select PHP Version.'), 500);
}

$tmpZip = sys_get_temp_dir() . '/ttd_full_export_' . gmdate('Ymd_His') . '_' . bin2hex(random_bytes(4)) . '.zip';
$zip = new ZipArchive();
if ($zip->open($tmpZip, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
    json_response(array('error' => 'Failed to initialize ZIP export archive on server.'), 500);
}

// Build sanitized default-data.js reflecting all latest live edits (without exposing hashes or secret API keys)
$clientDefaultData = mask_secrets($current);
$defaultDataJs = 'window.DEFAULT_SITE_DATA = ' . json_encode($clientDefaultData, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . ";
";

$rootLen = strlen(SITE_ROOT) + 1;
$it = new RecursiveIteratorIterator(
    new RecursiveDirectoryIterator(SITE_ROOT, FilesystemIterator::SKIP_DOTS),
    RecursiveIteratorIterator::SELF_FIRST
);

$excludedExact = array(
    'data/sessions.json',
    'data/rate_limits.json',
    'assets/default-data.js'
);

foreach ($it as $item) {
    $fullPath = $item->getPathname();
    $rel = str_replace('\\', '/', substr($fullPath, $rootLen));
    $base = basename($rel);

    // Skip backups, staging dirs, and temporary atomic write files
    if (strpos($rel, 'data/backups') === 0 || strpos($rel, 'data/_tmp_stage') === 0) {
        continue;
    }
    if (strpos($base, '.tmp-') !== false || strpos($base, '.rst-') !== false || $base === '.DS_Store' || $base === 'Thumbs.db') {
        continue;
    }
    if (in_array($rel, $excludedExact, true)) {
        continue;
    }

    if ($item->isDir()) {
        $zip->addEmptyDir($rel);
    } elseif ($item->isFile()) {
        $zip->addFile($fullPath, $rel);
    }
}

// Inject synchronized assets/default-data.js
$zip->addFromString('assets/default-data.js', $defaultDataJs);
$zip->close();

if (!file_exists($tmpZip)) {
    json_response(array('error' => 'Export ZIP file could not be finalized.'), 500);
}

$downloadName = 'tax-and-tech-legal-live-site-' . gmdate('Y-m-d') . '.zip';
$fileSize = filesize($tmpZip);

// Clear any accidental output buffers before streaming binary ZIP
while (ob_get_level() > 0) {
    @ob_end_clean();
}

header('Content-Type: application/zip');
header('Content-Disposition: attachment; filename="' . $downloadName . '"');
header('Content-Length: ' . $fileSize);
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');
header('X-Export-Filename: ' . $downloadName);

readfile($tmpZip);
@unlink($tmpZip);
exit;
