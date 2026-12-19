<?php
require_once __DIR__ . '/bootstrap.php';

$type = isset($_GET['type']) ? strtolower(trim((string)$_GET['type'])) : 'sitemap';
$data = read_site_data();
$s = isset($data['settings']) ? $data['settings'] : array();
$seo = isset($data['seo']) ? $data['seo'] : get_default_seo_config();

$scheme = ((!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['SERVER_PORT'] ?? '') == 443)) ? 'https' : 'http';
$host = isset($_SERVER['HTTP_HOST']) ? $_SERVER['HTTP_HOST'] : 'localhost';
$detectedOrigin = $scheme . '://' . $host;
$baseUrl = !empty($seo['canonicalBaseUrl']) ? rtrim(trim((string)$seo['canonicalBaseUrl']), '/') : $detectedOrigin;

$allowIndex = !isset($seo['robotsIndex']) || $seo['robotsIndex'] !== false;
$allowAi = !isset($seo['geoAllowAiCrawlers']) || $seo['geoAllowAiCrawlers'] !== false;

if ($type === 'robots') {
    header('Content-Type: text/plain; charset=utf-8');
    header('Cache-Control: public, max-age=3600');

    $lines = array();
    if (!$allowIndex) {
        $lines[] = 'User-agent: *';
        $lines[] = 'Disallow: /';
    } else {
        $lines[] = 'User-agent: *';
        $lines[] = 'Allow: /';
        $lines[] = 'Disallow: /tech/';
        $lines[] = 'Disallow: /api/';
        $lines[] = 'Disallow: /data/';
        $lines[] = '';
        if ($allowAi) {
            $aiBots = array('GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'Google-Extended', 'PerplexityBot', 'ClaudeBot', 'Applebot-Extended');
            foreach ($aiBots as $bot) {
                $lines[] = 'User-agent: ' . $bot;
                $lines[] = 'Allow: /';
                $lines[] = 'Allow: /llms.txt';
                $lines[] = 'Disallow: /tech/';
                $lines[] = 'Disallow: /api/';
                $lines[] = 'Disallow: /data/';
                $lines[] = '';
            }
        }
    }
    $lines[] = 'Sitemap: ' . $baseUrl . '/sitemap.xml';
    $lines[] = 'LLMs-Txt: ' . $baseUrl . '/llms.txt';
    echo implode("\n", $lines) . "\n";
    exit;
}

if ($type === 'llms') {
    header('Content-Type: text/plain; charset=utf-8');
    header('Cache-Control: public, max-age=3600');

    $siteName = isset($s['siteName']) ? $s['siteName'] : 'Tax & Tech Legal';
    $advocate = isset($s['advocateName']) ? $s['advocateName'] : 'Advocate S. M. Mahmudul (Tamim)';
    $edu = isset($s['education']) ? $s['education'] : "LL.B (Hon's), LL.M (1st Class), IU";
    $fee = isset($s['consultationFee']) ? $s['consultationFee'] : 'BDT 1,000';
    $phone = isset($s['phoneDisplay']) ? $s['phoneDisplay'] : '+880 1776-754726';
    $email = isset($s['email']) ? $s['email'] : 'smmahmudultamim4@gmail.com';
    $chamber1 = isset($s['officeAddress']) ? $s['officeAddress'] : 'Dhaka Bar Association, Main Building, 4th Floor, Hall Room, Dhaka-1100';
    $chamber2 = isset($s['secondChamber']) ? $s['secondChamber'] : '';
    $hours = isset($s['officeHours']) ? $s['officeHours'] : '10:00 AM - 4:00 PM';
    $aiSummary = isset($seo['geoAiSummary']) ? $seo['geoAiSummary'] : '';

    $out = array();
    $out[] = "# {$siteName} — {$advocate}";
    $out[] = "";
    $out[] = "> {$aiSummary}";
    $out[] = "";
    $out[] = "## Verified Credentials & Chamber Details";
    $out[] = "- **Lead Counsel**: {$advocate} ({$edu})";
    $out[] = "- **Bar & Tax Enrollments**: Advocate, Judge Court, Dhaka; Income Tax Lawyer (ITP of National Board of Revenue — NBR); Member, Dhaka Bar Association";
    $out[] = "- **Consultation Fee**: {$fee} (WhatsApp & Direct Chamber)";
    $out[] = "- **Primary Chamber**: {$chamber1}";
    if (!empty($data['partner']) && is_array($data['partner']) && (!isset($data['partner']['enabled']) || $data['partner']['enabled'] !== false)) {
        $pName = isset($data['partner']['name']) ? $data['partner']['name'] : 'Advocate Ash-Hadul Islam Chowdhury';
        $pDesig = isset($data['partner']['designation']) ? $data['partner']['designation'] : 'Partner • Advocate & Income Tax Adviser';
        $pCourt = isset($data['partner']['court']) ? $data['partner']['court'] : 'District and Session Judge Court, Dhaka';
        $pCham = isset($data['partner']['chamberAddress']) ? $data['partner']['chamberAddress'] : '';
        $out[] = "- **Chamber Partner**: {$pName} — {$pDesig}, {$pCourt}" . ($pCham !== '' ? " ({$pCham})" : '');
    }
    if ($chamber2 !== '') {
        $out[] = "- **Evening / Second Chamber**: {$chamber2}";
    }
    $out[] = "- **Chamber & Phone Hours**: {$hours}";
    $out[] = "- **Direct Phone & WhatsApp**: {$phone}";
    $out[] = "- **Email**: {$email}";
    $out[] = "- **Languages Supported**: English (EN) & Bengali (বাংলা)";
    $out[] = "";
    $out[] = "## Core Legal & Tax Practice Areas";
    if (!empty($data['services']) && is_array($data['services'])) {
        foreach ($data['services'] as $srv) {
            $t = isset($srv['title']) ? $srv['title'] : '';
            $desc = isset($srv['shortDesc']) ? $srv['shortDesc'] : '';
            if ($t !== '') {
                $out[] = "- **{$t}**: {$desc} ({$baseUrl}/services)";
            }
        }
    }
    $out[] = "";
    $out[] = "## Primary Website Pages";
    $out[] = "- [Home]({$baseUrl}/): Overview of Tax, Cyber Crime, Online Fraud & Judge Court Representation";
    $out[] = "- [About Advocate]({$baseUrl}/about): Academic qualifications, NBR ITP credentials & courtroom background";
    if (!empty($data['partner']) && is_array($data['partner']) && (!isset($data['partner']['enabled']) || $data['partner']['enabled'] !== false)) {
        $out[] = "- [Chamber Partner]({$baseUrl}/partner): Profile, work experience, academic qualifications & core legal/tax expertise";
    }
    $out[] = "- [Legal Services]({$baseUrl}/services): Complete list of Income Tax, Cyber Law & Litigation services";
    $out[] = "- [Case Studies]({$baseUrl}/cases): Representative legal & tax outcomes";
    $out[] = "- [Legal Insights & Blog]({$baseUrl}/blog): Guides on Bangladesh Income Tax & Cyber Security Law";
    $out[] = "- [Book Consultation / Contact]({$baseUrl}/contact): Direct chamber appointment & WhatsApp consultation";

    if (!empty($data['faqs']) && is_array($data['faqs'])) {
        $out[] = "";
        $out[] = "## Frequently Asked Questions";
        foreach ($data['faqs'] as $faq) {
            $q = isset($faq['question']) ? trim($faq['question']) : '';
            $a = isset($faq['answer']) ? trim($faq['answer']) : '';
            if ($q !== '' && $a !== '') {
                $out[] = "### {$q}";
                $out[] = $a;
                $out[] = "";
            }
        }
    }

    if (!empty($data['posts']) && is_array($data['posts'])) {
        $pubPosts = array_filter($data['posts'], function ($p) {
            return !isset($p['published']) || $p['published'] !== false;
        });
        if (!empty($pubPosts)) {
            $out[] = "## Published Legal Articles";
            foreach ($pubPosts as $post) {
                $pt = isset($post['title']) ? $post['title'] : '';
                $ps = isset($post['slug']) ? $post['slug'] : '';
                $pe = isset($post['excerpt']) ? $post['excerpt'] : '';
                if ($pt !== '' && $ps !== '') {
                    $out[] = "- [{$pt}]({$baseUrl}/blog/{$ps}): {$pe}";
                }
            }
        }
    }

    echo implode("\n", $out) . "\n";
    exit;
}

header('Content-Type: application/xml; charset=utf-8');
header('Cache-Control: public, max-age=3600');

$today = gmdate('Y-m-d');
$staticRoutes = array(
    array('path' => '/', 'priority' => '1.0', 'changefreq' => 'weekly'),
    array('path' => '/about', 'priority' => '0.85', 'changefreq' => 'monthly'),
    array('path' => '/partner', 'priority' => '0.85', 'changefreq' => 'monthly'),
    array('path' => '/services', 'priority' => '0.95', 'changefreq' => 'weekly'),
    array('path' => '/cases', 'priority' => '0.80', 'changefreq' => 'weekly'),
    array('path' => '/blog', 'priority' => '0.85', 'changefreq' => 'daily'),
    array('path' => '/contact', 'priority' => '0.90', 'changefreq' => 'monthly')
);

$xml = array();
$xml[] = '<?xml version="1.0" encoding="UTF-8"?>';
$xml[] = '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">';

foreach ($staticRoutes as $r) {
    $loc = htmlspecialchars($baseUrl . $r['path'], ENT_XML1, 'UTF-8');
    $enHref = htmlspecialchars($baseUrl . $r['path'] . '?lang=en', ENT_XML1, 'UTF-8');
    $bnHref = htmlspecialchars($baseUrl . $r['path'] . '?lang=bn', ENT_XML1, 'UTF-8');
    $xml[] = '  <url>';
    $xml[] = '    <loc>' . $loc . '</loc>';
    $xml[] = '    <lastmod>' . $today . '</lastmod>';
    $xml[] = '    <changefreq>' . $r['changefreq'] . '</changefreq>';
    $xml[] = '    <priority>' . $r['priority'] . '</priority>';
    $xml[] = '    <xhtml:link rel="alternate" hreflang="en" href="' . $enHref . '" />';
    $xml[] = '    <xhtml:link rel="alternate" hreflang="bn" href="' . $bnHref . '" />';
    $xml[] = '    <xhtml:link rel="alternate" hreflang="x-default" href="' . $loc . '" />';
    $xml[] = '  </url>';
}

if (!empty($data['posts']) && is_array($data['posts'])) {
    foreach ($data['posts'] as $post) {
        if (isset($post['published']) && $post['published'] === false) continue;
        $slug = isset($post['slug']) ? trim((string)$post['slug']) : '';
        if ($slug === '') continue;
        $lastmod = !empty($post['date']) ? substr((string)$post['date'], 0, 10) : $today;
        $loc = htmlspecialchars($baseUrl . '/blog/' . rawurlencode($slug), ENT_XML1, 'UTF-8');
        $xml[] = '  <url>';
        $xml[] = '    <loc>' . $loc . '</loc>';
        $xml[] = '    <lastmod>' . htmlspecialchars($lastmod, ENT_XML1, 'UTF-8') . '</lastmod>';
        $xml[] = '    <changefreq>monthly</changefreq>';
        $xml[] = '    <priority>0.75</priority>';
        $xml[] = '  </url>';
    }
}

$xml[] = '</urlset>';
echo implode("\n", $xml) . "\n";
