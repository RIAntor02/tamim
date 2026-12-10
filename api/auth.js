const crypto = require('crypto');
const {
  readSiteData,
  writeSiteData,
  hashPassword,
  verifyPassword,
  createAdminSession,
  verifyAdminToken,
  checkRateLimit,
  recordRateLimitAttempt,
  clearRateLimit,
  sendJson,
  readJsonBody,
  getAdminTokenFromRequest
} = require('./_lib/store');

function timingSafeStringEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (_) {
    return sendJson(res, 400, { error: 'Invalid request payload' });
  }
  if (!body || typeof body !== 'object') {
    body = {};
  }

  const action = String(body.action || 'login').trim();
  const ua = req.headers['user-agent'] || '';
  const data = await readSiteData();

  if (action === 'logout') {
    return sendJson(res, 200, { success: true });
  }

  if (action === 'check') {
    const token = getAdminTokenFromRequest(req, body);
    if (!verifyAdminToken(token, ua, data)) {
      return sendJson(res, 401, { authenticated: false });
    }
    return sendJson(res, 200, {
      authenticated: true,
      username: (data.settings && data.settings.adminUsername) || 'admin',
      mustChangeDefaultPassword: Boolean(data.settings && data.settings.mustChangeDefaultPassword)
    });
  }

  if (action === 'change_credentials') {
    const token = getAdminTokenFromRequest(req, body);
    if (!verifyAdminToken(token, ua, data)) {
      return sendJson(res, 401, { error: 'Unauthorized — please login again' });
    }

    const rl = checkRateLimit(req, 'admin_cred_change', 'admin', 5, 900);
    if (!rl.allowed) {
      const mins = Math.max(1, Math.ceil(rl.retryAfter / 60));
      return sendJson(res, 429, { error: `অনেকবার ভুল পাসওয়ার্ড দেওয়া হয়েছে। ${mins} মিনিট পর আবার চেষ্টা করুন।` });
    }

    const currentPassword = String(body.currentPassword || '');
    const newUsername = String(body.newUsername || '').trim();
    const newPassword = String(body.newPassword || '');

    const storedHash = (data.settings && data.settings.adminPasswordHash) || '';
    if (!currentPassword || !storedHash || !verifyPassword(currentPassword, storedHash)) {
      const rem = recordRateLimitAttempt(req, 'admin_cred_change', 'admin', 5, 900);
      return sendJson(res, 400, { error: `বর্তমান পাসওয়ার্ড সঠিক নয়। (বাকি চেষ্টা: ${rem} বার)` });
    }

    if (newUsername.length < 4 || newUsername.length > 40 || !/^[a-zA-Z0-9_.-]+$/.test(newUsername)) {
      return sendJson(res, 400, { error: 'নতুন ইউজারনেম ৪ থেকে ৪০ অক্ষরের হতে হবে (শুধু ইংরেজি অক্ষর, সংখ্যা, _, ., -)।' });
    }

    if (newPassword.length < 8) {
      return sendJson(res, 400, { error: 'নিরাপত্তার জন্য নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের দিন।' });
    }

    if (process.env.ADMIN_USERNAME || process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD_HASH) {
      return sendJson(res, 400, {
        error: 'Vercel Environment Variables (ADMIN_USERNAME / ADMIN_PASSWORD) সেট করা আছে — পরিবর্তন করতে Vercel Dashboard -> Environment Variables আপডেট করুন।'
      });
    }

    clearRateLimit(req, 'admin_cred_change', 'admin');
    clearRateLimit(req, 'admin_login', newUsername);

    data.settings.adminUsername = newUsername;
    data.settings.adminPasswordHash = hashPassword(newPassword);
    data.settings.mustChangeDefaultPassword = newPassword === '1234';
    delete data.settings.adminPassword;

    const saved = await writeSiteData(data);
    if (!saved) {
      return sendJson(res, 500, { error: 'সার্ভারে নতুন ইউজারনেম ও পাসওয়ার্ড সেভ করা যায়নি।' });
    }

    const newToken = createAdminSession(newUsername, ua, data);
    return sendJson(res, 200, {
      success: true,
      token: newToken,
      username: newUsername,
      mustChangeDefaultPassword: Boolean(data.settings.mustChangeDefaultPassword),
      message: 'অ্যাডমিন ইউজারনেম ও পাসওয়ার্ড সফলভাবে আপডেট হয়েছে!'
    });
  }

  // Login with Brute-Force Protection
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

  const expectedUser = (data.settings && data.settings.adminUsername) || 'admin';
  const storedHash = (data.settings && data.settings.adminPasswordHash) || '';

  const userMatch = username !== '' && timingSafeStringEqual(expectedUser, username);
  const passMatch = password !== '' && storedHash !== '' && verifyPassword(password, storedHash);

  if (userMatch && passMatch) {
    clearRateLimit(req, 'admin_login', username);
    const token = createAdminSession(expectedUser, ua, data);
    return sendJson(res, 200, {
      authenticated: true,
      token,
      username: expectedUser,
      mustChangeDefaultPassword: Boolean(data.settings && data.settings.mustChangeDefaultPassword)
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
