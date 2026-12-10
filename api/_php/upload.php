<?php
require_once __DIR__ . '/bootstrap.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    json_response(array('error' => 'Method not allowed'), 405);
}

$current = read_site_data();
$token = get_admin_token_from_request();
if (!verify_admin_token($token, $current)) {
    json_response(array('error' => 'Unauthorized'), 401);
}

if (!isset($_FILES['file']) || $_FILES['file']['error'] !== UPLOAD_ERR_OK) {
    json_response(array('error' => 'No valid file uploaded'), 400);
}

$file = $_FILES['file'];
$origName = basename((string)$file['name']);
$ext = strtolower(pathinfo($origName, PATHINFO_EXTENSION));

$allowedImageMimes = array(
    'jpg'  => array('image/jpeg', 'image/pjpeg'),
    'jpeg' => array('image/jpeg', 'image/pjpeg'),
    'png'  => array('image/png'),
    'webp' => array('image/webp'),
    'gif'  => array('image/gif')
);
$allowedVideoMimes = array(
    'mp4'  => array('video/mp4', 'application/mp4'),
    'webm' => array('video/webm'),
    'mov'  => array('video/quicktime'),
    'ogg'  => array('video/ogg', 'application/ogg')
);

$isImage = isset($allowedImageMimes[$ext]);
$isVideo = isset($allowedVideoMimes[$ext]);

if (!$isImage && !$isVideo) {
    json_response(array('error' => 'Only JPG, PNG, WEBP, GIF images or MP4/WEBM videos are allowed'), 400);
}

$maxBytes = $isVideo ? (64 * 1024 * 1024) : (10 * 1024 * 1024);
if ($file['size'] <= 0 || $file['size'] > $maxBytes) {
    json_response(array('error' => $isVideo ? 'Video too large (max 64MB)' : 'Image too large (max 10MB)'), 400);
}

if (function_exists('finfo_open')) {
    $finfo = @finfo_open(FILEINFO_MIME_TYPE);
    if ($finfo) {
        $detectedMime = @finfo_file($finfo, $file['tmp_name']);
        @finfo_close($finfo);
        $validMimes = $isImage ? $allowedImageMimes[$ext] : $allowedVideoMimes[$ext];
        if ($detectedMime && !in_array($detectedMime, $validMimes, true)) {
            json_response(array('error' => 'Security blocked: file content does not match its extension (' . $detectedMime . ').'), 400);
        }
    }
}

if ($isImage && function_exists('getimagesize')) {
    $imgInfo = @getimagesize($file['tmp_name']);
    if ($imgInfo === false) {
        json_response(array('error' => 'Invalid or corrupted image file.'), 400);
    }
}

if (!is_dir(UPLOAD_DIR)) {
    @mkdir(UPLOAD_DIR, 0755, true);
}

$prefix = $isVideo ? 'video-' : 'upload-';
$filename = $prefix . time() . '-' . bin2hex(random_bytes(4)) . '.' . $ext;
$target = UPLOAD_DIR . '/' . $filename;

if (!move_uploaded_file($file['tmp_name'], $target)) {
    json_response(array('error' => 'Failed to save uploaded file. Check uploads/ folder permissions.'), 500);
}
@chmod($target, 0644);

json_response(array(
    'success' => true,
    'type' => $isVideo ? 'video' : 'image',
    'url' => '/uploads/' . $filename
), 200);
