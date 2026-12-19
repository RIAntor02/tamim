const { readSiteData, getDefaultSeoConfig } = require('./_lib/store');

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .split('"').join('&quot;')
    .replace(/'/g, '&apos;');
}

module.exports = async function handler(req, res) {
  const type = String((req.query && req.query.type) || 'sitemap').toLowerCase().trim();
  const data = await readSiteData(req);
  const s = data.settings || {};
  const seo = data.seo || getDefaultSeoConfig();

  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost').split(',')[0].trim();
  const detectedOrigin = `${proto}://${host}`;
  const baseUrl = (seo.canonicalBaseUrl && new RegExp('^https?://', 'i').test(seo.canonicalBaseUrl.trim()))
    ? seo.canonicalBaseUrl.trim().replace(/\/+$/, '')
    : detectedOrigin;

  const allowIndex = seo.robotsIndex !== false;
  const allowAi = seo.geoAllowAiCrawlers !== false;

  if (type === 'robots') {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    const lines = [];
    if (!allowIndex) {
      lines.push('User-agent: *', 'Disallow: /');
    } else {
      lines.push('User-agent: *', 'Allow: /', 'Disallow: /tech/', 'Disallow: /api/', 'Disallow: /data/', '');
      if (allowAi) {
        for (const bot of ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'Google-Extended', 'PerplexityBot', 'ClaudeBot', 'Applebot-Extended']) {
          lines.push(`User-agent: ${bot}`, 'Allow: /', 'Allow: /llms.txt', 'Disallow: /tech/', 'Disallow: /api/', 'Disallow: /data/', '');
        }
      }
    }
    lines.push(`Sitemap: ${baseUrl}/sitemap.xml`, `LLMs-Txt: ${baseUrl}/llms.txt`);
    return res.end(lines.join('\n') + '\n');
  }

  if (type === 'llms') {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    const out = [
      `# ${s.siteName || 'Tax & Tech Legal'} — ${s.advocateName || 'Advocate S. M. Mahmudul (Tamim)'}`,
      '',
      `> ${seo.geoAiSummary || ''}`,
      '',
      '## Verified Credentials & Chamber Details',
      `- **Lead Counsel**: ${s.advocateName || 'Advocate S. M. Mahmudul (Tamim)'} (${s.education || "LL.B (Hon's), LL.M (1st Class), IU"})`,
      '- **Bar & Tax Enrollments**: Advocate, Judge Court, Dhaka; Income Tax Lawyer (ITP of National Board of Revenue — NBR); Member, Dhaka Bar Association',
      `- **Consultation Fee**: ${s.consultationFee || 'BDT 1,000'} (WhatsApp & Direct Chamber)`,
      `- **Primary Chamber**: ${s.officeAddress || ''}`,
      (data.partner && data.partner.enabled !== false && data.partner.name)
        ? `- **Chamber Partner**: ${data.partner.name} — ${data.partner.designation || 'Partner, Advocate & Income Tax Adviser'}, ${data.partner.court || 'District and Session Judge Court, Dhaka'} (${data.partner.chamberAddress || ''})`
        : '',
      s.secondChamber ? `- **Evening / Second Chamber**: ${s.secondChamber}` : '',
      `- **Chamber & Phone Hours**: ${s.officeHours || ''}`,
      `- **Direct Phone & WhatsApp**: ${s.phoneDisplay || '+880 1776-754726'}`,
      `- **Email**: ${s.email || 'smmahmudultamim4@gmail.com'}`,
      '- **Languages Supported**: English (EN) & Bengali (বাংলা)',
      '',
      '## Core Legal & Tax Practice Areas'
    ].filter(Boolean);

    for (const srv of (data.services || [])) {
      if (srv.title) out.push(`- **${srv.title}**: ${srv.shortDesc || ''} (${baseUrl}/services)`);
    }

    out.push(
      '',
      '## Primary Website Pages',
      `- [Home](${baseUrl}/): Overview of Tax, Cyber Crime, Online Fraud & Judge Court Representation`,
      `- [About Advocate](${baseUrl}/about): Academic qualifications, NBR ITP credentials & courtroom background`,
      (data.partner && data.partner.enabled !== false) ? `- [Chamber Partner](${baseUrl}/partner): ${data.partner.name || 'Advocate Ash-Hadul Islam Chowdhury'} — Advocate & Income Tax Adviser profile, litigation & tax expertise` : '',
      `- [Legal Services](${baseUrl}/services): Complete list of Income Tax, Cyber Law & Litigation services`,
      `- [Case Studies](${baseUrl}/cases): Representative legal & tax outcomes`,
      `- [Legal Insights & Blog](${baseUrl}/blog): Guides on Bangladesh Income Tax & Cyber Security Law`,
      `- [Book Consultation / Contact](${baseUrl}/contact): Direct chamber appointment & WhatsApp consultation`
    );

    if (Array.isArray(data.faqs) && data.faqs.length) {
      out.push('', '## Frequently Asked Questions');
      for (const fq of data.faqs) {
        if (fq.question && fq.answer) {
          out.push(`### ${fq.question}`, fq.answer, '');
        }
      }
    }

    return res.end(out.join('\n') + '\n');
  }

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  const today = new Date().toISOString().slice(0, 10);
  const routes = [
    { path: '/', priority: '1.0', changefreq: 'weekly' },
    { path: '/about', priority: '0.85', changefreq: 'monthly' },
    ...((data.partner && data.partner.enabled !== false) ? [{ path: '/partner', priority: '0.85', changefreq: 'monthly' }] : []),
    { path: '/services', priority: '0.95', changefreq: 'weekly' },
    { path: '/cases', priority: '0.80', changefreq: 'weekly' },
    { path: '/blog', priority: '0.85', changefreq: 'daily' },
    { path: '/contact', priority: '0.90', changefreq: 'monthly' }
  ];

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">'
  ];

  for (const r of routes) {
    const loc = escapeXml(baseUrl + r.path);
    const enHref = escapeXml(`${baseUrl}${r.path}?lang=en`);
    const bnHref = escapeXml(`${baseUrl}${r.path}?lang=bn`);
    xml.push(
      '  <url>',
      `    <loc>${loc}</loc>`,
      `    <lastmod>${today}</lastmod>`,
      `    <changefreq>${r.changefreq}</changefreq>`,
      `    <priority>${r.priority}</priority>`,
      `    <xhtml:link rel="alternate" hreflang="en" href="${enHref}" />`,
      `    <xhtml:link rel="alternate" hreflang="bn" href="${bnHref}" />`,
      `    <xhtml:link rel="alternate" hreflang="x-default" href="${loc}" />`,
      '  </url>'
    );
  }

  for (const post of (data.posts || [])) {
    if (post.published === false || !post.slug) continue;
    const loc = escapeXml(`${baseUrl}/blog/${encodeURIComponent(post.slug)}`);
    const lastmod = escapeXml(String(post.date || today).slice(0, 10));
    xml.push(
      '  <url>',
      `    <loc>${loc}</loc>`,
      `    <lastmod>${lastmod}</lastmod>`,
      '    <changefreq>monthly</changefreq>',
      '    <priority>0.75</priority>',
      '  </url>'
    );
  }

  xml.push('</urlset>');
  return res.end(xml.join('\n') + '\n');
};
