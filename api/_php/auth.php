<?php
require_once __DIR__ . '/bootstrap.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    json_response(array('error' => 'Method not allowed'), 405);
}

$raw = file_get_contents('php://input');
$body = json_decode($raw, true);
if (!is_array($body)) {
    $body = array();
}

$action = isset($body['action']) ? trim((string)$body['action']) : 'login';
$data = read_site_data();

if ($action === 'logout') {
    $token = get_admin_token_from_request($body);
    revoke_admin_session($token);
    json_response(array('success' => true), 200);
}

if ($action === 'check') {
    $token = get_admin_token_from_request($body);
    if (!verify_admin_token($token, $data)) {
        json_response(array('authenticated' => false), 401);
    }
    json_response(array(
        'authenticated' => true,
        'username' => isset($data['settings']['adminUsername']) ? $data['settings']['adminUsername'] : 'smtamim',
        'mustChangeDefaultPassword' => !empty($data['settings']['mustChangeDefaultPassword'])
    ), 200);
}

if ($action === 'change_credentials') {
    $token = get_admin_token_from_request($body);
    if (!verify_admin_token($token, $data)) {
        json_response(array('error' => 'Unauthorized — please login again'), 401);
    }

    $rl = check_rate_limit('admin_cred_change', 'admin', 5, 900);
    if (!$rl['allowed']) {
        $mins = max(1, (int)ceil($rl['retryAfter'] / 60));
        json_response(array('error' => "অনেকবার ভুল পাসওয়ার্ড দেওয়া হয়েছে। {$mins} মিনিট পর আবার চেষ্টা করুন।"), 429);
    }

    $currentPassword = isset($body['currentPassword']) ? (string)$body['currentPassword'] : '';
    $newUsername     = isset($body['newUsername']) ? trim((string)$body['newUsername']) : '';
    $newPassword     = isset($body['newPassword']) ? (string)$body['newPassword'] : '';

    $storedHash = isset($data['settings']['adminPasswordHash']) ? (string)$data['settings']['adminPasswordHash'] : '';
    if ($currentPassword === '' || $storedHash === '' || !verify_portable_password($currentPassword, $storedHash)) {
        $rem = record_rate_limit_attempt('admin_cred_change', 'admin', 5, 900);
        json_response(array('error' => "বর্তমান পাসওয়ার্ড সঠিক নয়। (বাকি চেষ্টা: {$rem} বার)"), 400);
    }

    if (strlen($newUsername) < 4 || strlen($newUsername) > 40 || !preg_match('/^[a-zA-Z0-9_.-]+$/', $newUsername)) {
        json_response(array('error' => 'নতুন ইউজারনেম ৪ থেকে ৪০ অক্ষরের হতে হবে (শুধু ইংরেজি অক্ষর, সংখ্যা, _, ., -)।'), 400);
    }

    if (strlen($newPassword) < 8) {
        json_response(array('error' => 'নিরাপত্তার জন্য নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের দিন।'), 400);
    }

    clear_rate_limit('admin_cred_change', 'admin');
    clear_rate_limit('admin_login', $newUsername);

    $data['settings']['adminUsername'] = $newUsername;
    $data['settings']['adminPasswordHash'] = password_hash($newPassword, PASSWORD_DEFAULT);
    $data['settings']['mustChangeDefaultPassword'] = ($newPassword === '1234');
    unset($data['settings']['adminPassword']);

    if (!write_site_data($data)) {
        json_response(array('error' => 'সার্ভারে নতুন ইউজারনেম ও পাসওয়ার্ড সেভ করা যায়নি। ফোল্ডার পারমিশন (755/644) চেক করুন।'), 500);
    }

    revoke_all_admin_sessions();
    $newToken = create_admin_session($newUsername);

    json_response(array(
        'success' => true,
        'token' => $newToken,
        'username' => $newUsername,
        'mustChangeDefaultPassword' => !empty($data['settings']['mustChangeDefaultPassword']),
        'message' => 'অ্যাডমিন ইউজারনেম ও পাসওয়ার্ড সফলভাবে আপডেট হয়েছে!'
    ), 200);
}

// Login with Brute-Force Protection
$username = isset($body['username']) ? trim((string)$body['username']) : '';
$password = isset($body['password']) ? (string)$body['password'] : '';

$rl = check_rate_limit('admin_login', $username, 5, 900);
if (!$rl['allowed']) {
    $mins = max(1, (int)ceil($rl['retryAfter'] / 60));
    json_response(array(
        'authenticated' => false,
        'locked' => true,
        'retryAfter' => $rl['retryAfter'],
        'error' => "নিরাপত্তাজনিত কারণে লগইন সাময়িকভাবে লক করা হয়েছে। {$mins} মিনিট পর আবার চেষ্টা করুন।"
    ), 429);
}

$expectedUser = isset($data['settings']['adminUsername']) ? (string)$data['settings']['adminUsername'] : 'smtamim';
$storedHash   = isset($data['settings']['adminPasswordHash']) ? (string)$data['settings']['adminPasswordHash'] : '';

$userMatch = ($username !== '' && hash_equals($expectedUser, $username));
$passMatch = ($password !== '' && $storedHash !== '' && verify_portable_password($password, $storedHash));

if ($userMatch && $passMatch) {
    if (strpos($storedHash, 'pbkdf2_sha256$') !== 0 && password_needs_rehash($storedHash, PASSWORD_DEFAULT)) {
        $data['settings']['adminPasswordHash'] = password_hash($password, PASSWORD_DEFAULT);
        @write_site_data($data);
    }
    clear_rate_limit('admin_login', $username);
    $token = create_admin_session($expectedUser);
    json_response(array(
        'authenticated' => true,
        'token' => $token,
        'username' => $expectedUser,
        'mustChangeDefaultPassword' => !empty($data['settings']['mustChangeDefaultPassword'])
    ), 200);
}

if (!$userMatch && $storedHash !== '') {
    @verify_portable_password($password, $storedHash);
}

$rem = record_rate_limit_attempt('admin_login', $username, 5, 900);
$errMsg = $rem > 0
    ? "ইউজারনেম বা পাসওয়ার্ড সঠিক নয়। (আর {$rem} বার ভুল করলে ১৫ মিনিটের জন্য লক হবে)"
    : "অনেকবার ভুল চেষ্টার কারণে ১৫ মিনিটের জন্য লগইন লক করা হয়েছে।";

json_response(array(
    'authenticated' => false,
    'remainingAttempts' => $rem,
    'error' => $errMsg
), 401);
