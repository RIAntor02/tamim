const {
  readSiteData,
  writeSiteData,
  checkRateLimit,
  recordRateLimitAttempt,
  sendSilentWhatsApp,
  sendJson,
  parseJsonBody
} = require('./_lib/store');

function cleanText(val, maxLen = 300) {
  return String(val || '').replace(/<[^>]*>/g, '').trim().slice(0, maxLen);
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

  const body = await parseJsonBody(req);
  const name = cleanText(body.name, 120);
  const phone = cleanText(body.phone, 40);

  if (!name || !phone) {
    return sendJson(res, 400, { error: 'Name and phone number are required.' });
  }

  const current = await readSiteData(req);
  if (!Array.isArray(current.inquiries)) current.inquiries = [];

  const newInquiry = {
    id: 'inq-' + Date.now(),
    type: cleanText(body.type, 40) || 'contact',
    name,
    phone,
    email: cleanText(body.email, 160),
    service: cleanText(body.service, 160) || 'General Legal Inquiry',
    preferredDate: cleanText(body.preferredDate, 40),
    subject: cleanText(body.subject, 200),
    message: cleanText(body.message, 3000),
    status: 'unread',
    createdAt: new Date().toISOString()
  };

  const settings = current.settings || {};
  const waResult = await sendSilentWhatsApp(settings, newInquiry);
  newInquiry.whatsappStatus = waResult.status;
  newInquiry.whatsappDetail = waResult.detail;

  current.inquiries.unshift(newInquiry);
  await writeSiteData(current, req);

  return sendJson(res, 200, {
    success: true,
    whatsappSent: waResult.status === 'sent',
    inquiryId: newInquiry.id
  });
};
