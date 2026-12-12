const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const BUNDLED_DATA_FILE = path.join(__dirname, '..', '_data', 'site-data.json');
const LEGACY_DATA_FILE = path.join(process.cwd(), 'data', 'site-data.json');
const TMP_DATA_FILE = path.join(os.tmpdir(), 'ttd-site-data.json');
const TMP_RATE_LIMIT_FILE = path.join(os.tmpdir(), 'ttd-rate-limits.json');

let memorySiteCache = null;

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

function hashPasswordScrypt(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.pbkdf2Sync(String(plain), salt, 100000, 32, 'sha256').toString('hex');
  return `pbkdf2_sha256$100000$${salt}$${derived}`;
}

function verifyPasswordScrypt(plain, stored) {
  if (!plain || !stored || typeof stored !== 'string') return false;
  if (stored.startsWith('pbkdf2_sha256$')) {
    const parts = stored.split('$');
    if (parts.length !== 4) return false;
    const iterations = parseInt(parts[1], 10);
    const salt = parts[2];
    const expectedHex = parts[3];
    if (!iterations || !salt || !expectedHex) return false;
    const actualHex = crypto.pbkdf2Sync(String(plain), salt, iterations, 32, 'sha256').toString('hex');
    const a = Buffer.from(actualHex, 'hex');
    const b = Buffer.from(expectedHex, 'hex');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }
  if (stored.startsWith('scrypt$')) {
    const parts = stored.split('$');
    if (parts.length !== 3) return false;
    const salt = parts[1];
    const expectedHex = parts[2];
    const actualHex = crypto.scryptSync(String(plain), salt, 64).toString('hex');
    const a = Buffer.from(actualHex, 'hex');
    const b = Buffer.from(expectedHex, 'hex');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }
  return false;
}

function safeEqualStrings(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function ensureSecurityAndDefaults(data) {
  if (!data || typeof data !== 'object') data = {};
  if (!data.settings || typeof data.settings !== 'object') data.settings = {};

  let dirty = false;

  if (process.env.ADMIN_USERNAME && process.env.ADMIN_USERNAME.trim()) {
    data.settings.adminUsername = process.env.ADMIN_USERNAME.trim();
  } else if (!data.settings.adminUsername) {
    data.settings.adminUsername = 'smtamim';
    dirty = true;
  }

  if (!data.settings.logoUrl) {
    data.settings.logoUrl = '/images/site-logo.svg';
    dirty = true;
  }

  if (typeof data.settings.sessionVersion !== 'number') {
    data.settings.sessionVersion = 1;
    dirty = true;
  }

  const hasValidScrypt = typeof data.settings.adminPasswordHash === 'string' &&
    (data.settings.adminPasswordHash.startsWith('pbkdf2_sha256$') || data.settings.adminPasswordHash.startsWith('scrypt$'));
  const legacyPlain = typeof data.settings.adminPassword === 'string' ? data.settings.adminPassword : '';

  if (!hasValidScrypt) {
    const seed = (legacyPlain && legacyPlain !== '********') ? legacyPlain : 'tamimbhai';
    data.settings.adminPasswordHash = hashPasswordScrypt(seed);
    data.settings.mustChangeDefaultPassword = (seed === '1234' && !process.env.ADMIN_PASSWORD);
    dirty = true;
  }

  if ('adminPassword' in data.settings) {
    delete data.settings.adminPassword;
    dirty = true;
  }

  if (!data.seo || typeof data.seo !== 'object') {
    data.seo = getDefaultSeoConfig();
    dirty = true;
  } else {
    const defSeo = getDefaultSeoConfig();
    for (const k of Object.keys(defSeo)) {
      if (!(k in data.seo)) {
        data.seo[k] = defSeo[k];
        dirty = true;
      }
    }
  }

  if (!data.analytics || typeof data.analytics !== 'object') {
    data.analytics = getDefaultAnalyticsConfig();
    dirty = true;
  } else {
    const defAn = getDefaultAnalyticsConfig();
    for (const k of Object.keys(defAn)) {
      if (!(k in data.analytics)) {
        data.analytics[k] = defAn[k];
        dirty = true;
      }
    }
  }

  return dirty;
}

function getKvConfig() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
  if (url && token) {
    return { url: url.replace(/\/+$/, ''), token };
  }
  return null;
}

function normalizeRepoSlug(rawRepo) {
  const cleaned = String(rawRepo || '')
    .trim()
    .replace(new RegExp('^https?://github\\.com/', 'i'), '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
  const parts = cleaned.split('/').filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]}/${parts[1]}`;
  }
  return '';
}

function getGitHubConfig(req = null) {
  const h = (req && req.headers) || {};
  const envToken = String(process.env.GITHUB_TOKEN || '').trim();
  const envRepo = normalizeRepoSlug(process.env.GITHUB_REPO || '');
  const envBranch = String(process.env.GITHUB_BRANCH || 'main').trim() || 'main';

  const hdrToken = String(h['x-github-token'] || '').trim();
  const hdrRepo = normalizeRepoSlug(h['x-github-repo'] || '');
  const hdrBranch = String(h['x-github-branch'] || '').trim();

  const token = envToken || hdrToken;
  const repo = envRepo || hdrRepo;
  const branch = (envRepo ? envBranch : (hdrBranch || envBranch)) || 'main';

  if (token && repo) {
    return {
      token,
      repo,
      branch,
      source: (envToken && envRepo) ? 'vercel_env' : 'admin_panel'
    };
  }
  if (repo) {
    return { token: '', repo, branch, source: 'public_repo' };
  }
  return null;
}

async function kvGet(key) {
  const kv = getKvConfig();
  if (!kv) return null;
  try {
    const res = await fetch(`${kv.url}/get/${encodeURIComponent(key)}`, {
      headers: { Authorization: `Bearer ${kv.token}` }
    });
    if (!res.ok) return null;
    const json = await res.json();
    if (!json || json.result == null) return null;
    return typeof json.result === 'string' ? JSON.parse(json.result) : json.result;
  } catch (_) {
    return null;
  }
}

async function kvSet(key, value) {
  const kv = getKvConfig();
  if (!kv) return false;
  try {
    const res = await fetch(`${kv.url}/set/${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${kv.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(value)
    });
    return res.ok;
  } catch (_) {
    return false;
  }
}

async function readFromGitHubIfConfigured(req = null) {
  const gh = getGitHubConfig(req);
  if (!gh || !gh.repo) return null;
  for (const relPath of ['api/_data/site-data.json', 'data/site-data.json']) {
    try {
      const apiBase = `https://api.github.com/repos/${gh.repo}/contents/${relPath}?ref=${encodeURIComponent(gh.branch)}`;
      const headers = {
        Accept: 'application/vnd.github.raw+json',
        'User-Agent': 'Tax-And-Tech-Legal-CMS',
        'Cache-Control': 'no-cache'
      };
      if (gh.token) {
        headers.Authorization = `Bearer ${gh.token}`;
      }
      const res = await fetch(apiBase, { headers, cache: 'no-store' });
      if (!res.ok) continue;
      const text = await res.text();
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch (_) {}
  }
  return null;
}

async function putGitHubFile(relPath, contentBuffer, commitMessage, req = null) {
  const gh = getGitHubConfig(req);
  if (!gh || !gh.token || !gh.repo) {
    return { ok: false, error: 'GitHub Token or Repo not configured' };
  }

  const cleanRel = String(relPath || '').replace(/^\/+/, '');
  const apiBase = `https://api.github.com/repos/${gh.repo}/contents/${cleanRel}`;
  const headers = {
    Authorization: `Bearer ${gh.token}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Tax-And-Tech-Legal-CMS'
  };

  const contentB64 = Buffer.isBuffer(contentBuffer)
    ? contentBuffer.toString('base64')
    : Buffer.from(String(contentBuffer), 'utf8').toString('base64');

  for (let attempt = 0; attempt < 2; attempt++) {
    let sha = undefined;
    try {
      const getRes = await fetch(`${apiBase}?ref=${encodeURIComponent(gh.branch)}`, { headers, cache: 'no-store' });
      if (getRes.ok) {
        const existing = await getRes.json();
        sha = existing.sha;
      }
    } catch (_) {}

    try {
      const putRes = await fetch(apiBase, {
        method: 'PUT',
        headers: Object.assign({ 'Content-Type': 'application/json' }, headers),
        body: JSON.stringify({
          message: commitMessage,
          content: contentB64,
          branch: gh.branch,
          sha
        })
      });
      if (putRes.ok) {
        return { ok: true, repo: gh.repo, branch: gh.branch, path: cleanRel };
      }
      if (putRes.status === 409 && attempt === 0) {
        continue;
      }
      const errBody = await putRes.text();
      return { ok: false, status: putRes.status, error: `GitHub API HTTP ${putRes.status}: ${errBody.slice(0, 180)}` };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : 'GitHub network error' };
    }
  }
  return { ok: false, error: 'GitHub commit conflict' };
}

async function syncToGitHubIfConfigured(data, req = null) {
  const gh = getGitHubConfig(req);
  if (!gh || !gh.token || !gh.repo) return { ok: false, configured: false };
  const jsonText = JSON.stringify(data, null, 2) + '\n';
  const res = await putGitHubFile('api/_data/site-data.json', jsonText, 'chore(cms): update site-data.json from /tech admin panel', req);
  return Object.assign({ configured: true }, res);
}

async function readSiteData(req = null) {
  const fromKv = await kvGet('ttd:site_data');
  if (fromKv && typeof fromKv === 'object') {
    ensureSecurityAndDefaults(fromKv);
    memorySiteCache = fromKv;
    try { fs.writeFileSync(TMP_DATA_FILE, JSON.stringify(fromKv, null, 2), 'utf8'); } catch (_) {}
    return JSON.parse(JSON.stringify(fromKv));
  }

  const fromGitHub = await readFromGitHubIfConfigured(req);
  if (fromGitHub && typeof fromGitHub === 'object') {
    ensureSecurityAndDefaults(fromGitHub);
    memorySiteCache = fromGitHub;
    try { fs.writeFileSync(TMP_DATA_FILE, JSON.stringify(fromGitHub, null, 2), 'utf8'); } catch (_) {}
    return JSON.parse(JSON.stringify(fromGitHub));
  }

  if (fs.existsSync(TMP_DATA_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(TMP_DATA_FILE, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        ensureSecurityAndDefaults(parsed);
        memorySiteCache = parsed;
        return JSON.parse(JSON.stringify(parsed));
      }
    } catch (_) {}
  }

  if (memorySiteCache) {
    return JSON.parse(JSON.stringify(memorySiteCache));
  }

  let seed = {};
  try {
    seed = JSON.parse(JSON.stringify(require('../_data/site-data.json')));
  } catch (_) {
    const seedPath = fs.existsSync(BUNDLED_DATA_FILE) ? BUNDLED_DATA_FILE : LEGACY_DATA_FILE;
    if (fs.existsSync(seedPath)) {
      try {
        seed = JSON.parse(fs.readFileSync(seedPath, 'utf8'));
      } catch (__) {
        seed = {};
      }
    }
  }
  ensureSecurityAndDefaults(seed);
  memorySiteCache = seed;
  try { fs.writeFileSync(TMP_DATA_FILE, JSON.stringify(seed, null, 2), 'utf8'); } catch (_) {}
  return JSON.parse(JSON.stringify(seed));
}

async function writeSiteData(data, req = null) {
  if (!data || typeof data !== 'object') return false;
  if (data.settings && typeof data.settings === 'object') {
    delete data.settings.adminPassword;
    delete data.settings._waSecretsConfigured;
  }
  const clone = JSON.parse(JSON.stringify(data));
  memorySiteCache = clone;

  let savedTmp = false;
  try {
    fs.writeFileSync(TMP_DATA_FILE, JSON.stringify(clone, null, 2), 'utf8');
    savedTmp = true;
  } catch (_) {}

  try {
    fs.writeFileSync(BUNDLED_DATA_FILE, JSON.stringify(clone, null, 2), 'utf8');
    savedTmp = true;
  } catch (_) {}

  const savedKv = await kvSet('ttd:site_data', clone);
  const ghSync = await syncToGitHubIfConfigured(clone, req);

  return savedTmp || savedKv || ghSync.ok;
}

function sanitizePublicData(data) {
  const copy = JSON.parse(JSON.stringify(data || {}));
  delete copy.inquiries;
  if (copy.settings && typeof copy.settings === 'object') {
    const privateKeys = [
      'adminUsername', 'adminPassword', 'adminPasswordHash',
      'mustChangeDefaultPassword', 'sessionVersion', '_waSecretsConfigured',
      'waCallmebotKey', 'waMetaPhoneId', 'waMetaToken',
      'waUltramsgInstance', 'waUltramsgToken', 'waWebhookUrl'
    ];
    for (const pk of privateKeys) delete copy.settings[pk];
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

function getSigningSecret(data) {
  const envSecret = process.env.ADMIN_JWT_SECRET || process.env.SESSION_SECRET || '';
  const hashBasis = (data && data.settings && data.settings.adminPasswordHash) ? data.settings.adminPasswordHash : 'ttd-default-seed';
  return crypto.createHash('sha256').update(`ttd-hmac-v1|${envSecret}|${hashBasis}`).digest('hex');
}

function createAdminSession(username, data) {
  const now = Math.floor(Date.now() / 1000);
  const ver = (data && data.settings && typeof data.settings.sessionVersion === 'number') ? data.settings.sessionVersion : 1;
  const payloadObj = {
    u: username,
    v: ver,
    exp: now + 43200,
    jti: crypto.randomBytes(12).toString('hex')
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningSecret(data)).update(payloadB64).digest('hex');
  return `ttd1.${payloadB64}.${sig}`;
}

function verifyAdminToken(token, data) {
  if (!token || typeof token !== 'string' || !token.startsWith('ttd1.')) return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [, payloadB64, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', getSigningSecret(data)).update(payloadB64).digest('hex');
  if (!safeEqualStrings(sig, expectedSig)) return false;

  try {
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    const now = Math.floor(Date.now() / 1000);
    if (!payload.exp || Number(payload.exp) <= now) return false;
    const expectedVer = (data && data.settings && typeof data.settings.sessionVersion === 'number') ? data.settings.sessionVersion : 1;
    if (Number(payload.v) !== expectedVer) return false;
    return true;
  } catch (_) {
    return false;
  }
}

function getAdminTokenFromRequest(req, body = null) {
  const h = (req && req.headers) || {};
  if (h['x-admin-auth']) return String(h['x-admin-auth']).trim();
  if (body && typeof body === 'object' && body._authToken) return String(body._authToken).trim();
  if (req && req.query && req.query.token) return String(req.query.token).trim();
  return '';
}

function getClientIp(req) {
  const h = (req && req.headers) || {};
  if (h['x-forwarded-for']) {
    return String(h['x-forwarded-for']).split(',')[0].trim();
  }
  if (h['x-real-ip']) return String(h['x-real-ip']).trim();
  return (req && req.socket && req.socket.remoteAddress) || '0.0.0.0';
}

function readRateLimits() {
  try {
    if (fs.existsSync(TMP_RATE_LIMIT_FILE)) {
      return JSON.parse(fs.readFileSync(TMP_RATE_LIMIT_FILE, 'utf8')) || {};
    }
  } catch (_) {}
  return {};
}

function writeRateLimits(store) {
  try {
    fs.writeFileSync(TMP_RATE_LIMIT_FILE, JSON.stringify(store), 'utf8');
  } catch (_) {}
}

function checkRateLimit(req, bucket, identifier = '', maxAttempts = 5, lockoutSeconds = 900) {
  const now = Math.floor(Date.now() / 1000);
  const ip = getClientIp(req);
  const ipKey = `${bucket}:ip:${crypto.createHash('sha256').update(ip).digest('hex')}`;
  const keys = [ipKey];
  if (identifier) {
    keys.push(`${bucket}:id:${crypto.createHash('sha256').update(`${ip}|${identifier.toLowerCase().trim()}`).digest('hex')}`);
  }
  const store = readRateLimits();
  let maxRetry = 0;
  for (const k of keys) {
    if (store[k] && Number(store[k].lockedUntil) > now) {
      maxRetry = Math.max(maxRetry, Number(store[k].lockedUntil) - now);
    }
  }
  if (maxRetry > 0) return { allowed: false, retryAfter: maxRetry, remainingAttempts: 0 };
  const lastKey = keys[keys.length - 1];
  const attempts = (store[lastKey] && Number(store[lastKey].attempts)) || 0;
  return { allowed: true, retryAfter: 0, remainingAttempts: Math.max(0, maxAttempts - attempts) };
}

function recordRateLimitAttempt(req, bucket, identifier = '', maxAttempts = 5, lockoutSeconds = 900) {
  const now = Math.floor(Date.now() / 1000);
  const ip = getClientIp(req);
  const keys = [`${bucket}:ip:${crypto.createHash('sha256').update(ip).digest('hex')}`];
  if (identifier) {
    keys.push(`${bucket}:id:${crypto.createHash('sha256').update(`${ip}|${identifier.toLowerCase().trim()}`).digest('hex')}`);
  }
  const store = readRateLimits();
  let remaining = maxAttempts;
  keys.forEach((k, idx) => {
    const limit = (idx === 0 && keys.length > 1) ? maxAttempts * 2 : maxAttempts;
    const attempts = ((store[k] && Number(store[k].attempts)) || 0) + 1;
    store[k] = {
      attempts,
      lastAttempt: now,
      lockedUntil: attempts >= limit ? now + lockoutSeconds : 0
    };
    if (idx === keys.length - 1) remaining = Math.max(0, limit - attempts);
  });
  writeRateLimits(store);
  return remaining;
}

function clearRateLimit(req, bucket, identifier = '') {
  const ip = getClientIp(req);
  const keys = [`${bucket}:ip:${crypto.createHash('sha256').update(ip).digest('hex')}`];
  if (identifier) {
    keys.push(`${bucket}:id:${crypto.createHash('sha256').update(`${ip}|${identifier.toLowerCase().trim()}`).digest('hex')}`);
  }
  const store = readRateLimits();
  for (const k of keys) delete store[k];
  writeRateLimits(store);
}

function verifyAdminPasswordAgainstStore(plainPassword, data) {
  if (process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.length > 0) {
    if (safeEqualStrings(plainPassword, process.env.ADMIN_PASSWORD)) return true;
  }
  const storedHash = (data && data.settings && data.settings.adminPasswordHash) || '';
  return verifyPasswordScrypt(plainPassword, storedHash);
}

function buildWhatsAppMessageText(settings, inq) {
  const siteName = settings.siteName || 'Tax & Tech Legal';
  const fee = settings.consultationFee || 'BDT 1,000';
  const typeLabel = inq.type === 'consultation' ? 'নতুন আইনি পরামর্শ বুকিং' : 'নতুন ওয়েবসাইট মেসেজ';
  const lines = [
    `🔔 *${siteName} — ${typeLabel}*`,
    `পরামর্শ ফি: ${fee}`,
    '------------------------',
    `👤 নাম: ${inq.name || ''}`,
    `📞 মোবাইল: ${inq.phone || ''}`
  ];
  if (inq.email) lines.push(`📧 ইমেইল: ${inq.email}`);
  if (inq.service) lines.push(`⚖️ বিষয়/সার্ভিস: ${inq.service}`);
  if (inq.preferredDate) lines.push(`📅 পছন্দের তারিখ: ${inq.preferredDate}`);
  if (inq.subject) lines.push(`📌 সাবজেক্ট: ${inq.subject}`);
  if (inq.message) lines.push(`📝 বিস্তারিত:\n${inq.message}`);
  lines.push('------------------------');
  lines.push(`⏰ সময়: ${new Date().toISOString().replace('T', ' ').slice(0, 16)} UTC`);
  return lines.join('\n');
}

async function sendSilentWhatsApp(settings, inq) {
  if (settings.waAutoEnabled === false) {
    return { status: 'disabled', detail: 'Auto-WhatsApp is disabled in settings.' };
  }
  const provider = String(settings.waProvider || 'callmebot').toLowerCase().trim();
  const rawPhone = String(settings.waTargetNumber || settings.whatsappNumber || '01776754726');
  let digits = rawPhone.replace(/[^0-9]/g, '');
  if (!digits.startsWith('88')) digits = '88' + digits;
  const text = buildWhatsAppMessageText(settings, inq);

  try {
    if (provider === 'callmebot') {
      const apiKey = String(settings.waCallmebotKey || '').trim();
      if (!apiKey) return { status: 'not_configured', detail: 'CallMeBot API Key not configured in /tech -> Settings.' };
      const url = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(digits)}&text=${encodeURIComponent(text)}&apikey=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url);
      return {
        status: res.ok ? 'sent' : 'failed',
        provider: 'callmebot',
        detail: res.ok ? 'Delivered via CallMeBot WhatsApp API' : `CallMeBot error (HTTP ${res.status})`
      };
    }

    if (provider === 'meta') {
      const phoneId = String(settings.waMetaPhoneId || '').trim();
      const token = String(settings.waMetaToken || '').trim();
      if (!phoneId || !token) return { status: 'not_configured', detail: 'Meta Phone Number ID or Access Token missing.' };
      const res = await fetch(`https://graph.facebook.com/v20.0/${encodeURIComponent(phoneId)}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: digits,
          type: 'text',
          text: { body: text }
        })
      });
      return {
        status: res.ok ? 'sent' : 'failed',
        provider: 'meta',
        detail: res.ok ? 'Delivered via Meta WhatsApp Cloud API' : `Meta API error (HTTP ${res.status})`
      };
    }

    if (provider === 'ultramsg') {
      const instance = String(settings.waUltramsgInstance || '').trim();
      const token = String(settings.waUltramsgToken || '').trim();
      if (!instance || !token) return { status: 'not_configured', detail: 'UltraMsg Instance ID or Token missing.' };
      const bodyParams = new URLSearchParams({ token, to: '+' + digits, body: text });
      const res = await fetch(`https://api.ultramsg.com/${encodeURIComponent(instance)}/messages/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: bodyParams.toString()
      });
      return {
        status: res.ok ? 'sent' : 'failed',
        provider: 'ultramsg',
        detail: res.ok ? 'Delivered via UltraMsg WhatsApp API' : `UltraMsg error (HTTP ${res.status})`
      };
    }

    if (provider === 'webhook') {
      const webhook = String(settings.waWebhookUrl || '').trim();
      if (!webhook || !new RegExp('^https?://', 'i').test(webhook)) return { status: 'not_configured', detail: 'Custom Webhook URL missing.' };
      const res = await fetch(webhook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: digits, message: text, inquiry: inq })
      });
      return {
        status: res.ok ? 'sent' : 'failed',
        provider: 'webhook',
        detail: res.ok ? 'Delivered to Custom WhatsApp Webhook' : `Webhook error (HTTP ${res.status})`
      };
    }
  } catch (err) {
    return { status: 'failed', detail: err && err.message ? err.message : 'WhatsApp network error' };
  }

  return { status: 'not_configured', detail: 'Unknown WhatsApp provider' };
}

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.end(JSON.stringify(payload));
}

async function parseJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      try { resolve(JSON.parse(raw || '{}')); } catch (_) { resolve({}); }
    });
    req.on('error', () => resolve({}));
  });
}

module.exports = {
  BUNDLED_DATA_FILE,
  getDefaultSeoConfig,
  getDefaultAnalyticsConfig,
  hashPasswordScrypt,
  verifyPasswordScrypt,
  safeEqualStrings,
  ensureSecurityAndDefaults,
  readSiteData,
  writeSiteData,
  sanitizePublicData,
  maskSecrets,
  createAdminSession,
  verifyAdminToken,
  getAdminTokenFromRequest,
  checkRateLimit,
  recordRateLimitAttempt,
  clearRateLimit,
  verifyAdminPasswordAgainstStore,
  sendSilentWhatsApp,
  sendJson,
  parseJsonBody,
  getKvConfig,
  getGitHubConfig,
  putGitHubFile
};
