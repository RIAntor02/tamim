<?php
require_once __DIR__ . '/bootstrap.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    json_response(array('error' => 'Method not allowed'), 405);
}

$rl = check_rate_limit('public_inquiry', '', 6, 600);
if (!$rl['allowed']) {
    json_response(array('error' => 'অনেকগুলো অনুরোধ পাঠানো হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।'), 429);
}
record_rate_limit_attempt('public_inquiry', '', 6, 600);

$raw = file_get_contents('php://input');
$body = json_decode($raw, true);
if (!is_array($body)) {
    json_response(array('error' => 'Invalid request data'), 400);
}

$cleanStr = function ($key, $maxLen = 300) use ($body) {
    if (!isset($body[$key])) return '';
    $val = trim(strip_tags((string)$body[$key]));
    if (function_exists('mb_substr')) {
        return mb_substr($val, 0, $maxLen, 'UTF-8');
    }
    return substr($val, 0, $maxLen);
};

$name  = $cleanStr('name', 120);
$phone = $cleanStr('phone', 40);

if ($name === '' || $phone === '') {
    json_response(array('error' => 'Name and phone number are required.'), 400);
}

$current = read_site_data();
if (!isset($current['inquiries']) || !is_array($current['inquiries'])) {
    $current['inquiries'] = array();
}

$newInquiry = array(
    'id' => 'inq-' . round(microtime(true) * 1000),
    'type' => $cleanStr('type', 40) ?: 'contact',
    'name' => $name,
    'phone' => $phone,
    'email' => $cleanStr('email', 160),
    'service' => $cleanStr('service', 160) ?: 'General Legal Inquiry',
    'preferredDate' => $cleanStr('preferredDate', 40),
    'subject' => $cleanStr('subject', 200),
    'message' => $cleanStr('message', 3000),
    'status' => 'unread',
    'createdAt' => gmdate('c')
);

$settings = isset($current['settings']) ? $current['settings'] : array();
$waResult = send_silent_whatsapp($settings, $newInquiry);
$newInquiry['whatsappStatus'] = $waResult['status'];
$newInquiry['whatsappDetail'] = $waResult['detail'];

send_backup_email($settings, $newInquiry);

array_unshift($current['inquiries'], $newInquiry);

if (!write_site_data($current)) {
    json_response(array('error' => 'Could not save inquiry on server.'), 500);
}

json_response(array(
    'success' => true,
    'whatsappSent' => ($waResult['status'] === 'sent'),
    'inquiryId' => $newInquiry['id']
), 200);
