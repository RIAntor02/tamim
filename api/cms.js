const {
  getDefaultSeoConfig,
  getDefaultAnalyticsConfig,
  readSiteData,
  writeSiteData,
  sanitizePublicData,
  maskSecrets,
  verifyAdminToken,
  getAdminTokenFromRequest,
  sendJson,
  parseJsonBody
} = require('./_lib/store');

module.exports = async function handler(req, res) {
  const method = req.method;

  if (method === 'GET') {
    const data = await readSiteData();
    const token = getAdminTokenFromRequest(req);
    if (token && verifyAdminToken(token, data)) {
      return sendJson(res, 200, maskSecrets(data));
    }
    return sendJson(res, 200, sanitizePublicData(data));
  }

  if (method === 'POST') {
    const body = await parseJsonBody(req);
    if (!body || typeof body !== 'object') {
      return sendJson(res, 400, { error: 'Invalid JSON payload' });
    }

    const current = await readSiteData();
    const token = getAdminTokenFromRequest(req, body);

    if (!verifyAdminToken(token, current)) {
      return sendJson(res, 401, { error: 'Unauthorized — session expired, please login again' });
    }

    delete body._authToken;
    if (body.settings && body.settings._waSecretsConfigured) {
      delete body.settings._waSecretsConfigured;
    }

    const merged = Object.assign({}, current, body);
    merged.settings = Object.assign({}, current.settings || {}, body.settings || {});

    // Always preserve server-side password hash, username, and session version
    merged.settings.adminPasswordHash = current.settings.adminPasswordHash;
    merged.settings.adminUsername = current.settings.adminUsername;
    merged.settings.mustChangeDefaultPassword = Boolean(current.settings.mustChangeDefaultPassword);
    merged.settings.sessionVersion = current.settings.sessionVersion || 1;
    delete merged.settings.adminPassword;

    // Preserve masked WhatsApp API secrets if unchanged
    const secretKeys = ['waCallmebotKey', 'waMetaToken', 'waUltramsgToken', 'waWebhookUrl'];
    for (const sk of secretKeys) {
      const oldVal = (current.settings && current.settings[sk]) || '';
      const newVal = (body.settings && body.settings[sk] !== undefined) ? String(body.settings[sk]).trim() : '';
      merged.settings[sk] = newVal === '********' ? oldVal : newVal;
    }

    if (body.seo && typeof body.seo === 'object') {
      merged.seo = Object.assign({}, current.seo || getDefaultSeoConfig(), body.seo);
      if (merged.seo.seoTitle) merged.settings.seoTitle = merged.seo.seoTitle;
      if (merged.seo.seoDescription) merged.settings.seoDescription = merged.seo.seoDescription;
    }

    if (body.analytics && typeof body.analytics === 'object') {
      merged.analytics = Object.assign({}, current.analytics || getDefaultAnalyticsConfig(), body.analytics);
    }

    const saved = await writeSiteData(merged);
    if (!saved) {
      return sendJson(res, 500, { error: 'Could not persist site data on server.' });
    }

    return sendJson(res, 200, {
      success: true,
      token,
      data: maskSecrets(merged)
    });
  }

  return sendJson(res, 405, { error: 'Method not allowed' });
};
