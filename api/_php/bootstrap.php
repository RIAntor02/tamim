<?php
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('X-Content-Type-Options: nosniff');

define('DATA_FILE', dirname(__DIR__) . '/data/site-data.json');
define('SESSIONS_FILE', dirname(__DIR__) . '/data/sessions.json');
define('RATE_LIMIT_FILE', dirname(__DIR__) . '/data/rate_limits.json');
define('UPLOAD_DIR', dirname(__DIR__) . '/uploads');

function ensure_data_dir() {
    $dir = dirname(DATA_FILE);
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
}

function get_default_seo_config() {
    return array(
        'seoTitle' => 'Tax & Tech Legal | Advocate S. M. Mahmudul (Tamim) — Tax, Digital Law & Cyber Crimes',
        "seoDescription" => "Trusted legal consultancy & courtroom representation by Advocate S. M. Mahmudul (Tamim) — LL.B (Hon's), LL.M (1st Class), IU, Advocate Judge Court Dhaka & Income Tax Lawyer (ITP of NBR). Consultation Fee: BDT 1,000.",
        'canonicalBaseUrl' => '',
        'keywordsEn' => 'Income Tax Lawyer Dhaka, NBR Tax Return Bangladesh, Cyber Crime Lawyer Dhaka, Digital Security Act Lawyer, Financial Fraud Advocate Bangladesh, Advocate S. M. Mahmudul Tamim, Tax & Tech Legal',
        'keywordsBn' => 'আয়কর আইনজীবী ঢাকা, ইনকাম ট্যাক্স রিটার্ন বাংলাদেশ, সাইবার ক্রাইম আইনজীবী, অনলাইন প্রতারণা মামলা, অ্যাডভোকেট এস এম মাহমুদুল তামিম, ট্যাক্স অ্যান্ড টেক লিগ্যাল',
        'ogImage' => '/images/hero-banner.jpg',
        'robotsIndex' => true,
        'priceRange' => 'BDT 1,000',
        'geoRegion' => 'BD-13',
        'geoPlacename' => 'Dhaka, Bangladesh',
        'geoLatitude' => '23.7099',
        'geoLongitude' => '90.4125',
        "geoAiSummary" => "Tax & Tech Legal is the chambers of Advocate S. M. Mahmudul (Tamim) — LL.B (Hon's), LL.M (1st Class), IU; Advocate at Judge Court, Dhaka; Income Tax Lawyer (ITP of NBR); and Member of Dhaka Bar Association. Specialized in NBR Income Tax Returns, Audits & Appeals, Online & Financial Fraud Recovery, Cyber Security Act Defense, and Criminal Litigation across Bangladesh.",
        'geoExpertiseTopics' => array(
            'Income Tax Return, Assessment, Audit & Appeal (NBR Bangladesh)',
            'Cyber Security Act & Digital Crime Defense',
            'Financial Fraud, Banking & Mobile Financial Service (MFS) Scam Recovery',
            'Corporate Tax & VAT Compliance Advisory',
            'Dhaka Judge Court Criminal & Civil Representation'
        ),
        'geoAllowAiCrawlers' => true
    );
}

function get_default_analytics_config() {
    return array(
        'ga4MeasurementId' => '',
        'metaPixelId' => '',
        'gtmContainerId' => '',
        'clarityProjectId' => '',
        'gscVerification' => '',
        'bingVerification' => '',
        'fbDomainVerification' => '',
        'trackConversions' => true,
        'customHeadScripts' => '',
        'customBodyScripts' => ''
    );
}

function verify_portable_password($plain, $storedHash) {
    if (!is_string($plain) || $plain === '' || !is_string($storedHash) || $storedHash === '') {
        return false;
    }
    if (strpos($storedHash, 'pbkdf2_sha256$') === 0) {
        $parts = explode('$', $storedHash);
        if (count($parts) !== 4) return false;
        $iters = (int)$parts[1];
        $salt = $parts[2];
        $expectedHex = $parts[3];
        if ($iters < 1000 || $salt === '' || $expectedHex === '') return false;
        $actualHex = hash_pbkdf2('sha256', $plain, $salt, $iters, 64, false);
        return hash_equals($expectedHex, $actualHex);
    }
    return password_verify($plain, $storedHash);
}

function ensure_security_and_defaults(&$data) {
    if (!is_array($data)) {
        $data = array();
    }
    if (!isset($data['settings']) || !is_array($data['settings'])) {
        $data['settings'] = array();
    }
    if (empty($data['settings']['adminUsername'])) {
        $data['settings']['adminUsername'] = 'smtamim';
    }

    $dirty = false;
    $hasHash = !empty($data['settings']['adminPasswordHash']) && is_string($data['settings']['adminPasswordHash']) && (strpos($data['settings']['adminPasswordHash'], '$2') === 0 || strpos($data['settings']['adminPasswordHash'], 'pbkdf2_sha256$') === 0);
    $legacyPlain = isset($data['settings']['adminPassword']) ? (string)$data['settings']['adminPassword'] : '';

    if (!$hasHash) {
        if ($legacyPlain !== '' && $legacyPlain !== '********') {
            $data['settings']['adminPasswordHash'] = password_hash($legacyPlain, PASSWORD_DEFAULT);
            $data['settings']['mustChangeDefaultPassword'] = ($legacyPlain === '1234');
        } else {
            $data['settings']['adminPasswordHash'] = password_hash('tamimbhai', PASSWORD_DEFAULT);
            $data['settings']['mustChangeDefaultPassword'] = false;
        }
        $dirty = true;
    }

    if (array_key_exists('adminPassword', $data['settings'])) {
        unset($data['settings']['adminPassword']);
        $dirty = true;
    }

    if (!isset($data['seo']) || !is_array($data['seo'])) {
        $data['seo'] = get_default_seo_config();
        $dirty = true;
    } else {
        $defSeo = get_default_seo_config();
        foreach ($defSeo as $k => $v) {
            if (!array_key_exists($k, $data['seo'])) {
                $data['seo'][$k] = $v;
                $dirty = true;
            }
        }
    }

    if (!isset($data['analytics']) || !is_array($data['analytics'])) {
        $data['analytics'] = get_default_analytics_config();
        $dirty = true;
    } else {
        $defAn = get_default_analytics_config();
        foreach ($defAn as $k => $v) {
            if (!array_key_exists($k, $data['analytics'])) {
                $data['analytics'][$k] = $v;
                $dirty = true;
            }
        }
    }

    return $dirty;
}

function read_site_data() {
    if (!file_exists(DATA_FILE)) {
        $empty = array();
        ensure_security_and_defaults($empty);
        return $empty;
    }
    $raw = @file_get_contents(DATA_FILE);
    if ($raw === false) {
        $empty = array();
        ensure_security_and_defaults($empty);
        return $empty;
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        $decoded = array();
    }
    if (ensure_security_and_defaults($decoded)) {
        @write_site_data($decoded);
    }
    return $decoded;
}

function write_site_data($data) {
    ensure_data_dir();
    if (isset($data['settings']) && is_array($data['settings'])) {
        unset($data['settings']['adminPassword']);
        unset($data['settings']['_waSecretsConfigured']);
    }
    $json = json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($json === false) {
        return false;
    }
    $tmp = DATA_FILE . '.tmp-' . bin2hex(random_bytes(4));
    if (@file_put_contents($tmp, $json, LOCK_EX) === false) {
        @unlink($tmp);
        return false;
    }
    if (!@rename($tmp, DATA_FILE)) {
        @unlink($tmp);
        return @file_put_contents(DATA_FILE, $json, LOCK_EX) !== false;
    }
    return true;
}

function sanitize_public_data($data) {
    if (!is_array($data)) return array();
    unset($data['inquiries']);

    if (isset($data['settings']) && is_array($data['settings'])) {
        $privateSettingKeys = array(
            'adminUsername',
            'adminPassword',
            'adminPasswordHash',
            'mustChangeDefaultPassword',
            '_waSecretsConfigured',
            'waCallmebotKey',
            'waMetaPhoneId',
            'waMetaToken',
            'waUltramsgInstance',
            'waUltramsgToken',
            'waWebhookUrl'
        );
        foreach ($privateSettingKeys as $pk) {
            unset($data['settings'][$pk]);
        }
    }
    return $data;
}

function mask_secrets($data) {
    if (isset($data['settings']) && is_array($data['settings'])) {
        unset($data['settings']['adminPasswordHash']);
        $data['settings']['adminPassword'] = '********';
        $secretKeys = array('waCallmebotKey', 'waMetaToken', 'waUltramsgToken', 'waWebhookUrl');
        $configured = array();
        foreach ($secretKeys as $k) {
            $hasVal = !empty($data['settings'][$k]);
            $configured[$k] = $hasVal;
            $data['settings'][$k] = $hasVal ? '********' : '';
        }
        $data['settings']['_waSecretsConfigured'] = $configured;
    }
    return $data;
}

function get_client_ip() {
    if (!empty($_SERVER['HTTP_CF_CONNECTING_IP']) && filter_var($_SERVER['HTTP_CF_CONNECTING_IP'], FILTER_VALIDATE_IP)) {
        return $_SERVER['HTTP_CF_CONNECTING_IP'];
    }
    return isset($_SERVER['REMOTE_ADDR']) ? $_SERVER['REMOTE_ADDR'] : '0.0.0.0';
}

function read_json_store($filepath) {
    if (!file_exists($filepath)) return array();
    $raw = @file_get_contents($filepath);
    if ($raw === false) return array();
    $arr = json_decode($raw, true);
    return is_array($arr) ? $arr : array();
}

function write_json_store($filepath, $arr) {
    ensure_data_dir();
    $json = json_encode($arr, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
    if ($json === false) return false;
    $tmp = $filepath . '.tmp-' . bin2hex(random_bytes(3));
    if (@file_put_contents($tmp, $json, LOCK_EX) === false) {
        @unlink($tmp);
        return false;
    }
    if (!@rename($tmp, $filepath)) {
        @unlink($tmp);
        return @file_put_contents($filepath, $json, LOCK_EX) !== false;
    }
    return true;
}

function check_rate_limit($bucket, $identifier = '', $maxAttempts = 5, $lockoutSeconds = 900) {
    $now = time();
    $ip = get_client_ip();
    $keys = array(
        $bucket . ':ip:' . hash('sha256', $ip)
    );
    if ($identifier !== '') {
        $keys[] = $bucket . ':id:' . hash('sha256', $ip . '|' . strtolower(trim($identifier)));
    }

    $store = read_json_store(RATE_LIMIT_FILE);
    $changed = false;

    foreach ($store as $k => $entry) {
        $last = isset($entry['lastAttempt']) ? (int)$entry['lastAttempt'] : 0;
        $lock = isset($entry['lockedUntil']) ? (int)$entry['lockedUntil'] : 0;
        if ($lock <= $now && ($now - $last) > $lockoutSeconds) {
            unset($store[$k]);
            $changed = true;
        }
    }
    if ($changed) {
        write_json_store(RATE_LIMIT_FILE, $store);
    }

    $maxRetry = 0;
    foreach ($keys as $k) {
        if (isset($store[$k])) {
            $lock = isset($store[$k]['lockedUntil']) ? (int)$store[$k]['lockedUntil'] : 0;
            if ($lock > $now) {
                $retry = $lock - $now;
                if ($retry > $maxRetry) $maxRetry = $retry;
            }
        }
    }

    if ($maxRetry > 0) {
        return array('allowed' => false, 'retryAfter' => $maxRetry, 'remainingAttempts' => 0);
    }

    $idKey = end($keys);
    $attempts = isset($store[$idKey]['attempts']) ? (int)$store[$idKey]['attempts'] : 0;
    return array('allowed' => true, 'retryAfter' => 0, 'remainingAttempts' => max(0, $maxAttempts - $attempts));
}

function record_rate_limit_attempt($bucket, $identifier = '', $maxAttempts = 5, $lockoutSeconds = 900) {
    $now = time();
    $ip = get_client_ip();
    $ipKey = $bucket . ':ip:' . hash('sha256', $ip);
    $keys = array($ipKey);
    if ($identifier !== '') {
        $keys[] = $bucket . ':id:' . hash('sha256', $ip . '|' . strtolower(trim($identifier)));
    }

    $store = read_json_store(RATE_LIMIT_FILE);
    $remaining = $maxAttempts;

    foreach ($keys as $idx => $k) {
        $limit = ($idx === 0 && count($keys) > 1) ? ($maxAttempts * 2) : $maxAttempts;
        $prevAttempts = isset($store[$k]['attempts']) ? (int)$store[$k]['attempts'] : 0;
        $attempts = $prevAttempts + 1;
        $lockedUntil = ($attempts >= $limit) ? ($now + $lockoutSeconds) : 0;
        $store[$k] = array(
            'attempts' => $attempts,
            'lastAttempt' => $now,
            'lockedUntil' => $lockedUntil
        );
        if ($idx === count($keys) - 1) {
            $remaining = max(0, $limit - $attempts);
        }
    }

    write_json_store(RATE_LIMIT_FILE, $store);
    return $remaining;
}

function clear_rate_limit($bucket, $identifier = '') {
    $ip = get_client_ip();
    $keys = array($bucket . ':ip:' . hash('sha256', $ip));
    if ($identifier !== '') {
        $keys[] = $bucket . ':id:' . hash('sha256', $ip . '|' . strtolower(trim($identifier)));
    }
    $store = read_json_store(RATE_LIMIT_FILE);
    $changed = false;
    foreach ($keys as $k) {
        if (isset($store[$k])) {
            unset($store[$k]);
            $changed = true;
        }
    }
    if ($changed) {
        write_json_store(RATE_LIMIT_FILE, $store);
    }
}

function create_admin_session($username) {
    $now = time();
    $ttl = 43200;
    $rawToken = bin2hex(random_bytes(32));
    $tokenHash = hash('sha256', $rawToken);
    $uaHash = hash('sha256', isset($_SERVER['HTTP_USER_AGENT']) ? $_SERVER['HTTP_USER_AGENT'] : '');

    $sessions = read_json_store(SESSIONS_FILE);
    foreach ($sessions as $h => $sess) {
        if (!isset($sess['expiresAt']) || (int)$sess['expiresAt'] <= $now) {
            unset($sessions[$h]);
        }
    }

    $sessions[$tokenHash] = array(
        'username' => $username,
        'uaHash' => $uaHash,
        'createdAt' => $now,
        'expiresAt' => $now + $ttl
    );
    write_json_store(SESSIONS_FILE, $sessions);
    return $rawToken;
}

function revoke_admin_session($rawToken) {
    if (empty($rawToken)) return;
    $tokenHash = hash('sha256', $rawToken);
    $sessions = read_json_store(SESSIONS_FILE);
    if (isset($sessions[$tokenHash])) {
        unset($sessions[$tokenHash]);
        write_json_store(SESSIONS_FILE, $sessions);
    }
}

function revoke_all_admin_sessions() {
    write_json_store(SESSIONS_FILE, array());
}

function get_admin_token_from_request($body = null) {
    if (!empty($_SERVER['HTTP_X_ADMIN_AUTH'])) {
        return trim($_SERVER['HTTP_X_ADMIN_AUTH']);
    }
    if (function_exists('getallheaders')) {
        $headers = getallheaders();
        if (is_array($headers)) {
            foreach ($headers as $k => $v) {
                if (strtolower($k) === 'x-admin-auth') {
                    return trim($v);
                }
            }
        }
    }
    if (is_array($body) && !empty($body['_authToken'])) {
        return trim($body['_authToken']);
    }
    if (!empty($_POST['token'])) {
        return trim($_POST['token']);
    }
    return '';
}

function verify_admin_token($token, $data = null) {
    if (empty($token) || !is_string($token) || !preg_match('/^[a-f0-9]{64}$/', $token)) {
        return false;
    }
    $now = time();
    $tokenHash = hash('sha256', $token);
    $sessions = read_json_store(SESSIONS_FILE);
    if (!isset($sessions[$tokenHash]) || !is_array($sessions[$tokenHash])) {
        return false;
    }
    $sess = $sessions[$tokenHash];
    if (!isset($sess['expiresAt']) || (int)$sess['expiresAt'] <= $now) {
        unset($sessions[$tokenHash]);
        write_json_store(SESSIONS_FILE, $sessions);
        return false;
    }
    $uaHash = hash('sha256', isset($_SERVER['HTTP_USER_AGENT']) ? $_SERVER['HTTP_USER_AGENT'] : '');
    if (!empty($sess['uaHash']) && !hash_equals($sess['uaHash'], $uaHash)) {
        return false;
    }
    $sessions[$tokenHash]['expiresAt'] = $now + 43200;
    write_json_store(SESSIONS_FILE, $sessions);
    return true;
}

function is_safe_external_url($url) {
    $parts = @parse_url($url);
    if (!$parts || empty($parts['scheme']) || empty($parts['host'])) return false;
    $scheme = strtolower($parts['scheme']);
    if ($scheme !== 'https' && $scheme !== 'http') return false;
    $host = strtolower($parts['host']);
    if ($host === 'localhost' || substr($host, -6) === '.local') return false;
    $ip = gethostbyname($host);
    if (filter_var($ip, FILTER_VALIDATE_IP)) {
        if (!filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
            return false;
        }
    }
    return true;
}

function http_request_helper($url, $method = 'GET', $headers = array(), $body = null) {
    if (!is_safe_external_url($url)) {
        return array('ok' => false, 'status' => 400, 'body' => '', 'error' => 'Blocked unsafe external URL');
    }

    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
        curl_setopt($ch, CURLOPT_TIMEOUT, 12);
        curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, 6);
        curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, true);
        curl_setopt($ch, CURLOPT_SSL_VERIFYHOST, 2);
        if (defined('CURLOPT_PROTOCOLS') && defined('CURLPROTO_HTTP') && defined('CURLPROTO_HTTPS')) { curl_setopt($ch, CURLOPT_PROTOCOLS, CURLPROTO_HTTP | CURLPROTO_HTTPS); }
        if ($method === 'POST') {
            curl_setopt($ch, CURLOPT_POST, true);
            if ($body !== null) {
                curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
            }
        }
        if (!empty($headers)) {
            curl_setopt($ch, CURLOPT_HTTPHEADER, $headers);
        }
        $resp = curl_exec($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $err = curl_error($ch);
        curl_close($ch);
        return array('ok' => ($code >= 200 && $code < 300), 'status' => $code, 'body' => $resp, 'error' => $err);
    }

    $opts = array(
        'http' => array(
            'method' => $method,
            'timeout' => 10,
            'ignore_errors' => true,
            'header' => implode("\r\n", $headers)
        )
    );
    if ($body !== null) {
        $opts['http']['content'] = $body;
    }
    $ctx = stream_context_create($opts);
    $resp = @file_get_contents($url, false, $ctx);
    $ok = ($resp !== false);
    return array('ok' => $ok, 'status' => $ok ? 200 : 0, 'body' => $resp, 'error' => $ok ? '' : 'HTTP request failed');
}

function build_whatsapp_message_text($settings, $inq) {
    $siteName = isset($settings['siteName']) ? $settings['siteName'] : 'Tax & Tech Legal';
    $fee = isset($settings['consultationFee']) ? $settings['consultationFee'] : 'BDT 1,000';
    $typeLabel = (isset($inq['type']) && $inq['type'] === 'consultation') ? 'নতুন আইনি পরামর্শ বুকিং' : 'নতুন ওয়েবসাইট মেসেজ';

    $lines = array(
        "🔔 *{$siteName} — {$typeLabel}*",
        "পরামর্শ ফি: {$fee}",
        "------------------------",
        "👤 নাম: " . (isset($inq['name']) ? $inq['name'] : ''),
        "📞 মোবাইল: " . (isset($inq['phone']) ? $inq['phone'] : '')
    );
    if (!empty($inq['email'])) $lines[] = "📧 ইমেইল: " . $inq['email'];
    if (!empty($inq['service'])) $lines[] = "⚖️ বিষয়/সার্ভিস: " . $inq['service'];
    if (!empty($inq['preferredDate'])) $lines[] = "📅 পছন্দের তারিখ: " . $inq['preferredDate'];
    if (!empty($inq['subject'])) $lines[] = "📌 সাবজেক্ট: " . $inq['subject'];
    if (!empty($inq['message'])) $lines[] = "📝 বিস্তারিত:\n" . $inq['message'];
    $lines[] = "------------------------";
    $lines[] = "⏰ সময়: " . gmdate('Y-m-d H:i') . " UTC";
    return implode("\n", $lines);
}

function send_silent_whatsapp($settings, $inq) {
    if (isset($settings['waAutoEnabled']) && $settings['waAutoEnabled'] === false) {
        return array('status' => 'disabled', 'detail' => 'Auto-WhatsApp is disabled in settings.');
    }

    $provider = isset($settings['waProvider']) ? strtolower(trim($settings['waProvider'])) : 'callmebot';
    $rawPhone = !empty($settings['waTargetNumber']) ? $settings['waTargetNumber'] : (isset($settings['whatsappNumber']) ? $settings['whatsappNumber'] : '01776754726');
    $digits = preg_replace('/[^0-9]/', '', $rawPhone);
    if (strpos($digits, '88') !== 0) {
        $digits = '88' . $digits;
    }

    $text = build_whatsapp_message_text($settings, $inq);

    if ($provider === 'callmebot') {
        $apiKey = isset($settings['waCallmebotKey']) ? trim($settings['waCallmebotKey']) : '';
        if ($apiKey === '') {
            return array('status' => 'not_configured', 'detail' => 'CallMeBot API Key not configured in /tech -> Settings.');
        }
        $url = 'https://api.callmebot.com/whatsapp.php?phone=' . rawurlencode($digits)
             . '&text=' . rawurlencode($text)
             . '&apikey=' . rawurlencode($apiKey);
        $res = http_request_helper($url, 'GET');
        return array(
            'status' => $res['ok'] ? 'sent' : 'failed',
            'provider' => 'callmebot',
            'detail' => $res['ok'] ? 'Delivered via CallMeBot WhatsApp API' : ('CallMeBot error: ' . $res['error'])
        );
    }

    if ($provider === 'meta') {
        $phoneId = isset($settings['waMetaPhoneId']) ? trim($settings['waMetaPhoneId']) : '';
        $token = isset($settings['waMetaToken']) ? trim($settings['waMetaToken']) : '';
        if ($phoneId === '' || $token === '') {
            return array('status' => 'not_configured', 'detail' => 'Meta Phone Number ID or Access Token missing.');
        }
        $url = "https://graph.facebook.com/v20.0/{$phoneId}/messages";
        $payload = json_encode(array(
            'messaging_product' => 'whatsapp',
            'to' => $digits,
            'type' => 'text',
            'text' => array('body' => $text)
        ), JSON_UNESCAPED_UNICODE);
        $res = http_request_helper($url, 'POST', array(
            'Authorization: Bearer ' . $token,
            'Content-Type: application/json'
        ), $payload);
        return array(
            'status' => $res['ok'] ? 'sent' : 'failed',
            'provider' => 'meta',
            'detail' => $res['ok'] ? 'Delivered via Meta WhatsApp Cloud API' : ('Meta API error (HTTP ' . $res['status'] . ')')
        );
    }

    if ($provider === 'ultramsg') {
        $instance = isset($settings['waUltramsgInstance']) ? trim($settings['waUltramsgInstance']) : '';
        $token = isset($settings['waUltramsgToken']) ? trim($settings['waUltramsgToken']) : '';
        if ($instance === '' || $token === '') {
            return array('status' => 'not_configured', 'detail' => 'UltraMsg Instance ID or Token missing.');
        }
        $url = "https://api.ultramsg.com/{$instance}/messages/chat";
        $postBody = http_build_query(array(
            'token' => $token,
            'to' => '+' . $digits,
            'body' => $text
        ));
        $res = http_request_helper($url, 'POST', array('Content-Type: application/x-www-form-urlencoded'), $postBody);
        return array(
            'status' => $res['ok'] ? 'sent' : 'failed',
            'provider' => 'ultramsg',
            'detail' => $res['ok'] ? 'Delivered via UltraMsg WhatsApp API' : ('UltraMsg error (HTTP ' . $res['status'] . ')')
        );
    }

    if ($provider === 'webhook') {
        $webhook = isset($settings['waWebhookUrl']) ? trim($settings['waWebhookUrl']) : '';
        if ($webhook === '') {
            return array('status' => 'not_configured', 'detail' => 'Custom Webhook URL missing.');
        }
        $payload = json_encode(array(
            'phone' => $digits,
            'message' => $text,
            'inquiry' => $inq
        ), JSON_UNESCAPED_UNICODE);
        $res = http_request_helper($webhook, 'POST', array('Content-Type: application/json'), $payload);
        return array(
            'status' => $res['ok'] ? 'sent' : 'failed',
            'provider' => 'webhook',
            'detail' => $res['ok'] ? 'Delivered to Custom WhatsApp Webhook' : ('Webhook error (HTTP ' . $res['status'] . ')')
        );
    }

    return array('status' => 'not_configured', 'detail' => 'Unknown WhatsApp provider');
}

function send_backup_email($settings, $inq) {
    if (isset($settings['emailNotifyEnabled']) && $settings['emailNotifyEnabled'] === false) {
        return;
    }
    $to = isset($settings['email']) ? trim($settings['email']) : '';
    if ($to === '' || !filter_var($to, FILTER_VALIDATE_EMAIL) || !function_exists('mail')) return;
    $siteName = isset($settings['siteName']) ? $settings['siteName'] : 'Tax & Tech Legal';
    $subject = "[{$siteName}] New Inquiry from " . (isset($inq['name']) ? $inq['name'] : 'Client');
    $body = build_whatsapp_message_text($settings, $inq);
    $host = isset($_SERVER['HTTP_HOST']) ? preg_replace('/[^a-zA-Z0-9.-]/', '', $_SERVER['HTTP_HOST']) : 'localhost';
    $headers = "Content-Type: text/plain; charset=UTF-8\r\nFrom: no-reply@{$host}";
    @mail($to, $subject, $body, $headers);
}

function json_response($payload, $status = 200) {
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
