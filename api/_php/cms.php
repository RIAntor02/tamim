<?php
require_once __DIR__ . '/bootstrap.php';

$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    $data = read_site_data();
    $token = get_admin_token_from_request();
    if ($token !== '' && verify_admin_token($token, $data)) {
        json_response(mask_secrets($data), 200);
    }
    json_response(sanitize_public_data($data), 200);
}

if ($method === 'POST') {
    $raw = file_get_contents('php://input');
    $body = json_decode($raw, true);
    if (!is_array($body)) {
        json_response(array('error' => 'Invalid JSON payload'), 400);
    }

    $current = read_site_data();
    $token = get_admin_token_from_request($body);

    if (!verify_admin_token($token, $current)) {
        json_response(array('error' => 'Unauthorized — session expired, please login again'), 401);
    }

    unset($body['_authToken']);
    if (isset($body['settings']['_waSecretsConfigured'])) {
        unset($body['settings']['_waSecretsConfigured']);
    }

    $merged = array_merge($current, $body);
    if (!isset($merged['settings']) || !is_array($merged['settings'])) {
        $merged['settings'] = $current['settings'];
    } else {
        $merged['settings'] = array_merge($current['settings'], $merged['settings']);
    }

    $merged['settings']['adminPasswordHash'] = $current['settings']['adminPasswordHash'];
    $merged['settings']['adminUsername'] = $current['settings']['adminUsername'];
    $merged['settings']['mustChangeDefaultPassword'] = !empty($current['settings']['mustChangeDefaultPassword']);
    unset($merged['settings']['adminPassword']);

    $secretKeys = array('waCallmebotKey', 'waMetaToken', 'waUltramsgToken', 'waWebhookUrl');
    foreach ($secretKeys as $sk) {
        $oldVal = isset($current['settings'][$sk]) ? $current['settings'][$sk] : '';
        $newVal = isset($body['settings'][$sk]) ? trim((string)$body['settings'][$sk]) : '';
        if ($newVal === '********') {
            $merged['settings'][$sk] = $oldVal;
        } else {
            $merged['settings'][$sk] = $newVal;
        }
    }

    if (isset($body['seo']) && is_array($body['seo'])) {
        $merged['seo'] = array_merge(isset($current['seo']) ? $current['seo'] : get_default_seo_config(), $body['seo']);
        if (!empty($merged['seo']['seoTitle'])) {
            $merged['settings']['seoTitle'] = $merged['seo']['seoTitle'];
        }
        if (!empty($merged['seo']['seoDescription'])) {
            $merged['settings']['seoDescription'] = $merged['seo']['seoDescription'];
        }
    }
    if (isset($body['analytics']) && is_array($body['analytics'])) {
        $merged['analytics'] = array_merge(isset($current['analytics']) ? $current['analytics'] : get_default_analytics_config(), $body['analytics']);
    }

    if (!write_site_data($merged)) {
        json_response(array('error' => 'Could not write data/site-data.json. Check folder permissions (755/644).'), 500);
    }

    json_response(array(
        'success' => true,
        'token' => $token,
        'data' => mask_secrets($merged)
    ), 200);
}

json_response(array('error' => 'Method not allowed'), 405);
