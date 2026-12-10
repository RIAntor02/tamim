const {
  readSiteData,
  writeSiteData,
  checkRateLimit,
  recordRateLimitAttempt,
  sendSilentWhatsapp,
  sendJson,
  readJsonBody
} = require('./_lib/store');

function cleanString(body, key, maxLen = 300) {
  if (!body || body[key] === undefined || body[key] === null) return '';
  const stripped = String(body[key]).replace(/<[^>]*>/g, '').trim();
  return stripped.slice(0, maxLen);
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  const rl = checkRateLimit(req, 'public_inquiry', '', 6, 600);
  if (!rl.allowed) {
    return sendJson(res, 429, { error: 'অনেকগুলো অনুরোধ পাঠানো হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।' });
  }
  recordRateLimitAttempt(req, 'public_inquiry', '', 6, 600);

  let body;
  try {
    body = await readJsonBody(req);
  } catch (_) {
    return sendJson(res, 400, { error: 'Invalid request data' });
  }
  if (!body || typeof body !== 'object') {
    return sendJson(res, 400, { error: 'Invalid request data' });
  }

  const name = cleanString(body, 'name', 120);
  const phone = cleanString(body, 'phone', 40);

  if (!name || !phone) {
    return sendJson(res, 400, { error: 'Name and phone number are required.' });
  }

  const current = await readSiteData();
  if (!Array.isArray(current.inquiries)) {
    current.inquiries = [];
  }

  const newInquiry = {
    id: 'inq-' + Date.now(),
    type: cleanString(body, 'type', 40) || 'contact',
    name,
    phone,
    email: cleanString(body, 'email', 160),
    service: cleanString(body, 'service', 160) || 'General Legal Inquiry',
    preferredDate: cleanString(body, 'preferredDate', 40),
    subject: cleanString(body, 'subject', 200),
    message: cleanString(body, 'message', 3000),
    status: 'unread',
    createdAt: new Date().toISOString()
  };

  const settings = current.settings || {};
  const waResult = await sendSilentWhatsapp(settings, newInquiry);
  newInquiry.whatsappStatus = waResult.status;
  newInquiry.whatsappDetail = waResult.detail;

  current.inquiries.unshift(newInquiry);

  const saved = await writeSiteData(current);
  if (!saved) {
    return sendJson(res, 500, { error: 'Could not save inquiry on server.' });
  }

  return sendJson(res, 200, {
    success: true,
    whatsappSent: waResult.status === 'sent',
    inquiryId: newInquiry.id
  });
};
