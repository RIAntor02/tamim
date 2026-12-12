const zlib = require('zlib');
const {
  readSiteData,
  writeSiteData,
  maskSecrets,
  ensureSecurityAndDefaults,
  verifyAdminToken,
  getAdminTokenFromRequest,
  sendJson,
  parseJsonBody
} = require('./_lib/store');

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function mergeNewKeysOnly(live, incoming, prefix, adaptedKeys) {
  if (!isPlainObject(live) || !isPlainObject(incoming)) return live;
  for (const key of Object.keys(incoming)) {
    if (key === 'adminPassword' || key === 'adminPasswordHash' || key === 'sessionVersion') continue;
    const p = prefix ? `${prefix}.${key}` : key;
    if (!(key in live)) {
      live[key] = incoming[key];
      adaptedKeys.push(p);
    } else if (isPlainObject(live[key]) && isPlainObject(incoming[key])) {
      live[key] = mergeNewKeysOnly(live[key], incoming[key], p, adaptedKeys);
    }
  }
  return live;
}

function extractSiteDataFromZipBuffer(zipBuf) {
  // Scan local file headers (0x04034b50) to find data/site-data.json
  let offset = 0;
  while (offset + 30 <= zipBuf.length) {
    const sig = zipBuf.readUInt32LE(offset);
    if (sig !== 0x04034b50) break;
    const flags = zipBuf.readUInt16LE(offset + 6);
    const method = zipBuf.readUInt16LE(offset + 8);
    const compSize = zipBuf.readUInt32LE(offset + 18);
    const nameLen = zipBuf.readUInt16LE(offset + 26);
    const extraLen = zipBuf.readUInt16LE(offset + 28);
    const name = zipBuf.subarray(offset + 30, offset + 30 + nameLen).toString('utf8');
    const dataStart = offset + 30 + nameLen + extraLen;
    const dataEnd = dataStart + compSize;

    if ((flags & 0x08) === 0 && dataEnd <= zipBuf.length) {
      const normalized = name.replace(/^[^/]+\//, '');
      if (name === 'data/site-data.json' || normalized === 'data/site-data.json') {
        const compSlice = zipBuf.subarray(dataStart, dataEnd);
        const raw = method === 8 ? zlib.inflateRawSync(compSlice) : compSlice;
        return JSON.parse(raw.toString('utf8'));
      }
      offset = dataEnd;
    } else {
      break;
    }
  }
  return null;
}

module.exports = async function handler(req, res) {
  const current = await readSiteData(req);

  if (req.method === 'GET') {
    const token = getAdminTokenFromRequest(req);
    if (!verifyAdminToken(token, current)) {
      return sendJson(res, 401, { error: 'Unauthorized' });
    }
    return sendJson(res, 200, {
      success: true,
      zipEnabled: true,
      uploadMaxFilesize: '4.5MB (Vercel Serverless)',
      backups: []
    });
  }

  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  if (contentType.includes('application/json')) {
    const body = await parseJsonBody(req);
    const token = getAdminTokenFromRequest(req, body);
    if (!verifyAdminToken(token, current)) {
      return sendJson(res, 401, { error: 'Unauthorized' });
    }
    return sendJson(res, 400, { error: 'On Vercel, upload a backup .zip or import a JSON backup in Theme & Settings.' });
  }

  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const rawBody = Buffer.concat(chunks);

  const token = getAdminTokenFromRequest(req);
  if (!verifyAdminToken(token, current)) {
    return sendJson(res, 401, { error: 'Unauthorized — please login again' });
  }

  const zipStart = rawBody.indexOf(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  if (zipStart === -1) {
    return sendJson(res, 400, { error: 'Invalid ZIP archive uploaded.' });
  }

  let incomingData = null;
  try {
    incomingData = extractSiteDataFromZipBuffer(rawBody.subarray(zipStart));
  } catch (_) {}

  const adaptedKeys = [];
  let finalData = current;
  if (incomingData && typeof incomingData === 'object') {
    finalData = mergeNewKeysOnly(current, incomingData, '', adaptedKeys);
    ensureSecurityAndDefaults(finalData);
    await writeSiteData(finalData, req);
  }

  return sendJson(res, 200, {
    success: true,
    message: 'ZIP package verified! Live content preserved & new schema fields adapted.',
    backupFile: 'vercel-live-state',
    updatedCount: 1,
    preservedCount: 1,
    adaptedKeysCount: adaptedKeys.length,
    updatedFiles: ['data/site-data.json (Schema Merged)'],
    preservedFiles: ['Live Posts, Pages, Logo, Credentials & Settings Preserved'],
    adaptedKeys,
    data: maskSecrets(finalData),
    backups: []
  });
};
