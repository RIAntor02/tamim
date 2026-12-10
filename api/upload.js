const crypto = require('crypto');
const path = require('path');
const {
  readSiteData,
  verifyAdminToken,
  sendJson,
  readRawBody
} = require('./_lib/store');

const ALLOWED_IMAGE_MIMES = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif'
};

const ALLOWED_VIDEO_MIMES = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  ogg: 'video/ogg'
};

function parseMultipart(buffer, contentType) {
  const match = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType || '');
  if (!match) return null;
  const boundary = match[1] || match[2];
  const delim = Buffer.from(`--${boundary}`);
  const parts = {};
  let pos = buffer.indexOf(delim);
  if (pos === -1) return null;

  while (pos !== -1) {
    pos += delim.length;
    if (buffer[pos] === 45 && buffer[pos + 1] === 45) break; // '--' end
    if (buffer[pos] === 13 && buffer[pos + 1] === 10) pos += 2;
    else if (buffer[pos] === 10) pos += 1;

    const next = buffer.indexOf(delim, pos);
    if (next === -1) break;

    let partBuf = buffer.subarray(pos, next);
    if (partBuf.length >= 2 && partBuf[partBuf.length - 2] === 13 && partBuf[partBuf.length - 1] === 10) {
      partBuf = partBuf.subarray(0, partBuf.length - 2);
    }

    const headerEnd = partBuf.indexOf('\r\n\r\n');
    if (headerEnd === -1) {
      pos = next;
      continue;
    }

    const headerStr = partBuf.subarray(0, headerEnd).toString('utf8');
    const dataBuf = partBuf.subarray(headerEnd + 4);
    const nameMatch = /name="([^"]+)"/i.exec(headerStr);
    const fileMatch = /filename="([^"]*)"/i.exec(headerStr);
    const typeMatch = /content-type:\s*([^\r\n]+)/i.exec(headerStr);

    if (nameMatch) {
      const fieldName = nameMatch[1];
      if (fileMatch) {
        parts[fieldName] = {
          filename: path.basename(fileMatch[1]),
          contentType: typeMatch ? typeMatch[1].trim().toLowerCase() : 'application/octet-stream',
          data: dataBuf
        };
      } else {
        parts[fieldName] = dataBuf.toString('utf8');
      }
    }
    pos = next;
  }

  return parts;
}

function matchesMagicBytes(ext, buf) {
  if (!buf || buf.length < 12) return false;
  if (ext === 'jpg' || ext === 'jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (ext === 'png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (ext === 'gif') {
    const hdr = buf.subarray(0, 6).toString('ascii');
    return hdr === 'GIF87a' || hdr === 'GIF89a';
  }
  if (ext === 'webp') {
    return buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  if (ext === 'mp4' || ext === 'mov') {
    return buf.subarray(4, 8).toString('ascii') === 'ftyp';
  }
  if (ext === 'webm') {
    return buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
  }
  if (ext === 'ogg') {
    return buf.subarray(0, 4).toString('ascii') === 'OggS';
  }
  return false;
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  let rawBuf;
  try {
    rawBuf = await readRawBody(req, 4.5 * 1024 * 1024);
  } catch (_) {
    return sendJson(res, 413, { error: 'File too large for Vercel serverless request limit (max 4.5MB). Use Vercel Blob or paste a direct image/video URL.' });
  }

  const parts = parseMultipart(rawBuf, req.headers['content-type']);
  if (!parts) {
    return sendJson(res, 400, { error: 'Invalid multipart upload payload' });
  }

  const current = await readSiteData();
  const token = String(req.headers['x-admin-auth'] || parts.token || '').trim();
  const ua = req.headers['user-agent'] || '';

  if (!verifyAdminToken(token, ua, current)) {
    return sendJson(res, 401, { error: 'Unauthorized' });
  }

  const file = parts.file;
  if (!file || !file.data || !file.filename) {
    return sendJson(res, 400, { error: 'No valid file uploaded' });
  }

  const ext = path.extname(file.filename).replace(/^\./, '').toLowerCase();
  const isImage = Boolean(ALLOWED_IMAGE_MIMES[ext]);
  const isVideo = Boolean(ALLOWED_VIDEO_MIMES[ext]);

  if (!isImage && !isVideo) {
    return sendJson(res, 400, { error: 'Only JPG, PNG, WEBP, GIF images or MP4/WEBM videos are allowed' });
  }

  if (!matchesMagicBytes(ext, file.data)) {
    return sendJson(res, 400, { error: 'Security blocked: file content does not match its extension.' });
  }

  const mime = isImage ? ALLOWED_IMAGE_MIMES[ext] : ALLOWED_VIDEO_MIMES[ext];
  const prefix = isVideo ? 'video-' : 'upload-';
  const filename = `${prefix}${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;

  const blobToken = process.env.BLOB_READ_WRITE_TOKEN;
  if (blobToken) {
    try {
      const uploadRes = await fetch(`https://blob.vercel-storage.com/uploads/${filename}`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${blobToken}`,
          'Content-Type': mime,
          'x-content-type': mime,
          'x-api-version': '7'
        },
        body: file.data
      });
      const blobJson = await uploadRes.json().catch(() => null);
      if (uploadRes.ok && blobJson && blobJson.url) {
        return sendJson(res, 200, {
          success: true,
          type: isVideo ? 'video' : 'image',
          url: blobJson.url
        });
      }
    } catch (_) {}
  }

  if (isImage && file.data.length <= 1.5 * 1024 * 1024) {
    const dataUrl = `data:${mime};base64,${file.data.toString('base64')}`;
    return sendJson(res, 200, {
      success: true,
      type: 'image',
      url: dataUrl
    });
  }

  return sendJson(res, 400, {
    error: 'Large file/video uploads require BLOB_READ_WRITE_TOKEN (Vercel Blob) or pasting an external URL / Google Drive link.'
  });
};
