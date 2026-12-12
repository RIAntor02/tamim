const fs = require('fs');
const path = require('path');
const { readSiteData } = require('./_lib/store');

module.exports = async function handler(req, res) {
  try {
    const data = await readSiteData(req);
    const logoUrl = String((data && data.settings && data.settings.logoUrl) || '').trim();

    if (logoUrl.startsWith('data:image/')) {
      const m = logoUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (m) {
        const mime = m[1];
        const buf = Buffer.from(m[2], 'base64');
        res.statusCode = 200;
        res.setHeader('Content-Type', mime);
        res.setHeader('Cache-Control', 'public, max-age=300');
        return res.end(buf);
      }
    }

    if (new RegExp('^https?://', 'i').test(logoUrl)) {
      res.statusCode = 302;
      res.setHeader('Location', logoUrl);
      return res.end();
    }

    const svgPath = path.join(process.cwd(), 'images', 'site-logo.svg');
    if (fs.existsSync(svgPath)) {
      const svg = fs.readFileSync(svgPath);
      res.statusCode = 200;
      res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.end(svg);
    }
  } catch (_) {}

  const icoPath = path.join(process.cwd(), 'favicon.ico');
  if (fs.existsSync(icoPath)) {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'image/x-icon');
    return res.end(fs.readFileSync(icoPath));
  }

  res.statusCode = 404;
  res.end('');
};
