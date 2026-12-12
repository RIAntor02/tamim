const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const {
  readSiteData,
  writeSiteData,
  maskSecrets,
  ensureSecurityAndDefaults,
  getDefaultSeoConfig,
  getDefaultAnalyticsConfig,
  verifyAdminToken,
  getAdminTokenFromRequest,
  sendJson,
  parseJsonBody
} = require('./_lib/store');

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xFF] ^ (crc >>> 8);
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function buildZipBuffer(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const rawBuf = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data, 'utf8');
    const compBuf = zlib.deflateRawSync(rawBuf, { level: 6 });
    const crc = crc32(rawBuf);

    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0x0800, 6);
    lh.writeUInt16LE(8, 8);
    lh.writeUInt16LE(0, 10);
    lh.writeUInt16LE(0, 12);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(compBuf.length, 18);
    lh.writeUInt32LE(rawBuf.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    lh.writeUInt16LE(0, 28);

    localParts.push(lh, nameBuf, compBuf);

    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0x0800, 8);
    ch.writeUInt16LE(8, 10);
    ch.writeUInt16LE(0, 12);
    ch.writeUInt16LE(0, 14);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(compBuf.length, 20);
    ch.writeUInt32LE(rawBuf.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt16LE(0, 30);
    ch.writeUInt16LE(0, 32);
    ch.writeUInt16LE(0, 34);
    ch.writeUInt16LE(0, 36);
    ch.writeUInt32LE(0, 38);
    ch.writeUInt32LE(offset, 42);

    centralParts.push(ch, nameBuf);
    offset += lh.length + nameBuf.length + compBuf.length;
  }

  const centralDirBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDirBuf, eocd]);
}

function collectFilesRecursive(dir, baseDir, outList) {
  if (!fs.existsSync(dir)) return;
  const items = fs.readdirSync(dir, { withFileTypes: true });
  for (const item of items) {
    const full = path.join(dir, item.name);
    const rel = path.relative(baseDir, full).replace(/\\/g, '/');
    if (
      rel.startsWith('node_modules') ||
      rel.startsWith('.vercel') ||
      rel.startsWith('.git') ||
      rel.startsWith('data/backups') ||
      rel.startsWith('api/_data') ||
      rel.startsWith('api/_php') ||
      rel === 'data/sessions.json' ||
      rel === 'data/rate_limits.json' ||
      rel === 'data/site-data.json' ||
      rel === 'assets/default-data.js'
    ) {
      continue;
    }
    if (item.isDirectory()) {
      collectFilesRecursive(full, baseDir, outList);
    } else if (item.isFile()) {
      outList.push({ name: rel, data: fs.readFileSync(full) });
    }
  }
}

const MIME_EXT = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'video/mp4': 'mp4',
  'video/webm': 'webm'
};

function materializeDataUrls(node, extractedFiles, counter) {
  if (typeof node === 'string' && node.startsWith('data:')) {
    const m = node.match(/^data:([a-zA-Z0-9.+/-]+);base64,([A-Za-z0-9+/=]+)$/);
    if (m && MIME_EXT[m[1].toLowerCase()]) {
      counter.n += 1;
      const ext = MIME_EXT[m[1].toLowerCase()];
      const relPath = `uploads/exported-asset-${counter.n}.${ext}`;
      extractedFiles.push({ name: relPath, data: Buffer.from(m[2], 'base64') });
      return '/' + relPath;
    }
    return node;
  }
  if (Array.isArray(node)) {
    return node.map((item) => materializeDataUrls(item, extractedFiles, counter));
  }
  if (node && typeof node === 'object') {
    const out = {};
    for (const k of Object.keys(node)) {
      out[k] = materializeDataUrls(node[k], extractedFiles, counter);
    }
    return out;
  }
  return node;
}

module.exports = async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  const body = req.method === 'POST' ? await parseJsonBody(req) : {};
  const current = await readSiteData(req);
  const token = getAdminTokenFromRequest(req, body);

  if (!verifyAdminToken(token, current)) {
    return sendJson(res, 401, { error: 'Unauthorized — session expired, please login again' });
  }

  // Merge client snapshot if provided so zero changes are ever missed
  let exportData = JSON.parse(JSON.stringify(current));
  if (body && body.snapshot && typeof body.snapshot === 'object') {
    const snap = body.snapshot;
    delete snap._authToken;
    if (snap.settings && snap.settings._waSecretsConfigured) {
      delete snap.settings._waSecretsConfigured;
    }
    exportData = Object.assign({}, current, snap);
    exportData.settings = Object.assign({}, current.settings || {}, snap.settings || {});
    exportData.settings.adminPasswordHash = current.settings.adminPasswordHash;
    exportData.settings.adminUsername = current.settings.adminUsername;
    exportData.settings.mustChangeDefaultPassword = Boolean(current.settings.mustChangeDefaultPassword);
    exportData.settings.sessionVersion = current.settings.sessionVersion || 1;
    delete exportData.settings.adminPassword;

    const secretKeys = ['waCallmebotKey', 'waMetaToken', 'waUltramsgToken', 'waWebhookUrl'];
    for (const sk of secretKeys) {
      const oldVal = (current.settings && current.settings[sk]) || '';
      const newVal = (snap.settings && snap.settings[sk] !== undefined) ? String(snap.settings[sk]).trim() : '';
      exportData.settings[sk] = newVal === '********' ? oldVal : newVal;
    }
    if (snap.seo && typeof snap.seo === 'object') {
      exportData.seo = Object.assign({}, current.seo || getDefaultSeoConfig(), snap.seo);
    }
    if (snap.analytics && typeof snap.analytics === 'object') {
      exportData.analytics = Object.assign({}, current.analytics || getDefaultAnalyticsConfig(), snap.analytics);
    }
    ensureSecurityAndDefaults(exportData);
    await writeSiteData(exportData, req);
  }

  const rootDir = process.cwd();
  const entries = [];
  collectFilesRecursive(rootDir, rootDir, entries);

  // Include portable PHP & Apache files stored in api/_php/
  const phpDir = path.join(__dirname, '_php');
  if (fs.existsSync(phpDir)) {
    for (const item of fs.readdirSync(phpDir, { withFileTypes: true })) {
      if (!item.isFile()) continue;
      const buf = fs.readFileSync(path.join(phpDir, item.name));
      if (item.name === 'root.htaccess') entries.push({ name: '.htaccess', data: buf });
      else if (item.name === 'data.htaccess') entries.push({ name: 'data/.htaccess', data: buf });
      else if (item.name === 'uploads.htaccess') entries.push({ name: 'uploads/.htaccess', data: buf });
      else if (item.name.endsWith('.php')) entries.push({ name: `api/${item.name}`, data: buf });
    }
  }

  // Convert any embedded data:image/* uploads into physical files in uploads/
  const extractedMedia = [];
  const materializedData = materializeDataUrls(exportData, extractedMedia, { n: 0 });
  for (const mf of extractedMedia) {
    entries.push(mf);
  }

  const liveJson = JSON.stringify(materializedData, null, 2);
  const maskedClientData = maskSecrets(materializedData);
  const defaultDataJs = `window.DEFAULT_SITE_DATA = ${JSON.stringify(maskedClientData, null, 2)};\n`;

  entries.push({ name: 'data/site-data.json', data: Buffer.from(liveJson, 'utf8') });
  entries.push({ name: 'assets/default-data.js', data: Buffer.from(defaultDataJs, 'utf8') });

  const zipBuf = buildZipBuffer(entries);
  const fileName = `tax-and-tech-legal-live-site-${new Date().toISOString().slice(0, 10)}.zip`;

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  res.setHeader('Content-Length', zipBuf.length);
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.end(zipBuf);
};
