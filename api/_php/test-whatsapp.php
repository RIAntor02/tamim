<?php
require_once __DIR__ . '/bootstrap.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    json_response(array('error' => 'Method not allowed'), 405);
}

$raw = file_get_contents('php://input');
$body = json_decode($raw, true);
$current = read_site_data();
$token = get_admin_token_from_request($body);

if (!verify_admin_token($token, $current)) {
    json_response(array('error' => 'Unauthorized'), 401);
}

$testInquiry = array(
    'type' => 'consultation',
    'name' => 'Test Client (Admin Check)',
    'phone' => '01700000000',
    'service' => 'Tax Law & Advisory',
    'subject' => 'Auto-WhatsApp Connection Test',
    'message' => 'অভিনন্দন! আপনার ওয়েবসাইটের অটোমেটিক ডাইরেক্ট WhatsApp সিস্টেম সফলভাবে কাজ করছে।'
);

$res = send_silent_whatsapp($current['settings'], $testInquiry);
json_response(array(
    'success' => ($res['status'] === 'sent'),
    'status' => $res['status'],
    'detail' => $res['detail']
), 200);
