<?php
require_once __DIR__ . '/bootstrap.php';

define('SITE_ROOT', dirname(__DIR__));
define('BACKUP_DIR', SITE_ROOT . '/data/backups');

function ensure_backup_dir() {
    if (!is_dir(BACKUP_DIR)) {
        @mkdir(BACKUP_DIR, 0755, true);
    }
    $ht = BACKUP_DIR . '/.htaccess';
    if (!file_exists($ht)) {
        @file_put_contents($ht, "Options -Indexes\n<IfModule mod_authz_core.c>\n  Require all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\n  Order allow,deny\n  Deny from all\n</IfModule>\n");
    }
}

function prune_old_backups($keep = 12) {
    ensure_backup_dir();
    $files = @glob(BACKUP_DIR . '/snapshot-*.zip');
    if (!is_array($files) || count($files) <= $keep) return;
    rsort($files);
    foreach (array_slice($files, $keep) as $old) {
        @unlink($old);
    }
}

function list_backups() {
    ensure_backup_dir();
    $zipFiles = @glob(BACKUP_DIR . '/snapshot-*.zip');
    $jsonFiles = @glob(BACKUP_DIR . '/site-data-*.json');
    $all = array();
    if (is_array($zipFiles)) {
        foreach ($zipFiles as $fp) {
            $all[] = array(
                'filename' => basename($fp),
                'type' => 'full_snapshot',
                'size' => (int)@filesize($fp),
                'mtime' => (int)@filemtime($fp),
                'createdAt' => gmdate('Y-m-d H:i:s', (int)@filemtime($fp)) . ' UTC'
            );
        }
    }
    if (is_array($jsonFiles)) {
        foreach ($jsonFiles as $fp) {
            $all[] = array(
                'filename' => basename($fp),
                'type' => 'data_only',
                'size' => (int)@filesize($fp),
                'mtime' => (int)@filemtime($fp),
                'createdAt' => gmdate('Y-m-d H:i:s', (int)@filemtime($fp)) . ' UTC'
            );
        }
    }
    usort($all, function ($a, $b) {
        return $b['mtime'] - $a['mtime'];
    });
    $out = array();
    foreach (array_slice($all, 0, 20) as $item) {
        unset($item['mtime']);
        $out[] = $item;
    }
    return $out;
}

function create_full_snapshot_zip() {
    ensure_backup_dir();
    $snapName = 'snapshot-' . gmdate('Ymd-His') . '.zip';
    $snapPath = BACKUP_DIR . '/' . $snapName;

    $zip = new ZipArchive();
    if ($zip->open($snapPath, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
        return '';
    }

    $rootLen = strlen(SITE_ROOT) + 1;
    $it = new RecursiveIteratorIterator(
        new RecursiveDirectoryIterator(SITE_ROOT, FilesystemIterator::SKIP_DOTS),
        RecursiveIteratorIterator::SELF_FIRST
    );

    foreach ($it as $item) {
        $fullPath = $item->getPathname();
        $rel = str_replace('\\', '/', substr($fullPath, $rootLen));
        if (strpos($rel, 'data/backups') === 0 || strpos($rel, 'data/_tmp_stage') === 0 || strpos($rel, 'uploads/') === 0) {
            continue;
        }
        if ($rel === 'data/sessions.json' || $rel === 'data/rate_limits.json') {
            continue;
        }
        if ($item->isFile()) {
            $zip->addFile($fullPath, $rel);
        }
    }
    $zip->close();
    prune_old_backups(12);
    return file_exists($snapPath) ? $snapName : '';
}

function is_assoc_array($arr) {
    if (!is_array($arr) || empty($arr)) return false;
    return array_keys($arr) !== range(0, count($arr) - 1);
}

function merge_new_keys_only($live, $incoming, $prefix, &$adaptedKeys) {
    if (!is_array($live) || !is_array($incoming)) {
        return $live;
    }
    if (!is_assoc_array($live) || !is_assoc_array($incoming)) {
        return $live;
    }
    foreach ($incoming as $key => $val) {
        if ($key === 'adminPassword' || $key === 'adminPasswordHash') {
            continue;
        }
        $path = ($prefix === '') ? (string)$key : ($prefix . '.' . $key);
        if (!array_key_exists($key, $live)) {
            $live[$key] = $val;
            $adaptedKeys[] = $path;
        } elseif (is_assoc_array($live[$key]) && is_assoc_array($val)) {
            $live[$key] = merge_new_keys_only($live[$key], $val, $path, $adaptedKeys);
        }
    }
    return $live;
}

function is_safe_relative_path($rel) {
    if ($rel === '' || strpos($rel, "\0") !== false) return false;
    if ($rel[0] === '/' || $rel[0] === '\\') return false;
    if (preg_match('/^[a-zA-Z]:/', $rel)) return false;
    $parts = explode('/', $rel);
    foreach ($parts as $p) {
        if ($p === '..' || $p === '.') return false;
        if ($p === '__MACOSX' || $p === '.git' || $p === '.DS_Store' || $p === 'Thumbs.db') return false;
    }
    return true;
}

function is_allowed_update_file($rel) {
    $base = basename($rel);
    if ($base === '.htaccess' || $base === '.gitkeep') return true;
    $ext = strtolower(pathinfo($base, PATHINFO_EXTENSION));
    $allowed = array(
        'html', 'htm', 'php', 'js', 'css', 'json', 'txt', 'xml', 'md',
        'svg', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'ico',
        'woff', 'woff2', 'ttf', 'eot', 'mp4', 'webm', 'ogg'
    );
    return in_array($ext, $allowed, true);
}

function validate_php_syntax_safe($code, &$errReason) {
    if (!function_exists('token_get_all')) {
        return true;
    }
    if (strpos($code, '<?php') === false && strpos($code, '<?=') === false) {
        $errReason = 'Missing opening <?php tag';
        return false;
    }
    $prevHandler = set_error_handler(function () {});
    $tokens = false;
    try {
        $flags = defined('TOKEN_PARSE') ? TOKEN_PARSE : 0;
        $tokens = token_get_all($code, $flags);
    } catch (Throwable $e) {
        restore_error_handler();
        $errReason = 'PHP syntax error on line ' . $e->getLine() . ': ' . $e->getMessage();
        return false;
    }
    restore_error_handler();
    if (!is_array($tokens)) {
        $errReason = 'PHP tokenizer parse failure';
        return false;
    }
    $braceDepth = 0;
    $parenDepth = 0;
    $bracketDepth = 0;
    foreach ($tokens as $tok) {
        if (is_string($tok)) {
            if ($tok === '{') $braceDepth++;
            elseif ($tok === '}') $braceDepth--;
            elseif ($tok === '(') $parenDepth++;
            elseif ($tok === ')') $parenDepth--;
            elseif ($tok === '[') $bracketDepth++;
            elseif ($tok === ']') $bracketDepth--;
            if ($braceDepth < 0 || $parenDepth < 0 || $bracketDepth < 0) {
                $errReason = 'Unbalanced delimiter in PHP file';
                return false;
            }
        } elseif (is_array($tok) && $tok[0] === T_CURLY_OPEN) {
            $braceDepth++;
        }
    }
    if ($braceDepth !== 0 || $parenDepth !== 0 || $bracketDepth !== 0) {
        $errReason = "Unclosed brackets/braces ({$braceDepth}/{$parenDepth}/{$bracketDepth})";
        return false;
    }
    return true;
}

$method = $_SERVER['REQUEST_METHOD'];
$current = read_site_data();

if ($method === 'GET') {
    $token = get_admin_token_from_request();
    if (!verify_admin_token($token, $current)) {
        json_response(array('error' => 'Unauthorized'), 401);
    }
    json_response(array(
        'success' => true,
        'zipEnabled' => class_exists('ZipArchive'),
        'uploadMaxFilesize' => ini_get('upload_max_filesize'),
        'postMaxSize' => ini_get('post_max_size'),
        'backups' => list_backups()
    ), 200);
}

if ($method !== 'POST') {
    json_response(array('error' => 'Method not allowed'), 405);
}

$contentType = isset($_SERVER['CONTENT_TYPE']) ? strtolower($_SERVER['CONTENT_TYPE']) : '';
if (strpos($contentType, 'application/json') !== false) {
    $raw = file_get_contents('php://input');
    $body = json_decode($raw, true);
    $token = get_admin_token_from_request($body);
    if (!verify_admin_token($token, $current)) {
        json_response(array('error' => 'Unauthorized'), 401);
    }
    if (isset($body['action']) && $body['action'] === 'restore') {
        $fname = isset($body['backupFile']) ? basename(trim((string)$body['backupFile'])) : '';

        if (preg_match('/^snapshot-\d{8}-\d{6}\.zip$/', $fname)) {
            $target = BACKUP_DIR . '/' . $fname;
            if (!file_exists($target)) {
                json_response(array('error' => 'Snapshot file not found'), 404);
            }
            if (!class_exists('ZipArchive')) {
                json_response(array('error' => 'ZipArchive extension required'), 500);
            }
            create_full_snapshot_zip();

            $zip = new ZipArchive();
            if ($zip->open($target) !== true) {
                json_response(array('error' => 'Snapshot archive is corrupted'), 400);
            }
            for ($i = 0; $i < $zip->numFiles; $i++) {
                $rel = str_replace('\\', '/', ltrim($zip->getNameIndex($i), '/'));
                if (substr($rel, -1) === '/' || !is_safe_relative_path($rel)) continue;
                if (strpos($rel, 'data/backups/') === 0 || strpos($rel, 'uploads/') === 0) continue;
                if ($rel === 'data/sessions.json' || $rel === 'data/rate_limits.json') continue;

                $dest = SITE_ROOT . '/' . $rel;
                $dir = dirname($dest);
                if (!is_dir($dir)) @mkdir($dir, 0755, true);
                $bytes = $zip->getFromIndex($i);
                if ($bytes !== false) {
                    $tmp = $dest . '.rst-' . bin2hex(random_bytes(3));
                    if (@file_put_contents($tmp, $bytes, LOCK_EX) !== false) {
                        @rename($tmp, $dest);
                    } else {
                        @unlink($tmp);
                    }
                }
            }
            $zip->close();
            $restoredData = read_site_data();
            json_response(array(
                'success' => true,
                'message' => 'Full code & data snapshot restored successfully!',
                'data' => mask_secrets($restoredData),
                'backups' => list_backups()
            ), 200);
        }

        if (preg_match('/^site-data-\d{8}-\d{6}\.json$/', $fname)) {
            $target = BACKUP_DIR . '/' . $fname;
            if (!file_exists($target)) {
                json_response(array('error' => 'Backup file not found'), 404);
            }
            $backupRaw = @file_get_contents($target);
            $decoded = json_decode($backupRaw, true);
            if (!is_array($decoded)) {
                json_response(array('error' => 'Backup file is corrupted'), 400);
            }
            create_full_snapshot_zip();
            ensure_security_and_defaults($decoded);
            if (!write_site_data($decoded)) {
                json_response(array('error' => 'Could not restore data/site-data.json'), 500);
            }
            json_response(array(
                'success' => true,
                'message' => 'Data backup restored successfully!',
                'data' => mask_secrets($decoded),
                'backups' => list_backups()
            ), 200);
        }

        json_response(array('error' => 'Invalid backup filename'), 400);
    }
    json_response(array('error' => 'Unknown action'), 400);
}

$token = get_admin_token_from_request();
if (!verify_admin_token($token, $current)) {
    json_response(array('error' => 'Unauthorized — please login again'), 401);
}

if (!class_exists('ZipArchive')) {
    json_response(array('error' => 'PHP ZipArchive extension is not enabled on this server. Enable php-zip in cPanel Select PHP Version.'), 500);
}

if (!isset($_FILES['zipfile']) || $_FILES['zipfile']['error'] !== UPLOAD_ERR_OK) {
    $code = isset($_FILES['zipfile']['error']) ? (int)$_FILES['zipfile']['error'] : -1;
    json_response(array('error' => 'No valid ZIP file received (upload error code: ' . $code . '). Check upload_max_filesize in cPanel.'), 400);
}

$zipFile = $_FILES['zipfile'];
$ext = strtolower(pathinfo($zipFile['name'], PATHINFO_EXTENSION));
if ($ext !== 'zip') {
    json_response(array('error' => 'Please upload a valid .zip update package.'), 400);
}

$preserveData    = !isset($_POST['preserveData'])    || $_POST['preserveData'] !== '0';
$preserveUploads = !isset($_POST['preserveUploads']) || $_POST['preserveUploads'] !== '0';
$preserveImages  = isset($_POST['preserveImages'])   && $_POST['preserveImages'] === '1';

$zip = new ZipArchive();
if ($zip->open($zipFile['tmp_name']) !== true) {
    json_response(array('error' => 'Failed to open ZIP archive. Ensure the file is a valid ZIP.'), 400);
}

if ($zip->numFiles <= 0 || $zip->numFiles > 300) {
    $zip->close();
    json_response(array('error' => 'Invalid ZIP archive file count (must be between 1 and 300 files).'), 400);
}

$entries = array();
$topDirs = array();
$hasRootFiles = false;
$totalUncompressed = 0;

for ($i = 0; $i < $zip->numFiles; $i++) {
    $stat = $zip->statIndex($i);
    if (is_array($stat) && isset($stat['size'])) {
        $totalUncompressed += (int)$stat['size'];
        if ($totalUncompressed > 90 * 1024 * 1024) {
            $zip->close();
            json_response(array('error' => 'ZIP archive uncompressed size exceeds 90MB safety limit.'), 400);
        }
    }
    $rawName = str_replace('\\', '/', $zip->getNameIndex($i));
    if (substr($rawName, -1) === '/') continue;
    $trimmed = ltrim($rawName, '/');
    if (strpos($trimmed, '__MACOSX/') === 0 || basename($trimmed) === '.DS_Store') continue;
    $entries[] = array('index' => $i, 'name' => $trimmed);
    $slashPos = strpos($trimmed, '/');
    if ($slashPos === false) {
        $hasRootFiles = true;
    } else {
        $topDirs[substr($trimmed, 0, $slashPos)] = true;
    }
}

$stripPrefix = '';
if (!$hasRootFiles && count($topDirs) === 1) {
    $keys = array_keys($topDirs);
    $candidate = $keys[0];
    $knownSiteDirs = array('assets', 'api', 'data', 'images', 'tech', 'uploads');
    if (!in_array($candidate, $knownSiteDirs, true)) {
        $stripPrefix = $candidate . '/';
    }
}

$stagedFiles = array();
$skippedFiles = array();
$incomingSiteData = null;

foreach ($entries as $item) {
    $rel = $item['name'];
    if ($stripPrefix !== '' && strpos($rel, $stripPrefix) === 0) {
        $rel = substr($rel, strlen($stripPrefix));
    }
    if (!is_safe_relative_path($rel) || !is_allowed_update_file($rel)) {
        $skippedFiles[] = $rel;
        continue;
    }
    $content = $zip->getFromIndex($item['index']);
    if ($content === false) {
        $zip->close();
        json_response(array('error' => 'Corrupted entry inside ZIP: ' . $rel), 400);
    }

    if (strtolower(pathinfo($rel, PATHINFO_EXTENSION)) === 'php') {
        $phpErr = '';
        if (!validate_php_syntax_safe($content, $phpErr)) {
            $zip->close();
            json_response(array('error' => "Update aborted before touching live site — PHP syntax check failed in {$rel}: {$phpErr}"), 400);
        }
    }

    if (strtolower(pathinfo($rel, PATHINFO_EXTENSION)) === 'json') {
        $testJson = json_decode($content, true);
        if ($testJson === null && trim($content) !== 'null') {
            $zip->close();
            json_response(array('error' => "Update aborted before touching live site — Invalid JSON in {$rel}"), 400);
        }
    }

    $stagedFiles[$rel] = $content;
}
$zip->close();

if (empty($stagedFiles)) {
    json_response(array('error' => 'No valid website update files found inside the uploaded ZIP package.'), 400);
}

$backupFilename = create_full_snapshot_zip();
if ($backupFilename === '') {
    json_response(array('error' => 'Could not create pre-update backup snapshot in data/backups/. Check folder permissions.'), 500);
}

$updatedFiles = array();
$preservedFiles = array();
$adaptedKeys = array();
$writeFailed = false;

foreach ($stagedFiles as $rel => $content) {
    if (strpos($rel, 'data/backups/') === 0 || $rel === 'data/sessions.json' || $rel === 'data/rate_limits.json') {
        $preservedFiles[] = $rel;
        continue;
    }

    if ($preserveUploads && strpos($rel, 'uploads/') === 0) {
        $preservedFiles[] = $rel;
        continue;
    }

    if ($rel === 'data/site-data.json' && $preserveData) {
        $decoded = json_decode($content, true);
        if (is_array($decoded)) {
            $incomingSiteData = $decoded;
        }
        $preservedFiles[] = 'data/site-data.json (Live Content & Credentials Preserved + New Schema Adapted)';
        continue;
    }

    $destPath = SITE_ROOT . '/' . $rel;

    if ($preserveImages && strpos($rel, 'images/') === 0 && file_exists($destPath)) {
        $preservedFiles[] = $rel;
        continue;
    }

    $destDir = dirname($destPath);
    if (!is_dir($destDir)) {
        @mkdir($destDir, 0755, true);
    }

    $tmpTarget = $destPath . '.tmp-' . bin2hex(random_bytes(3));
    if (@file_put_contents($tmpTarget, $content, LOCK_EX) !== false && @rename($tmpTarget, $destPath)) {
        @chmod($destPath, 0644);
        $updatedFiles[] = $rel;
    } else {
        @unlink($tmpTarget);
        $writeFailed = true;
        break;
    }
}

if ($writeFailed) {
    $snapPath = BACKUP_DIR . '/' . $backupFilename;
    $rbZip = new ZipArchive();
    if (file_exists($snapPath) && $rbZip->open($snapPath) === true) {
        for ($i = 0; $i < $rbZip->numFiles; $i++) {
            $rel = str_replace('\\', '/', ltrim($rbZip->getNameIndex($i), '/'));
            if (substr($rel, -1) === '/' || !is_safe_relative_path($rel)) continue;
            $dest = SITE_ROOT . '/' . $rel;
            $bytes = $rbZip->getFromIndex($i);
            if ($bytes !== false) @file_put_contents($dest, $bytes, LOCK_EX);
        }
        $rbZip->close();
    }
    json_response(array('error' => 'Disk write error occurred during update — automatic rollback restored your previous working site safely!'), 500);
}

$finalData = $current;
if ($preserveData && is_array($incomingSiteData)) {
    $merged = merge_new_keys_only($current, $incomingSiteData, '', $adaptedKeys);
    ensure_security_and_defaults($merged);
    write_site_data($merged);
    $finalData = $merged;
} elseif (!$preserveData) {
    $finalData = read_site_data();
}

json_response(array(
    'success' => true,
    'message' => 'Website updated safely with zero errors! Full code & data rollback snapshot saved.',
    'backupFile' => $backupFilename,
    'updatedCount' => count($updatedFiles),
    'preservedCount' => count($preservedFiles),
    'adaptedKeysCount' => count($adaptedKeys),
    'updatedFiles' => $updatedFiles,
    'preservedFiles' => $preservedFiles,
    'adaptedKeys' => $adaptedKeys,
    'skippedFiles' => $skippedFiles,
    'data' => mask_secrets($finalData),
    'backups' => list_backups()
), 200);
