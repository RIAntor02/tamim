const {
  readSiteData,
  verifyAdminToken,
  sendSilentWhatsapp,
  sendJson,
  readJsonBody,
  getAdminTokenFromRequest
} = require('./_lib/store');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  let body = {};
  try {
    body = (await readJsonBody(req)) || {};
  } catch (_) {}

  const current = await readSiteData();
  const token = getAdminTokenFromRequest(req, body);
  const ua = req.headers['user-agent'] || '';

  if (!verifyAdminToken(token, ua, current)) {
    return sendJson(res, 401, { error: 'Unauthorized' });
  }

  const testInquiry = {
    type: 'consultation',
    name: 'Test Client (Admin Check)',
    phone: '01700000000',
    service: 'Tax Law & Advisory',
    subject: 'Auto-WhatsApp Connection Test',
    message: 'অভিনন্দন! আপনার ওয়েবসাইটের অটোমেটিক ডাইরেক্ট WhatsApp সিস্টেম সফলভাবে কাজ করছে।'
  };

  const result = await sendSilentWhatsapp(current.settings || {}, testInquiry);
  return sendJson(res, 200, {
    success: result.status === 'sent',
    status: result.status,
    detail: result.detail
  });
};
