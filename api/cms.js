const {
  getDefaultSeoConfig,
  getDefaultAnalyticsConfig,
  getStorageMode,
  readSiteData,
  writeSiteData,
  sanitizePublicData,
  maskSecrets,
  verifyAdminToken,
  sendJson,
  readJsonBody,
  getAdminTokenFromRequest
} = require('./_lib/store');

module.exports = async function handler(req, res) {
  const ua = req.headers['user-agent'] || '';

  if (req.method === 'GET') {
    const data = await readSiteData();
    const token = getAdminTokenFromRequest(req);
    if (token && verifyAdminToken(token, ua, data)) {
      const masked = maskSecrets(data);
      masked._storageMode = getStorageMode();
      return sendJson(res, 200, masked);
    }
    return sendJson(res, 200, sanitizePublicData(data));
  }

  if (req.method === 'POST') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch (_) {
      return sendJson(res, 400, { error: 'Payload too large or invalid' });
    }
    if (!body || typeof body !== 'object') {
      return sendJson(res, 400, { error: 'Invalid JSON payload' });
    }

    const current = await readSiteData();
    const token = getAdminTokenFromRequest(req, body);

    if (!verifyAdminToken(token, ua, current)) {
      return sendJson(res, 401, { error: 'Unauthorized — session expired, please login again' });
    }

    delete body._authToken;
    delete body._storageMode;
    if (body.settings && typeof body.settings === 'object') {
      delete body.settings._waSecretsConfigured;
    }

    const merged = Object.assign({}, current, body);
    if (!merged.settings || typeof merged.settings !== 'object' || Array.isArray(merged.settings)) {
      merged.settings = Object.assign({}, current.settings);
    } else {
      merged.settings = Object.assign({}, current.settings, merged.settings);
    }

    merged.settings.adminPasswordHash = current.settings.adminPasswordHash;
    merged.settings.adminUsername = current.settings.adminUsername;
    merged.settings.mustChangeDefaultPassword = Boolean(current.settings.mustChangeDefaultPassword);
    delete merged.settings.adminPassword;

    const secretKeys = ['waCallmebotKey', 'waMetaToken', 'waUltramsgToken', 'waWebhookUrl'];
    for (const sk of secretKeys) {
      const oldVal = (current.settings && current.settings[sk]) || '';
      const rawNew = body.settings && body.settings[sk] !== undefined ? String(body.settings[sk]).trim() : '';
      merged.settings[sk] = rawNew === '********' ? oldVal : rawNew;
    }

    if (body.seo && typeof body.seo === 'object' && !Array.isArray(body.seo)) {
      merged.seo = Object.assign({}, current.seo || getDefaultSeoConfig(), body.seo);
      if (merged.seo.seoTitle) {
        merged.settings.seoTitle = merged.seo.seoTitle;
      }
      if (merged.seo.seoDescription) {
        merged.settings.seoDescription = merged.seo.seoDescription;
      }
    }

    if (body.analytics && typeof body.analytics === 'object' && !Array.isArray(body.analytics)) {
      merged.analytics = Object.assign({}, current.analytics || getDefaultAnalyticsConfig(), body.analytics);
    }

    const saved = await writeSiteData(merged);
    if (!saved) {
      return sendJson(res, 500, { error: 'Could not save site data.' });
    }

    const masked = maskSecrets(merged);
    masked._storageMode = getStorageMode();
    return sendJson(res, 200, {
      success: true,
      token,
      storageMode: getStorageMode(),
      data: masked
    });
  }

  return sendJson(res, 405, { error: 'Method not allowed' });
};
