const fs = require('fs');
const path = require('path');
const { getGitHubConfig } = require('./_lib/store');

const MIME_BY_EXT = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.ogg': 'video/ogg'
};

module.exports = async function handler(req, res) {
  const rawFile = String((req.query && req.query.file) || '').trim();
  const safeFile = path.basename(rawFile);
  if (!safeFile || safeFile.startsWith('.')) {
    res.statusCode = 404;
    return res.end('Not found');
  }

  const ext = path.extname(safeFile).toLowerCase();
  const contentType = MIME_BY_EXT[ext] || 'application/octet-stream';

  const localPath = path.join(process.cwd(), 'uploads', safeFile);
  if (fs.existsSync(localPath)) {
    res.statusCode = 200;
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.end(fs.readFileSync(localPath));
  }

  const gh = getGitHubConfig(req);
  if (gh && gh.repo) {
    try {
      const apiUrl = `https://api.github.com/repos/${gh.repo}/contents/uploads/${encodeURIComponent(safeFile)}?ref=${encodeURIComponent(gh.branch)}`;
      const headers = {
        Accept: 'application/vnd.github.raw+json',
        'User-Agent': 'Tax-And-Tech-Legal-Media'
      };
      if (gh.token) {
        headers.Authorization = `Bearer ${gh.token}`;
      }
      const ghRes = await fetch(apiUrl, { headers });
      if (ghRes.ok) {
        const arrBuf = await ghRes.arrayBuffer();
        res.statusCode = 200;
        res.setHeader('Content-Type', contentType);
        res.setHeader('Cache-Control', 'public, max-age=3600');
        return res.end(Buffer.from(arrBuf));
      }
    } catch (_) {}
  }

  res.statusCode = 404;
  return res.end('Media not found');
};
