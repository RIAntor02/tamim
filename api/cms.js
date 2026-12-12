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
  parseJsonBody,
  getKvConfig,
  getGitHubConfig,
  putGitHubFile
} = require('./_lib/store');

module.exports = async function handler(req, res) {
  const method = req.method;

  if (method === 'GET') {
    const data = await readSiteData(req);
    const token = getAdminTokenFromRequest(req);
    const gh = getGitHubConfig(req);
    const persistenceStatus = {
      kvConfigured: Boolean(getKvConfig()),
      githubConfigured: Boolean(gh && gh.token && gh.repo),
      githubSource: gh ? gh.source : '',
      githubRepo: gh ? gh.repo : '',
      githubBranch: gh ? gh.branch : 'main'
    };

    if (token && verifyAdminToken(token, data)) {
      const masked = maskSecrets(data);
      masked._persistence = persistenceStatus;
      return sendJson(res, 200, masked);
    }
    return sendJson(res, 200, sanitizePublicData(data));
  }

  if (method === 'POST') {
    const body = await parseJsonBody(req);
    if (!body || typeof body !== 'object') {
      return sendJson(res, 400, { error: 'Invalid JSON payload' });
    }

    const current = await readSiteData(req);
    const token = getAdminTokenFromRequest(req, body);

    if (!verifyAdminToken(token, current)) {
      return sendJson(res, 401, { error: 'Unauthorized — session expired, please login again' });
    }

    if (body._action === 'test_github') {
      const gh = getGitHubConfig(req);
      if (!gh || !gh.token || !gh.repo) {
        return sendJson(res, 400, {
          ok: false,
          error: 'GitHub Repository (owner/repo) এবং Personal Access Token দিন।'
        });
      }
      const syncRes = await putGitHubFile(
        'api/_data/site-data.json',
        JSON.stringify(current, null, 2) + '\n',
        'chore(cms): connect & sync site-data.json with GitHub',
        req
      );
      if (!syncRes.ok) {
        return sendJson(res, 400, {
          ok: false,
          error: syncRes.error || 'GitHub sync failed'
        });
      }
      return sendJson(res, 200, {
        ok: true,
        repo: gh.repo,
        branch: gh.branch,
        message: `সফল! ${gh.repo} (${gh.branch}) রিপোজিটরির সাথে স্থায়ীভাবে সিঙ্ক হয়েছে।`
      });
    }

    delete body._authToken;
    delete body._persistence;
    if (body.settings && body.settings._waSecretsConfigured) {
      delete body.settings._waSecretsConfigured;
    }

    const merged = Object.assign({}, current, body);
    merged.settings = Object.assign({}, current.settings || {}, body.settings || {});

    merged.settings.adminPasswordHash = current.settings.adminPasswordHash;
    merged.settings.adminUsername = current.settings.adminUsername;
    merged.settings.mustChangeDefaultPassword = Boolean(current.settings.mustChangeDefaultPassword);
    merged.settings.sessionVersion = current.settings.sessionVersion || 1;
    delete merged.settings.adminPassword;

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

    const saved = await writeSiteData(merged, req);
    if (!saved) {
      return sendJson(res, 500, { error: 'Could not persist site data on server.' });
    }

    const gh = getGitHubConfig(req);
    const maskedOut = maskSecrets(merged);
    maskedOut._persistence = {
      kvConfigured: Boolean(getKvConfig()),
      githubConfigured: Boolean(gh && gh.token && gh.repo),
      githubSource: gh ? gh.source : '',
      githubRepo: gh ? gh.repo : '',
      githubBranch: gh ? gh.branch : 'main'
    };

    return sendJson(res, 200, {
      success: true,
      token,
      data: maskedOut
    });
  }

  return sendJson(res, 405, { error: 'Method not allowed' });
};
