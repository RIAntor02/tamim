const path = require('path');
const crypto = require('crypto');
const {
  readSiteData,
  verifyAdminToken,
  getAdminTokenFromRequest,
  sendJson,
  getGitHubConfig,
  putGitHubFile
} = require('./_lib/store');

const MIME_MAP = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  ogg: 'video/ogg'
};

function parseMultipart(buffer, boundary) {
  const boundaryBuf = Buffer.from('--' + boundary);
  const parts = [];
  let start = buffer.indexOf(boundaryBuf);
  while (start !== -1) {
    const next = buffer.indexOf(boundaryBuf, start + boundaryBuf.length);
    if (next === -1) break;
    let slice = buffer.subarray(start + boundaryBuf.length, next);
    if (slice.subarray(0, 2).toString() === '\r\n') slice = slice.subarray(2);
    if (slice.subarray(slice.length - 2).toString() === '\r\n') slice = slice.subarray(0, slice.length - 2);
    const headerEnd = slice.indexOf(Buffer.from('\r\n\r\n'));
    if (headerEnd !== -1) {
      const headerStr = slice.subarray(0, headerEnd).toString('utf8');
      const content = slice.subarray(headerEnd + 4);
      const dispMatch = headerStr.match(/Content-Disposition:\s*form-data;\s*name="([^"]+)"(?:;\s*filename="([^"]*)")?/i);
      if (dispMatch) {
        parts.push({
          name: dispMatch[1],
          filename: dispMatch[2] || '',
          data: content
        });
      }
    }
    start = next;
  }
  return parts;
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  const contentType = String(req.headers['content-type'] || '');
  const bMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
  if (!bMatch) {
    return sendJson(res, 400, { error: 'Expected multipart/form-data upload' });
  }
  const boundary = (bMatch[1] || bMatch[2]).trim();

  const chunks = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    totalBytes += chunk.length;
    if (totalBytes > 4.5 * 1024 * 1024) {
      return sendJson(res, 413, { error: 'File too large for serverless upload (max 4.5MB). For large videos, paste a Google Drive or YouTube link.' });
    }
    chunks.push(chunk);
  }
  const rawBody = Buffer.concat(chunks);
  const parts = parseMultipart(rawBody, boundary);

  const tokenPart = parts.find((p) => p.name === 'token');
  const token = getAdminTokenFromRequest(req) || (tokenPart ? tokenPart.data.toString('utf8').trim() : '');

  const current = await readSiteData(req);
  if (!verifyAdminToken(token, current)) {
    return sendJson(res, 401, { error: 'Unauthorized — please login again' });
  }

  const filePart = parts.find((p) => p.name === 'file' && p.filename);
  if (!filePart || !filePart.data || filePart.data.length === 0) {
    return sendJson(res, 400, { error: 'No valid file uploaded' });
  }

  const ext = path.extname(filePart.filename).replace('.', '').toLowerCase();
  const mime = MIME_MAP[ext];
  if (!mime) {
    return sendJson(res, 400, { error: 'Only JPG, PNG, WEBP, GIF, SVG images or MP4/WEBM videos are allowed' });
  }

  const isVideo = mime.startsWith('video/');
  const safeName = `${isVideo ? 'video' : 'upload'}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}.${ext}`;

  const gh = getGitHubConfig(req);
  if (gh && gh.token && gh.repo) {
    const ghUpload = await putGitHubFile(
      `uploads/${safeName}`,
      filePart.data,
      `chore(media): upload ${safeName} from /tech admin panel`,
      req
    );
    if (ghUpload.ok) {
      return sendJson(res, 200, {
        success: true,
        type: isVideo ? 'video' : 'image',
        url: `/uploads/${safeName}`,
        storage: 'github'
      });
    }
  }

  if (process.env.BLOB_READ_WRITE_TOKEN) {
    try {
      const blobRes = await fetch(`https://blob.vercel-storage.com/${safeName}`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${process.env.BLOB_READ_WRITE_TOKEN}`,
          'x-content-type': mime,
          'x-api-version': '7'
        },
        body: filePart.data
      });
      if (blobRes.ok) {
        const blobJson = await blobRes.json();
        if (blobJson && blobJson.url) {
          return sendJson(res, 200, {
            success: true,
            type: isVideo ? 'video' : 'image',
            url: blobJson.url,
            storage: 'blob'
          });
        }
      }
    } catch (_) {}
  }

  if (filePart.data.length > 1.8 * 1024 * 1024) {
    return sendJson(res, 400, { error: 'Please upload an image under 1.8MB (or enable GitHub Sync / Vercel Blob).' });
  }

  const dataUrl = `data:${mime};base64,${filePart.data.toString('base64')}`;
  return sendJson(res, 200, {
    success: true,
    type: isVideo ? 'video' : 'image',
    url: dataUrl,
    storage: 'inline'
  });
};
