const {
  readSiteData,
  writeSiteData,
  hashPasswordScrypt,
  safeEqualStrings,
  createAdminSession,
  verifyAdminToken,
  getAdminTokenFromRequest,
  checkRateLimit,
  recordRateLimitAttempt,
  clearRateLimit,
  verifyAdminPasswordAgainstStore,
  sendJson,
  parseJsonBody,
  getKvConfig,
  getGitHubConfig
} = require('./_lib/store');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  const body = await parseJsonBody(req);
  const action = String(body.action || 'login').trim();
  const data = await readSiteData(req);

  if (action === 'logout') {
    const token = getAdminTokenFromRequest(req, body);
    if (token && verifyAdminToken(token, data)) {
      data.settings.sessionVersion = (Number(data.settings.sessionVersion) || 1) + 1;
      await writeSiteData(data, req);
    }
    return sendJson(res, 200, { success: true });
  }

  if (action === 'check') {
    const token = getAdminTokenFromRequest(req, body);
    if (!verifyAdminToken(token, data)) {
      return sendJson(res, 401, { authenticated: false });
    }
    const gh = getGitHubConfig(req);
    return sendJson(res, 200, {
      authenticated: true,
      username: data.settings.adminUsername || 'smtamim',
      mustChangeDefaultPassword: Boolean(data.settings.mustChangeDefaultPassword),
      persistentKv: Boolean(getKvConfig()),
      githubSync: Boolean(gh && gh.token && gh.repo),
      githubSource: gh ? gh.source : '',
      githubRepo: gh ? gh.repo : ''
    });
  }

  if (action === 'change_credentials') {
    const token = getAdminTokenFromRequest(req, body);
    if (!verifyAdminToken(token, data)) {
      return sendJson(res, 401, { error: 'Unauthorized — session expired, please login again' });
    }

    const rl = checkRateLimit(req, 'admin_cred_change', 'admin', 5, 900);
    if (!rl.allowed) {
      const mins = Math.max(1, Math.ceil(rl.retryAfter / 60));
      return sendJson(res, 429, { error: `অনেকবার ভুল পাসওয়ার্ড দেওয়া হয়েছে। ${mins} মিনিট পর আবার চেষ্টা করুন।` });
    }

    const currentPassword = String(body.currentPassword || '');
    const newUsername = String(body.newUsername || '').trim();
    const newPassword = String(body.newPassword || '');

    if (!currentPassword || !verifyAdminPasswordAgainstStore(currentPassword, data)) {
      const rem = recordRateLimitAttempt(req, 'admin_cred_change', 'admin', 5, 900);
      return sendJson(res, 400, { error: `বর্তমান পাসওয়ার্ড সঠিক নয়। (বাকি চেষ্টা: ${rem} বার)` });
    }

    if (newUsername.length < 4 || newUsername.length > 40 || !/^[a-zA-Z0-9_.-]+$/.test(newUsername)) {
      return sendJson(res, 400, { error: 'নতুন ইউজারনেম ৪ থেকে ৪০ অক্ষরের হতে হবে (শুধু ইংরেজি অক্ষর, সংখ্যা, _, ., -)।' });
    }

    if (newPassword.length < 8) {
      return sendJson(res, 400, { error: 'নিরাপত্তার জন্য নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের দিন।' });
    }

    clearRateLimit(req, 'admin_cred_change', 'admin');
    clearRateLimit(req, 'admin_login', newUsername);

    data.settings.adminUsername = newUsername;
    data.settings.adminPasswordHash = hashPasswordScrypt(newPassword);
    data.settings.mustChangeDefaultPassword = (newPassword === '1234');
    data.settings.sessionVersion = (Number(data.settings.sessionVersion) || 1) + 1;
    delete data.settings.adminPassword;

    const ok = await writeSiteData(data, req);
    if (!ok) {
      return sendJson(res, 500, { error: 'সার্ভারে নতুন ইউজারনেম ও পাসওয়ার্ড সেভ করা যায়নি।' });
    }

    const newToken = createAdminSession(newUsername, data);
    const gh = getGitHubConfig(req);
    const hasPersistentStore = Boolean(getKvConfig() || (gh && gh.token && gh.repo));

    return sendJson(res, 200, {
      success: true,
      token: newToken,
      username: newUsername,
      mustChangeDefaultPassword: Boolean(data.settings.mustChangeDefaultPassword),
      message: hasPersistentStore
        ? 'অ্যাডমিন ইউজারনেম ও পাসওয়ার্ড স্থায়ীভাবে সেভ হয়েছে!'
        : 'অ্যাডমিন ইউজারনেম ও পাসওয়ার্ড আপডেট হয়েছে! (স্থায়ী রাখতে Theme & Settings-এ GitHub Sync অন করুন)'
    });
  }

  const username = String(body.username || '').trim();
  const password = String(body.password || '');

  const rl = checkRateLimit(req, 'admin_login', username, 5, 900);
  if (!rl.allowed) {
    const mins = Math.max(1, Math.ceil(rl.retryAfter / 60));
    return sendJson(res, 429, {
      authenticated: false,
      locked: true,
      retryAfter: rl.retryAfter,
      error: `নিরাপত্তাজনিত কারণে লগইন সাময়িকভাবে লক করা হয়েছে। ${mins} মিনিট পর আবার চেষ্টা করুন।`
    });
  }

  const expectedUser = String(data.settings.adminUsername || 'smtamim');
  const userMatch = username.length > 0 && safeEqualStrings(expectedUser, username);
  const passMatch = password.length > 0 && verifyAdminPasswordAgainstStore(password, data);

  if (userMatch && passMatch) {
    clearRateLimit(req, 'admin_login', username);
    const token = createAdminSession(expectedUser, data);
    return sendJson(res, 200, {
      authenticated: true,
      token,
      username: expectedUser,
      mustChangeDefaultPassword: Boolean(data.settings.mustChangeDefaultPassword)
    });
  }

  const rem = recordRateLimitAttempt(req, 'admin_login', username, 5, 900);
  const errMsg = rem > 0
    ? `ইউজারনেম বা পাসওয়ার্ড সঠিক নয়। (আর ${rem} বার ভুল করলে ১৫ মিনিটের জন্য লক হবে)`
    : 'অনেকবার ভুল চেষ্টার কারণে ১৫ মিনিটের জন্য লগইন লক করা হয়েছে।';

  return sendJson(res, 401, {
    authenticated: false,
    remainingAttempts: rem,
    error: errMsg
  });
};
