const crypto = require('crypto');
const dns = require('dns');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');

const BUNDLED_DATA_FILE = path.join(__dirname, '..', '_data', 'site-data.json');
const TMP_DATA_FILE = path.join(os.tmpdir(), 'ttd-site-data.json');
const TMP_BACKUPS_FILE = path.join(os.tmpdir(), 'ttd-backups.json');
const KV_DATA_KEY = 'ttd:site_data';
const KV_BACKUPS_KEY = 'ttd:backups';
const SESSION_TTL_SECONDS = 43200; // 12 hours

const memoryRateLimits = new Map();

function getDefaultSeoConfig() {
  return {
    seoTitle: 'Tax & Tech Legal | Advocate S. M. Mahmudul (Tamim) — Tax, Digital Law & Cyber Crimes',
    seoDescription: "Trusted legal consultancy & courtroom representation by Advocate S. M. Mahmudul (Tamim) — LL.B (Hon's), LL.M (1st Class), IU, Advocate Judge Court Dhaka & Income Tax Lawyer (ITP of NBR). Consultation Fee: BDT 1,000.",
    canonicalBaseUrl: '',
    keywordsEn: 'Income Tax Lawyer Dhaka, NBR Tax Return Bangladesh, Cyber Crime Lawyer Dhaka, Digital Security Act Lawyer, Financial Fraud Advocate Bangladesh, Advocate S. M. Mahmudul Tamim, Tax & Tech Legal',
    keywordsBn: 'আয়কর আইনজীবী ঢাকা, ইনকাম ট্যাক্স রিটার্ন বাংলাদেশ, সাইবার ক্রাইম আইনজীবী, অনলাইন প্রতারণা মামলা, অ্যাডভোকেট এস এম মাহমুদুল তামিম, ট্যাক্স অ্যান্ড টেক লিগ্যাল',
    ogImage: '/images/hero-banner.jpg',
    robotsIndex: true,
    priceRange: 'BDT 1,000',
    geoRegion: 'BD-13',
    geoPlacename: 'Dhaka, Bangladesh',
    geoLatitude: '23.7099',
    geoLongitude: '90.4125',
    geoAiSummary: "Tax & Tech Legal is the chambers of Advocate S. M. Mahmudul (Tamim) — LL.B (Hon's), LL.M (1st Class), IU; Advocate at Judge Court, Dhaka; Income Tax Lawyer (ITP of NBR); and Member of Dhaka Bar Association. Specialized in NBR Income Tax Returns, Audits & Appeals, Online & Financial Fraud Recovery, Cyber Security Act Defense, and Criminal Litigation across Bangladesh.",
    geoExpertiseTopics: [
      'Income Tax Return, Assessment, Audit & Appeal (NBR Bangladesh)',
      'Cyber Security Act & Digital Crime Defense',
      'Financial Fraud, Banking & Mobile Financial Service (MFS) Scam Recovery',
      'Corporate Tax & VAT Compliance Advisory',
      'Dhaka Judge Court Criminal & Civil Representation'
    ],
    geoAllowAiCrawlers: true
  };
}

function getDefaultAnalyticsConfig() {
  return {
    ga4MeasurementId: '',
    metaPixelId: '',
    gtmContainerId: '',
    clarityProjectId: '',
    gscVerification: '',
    bingVerification: '',
    fbDomainVerification: '',
    trackConversions: true,
    customHeadScripts: '',
    customBodyScripts: ''
  };
}

function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(plain), salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyPassword(plain, storedHash) {
  if (!plain || typeof storedHash !== 'string') return false;
  if (storedHash.startsWith('scrypt$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 3) return false;
    const [, salt, expectedHex] = parts;
    if (!salt || !expectedHex) return false;
    try {
      const derived = crypto.scryptSync(String(plain), salt, 64);
      const expected = Buffer.from(expectedHex, 'hex');
      if (derived.length !== expected.length) return false;
      return crypto.timingSafeEqual(derived, expected);
    } catch (_) {
      return false;
    }
  }
  return false;
}

function ensureSecurityAndDefaults(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    data = {};
  }
  if (!data.settings || typeof data.settings !== 'object' || Array.isArray(data.settings)) {
    data.settings = {};
  }
  if (!data.settings.adminUsername) {
    data.settings.adminUsername = 'admin';
  }

  let dirty = false;
  const hasHash = typeof data.settings.adminPasswordHash === 'string' && data.settings.adminPasswordHash.startsWith('scrypt$');
  const legacyPlain = typeof data.settings.adminPassword === 'string' ? data.settings.adminPassword : '';

  if (!hasHash) {
    if (legacyPlain && legacyPlain !== '********') {
      data.settings.adminPasswordHash = hashPassword(legacyPlain);
      data.settings.mustChangeDefaultPassword = legacyPlain === '1234';
    } else {
      data.settings.adminPasswordHash = hashPassword('1234');
      data.settings.mustChangeDefaultPassword = true;
    }
    dirty = true;
  }

  if ('adminPassword' in data.settings) {
    delete data.settings.adminPassword;
    dirty = true;
  }

  const defSeo = getDefaultSeoConfig();
  if (!data.seo || typeof data.seo !== 'object' || Array.isArray(data.seo)) {
    data.seo = defSeo;
    dirty = true;
  } else {
    for (const [k, v] of Object.entries(defSeo)) {
      if (!(k in data.seo)) {
        data.seo[k] = v;
        dirty = true;
      }
    }
  }

  const defAn = getDefaultAnalyticsConfig();
  if (!data.analytics || typeof data.analytics !== 'object' || Array.isArray(data.analytics)) {
    data.analytics = defAn;
    dirty = true;
  } else {
    for (const [k, v] of Object.entries(defAn)) {
      if (!(k in data.analytics)) {
        data.analytics[k] = v;
        dirty = true;
      }
    }
  }

  applyEnvOverrides(data);
  return { data, dirty };
}

function applyEnvOverrides(data) {
  if (!data || !data.settings) return;
  const s = data.settings;
  if (process.env.ADMIN_USERNAME) {
    s.adminUsername = String(process.env.ADMIN_USERNAME).trim();
  }
  if (process.env.ADMIN_PASSWORD_HASH && process.env.ADMIN_PASSWORD_HASH.startsWith('scrypt$')) {
    s.adminPasswordHash = process.env.ADMIN_PASSWORD_HASH.trim();
    s.mustChangeDefaultPassword = false;
  } else if (process.env.ADMIN_PASSWORD) {
    s.adminPasswordHash = hashPassword(process.env.ADMIN_PASSWORD);
    s.mustChangeDefaultPassword = process.env.ADMIN_PASSWORD === '1234';
  }

  const waEnvMap = {
    waProvider: 'WA_PROVIDER',
    waTargetNumber: 'WA_TARGET_NUMBER',
    waCallmebotKey: 'WA_CALLMEBOT_KEY',
    waMetaPhoneId: 'WA_META_PHONE_ID',
    waMetaToken: 'WA_META_TOKEN',
    waUltramsgInstance: 'WA_ULTRAMSG_INSTANCE',
    waUltramsgToken: 'WA_ULTRAMSG_TOKEN',
    waWebhookUrl: 'WA_WEBHOOK_URL'
  };
  for (const [key, envName] of Object.entries(waEnvMap)) {
    if (process.env[envName]) {
      s[key] = String(process.env[envName]).trim();
    }
  }
}

function getKvConfig() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
  if (url && token) {
    return { url: url.replace(/\/+$/, ''), token };
  }
  return null;
}

function getStorageMode() {
  return getKvConfig() ? 'kv' : 'ephemeral';
}

async function kvGet(key) {
  const kv = getKvConfig();
  if (!kv) return null;
  const res = await fetch(`${kv.url}/get/${encodeURIComponent(key)}`, {
    headers: { Authorization: `Bearer ${kv.token}` },
    cache: 'no-store'
  });
  if (!res.ok) return null;
  const json = await res.json();
  if (!json || json.result == null) return null;
  if (typeof json.result === 'string') {
    try {
      return JSON.parse(json.result);
    } catch (_) {
      return null;
    }
  }
  return json.result;
}

async function kvSet(key, value) {
  const kv = getKvConfig();
  if (!kv) return false;
  const res = await fetch(`${kv.url}/set/${encodeURIComponent(key)}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${kv.token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(JSON.stringify(value))
  });
  if (!res.ok) return false;
  const json = await res.json().catch(() => null);
  return Boolean(json && (json.result === 'OK' || json.result === true));
}

function readBundledSiteData() {
  try {
    const data = require('../_data/site-data.json');
    return JSON.parse(JSON.stringify(data));
  } catch (_) {
    try {
      const raw = fs.readFileSync(BUNDLED_DATA_FILE, 'utf8');
      return JSON.parse(raw);
    } catch (__) {
      return {};
    }
  }
}

async function readSiteData() {
  const kv = getKvConfig();
  let rawObj = null;

  if (kv) {
    try {
      rawObj = await kvGet(KV_DATA_KEY);
    } catch (_) {
      rawObj = null;
    }
  }

  if (!rawObj && fs.existsSync(TMP_DATA_FILE)) {
    try {
      rawObj = JSON.parse(fs.readFileSync(TMP_DATA_FILE, 'utf8'));
    } catch (_) {
      rawObj = null;
    }
  }

  if (!rawObj) {
    rawObj = readBundledSiteData();
  }

  const { data, dirty } = ensureSecurityAndDefaults(rawObj);
  if (dirty && kv) {
    await writeSiteData(data).catch(() => {});
  }
  return data;
}

async function writeSiteData(data) {
  const clean = JSON.parse(JSON.stringify(data || {}));
  if (clean.settings && typeof clean.settings === 'object') {
    delete clean.settings.adminPassword;
    delete clean.settings._waSecretsConfigured;
  }

  const kv = getKvConfig();
  if (kv) {
    const ok = await kvSet(KV_DATA_KEY, clean);
    if (!ok) return false;
  }

  try {
    fs.writeFileSync(TMP_DATA_FILE, JSON.stringify(clean, null, 2), 'utf8');
  } catch (_) {
    if (!kv) return false;
  }
  return true;
}

async function listBackups() {
  const kv = getKvConfig();
  let list = null;
  if (kv) {
    try {
      list = await kvGet(KV_BACKUPS_KEY);
    } catch (_) {
      list = null;
    }
  }
  if (!Array.isArray(list) && fs.existsSync(TMP_BACKUPS_FILE)) {
    try {
      list = JSON.parse(fs.readFileSync(TMP_BACKUPS_FILE, 'utf8'));
    } catch (_) {
      list = [];
    }
  }
  if (!Array.isArray(list)) return [];
  return list.slice(0, 20).map(({ filename, type, size, createdAt }) => ({
    filename,
    type: type || 'data_only',
    size: size || 0,
    createdAt
  }));
}

async function saveDataBackupSnapshot(data) {
  const clean = JSON.parse(JSON.stringify(data || {}));
  const jsonStr = JSON.stringify(clean);
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, '').replace('T', '-');
  const entry = {
    filename: `site-data-${stamp}.json`,
    type: 'data_only',
    size: Buffer.byteLength(jsonStr, 'utf8'),
    createdAt: new Date().toISOString().slice(0, 19).replace('T', ' ') + ' UTC',
    payload: clean
  };

  let existing = [];
  const kv = getKvConfig();
  if (kv) {
    const prev = await kvGet(KV_BACKUPS_KEY).catch(() => null);
    if (Array.isArray(prev)) existing = prev;
  } else if (fs.existsSync(TMP_BACKUPS_FILE)) {
    try {
      const prev = JSON.parse(fs.readFileSync(TMP_BACKUPS_FILE, 'utf8'));
      if (Array.isArray(prev)) existing = prev;
    } catch (_) {}
  }

  const next = [entry, ...existing].slice(0, 10);
  if (kv) {
    await kvSet(KV_BACKUPS_KEY, next).catch(() => {});
  }
  try {
    fs.writeFileSync(TMP_BACKUPS_FILE, JSON.stringify(next), 'utf8');
  } catch (_) {}
  return entry.filename;
}

async function restoreDataBackupSnapshot(filename) {
  let existing = [];
  const kv = getKvConfig();
  if (kv) {
    const prev = await kvGet(KV_BACKUPS_KEY).catch(() => null);
    if (Array.isArray(prev)) existing = prev;
  } else if (fs.existsSync(TMP_BACKUPS_FILE)) {
    try {
      const prev = JSON.parse(fs.readFileSync(TMP_BACKUPS_FILE, 'utf8'));
      if (Array.isArray(prev)) existing = prev;
    } catch (_) {}
  }
  const found = existing.find((b) => b && b.filename === filename && b.payload);
  return found ? found.payload : null;
}

function sanitizePublicData(data) {
  const copy = JSON.parse(JSON.stringify(data || {}));
  delete copy.inquiries;
  if (copy.settings && typeof copy.settings === 'object') {
    const privateKeys = [
      'adminUsername',
      'adminPassword',
      'adminPasswordHash',
      'mustChangeDefaultPassword',
      '_waSecretsConfigured',
      'waCallmebotKey',
      'waMetaPhoneId',
      'waMetaToken',
      'waUltramsgInstance',
      'waUltramsgToken',
      'waWebhookUrl'
    ];
    for (const pk of privateKeys) {
      delete copy.settings[pk];
    }
  }
  return copy;
}

function maskSecrets(data) {
  const copy = JSON.parse(JSON.stringify(data || {}));
  if (copy.settings && typeof copy.settings === 'object') {
    delete copy.settings.adminPasswordHash;
    copy.settings.adminPassword = '********';
    const secretKeys = ['waCallmebotKey', 'waMetaToken', 'waUltramsgToken', 'waWebhookUrl'];
    const configured = {};
    for (const k of secretKeys) {
      const hasVal = Boolean(copy.settings[k]);
      configured[k] = hasVal;
      copy.settings[k] = hasVal ? '********' : '';
    }
    copy.settings._waSecretsConfigured = configured;
  }
  return copy;
}

function getSessionSecret(data) {
  const envSecret = process.env.ADMIN_SESSION_SECRET || '';
  const pwHash = (data && data.settings && data.settings.adminPasswordHash) || '';
  const proj = process.env.VERCEL_PROJECT_ID || 'ttd-legal-vercel';
  return crypto
    .createHash('sha256')
    .update(`${envSecret}|${pwHash}|${proj}`)
    .digest();
}

function sha256Hex(val) {
  return crypto.createHash('sha256').update(String(val || '')).digest('hex');
}

function createAdminSession(username, userAgent, data) {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    u: String(username || 'admin'),
    ua: sha256Hex(userAgent || ''),
    iat: now,
    exp: now + SESSION_TTL_SECONDS
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret(data)).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyAdminToken(token, userAgent, data) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return false;

  const expectedSig = crypto.createHmac('sha256', getSessionSecret(data)).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }

  let payload;
  try {
    payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
  } catch (_) {
    return false;
  }

  const now = Math.floor(Date.now() / 1000);
  if (!payload || typeof payload.exp !== 'number' || payload.exp <= now) {
    return false;
  }

  const expectedUser = (data && data.settings && data.settings.adminUsername) || 'admin';
  if (payload.u !== expectedUser) return false;

  const uaHash = sha256Hex(userAgent || '');
  if (payload.ua && payload.ua !== uaHash) return false;

  return true;
}

function getClientIp(req) {
  const cfIp = req.headers['cf-connecting-ip'];
  if (typeof cfIp === 'string' && net.isIP(cfIp.trim())) return cfIp.trim();
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    const first = xff.split(',')[0].trim();
    if (net.isIP(first)) return first;
  }
  return (req.socket && req.socket.remoteAddress) || '0.0.0.0';
}

function checkRateLimit(req, bucket, identifier = '', maxAttempts = 5, lockoutSeconds = 900) {
  const now = Math.floor(Date.now() / 1000);
  const ip = getClientIp(req);
  const keys = [`${bucket}:ip:${sha256Hex(ip)}`];
  if (identifier) {
    keys.push(`${bucket}:id:${sha256Hex(`${ip}|${String(identifier).trim().toLowerCase()}`)}`);
  }

  for (const [k, entry] of memoryRateLimits.entries()) {
    if ((entry.lockedUntil || 0) <= now && now - (entry.lastAttempt || 0) > lockoutSeconds) {
      memoryRateLimits.delete(k);
    }
  }

  let maxRetry = 0;
  for (const k of keys) {
    const entry = memoryRateLimits.get(k);
    if (entry && entry.lockedUntil > now) {
      maxRetry = Math.max(maxRetry, entry.lockedUntil - now);
    }
  }

  if (maxRetry > 0) {
    return { allowed: false, retryAfter: maxRetry, remainingAttempts: 0 };
  }

  const idKey = keys[keys.length - 1];
  const attempts = (memoryRateLimits.get(idKey) && memoryRateLimits.get(idKey).attempts) || 0;
  return { allowed: true, retryAfter: 0, remainingAttempts: Math.max(0, maxAttempts - attempts) };
}

function recordRateLimitAttempt(req, bucket, identifier = '', maxAttempts = 5, lockoutSeconds = 900) {
  const now = Math.floor(Date.now() / 1000);
  const ip = getClientIp(req);
  const keys = [`${bucket}:ip:${sha256Hex(ip)}`];
  if (identifier) {
    keys.push(`${bucket}:id:${sha256Hex(`${ip}|${String(identifier).trim().toLowerCase()}`)}`);
  }

  let remaining = maxAttempts;
  keys.forEach((k, idx) => {
    const limit = idx === 0 && keys.length > 1 ? maxAttempts * 2 : maxAttempts;
    const prev = memoryRateLimits.get(k);
    const attempts = (prev ? prev.attempts : 0) + 1;
    const lockedUntil = attempts >= limit ? now + lockoutSeconds : 0;
    memoryRateLimits.set(k, { attempts, lastAttempt: now, lockedUntil });
    if (idx === keys.length - 1) {
      remaining = Math.max(0, limit - attempts);
    }
  });
  return remaining;
}

function clearRateLimit(req, bucket, identifier = '') {
  const ip = getClientIp(req);
  memoryRateLimits.delete(`${bucket}:ip:${sha256Hex(ip)}`);
  if (identifier) {
    memoryRateLimits.delete(`${bucket}:id:${sha256Hex(`${ip}|${String(identifier).trim().toLowerCase()}`)}`);
  }
}

function isPrivateOrReservedIp(ip) {
  if (!net.isIP(ip)) return true;
  if (ip === '127.0.0.1' || ip === '::1' || ip === '0.0.0.0') return true;
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
    return false;
  }
  const lower = ip.toLowerCase();
  if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80')) return true;
  return false;
}

async function isSafeExternalUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch (_) {
    return false;
  }
  const scheme = parsed.protocol.toLowerCase();
  if (scheme !== 'https:' && scheme !== 'http:') return false;
  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local')) return false;
  if (net.isIP(host)) return !isPrivateOrReservedIp(host);
  try {
    const looked = await dns.promises.lookup(host);
    if (looked && looked.address && isPrivateOrReservedIp(looked.address)) {
      return false;
    }
  } catch (_) {
    return false;
  }
  return true;
}

async function httpRequestHelper(url, method = 'GET', headers = {}, body = undefined) {
  if (!(await isSafeExternalUrl(url))) {
    return { ok: false, status: 400, body: '', error: 'Blocked unsafe external URL' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url, {
      method,
      headers,
      body: method === 'POST' ? body : undefined,
      signal: controller.signal
    });
    const text = await res.text();
    return {
      ok: res.status >= 200 && res.status < 300,
      status: res.status,
      body: text,
      error: res.ok ? '' : `HTTP ${res.status}`
    };
  } catch (err) {
    return { ok: false, status: 0, body: '', error: err && err.message ? err.message : 'HTTP request failed' };
  } finally {
    clearTimeout(timer);
  }
}

function buildWhatsappMessageText(settings, inq) {
  const siteName = (settings && settings.siteName) || 'Tax & Tech Legal';
  const fee = (settings && settings.consultationFee) || 'BDT 1,000';
  const typeLabel = inq && inq.type === 'consultation' ? 'নতুন আইনি পরামর্শ বুকিং' : 'নতুন ওয়েবসাইট মেসেজ';

  const lines = [
    `🔔 *${siteName} — ${typeLabel}*`,
    `পরামর্শ ফি: ${fee}`,
    '------------------------',
    `👤 নাম: ${(inq && inq.name) || ''}`,
    `📞 মোবাইল: ${(inq && inq.phone) || ''}`
  ];
  if (inq && inq.email) lines.push(`📧 ইমেইল: ${inq.email}`);
  if (inq && inq.service) lines.push(`⚖️ বিষয়/সার্ভিস: ${inq.service}`);
  if (inq && inq.preferredDate) lines.push(`📅 পছন্দের তারিখ: ${inq.preferredDate}`);
  if (inq && inq.subject) lines.push(`📌 সাবজেক্ট: ${inq.subject}`);
  if (inq && inq.message) lines.push(`📝 বিস্তারিত:\n${inq.message}`);
  lines.push('------------------------');
  lines.push(`⏰ সময়: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`);
  return lines.join('\n');
}

async function sendSilentWhatsapp(settings, inq) {
  if (settings && settings.waAutoEnabled === false) {
    return { status: 'disabled', detail: 'Auto-WhatsApp is disabled in settings.' };
  }

  const provider = String((settings && settings.waProvider) || 'callmebot').trim().toLowerCase();
  const rawPhone = (settings && (settings.waTargetNumber || settings.whatsappNumber)) || '01776754726';
  let digits = String(rawPhone).replace(/[^0-9]/g, '');
  if (!digits.startsWith('88')) {
    digits = '88' + digits;
  }

  const text = buildWhatsappMessageText(settings, inq);

  if (provider === 'callmebot') {
    const apiKey = String((settings && settings.waCallmebotKey) || '').trim();
    if (!apiKey) {
      return { status: 'not_configured', detail: 'CallMeBot API Key not configured in /tech -> Settings.' };
    }
    const url = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(digits)}&text=${encodeURIComponent(text)}&apikey=${encodeURIComponent(apiKey)}`;
    const res = await httpRequestHelper(url, 'GET');
    return {
      status: res.ok ? 'sent' : 'failed',
      provider: 'callmebot',
      detail: res.ok ? 'Delivered via CallMeBot WhatsApp API' : `CallMeBot error: ${res.error}`
    };
  }

  if (provider === 'meta') {
    const phoneId = String((settings && settings.waMetaPhoneId) || '').trim();
    const token = String((settings && settings.waMetaToken) || '').trim();
    if (!phoneId || !token) {
      return { status: 'not_configured', detail: 'Meta Phone Number ID or Access Token missing.' };
    }
    const url = `https://graph.facebook.com/v20.0/${encodeURIComponent(phoneId)}/messages`;
    const payload = JSON.stringify({
      messaging_product: 'whatsapp',
      to: digits,
      type: 'text',
      text: { body: text }
    });
    const res = await httpRequestHelper(url, 'POST', {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    }, payload);
    return {
      status: res.ok ? 'sent' : 'failed',
      provider: 'meta',
      detail: res.ok ? 'Delivered via Meta WhatsApp Cloud API' : `Meta API error (HTTP ${res.status})`
    };
  }

  if (provider === 'ultramsg') {
    const instance = String((settings && settings.waUltramsgInstance) || '').trim();
    const token = String((settings && settings.waUltramsgToken) || '').trim();
    if (!instance || !token) {
      return { status: 'not_configured', detail: 'UltraMsg Instance ID or Token missing.' };
    }
    const url = `https://api.ultramsg.com/${encodeURIComponent(instance)}/messages/chat`;
    const postBody = new URLSearchParams({
      token,
      to: `+${digits}`,
      body: text
    }).toString();
    const res = await httpRequestHelper(url, 'POST', {
      'Content-Type': 'application/x-www-form-urlencoded'
    }, postBody);
    return {
      status: res.ok ? 'sent' : 'failed',
      provider: 'ultramsg',
      detail: res.ok ? 'Delivered via UltraMsg WhatsApp API' : `UltraMsg error (HTTP ${res.status})`
    };
  }

  if (provider === 'webhook') {
    const webhook = String((settings && settings.waWebhookUrl) || '').trim();
    if (!webhook) {
      return { status: 'not_configured', detail: 'Custom Webhook URL missing.' };
    }
    const payload = JSON.stringify({ phone: digits, message: text, inquiry: inq });
    const res = await httpRequestHelper(webhook, 'POST', {
      'Content-Type': 'application/json'
    }, payload);
    return {
      status: res.ok ? 'sent' : 'failed',
      provider: 'webhook',
      detail: res.ok ? 'Delivered to Custom WhatsApp Webhook' : `Webhook error (HTTP ${res.status})`
    };
  }

  return { status: 'not_configured', detail: 'Unknown WhatsApp provider' };
}

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(payload));
}

async function readRawBody(req, maxBytes = 5 * 1024 * 1024) {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return Buffer.from(req.body, 'utf8');
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  const buf = await readRawBody(req);
  const raw = buf.toString('utf8').trim();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (_) {
    return null;
  }
}

function getAdminTokenFromRequest(req, body = null) {
  const headerToken = req.headers['x-admin-auth'];
  if (typeof headerToken === 'string' && headerToken.trim()) {
    return headerToken.trim();
  }
  if (body && typeof body._authToken === 'string' && body._authToken.trim()) {
    return body._authToken.trim();
  }
  return '';
}

module.exports = {
  getDefaultSeoConfig,
  getDefaultAnalyticsConfig,
  hashPassword,
  verifyPassword,
  ensureSecurityAndDefaults,
  getStorageMode,
  readSiteData,
  writeSiteData,
  listBackups,
  saveDataBackupSnapshot,
  restoreDataBackupSnapshot,
  sanitizePublicData,
  maskSecrets,
  createAdminSession,
  verifyAdminToken,
  checkRateLimit,
  recordRateLimitAttempt,
  clearRateLimit,
  sendSilentWhatsapp,
  sendJson,
  readRawBody,
  readJsonBody,
  getAdminTokenFromRequest
};
