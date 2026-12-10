const {
  readSiteData,
  writeSiteData,
  listBackups,
  saveDataBackupSnapshot,
  restoreDataBackupSnapshot,
  maskSecrets,
  ensureSecurityAndDefaults,
  verifyAdminToken,
  sendJson,
  readJsonBody,
  getAdminTokenFromRequest
} = require('./_lib/store');

module.exports = async function handler(req, res) {
  const current = await readSiteData();
  const ua = req.headers['user-agent'] || '';

  if (req.method === 'GET') {
    const token = getAdminTokenFromRequest(req);
    if (!verifyAdminToken(token, ua, current)) {
      return sendJson(res, 401, { error: 'Unauthorized' });
    }
    const backups = await listBackups();
    return sendJson(res, 200, {
      success: true,
      platform: 'vercel',
      zipEnabled: false,
      uploadMaxFilesize: '4.5MB (Vercel)',
      backups
    });
  }

  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  if (contentType.includes('application/json')) {
    const body = await readJsonBody(req).catch(() => null);
    const token = getAdminTokenFromRequest(req, body);
    if (!verifyAdminToken(token, ua, current)) {
      return sendJson(res, 401, { error: 'Unauthorized — please login again' });
    }

    if (body && body.action === 'restore') {
      const fname = String(body.backupFile || '').trim();
      const payload = await restoreDataBackupSnapshot(fname);
      if (!payload) {
        return sendJson(res, 404, { error: 'Backup snapshot not found' });
      }
      await saveDataBackupSnapshot(current);
      const { data: normalized } = ensureSecurityAndDefaults(payload);
      await writeSiteData(normalized);
      return sendJson(res, 200, {
        success: true,
        message: 'Data backup restored successfully!',
        data: maskSecrets(normalized),
        backups: await listBackups()
      });
    }

    if (body && body.action === 'snapshot') {
      const fname = await saveDataBackupSnapshot(current);
      return sendJson(res, 200, {
        success: true,
        backupFile: fname,
        backups: await listBackups()
      });
    }

    return sendJson(res, 400, { error: 'Unknown action' });
  }

  return sendJson(res, 400, {
    error: 'Vercel uses immutable Git deployments — push updates to GitHub to redeploy automatically. Use Export/Import JSON in Theme & Settings for data backups.'
  });
};
