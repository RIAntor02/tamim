const {
  readSiteData,
  verifyAdminToken,
  getAdminTokenFromRequest,
  sendSilentWhatsApp,
  sendJson,
  parseJsonBody
} = require('./_lib/store');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }
  const body = await parseJsonBody(req);
  const current = await readSiteData(req);
  const token = getAdminTokenFromRequest(req, body);

  if (!verifyAdminToken(token, current)) {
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

  const result = await sendSilentWhatsApp(current.settings || {}, testInquiry);
  return sendJson(res, 200, {
    success: result.status === 'sent',
    status: result.status,
    detail: result.detail
  });
};
