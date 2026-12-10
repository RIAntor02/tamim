const { readSiteData, getDefaultSeoConfig } = require('./_lib/store');

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

module.exports = async function handler(req, res) {
  const urlObj = new URL(req.url, `https://${req.headers.host || 'localhost'}`);
  const type = String((req.query && req.query.type) || urlObj.searchParams.get('type') || 'sitemap')
    .trim()
    .toLowerCase();

  const data = await readSiteData();
  const s = data.settings || {};
  const seo = data.seo || getDefaultSeoConfig();

  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim() || 'https';
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost').split(',')[0].trim();
  const detectedOrigin = `${proto}://${host}`;
  const baseUrl = seo.canonicalBaseUrl && String(seo.canonicalBaseUrl).trim()
    ? String(seo.canonicalBaseUrl).trim().replace(/\/+$/, '')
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
      lines.push(
        'User-agent: *',
        'Allow: /',
        'Disallow: /tech/',
        'Disallow: /api/',
        'Disallow: /data/',
        ''
      );
      if (allowAi) {
        const aiBots = ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'Google-Extended', 'PerplexityBot', 'ClaudeBot', 'Applebot-Extended'];
        for (const bot of aiBots) {
          lines.push(
            `User-agent: ${bot}`,
            'Allow: /',
            'Allow: /llms.txt',
            'Disallow: /tech/',
            'Disallow: /api/',
            'Disallow: /data/',
            ''
          );
        }
      }
    }
    lines.push(`Sitemap: ${baseUrl}/sitemap.xml`);
    lines.push(`LLMs-Txt: ${baseUrl}/llms.txt`);
    return res.end(lines.join('\n') + '\n');
  }

  if (type === 'llms') {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');

    const siteName = s.siteName || 'Tax & Tech Legal';
    const advocate = s.advocateName || 'Advocate S. M. Mahmudul (Tamim)';
    const edu = s.education || "LL.B (Hon's), LL.M (1st Class), IU";
    const fee = s.consultationFee || 'BDT 1,000';
    const phone = s.phoneDisplay || '+880 1776-754726';
    const email = s.email || 'smmahmudultamim4@gmail.com';
    const chamber1 = s.officeAddress || 'Dhaka Bar Association, Main Building, 4th Floor, Hall Room, Dhaka-1100';
    const chamber2 = s.secondChamber || '';
    const hours = s.officeHours || '10:00 AM - 4:00 PM';
    const aiSummary = seo.geoAiSummary || '';

    const out = [
      `# ${siteName} — ${advocate}`,
      '',
      `> ${aiSummary}`,
      '',
      '## Verified Credentials & Chamber Details',
      `- **Lead Counsel**: ${advocate} (${edu})`,
      '- **Bar & Tax Enrollments**: Advocate, Judge Court, Dhaka; Income Tax Lawyer (ITP of National Board of Revenue — NBR); Member, Dhaka Bar Association',
      `- **Consultation Fee**: ${fee} (WhatsApp & Direct Chamber)`,
      `- **Primary Chamber**: ${chamber1}`
    ];
    if (chamber2) {
      out.push(`- **Evening / Second Chamber**: ${chamber2}`);
    }
    out.push(
      `- **Chamber & Phone Hours**: ${hours}`,
      `- **Direct Phone & WhatsApp**: ${phone}`,
      `- **Email**: ${email}`,
      '- **Languages Supported**: English (EN) & Bengali (বাংলা)',
      '',
      '## Core Legal & Tax Practice Areas'
    );

    if (Array.isArray(data.services)) {
      for (const srv of data.services) {
        if (srv && srv.title) {
          out.push(`- **${srv.title}**: ${srv.shortDesc || ''} (${baseUrl}/services)`);
        }
      }
    }

    out.push(
      '',
      '## Primary Website Pages',
      `- [Home](${baseUrl}/): Overview of Tax, Cyber Crime, Online Fraud & Judge Court Representation`,
      `- [About Advocate](${baseUrl}/about): Academic qualifications, NBR ITP credentials & courtroom background`,
      `- [Legal Services](${baseUrl}/services): Complete list of Income Tax, Cyber Law & Litigation services`,
      `- [Case Studies](${baseUrl}/cases): Representative legal & tax outcomes`,
      `- [Legal Insights & Blog](${baseUrl}/blog): Guides on Bangladesh Income Tax & Cyber Security Law`,
      `- [Book Consultation / Contact](${baseUrl}/contact): Direct chamber appointment & WhatsApp consultation`
    );

    if (Array.isArray(data.faqs) && data.faqs.length) {
      out.push('', '## Frequently Asked Questions');
      for (const faq of data.faqs) {
        const q = String((faq && faq.question) || '').trim();
        const a = String((faq && faq.answer) || '').trim();
        if (q && a) {
          out.push(`### ${q}`, a, '');
        }
      }
    }

    if (Array.isArray(data.posts)) {
      const pubPosts = data.posts.filter((p) => p && p.published !== false);
      if (pubPosts.length) {
        out.push('## Published Legal Articles');
        for (const post of pubPosts) {
          if (post.title && post.slug) {
            out.push(`- [${post.title}](${baseUrl}/blog/${post.slug}): ${post.excerpt || ''}`);
          }
        }
      }
    }

    return res.end(out.join('\n') + '\n');
  }

  // Default: sitemap.xml
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');

  const today = new Date().toISOString().slice(0, 10);
  const staticRoutes = [
    { path: '/', priority: '1.0', changefreq: 'weekly' },
    { path: '/about', priority: '0.85', changefreq: 'monthly' },
    { path: '/services', priority: '0.95', changefreq: 'weekly' },
    { path: '/cases', priority: '0.80', changefreq: 'weekly' },
    { path: '/blog', priority: '0.85', changefreq: 'daily' },
    { path: '/contact', priority: '0.90', changefreq: 'monthly' }
  ];

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">'
  ];

  for (const r of staticRoutes) {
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

  if (Array.isArray(data.posts)) {
    for (const post of data.posts) {
      if (!post || post.published === false) continue;
      const slug = String(post.slug || '').trim();
      if (!slug) continue;
      const lastmod = post.date ? String(post.date).slice(0, 10) : today;
      const loc = escapeXml(`${baseUrl}/blog/${encodeURIComponent(slug)}`);
      xml.push(
        '  <url>',
        `    <loc>${loc}</loc>`,
        `    <lastmod>${escapeXml(lastmod)}</lastmod>`,
        '    <changefreq>monthly</changefreq>',
        '    <priority>0.75</priority>',
        '  </url>'
      );
    }
  }

  xml.push('</urlset>');
  return res.end(xml.join('\n') + '\n');
};
