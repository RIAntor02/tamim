(function () {
  const esc = window.escHtml;
  const icon = window.renderIcon;
  const logo = window.brandLogoSvg;

  const ACCENTS = {
    blue:    { bar: 'bg-[#1D4ED8]', chipBg: 'bg-[#EDF3FC]', chipText: 'text-[#1E3A8A]', chipBorder: 'border-[#C7D8F4]' },
    amber:   { bar: 'bg-[#B47B1E]', chipBg: 'bg-[#FBF4E4]', chipText: 'text-[#8A5A10]', chipBorder: 'border-[#EAD3A0]' },
    teal:    { bar: 'bg-[#0F766E]', chipBg: 'bg-[#EAF6F4]', chipText: 'text-[#115E59]', chipBorder: 'border-[#B8DFDA]' },
    rose:    { bar: 'bg-[#9F1239]', chipBg: 'bg-[#FBEFF2]', chipText: 'text-[#881337]', chipBorder: 'border-[#F0C2CE]' },
    indigo:  { bar: 'bg-[#4338CA]', chipBg: 'bg-[#F0F0FC]', chipText: 'text-[#312E81]', chipBorder: 'border-[#CFCFF2]' },
    emerald: { bar: 'bg-[#047857]', chipBg: 'bg-[#ECF6F1]', chipText: 'text-[#065F46]', chipBorder: 'border-[#B7DFCC]' }
  };
  const ACCENT_CYCLE = ['blue', 'amber', 'teal', 'rose', 'indigo', 'emerald'];

  function getAccent(key, idx = 0) {
    return ACCENTS[key] || ACCENTS[ACCENT_CYCLE[idx % ACCENT_CYCLE.length]];
  }

  function getInitialLang() {
    try {
      const params = new URLSearchParams(window.location.search);
      const qLang = params.get('lang');
      if (qLang === 'bn' || qLang === 'en') {
        localStorage.setItem('ttd_lang', qLang);
        return qLang;
      }
      const saved = localStorage.getItem('ttd_lang');
      if (saved === 'bn' || saved === 'en') return saved;
    } catch (_) {}
    return 'en';
  }

  let state = {
    lang: getInitialLang(),
    rawData: JSON.parse(JSON.stringify(window.DEFAULT_SITE_DATA)),
    data: JSON.parse(JSON.stringify(window.DEFAULT_SITE_DATA)),
    path: normalizePath(window.location.pathname),
    mobileMenuOpen: false,
    mobileServicesOpen: false,
    mobileCasesOpen: false,
    mobileBlogOpen: false,
    openFaqId: null,
    caseFilter: 'all',
    activeCase: null,
    blogFilter: 'all',
    blogSearch: '',
    consultOpen: false,
    consultService: '',
    consultSubmitted: false,
    consultLastForm: null,
    lastConsultWaUrl: '',
    callModalOpen: false,
    videoOpen: false,
    contactSubmitted: false,
    lastContactWaUrl: ''
  };

  function syncLocalizedData() {
    if (window.TTD_I18N && window.TTD_I18N.getLocalizedData) {
      state.data = window.TTD_I18N.getLocalizedData(state.rawData, state.lang);
    } else {
      state.data = state.rawData;
    }
    document.documentElement.lang = state.lang === 'bn' ? 'bn' : 'en';
  }

  function t(key) {
    const dict = window.TTD_I18N?.ui?.[state.lang] || window.TTD_I18N?.ui?.en || {};
    return dict[key] || window.TTD_I18N?.ui?.en?.[key] || key;
  }

  function setLanguage(nextLang) {
    if (nextLang !== 'en' && nextLang !== 'bn') return;
    if (state.lang === nextLang) return;
    state.lang = nextLang;
    try { localStorage.setItem('ttd_lang', nextLang); } catch (_) {}
    syncLocalizedData();
    closeMega();
    // Preserve activeCase translation if case modal is open
    if (state.activeCase) {
      const updated = (state.data.cases || []).find(c => c.id === state.activeCase.id);
      if (updated) state.activeCase = updated;
    }
    const scrollY = window.scrollY;
    applyThemeAndMeta();
    mountShell();
    renderMainOnly(false);
    window.scrollTo(0, scrollY);
  }

  let shellMounted = false;
  let activeMega = null;
  let megaLocked = false;
  let megaCloseTimer = null;

  function triggerRouteProgress() {
    const bar = document.getElementById('route-progress-bar');
    if (!bar) return;
    bar.style.transition = 'none';
    bar.style.width = '0%';
    bar.style.opacity = '1';
    requestAnimationFrame(() => {
      bar.style.transition = 'width 240ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease';
      bar.style.width = '100%';
      setTimeout(() => {
        bar.style.opacity = '0';
        setTimeout(() => { bar.style.width = '0%'; }, 240);
      }, 250);
    });
  }

  function setMegaState(key, locked) {
    clearTimeout(megaCloseTimer);
    activeMega = key;
    megaLocked = !!locked;

    document.querySelectorAll('[data-mega-panel]').forEach(panel => {
      if (panel.getAttribute('data-mega-panel') === activeMega) {
        panel.classList.add('is-open');
      } else {
        panel.classList.remove('is-open');
      }
    });

    document.querySelectorAll('[data-mega-btn]').forEach(btn => {
      const isOpen = btn.getAttribute('data-mega-btn') === activeMega;
      btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      const chev = btn.querySelector('.mega-chev');
      if (chev) chev.style.transform = isOpen ? 'rotate(180deg)' : 'rotate(0deg)';
    });

    const megaBg = document.getElementById('mega-backdrop');
    if (megaBg) megaBg.classList.toggle('is-open', Boolean(activeMega));
  }

  function closeMega() {
    setMegaState(null, false);
  }

  function scheduleMegaClose() {
    if (megaLocked) return;
    clearTimeout(megaCloseTimer);
    megaCloseTimer = setTimeout(() => {
      if (!megaLocked) closeMega();
    }, 180);
  }

  document.addEventListener('click', (e) => {
    if (!activeMega) return;
    const headerEl = document.getElementById('site-header');
    if (headerEl && !headerEl.contains(e.target)) closeMega();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (activeMega) closeMega();
    if (state.videoOpen || state.callModalOpen || state.consultOpen || state.activeCase) {
      state.videoOpen = false;
      state.callModalOpen = false;
      state.consultOpen = false;
      state.activeCase = null;
      renderModalsOnly();
    }
  });

  function normalizePath(p) {
    if (!p || p === '/index.html') return '/';
    const clean = p.replace(/\/+$/, '');
    return clean === '' ? '/' : clean;
  }

  function upsertMetaTag(attrName, attrVal, content) {
    if (!content) return;
    let el = document.head.querySelector(`meta[${attrName}="${attrVal}"]`);
    if (!el) {
      el = document.createElement('meta');
      el.setAttribute(attrName, attrVal);
      document.head.appendChild(el);
    }
    el.setAttribute('content', String(content));
  }

  function upsertLinkTag(rel, hreflang, href) {
    if (!href) return;
    const selector = hreflang
      ? `link[rel="${rel}"][hreflang="${hreflang}"]`
      : `link[rel="${rel}"]:not([hreflang])`;
    let el = document.head.querySelector(selector);
    if (!el) {
      el = document.createElement('link');
      el.setAttribute('rel', rel);
      if (hreflang) el.setAttribute('hreflang', hreflang);
      document.head.appendChild(el);
    }
    el.setAttribute('href', String(href));
  }

  function resolveAbsoluteUrl(pathOrUrl, baseOrigin) {
    const val = String(pathOrUrl || '').trim();
    if (!val) return baseOrigin + '/';
    if (/^https?:\/\//i.test(val)) return val;
    return baseOrigin + (val.startsWith('/') ? val : '/' + val);
  }

  function applyThemeAndMeta() {
    const s = state.data.settings || state.rawData.settings || {};
    const seo = state.rawData.seo || {};
    const an = state.rawData.analytics || {};
    const isBn = state.lang === 'bn';

    const rawLogo = String(s.logoUrl || '').trim();
    const isDefaultLogo = !rawLogo || rawLogo === 'default' || rawLogo === 'inline-svg' || rawLogo === '/images/site-logo.svg';
    window.__TTD_LOGO_URL = isDefaultLogo ? '' : rawLogo;
    const favHref = isDefaultLogo ? '/favicon.svg' : rawLogo;
    const favEl = document.getElementById('site-favicon');
    if (favEl) favEl.setAttribute('href', favHref);
    const appleEl = document.getElementById('site-apple-icon');
    if (appleEl) appleEl.setAttribute('href', isDefaultLogo ? '/images/site-logo.svg' : rawLogo);

    if (window.applyLegalTheme) window.applyLegalTheme(s.accentTheme || 'editorial-gold');

    const baseOrigin = (seo.canonicalBaseUrl && /^https?:\/\//i.test(seo.canonicalBaseUrl.trim()))
      ? seo.canonicalBaseUrl.trim().replace(/\/+$/, '')
      : window.location.origin;

    const currentPath = state.path || '/';
    const canonicalUrl = baseOrigin + currentPath;
    const enAltUrl = canonicalUrl + '?lang=en';
    const bnAltUrl = canonicalUrl + '?lang=bn';

    let pageTitle = seo.seoTitle || s.seoTitle || 'Tax & Tech Legal | Advocate S. M. Mahmudul (Tamim)';
    let pageDesc = seo.seoDescription || s.seoDescription || '';
    let ogType = 'website';
    let ogImage = resolveAbsoluteUrl(seo.ogImage || '/images/hero-banner.jpg', baseOrigin);
    let activePost = null;

    if (currentPath === '/about') {
      pageTitle = isBn
        ? `আমাদের সম্পর্কে | ${s.advocateName || 'অ্যাডভোকেট এস এম মাহমুদুল (তামিম)'} ও পার্টনার — ${s.siteName || 'Tax & Tech Legal'}`
        : `About ${s.advocateName || 'Advocate S. M. Mahmudul (Tamim)'} & Partner | ${s.siteName || 'Tax & Tech Legal'}`;
      pageDesc = (state.data.aboutPage && state.data.aboutPage.subtitle) || pageDesc;
    } else if (currentPath === '/partner' || currentPath.startsWith('/partner/')) {
      const pr = state.data.partner || {};
      pageTitle = isBn
        ? `${pr.name || 'অ্যাডভোকেট আশ-হাদুল ইসলাম চৌধুরী'} — ${pr.designation || 'পার্টনার'} | ${s.siteName || 'Tax & Tech Legal'}`
        : `${pr.name || 'Advocate Ash-Hadul Islam Chowdhury'} — ${pr.designation || 'Partner • Advocate & Income Tax Adviser'} | ${s.siteName || 'Tax & Tech Legal'}`;
      pageDesc = pr.summary || pageDesc;
      if (pr.photo) ogImage = resolveAbsoluteUrl(pr.photo, baseOrigin);
    } else if (currentPath === '/services') {
      pageTitle = isBn
        ? `আইনি ও আয়কর সেবাসমূহ (NBR Tax, সাইবার ক্রাইম, ফৌজদারি) | ${s.siteName || 'Tax & Tech Legal'}`
        : `Legal & Income Tax Services (NBR Tax, Cyber Law & Fraud Defense) | ${s.siteName || 'Tax & Tech Legal'}`;
      pageDesc = (state.data.servicesSection && state.data.servicesSection.subtitle) || pageDesc;
    } else if (currentPath === '/cases') {
      pageTitle = isBn
        ? `সফল মামলা ও কেস স্টাডি | ${s.siteName || 'Tax & Tech Legal'}`
        : `Notable Case Studies & Courtroom Outcomes | ${s.siteName || 'Tax & Tech Legal'}`;
      pageDesc = (state.data.casesPage && state.data.casesPage.subtitle) || pageDesc;
    } else if (currentPath === '/blog') {
      pageTitle = isBn
        ? `আইনি ব্লগ ও আয়কর গাইড | ${s.siteName || 'Tax & Tech Legal'}`
        : `Legal Insights, Income Tax & Cyber Law Blog | ${s.siteName || 'Tax & Tech Legal'}`;
      pageDesc = (state.data.blogPage && state.data.blogPage.subtitle) || pageDesc;
    } else if (currentPath === '/contact') {
      pageTitle = isBn
        ? `যোগাযোগ ও পরামর্শ বুকিং (${s.consultationFee || '১,০০০ টাকা'}) | ${s.siteName || 'Tax & Tech Legal'}`
        : `Contact & Book Consultation (${s.consultationFee || 'BDT 1,000'}) | ${s.siteName || 'Tax & Tech Legal'}`;
      pageDesc = (state.data.contactPage && state.data.contactPage.subtitle) || pageDesc;
    } else if (currentPath.startsWith('/blog/')) {
      const slug = decodeURIComponent(currentPath.slice('/blog/'.length));
      activePost = (state.data.posts || []).find(p => p.slug === slug);
      if (activePost) {
        pageTitle = `${activePost.title} | ${s.siteName || 'Tax & Tech Legal'}`;
        pageDesc = activePost.excerpt || pageDesc;
        ogType = 'article';
        if (activePost.image) ogImage = resolveAbsoluteUrl(activePost.image, baseOrigin);
      }
    }

    document.title = pageTitle;
    upsertMetaTag('name', 'description', pageDesc);
    const kw = isBn ? (seo.keywordsBn || seo.keywordsEn) : (seo.keywordsEn || seo.keywordsBn);
    if (kw) upsertMetaTag('name', 'keywords', kw);
    upsertMetaTag('name', 'robots', seo.robotsIndex === false ? 'noindex, nofollow' : 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1');

    if (seo.geoRegion) upsertMetaTag('name', 'geo.region', seo.geoRegion);
    if (seo.geoPlacename) upsertMetaTag('name', 'geo.placename', seo.geoPlacename);
    if (seo.geoLatitude && seo.geoLongitude) {
      upsertMetaTag('name', 'geo.position', `${seo.geoLatitude};${seo.geoLongitude}`);
      upsertMetaTag('name', 'ICBM', `${seo.geoLatitude}, ${seo.geoLongitude}`);
    }

    if (an.gscVerification) upsertMetaTag('name', 'google-site-verification', an.gscVerification.trim());
    if (an.bingVerification) upsertMetaTag('name', 'msvalidate.01', an.bingVerification.trim());
    if (an.fbDomainVerification) upsertMetaTag('name', 'facebook-domain-verification', an.fbDomainVerification.trim());

    upsertLinkTag('canonical', null, canonicalUrl);
    upsertLinkTag('alternate', 'en', enAltUrl);
    upsertLinkTag('alternate', 'bn', bnAltUrl);
    upsertLinkTag('alternate', 'x-default', canonicalUrl);

    upsertMetaTag('property', 'og:type', ogType);
    upsertMetaTag('property', 'og:site_name', s.siteName || 'Tax & Tech Legal');
    upsertMetaTag('property', 'og:title', pageTitle);
    upsertMetaTag('property', 'og:description', pageDesc);
    upsertMetaTag('property', 'og:url', canonicalUrl);
    upsertMetaTag('property', 'og:image', ogImage);
    upsertMetaTag('property', 'og:locale', isBn ? 'bn_BD' : 'en_US');
    upsertMetaTag('property', 'og:locale:alternate', isBn ? 'en_US' : 'bn_BD');
    upsertMetaTag('name', 'twitter:card', 'summary_large_image');
    upsertMetaTag('name', 'twitter:title', pageTitle);
    upsertMetaTag('name', 'twitter:description', pageDesc);
    upsertMetaTag('name', 'twitter:image', ogImage);

    const servicesList = (state.data.services || []).map((srv, idx) => ({
      '@type': 'Offer',
      position: idx + 1,
      itemOffered: {
        '@type': 'Service',
        name: srv.title,
        description: srv.shortDesc,
        provider: { '@id': baseOrigin + '/#legal-service' }
      }
    }));

    const faqEntities = (state.data.faqs || []).map(fq => ({
      '@type': 'Question',
      name: fq.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: fq.answer
      }
    }));

    const breadcrumbs = [
      { '@type': 'ListItem', position: 1, name: isBn ? 'হোম' : 'Home', item: baseOrigin + '/' }
    ];
    if (currentPath !== '/') {
      const routeLabels = {
        '/about': isBn ? 'আমাদের সম্পর্কে' : 'About',
        '/partner': isBn ? 'চেম্বার পার্টনার' : 'Partner',
        '/services': isBn ? 'সেবাসমূহ' : 'Services',
        '/cases': isBn ? 'কেস স্টাডি' : 'Cases',
        '/blog': isBn ? 'ব্লগ' : 'Blog',
        '/contact': isBn ? 'যোগাযোগ' : 'Contact'
      };
      if (activePost) {
        breadcrumbs.push({ '@type': 'ListItem', position: 2, name: isBn ? 'ব্লগ' : 'Blog', item: baseOrigin + '/blog' });
        breadcrumbs.push({ '@type': 'ListItem', position: 3, name: activePost.title, item: canonicalUrl });
      } else {
        breadcrumbs.push({ '@type': 'ListItem', position: 2, name: routeLabels[currentPath] || currentPath, item: canonicalUrl });
      }
    }

    const graph = [
      {
        '@type': ['LegalService', 'ProfessionalService'],
        '@id': baseOrigin + '/#legal-service',
        name: s.siteName || 'Tax & Tech Legal',
        alternateName: 'ট্যাক্স অ্যান্ড টেক লিগ্যাল',
        url: baseOrigin + '/',
        image: ogImage,
        logo: resolveAbsoluteUrl(s.logoUrl || '/images/site-logo.svg', baseOrigin),
        description: seo.geoAiSummary || pageDesc,
        telephone: s.phoneDisplay || '+880 1776-754726',
        email: s.email || 'smmahmudultamim4@gmail.com',
        priceRange: seo.priceRange || s.consultationFee || 'BDT 1,000',
        currenciesAccepted: 'BDT',
        areaServed: { '@type': 'Country', name: 'Bangladesh' },
        availableLanguage: ['English', 'Bengali'],
        knowsAbout: seo.geoExpertiseTopics || [
          'Income Tax Law Bangladesh (NBR)',
          'Cyber Security Act & Digital Crime Defense',
          'Financial & Online Fraud Litigation',
          'Criminal Defense at Judge Court Dhaka'
        ],
        address: {
          '@type': 'PostalAddress',
          streetAddress: s.officeAddress || 'Dhaka Bar Association, Main Building, 4th Floor, Hall Room',
          addressLocality: 'Dhaka',
          postalCode: '1100',
          addressCountry: 'BD'
        },
        geo: {
          '@type': 'GeoCoordinates',
          latitude: Number(seo.geoLatitude || 23.7099),
          longitude: Number(seo.geoLongitude || 90.4125)
        },
        founder: { '@id': baseOrigin + '/#attorney' },
        employee: (state.data.partner && state.data.partner.enabled !== false) ? [{ '@id': baseOrigin + '/#partner' }] : [],
        hasOfferCatalog: {
          '@type': 'OfferCatalog',
          name: 'Legal & Income Tax Services',
          itemListElement: servicesList
        }
      },
      {
        '@type': 'Person',
        '@id': baseOrigin + '/#attorney',
        name: s.advocateName || 'Advocate S. M. Mahmudul (Tamim)',
        jobTitle: 'Advocate, Judge Court, Dhaka & Income Tax Lawyer (ITP of NBR)',
        alumniOf: 'Islamic University (IU)',
        memberOf: 'Dhaka Bar Association',
        worksFor: { '@id': baseOrigin + '/#legal-service' },
        url: baseOrigin + '/about'
      },
      ...((state.data.partner && state.data.partner.enabled !== false) ? [{
        '@type': 'Person',
        '@id': baseOrigin + '/#partner',
        name: state.data.partner.name || 'Advocate Ash-Hadul Islam Chowdhury',
        jobTitle: state.data.partner.designation || 'Partner • Advocate & Income Tax Adviser',
        alumniOf: (state.data.partner.education && state.data.partner.education[0] && state.data.partner.education[0].institution) || 'Islamic University, Kushtia',
        telephone: state.data.partner.phoneDisplay || '+880 1625-660919',
        email: state.data.partner.email || 'esmam101@gmail.com',
        address: state.data.partner.chamberAddress ? {
          '@type': 'PostalAddress',
          streetAddress: state.data.partner.chamberAddress,
          addressLocality: 'Dhaka',
          addressCountry: 'BD'
        } : undefined,
        sameAs: state.data.partner.linkedin ? [state.data.partner.linkedin] : undefined,
        image: resolveAbsoluteUrl(state.data.partner.photo || '/images/partner-ash-hadul.png', baseOrigin),
        worksFor: { '@id': baseOrigin + '/#legal-service' },
        url: baseOrigin + '/partner'
      }] : []),
      {
        '@type': 'WebSite',
        '@id': baseOrigin + '/#website',
        url: baseOrigin + '/',
        name: s.siteName || 'Tax & Tech Legal',
        inLanguage: ['en', 'bn'],
        publisher: { '@id': baseOrigin + '/#legal-service' }
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: breadcrumbs
      }
    ];

    if (faqEntities.length) {
      graph.push({
        '@type': 'FAQPage',
        mainEntity: faqEntities
      });
    }

    if (activePost) {
      graph.push({
        '@type': 'BlogPosting',
        headline: activePost.title,
        description: activePost.excerpt || pageDesc,
        image: ogImage,
        datePublished: activePost.date || new Date().toISOString().slice(0, 10),
        author: {
          '@type': 'Person',
          name: activePost.author || s.advocateName || 'Advocate S. M. Mahmudul (Tamim)'
        },
        publisher: { '@id': baseOrigin + '/#legal-service' },
        mainEntityOfPage: canonicalUrl,
        inLanguage: isBn ? 'bn' : 'en'
      });
    }

    let schemaScript = document.getElementById('ttd-seo-schema');
    if (!schemaScript) {
      schemaScript = document.createElement('script');
      schemaScript.id = 'ttd-seo-schema';
      schemaScript.type = 'application/ld+json';
      document.head.appendChild(schemaScript);
    }
    schemaScript.textContent = JSON.stringify({ '@context': 'https://schema.org', '@graph': graph });
  }

  function extractGa4Id(raw) {
    const m = String(raw || '').match(/G-[A-Z0-9]{4,}/i);
    return m ? m[0].toUpperCase() : '';
  }

  function extractGtmId(raw) {
    const m = String(raw || '').match(/GTM-[A-Z0-9]{4,}/i);
    return m ? m[0].toUpperCase() : '';
  }

  function extractMetaPixelId(raw) {
    const str = String(raw || '');
    const initMatch = str.match(/fbq\s*\(\s*['"]init['"]\s*,\s*['"]([0-9]{8,22})['"]/i);
    if (initMatch) return initMatch[1];
    const idParamMatch = str.match(/[?&]id=([0-9]{8,22})/i);
    if (idParamMatch) return idParamMatch[1];
    const digits = str.replace(/[^0-9]/g, '');
    return (digits.length >= 8 && digits.length <= 22) ? digits : '';
  }

  let __analyticsInitialized = false;
  let __activeGa4Id = '';
  let __activePixelId = '';

  function initAnalyticsAndPixels() {
    if (__analyticsInitialized) return;
    const an = state.rawData.analytics || {};

    const gtmId = extractGtmId(an.gtmContainerId);
    if (gtmId) {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });
      const gtmScript = document.createElement('script');
      gtmScript.async = true;
      gtmScript.src = 'https://www.googletagmanager.com/gtm.js?id=' + encodeURIComponent(gtmId);
      document.head.appendChild(gtmScript);
    }

    const ga4Id = extractGa4Id(an.ga4MeasurementId);
    if (ga4Id) {
      __activeGa4Id = ga4Id;
      window.dataLayer = window.dataLayer || [];
      window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
      window.gtag('js', new Date());
      window.gtag('config', ga4Id, { send_page_view: false });
      const gaScript = document.createElement('script');
      gaScript.async = true;
      gaScript.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(ga4Id);
      document.head.appendChild(gaScript);
    }

    const pixelId = extractMetaPixelId(an.metaPixelId);
    if (pixelId) {
      __activePixelId = pixelId;
      !(function (f, b, e, v, n, t, s) {
        if (f.fbq) return;
        n = f.fbq = function () {
          n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
        };
        if (!f._fbq) f._fbq = n;
        n.push = n;
        n.loaded = true;
        n.version = '2.0';
        n.queue = [];
        t = b.createElement(e);
        t.async = true;
        t.src = v;
        s = b.getElementsByTagName(e)[0];
        s.parentNode.insertBefore(t, s);
      })(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
      window.fbq('init', pixelId);
    }

    const clarityId = String(an.clarityProjectId || '').replace(/[^a-zA-Z0-9]/g, '');
    if (clarityId.length >= 6) {
      (function (c, l, a, r, i, t, y) {
        c[a] = c[a] || function () { (c[a].q = c[a].q || []).push(arguments); };
        t = l.createElement(r);
        t.async = 1;
        t.src = 'https://www.clarity.ms/tag/' + i;
        y = l.getElementsByTagName(r)[0];
        y.parentNode.insertBefore(t, y);
      })(window, document, 'clarity', 'script', clarityId);
    }

    if (an.customHeadScripts && String(an.customHeadScripts).trim()) {
      const range = document.createRange();
      const frag = range.createContextualFragment(String(an.customHeadScripts));
      document.head.appendChild(frag);
    }
    if (an.customBodyScripts && String(an.customBodyScripts).trim()) {
      const range = document.createRange();
      const frag = range.createContextualFragment(String(an.customBodyScripts));
      document.body.appendChild(frag);
    }

    __analyticsInitialized = true;
  }

  function trackPageView() {
    const url = window.location.href;
    const title = document.title;
    if (window.gtag && __activeGa4Id) {
      window.gtag('event', 'page_view', {
        send_to: __activeGa4Id,
        page_title: title,
        page_location: url,
        page_path: state.path || '/'
      });
    }
    if (window.fbq && __activePixelId) {
      window.fbq('track', 'PageView');
    }
    if (window.dataLayer) {
      window.dataLayer.push({ event: 'virtual_pageview', page_path: state.path || '/', page_title: title });
    }
  }

  function trackConversionEvent(eventName, metaEventName, params = {}) {
    const an = state.rawData.analytics || {};
    if (an.trackConversions === false) return;
    if (window.gtag && __activeGa4Id) {
      window.gtag('event', eventName, Object.assign({ send_to: __activeGa4Id }, params));
    }
    if (window.fbq && __activePixelId && metaEventName) {
      window.fbq('track', metaEventName, params);
    }
    if (window.dataLayer) {
      window.dataLayer.push(Object.assign({ event: eventName }, params));
    }
  }

  function getWaHref(customText) {
    const digits = String(state.rawData.settings?.whatsappNumber || '01776754726').replace(/[^0-9]/g, '');
    const full = digits.startsWith('88') ? digits : '88' + digits;
    return `https://wa.me/${full}${customText ? '?text=' + encodeURIComponent(customText) : ''}`;
  }

  function getTelHref() {
    const digits = String(state.rawData.settings?.whatsappNumber || '01776754726').replace(/[^0-9]/g, '');
    const full = digits.startsWith('88') ? '+' + digits : '+88' + digits;
    return `tel:${full}`;
  }

  function getWaCallHref() {
    const customLink = String(state.rawData.settings?.whatsappCallLink || '').trim();
    if (/^https?:\/\//i.test(customLink)) return customLink;
    return getWaHref();
  }

  function extractGoogleDriveFileId(url) {
    const raw = String(url || '').trim();
    if (!/drive\.google\.com/i.test(raw)) return '';
    const m1 = raw.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/);
    if (m1) return m1[1];
    const m2 = raw.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
    if (m2) return m2[1];
    const m3 = raw.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
    if (m3) return m3[1];
    return '';
  }

  function isGoogleDriveUrl(url) {
    return Boolean(extractGoogleDriveFileId(url));
  }

  function toGoogleDriveEmbedUrl(url, autoplay = false) {
    const id = extractGoogleDriveFileId(url);
    if (!id) return String(url || '').trim();
    return 'https://drive.google.com/file/d/' + encodeURIComponent(id) + '/preview' + (autoplay ? '?autoplay=1&mute=1' : '');
  }

  function toGoogleDriveDirectUrls(url) {
    const id = extractGoogleDriveFileId(url);
    if (!id) return [];
    const eid = encodeURIComponent(id);
    return [
      'https://drive.usercontent.google.com/download?id=' + eid + '&export=download',
      'https://drive.google.com/uc?export=download&id=' + eid
    ];
  }

  function isYouTubeUrl(url) {
    return /(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|shorts\/|embed\/))/i.test(String(url || '').trim());
  }

  function toYouTubeAutoplayEmbedUrl(url) {
    const raw = String(url || '').trim();
    const yt = raw.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|shorts\/|embed\/))([A-Za-z0-9_-]{6,})/);
    return yt ? 'https://www.youtube.com/embed/' + yt[1] + '?autoplay=1&mute=1&playsinline=1&rel=0&enablejsapi=1' : raw;
  }

  function isFacebookVideoUrl(url) {
    return /^https?:\/\/(www\.|m\.|web\.)?(facebook\.com|fb\.watch)\//i.test(String(url || '').trim());
  }

  function isFacebookReelUrl(url) {
    return /\/(reel|share\/r)\//i.test(String(url || '').trim());
  }

  function isDirectVideoFile(url) {
    return /\.(mp4|webm|ogg|mov)(\?.*)?$/i.test(String(url || '').trim());
  }

  function toFacebookEmbedUrl(url) {
    const raw = String(url || '').trim();
    return 'https://www.facebook.com/plugins/video.php?href=' + encodeURIComponent(raw) + '&show_text=false&autoplay=true&mute=0&t=0';
  }

  function toEmbedVideoUrl(url) {
    const raw = String(url || '').trim();
    if (!raw) return '';
    const ytShort = raw.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|shorts\/|embed\/))([A-Za-z0-9_-]{6,})/);
    if (ytShort) return 'https://www.youtube.com/embed/' + ytShort[1] + '?autoplay=1&rel=0';
    return raw;
  }

  function getCategory(id) {
    return (state.data.categories || []).find(c => c.id === id);
  }

  function renderRichContent(raw) {
    const blocks = String(raw || '').split(/\n\n+/);
    return blocks.map(block => {
      const b = block.trim();
      if (!b) return '';
      if (b === '---') return '<hr class="my-6 border-slate-200" />';
      if (b.startsWith('### ')) {
        return `<h3 class="font-legal text-xl font-bold text-ink pt-3">${formatInline(b.slice(4))}</h3>`;
      }
      if (b.startsWith('## ')) {
        return `<h2 class="font-legal text-2xl font-bold text-ink pt-4">${formatInline(b.slice(3))}</h2>`;
      }
      if (b.startsWith('> ')) {
        return `<blockquote class="border-l-4 border-[var(--accent-gold)] bg-[#FAF6EF] px-5 py-4 rounded-r-xl text-ink font-medium italic">${formatInline(b.slice(2))}</blockquote>`;
      }
      const lines = b.split('\n');
      if (lines.every(l => /^[-*]\s+/.test(l.trim()))) {
        return `<ul class="list-disc pl-6 space-y-2 text-body">${lines.map(l => `<li>${formatInline(l.trim().replace(/^[-*]\s+/, ''))}</li>`).join('')}</ul>`;
      }
      return `<p class="whitespace-pre-line leading-[1.85] text-body">${formatInline(b)}</p>`;
    }).join('');
  }

  function formatInline(text) {
    return esc(text).replace(/\*\*(.+?)\*\*/g, '<strong class="font-bold text-ink">$1</strong>');
  }

  async function loadCMS() {
    try {
      const res = await fetch('/api/cms.php?t=' + Date.now(), { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        if (json && json.settings) {
          state.rawData = Object.assign({}, window.DEFAULT_SITE_DATA, json);
        }
      }
    } catch (_) {
      try {
        const local = localStorage.getItem('ttd_local_cms_fallback');
        if (local) state.rawData = JSON.parse(local);
      } catch (__) {}
    }
    syncLocalizedData();
    if (!state.openFaqId && state.data.faqs && state.data.faqs.length) {
      state.openFaqId = state.data.faqs[0].id;
    }
    applyThemeAndMeta();
    initAnalyticsAndPixels();
    trackPageView();
    mountShell();
    renderMainOnly(false);
  }

  function navigate(href, opts = {}) {
    if (!href) return;
    closeMega();
    if (href.startsWith('http') || href.startsWith('mailto:') || href.startsWith('tel:')) {
      window.open(href, '_blank');
      return;
    }
    if (href === '/tech' || href === '/tech/') {
      window.location.href = '/tech/';
      return;
    }
    if (opts.blogCategory) state.blogFilter = opts.blogCategory;
    if (opts.caseCategory) state.caseFilter = opts.caseCategory;

    const [rawPath, hash] = href.split('#');
    const nextPath = normalizePath(rawPath || '/');
    const pathChanged = nextPath !== state.path;
    state.path = nextPath;
    state.mobileMenuOpen = false;
    state.contactSubmitted = false;

    window.history.pushState({}, '', hash ? `${nextPath}#${hash}` : nextPath);
    if (!hash) window.scrollTo(0, 0);
    if (pathChanged) triggerRouteProgress();
    applyThemeAndMeta();
    trackPageView();
    updateHeaderActiveState();
    renderMainOnly(true);

    if (hash) {
      setTimeout(() => {
        const el = document.getElementById(hash);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    }
  }

  window.addEventListener('popstate', () => {
    closeMega();
    state.path = normalizePath(window.location.pathname);
    state.mobileMenuOpen = false;
    window.scrollTo(0, 0);
    triggerRouteProgress();
    applyThemeAndMeta();
    trackPageView();
    updateHeaderActiveState();
    renderMainOnly(true);
  });

  // Compact & Touch-Friendly Language Switcher Pill [ EN | বাংলা ]
  function renderLangToggle(compact = false) {
    const isEn = state.lang === 'en';
    const pad = compact ? 'px-2 py-1 text-[10.5px] sm:px-2.5 sm:text-[11px]' : 'px-2.5 xl:px-3 py-1.5 text-xs';
    return `
      <div class="inline-flex items-center rounded-lg border border-white/25 bg-white/10 p-0.5 shrink-0" role="group" aria-label="Language Switcher">
        <button type="button" data-set-lang="en"
                class="${pad} rounded-md font-extrabold tracking-wide ${isEn ? 'bg-[var(--accent-gold-light)] text-[#0E1726]' : 'text-slate-200'}">
          EN
        </button>
        <button type="button" data-set-lang="bn"
                class="${pad} rounded-md font-extrabold ${!isEn ? 'bg-[var(--accent-gold-light)] text-[#0E1726]' : 'text-slate-200'}">
          বাংলা
        </button>
      </div>`;
  }

  // ==================== HEADER & CLICK+HOVER SOLID MEGA MENUS ====================
  function renderNavbar() {
    const s = state.data.settings || {};
    const h = state.data.header || {};
    const navLinks = (h.navLinks || []).filter(l => l.visible !== false);
    const services = state.data.services || [];
    const cases = (state.data.cases || []).slice(0, 2);
    const blogCats = (state.data.categories || []).filter(c => c.type === 'blog' || c.type === 'both' || !c.type);
    const caseCats = (state.data.categories || []).filter(c => c.type === 'case' || c.type === 'both' || !c.type);
    const latestPosts = (state.data.posts || []).filter(p => p.published !== false).slice(0, 2);

    const navDefaultIcons = {
      '/': 'Home', '/about': 'UserCircle', '/services': 'Briefcase',
      '/cases': 'Scale', '/blog': 'BookOpen', '/contact': 'PhoneCall'
    };

    const megaKeyFor = (link) => {
      if ((link.href === '/services' || link.id === 'nav-services') && link.hasDropdown !== false) return 'services';
      if ((link.href === '/cases' || link.id === 'nav-cases') && link.hasDropdown !== false) return 'cases';
      if ((link.href === '/blog' || link.id === 'nav-blog') && link.hasDropdown !== false) return 'blog';
      return null;
    };

    const desktopLinks = navLinks.map(link => {
      const active = link.href === '/' ? state.path === '/' : state.path.startsWith(link.href);
      const navIconName = link.icon || navDefaultIcons[link.href] || 'Scale';
      const mKey = megaKeyFor(link);

      if (mKey) {
        return `
          <button type="button" data-mega-btn="${mKey}" data-nav-track="${esc(link.href)}" aria-expanded="false"
                  class="nav-item-link flex items-center gap-1 xl:gap-1.5 px-2.5 xl:px-3 py-2 text-xs xl:text-sm font-semibold relative whitespace-nowrap ${active ? 'text-gold-light is-active' : 'text-slate-100'}">
            <span class="text-gold-light">${icon(navIconName, 'w-4 h-4')}</span>
            <span>${esc(link.label)}</span>
            <span class="mega-chev inline-flex text-slate-300">${icon('ChevronDown', 'w-3.5 h-3.5')}</span>
          </button>`;
      }

      return `
        <a href="${esc(link.href)}" data-nav="${esc(link.href)}" data-nav-track="${esc(link.href)}"
           class="nav-item-link flex items-center gap-1 xl:gap-1.5 px-2.5 xl:px-3 py-2 text-xs xl:text-sm font-semibold relative whitespace-nowrap ${active ? 'text-gold-light is-active' : 'text-slate-100'}">
          <span class="text-gold-light">${icon(navIconName, 'w-4 h-4')}</span>
          <span>${esc(link.label)}</span>
        </a>`;
    }).join('');

    const waGreet = state.lang === 'bn'
      ? 'আসসালামু আলাইকুম, আমি আইনি পরামর্শ নিতে চাই।'
      : 'Assalamu Alaikum, I would like legal consultation.';

    const megaPanels = `
      <!-- MEGA MENU 1: SERVICES -->
      <div data-mega-panel="services" class="mega-panel">
        <div class="max-w-7xl mx-auto grid grid-cols-12">
          <div class="col-span-8 p-7 bg-white">
            <div class="flex items-center justify-between pb-3.5 mb-5 border-b border-slate-200">
              <div class="flex items-center gap-2 text-xs font-extrabold uppercase tracking-widest text-brand">
                ${icon('Scale', 'w-4 h-4 text-gold')}
                <span>${esc(t('specializedPracticeAreas'))}</span>
              </div>
              <a href="/services" data-nav="/services" class="text-xs font-bold text-brand underline inline-flex items-center gap-1">
                ${esc(t('viewAllServices'))} ${icon('ArrowRight', 'w-3.5 h-3.5')}
              </a>
            </div>
            <div class="grid grid-cols-2 gap-3 max-h-[60vh] overflow-y-auto pr-1">
              ${services.map((srv, idx) => {
                const ac = getAccent(srv.color, idx);
                return `
                  <a href="/services#${esc(srv.slug)}" data-nav="/services#${esc(srv.slug)}"
                     class="mega-card flex items-start gap-3.5 p-3 rounded-xl bg-white border border-slate-200">
                    <div class="w-16 h-16 rounded-lg overflow-hidden border border-slate-200 shrink-0 relative bg-slate-100">
                      <img src="${esc(srv.image || '/images/law-desk-gavel.jpg')}" alt="${esc(srv.title)}" loading="lazy" class="w-full h-full object-cover" />
                      <span class="absolute bottom-1 right-1 w-6 h-6 rounded ${ac.chipBg} ${ac.chipText} border ${ac.chipBorder} flex items-center justify-center">
                        ${icon(srv.icon, 'w-3.5 h-3.5')}
                      </span>
                    </div>
                    <div class="min-w-0">
                      <p class="font-legal text-sm font-bold text-ink leading-snug">${esc(srv.title)}</p>
                      <p class="text-xs text-body mt-1 line-clamp-2 leading-relaxed">${esc(srv.shortDesc)}</p>
                    </div>
                  </a>`;
              }).join('')}
            </div>
            <div class="mt-5 pt-3.5 border-t border-slate-200 flex items-center justify-between text-xs text-ink font-semibold">
              <span class="inline-flex items-center gap-1.5">${icon('ShieldCheck', 'w-4 h-4 text-emerald-700')} ${esc(t('confidentialRep'))}</span>
              <a href="/services" data-nav="/services" class="inline-flex items-center gap-1 font-bold text-brand underline">${icon('HelpCircle', 'w-3.5 h-3.5')} ${esc(t('legalFaqs'))}</a>
            </div>
          </div>

          <div class="col-span-4 bg-[#F5F1E8] border-l border-slate-200 p-7 flex flex-col justify-between">
            <div class="space-y-4">
              <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-amber-300 text-ink text-[11px] font-bold uppercase tracking-wider">
                ${icon('Award', 'w-3.5 h-3.5 text-gold')} ${esc(t('directChamberDesk'))}
              </span>
              <div class="flex items-center gap-3.5 bg-white p-3.5 rounded-xl border border-slate-200">
                <img src="${esc(state.data.aboutPage?.portraitImage || '/images/advocate-portrait.jpg')}" alt="${esc(s.advocateName)}"
                     class="w-14 h-14 rounded-full object-cover object-top border border-slate-300 shrink-0" />
                <div class="min-w-0">
                  <p class="font-legal text-sm font-bold text-ink">${esc(s.advocateName)}</p>
                  <p class="text-[11px] font-bold text-brand mt-0.5">${esc(s.education)}</p>
                </div>
              </div>
              <div class="p-3 rounded-xl bg-white border border-emerald-300 text-xs font-bold text-ink flex items-center gap-2">
                ${icon('CheckCircle2', 'w-4 h-4 text-emerald-700 shrink-0')}
                <span>${esc(s.consultationFeeNote)}</span>
              </div>
              <p class="text-xs text-body leading-relaxed">${esc(t('deskSummary'))}</p>
            </div>
            <div class="space-y-2 pt-5">
              <button data-open-consult="" class="w-full btn-brand py-2.5 px-4 rounded-xl text-xs inline-flex items-center justify-center gap-2">
                ${icon('Calendar', 'w-4 h-4 text-gold-light')} ${esc(t('bookConsultation'))}
              </button>
              <a href="${esc(getWaHref(waGreet))}" target="_blank" rel="noreferrer"
                 class="btn-whatsapp w-full py-2.5 px-4 rounded-xl bg-emerald-700 text-white border border-emerald-600 text-xs font-bold inline-flex items-center justify-center gap-2">
                ${icon('MessageCircle', 'w-4 h-4')} ${esc(t('whatsapp'))}: ${esc(s.whatsappNumber)}
              </a>
            </div>
          </div>
        </div>
      </div>

      <!-- MEGA MENU 2: CASES -->
      <div data-mega-panel="cases" class="mega-panel">
        <div class="max-w-7xl mx-auto grid grid-cols-12">
          <div class="col-span-5 p-7 bg-[#EDF3F8] border-r border-slate-200">
            <div class="flex items-center gap-2 text-xs font-extrabold uppercase tracking-widest text-brand mb-4">
              ${icon('Gavel', 'w-4 h-4 text-gold')}
              <span>${esc(t('browseCaseOutcomes'))}</span>
            </div>
            <div class="space-y-2.5">
              ${caseCats.map((cat, idx) => {
                const ac = getAccent('', idx);
                return `
                  <a href="/cases" data-nav-case-cat="${esc(cat.id)}"
                     class="mega-card flex items-center gap-3 p-3 rounded-xl bg-white border border-slate-200">
                    <span class="w-9 h-9 rounded-lg ${ac.chipBg} ${ac.chipText} border ${ac.chipBorder} flex items-center justify-center shrink-0">
                      ${icon(cat.icon || 'Scale', 'w-4 h-4')}
                    </span>
                    <div class="min-w-0">
                      <p class="text-sm font-bold text-ink truncate">${esc(cat.name)}</p>
                      <p class="text-[11px] text-muted truncate">${esc(cat.description || '')}</p>
                    </div>
                  </a>`;
              }).join('')}
            </div>
          </div>
          <div class="col-span-7 p-7 bg-white">
            <div class="flex items-center justify-between pb-3.5 mb-5 border-b border-slate-200">
              <span class="text-xs font-extrabold uppercase tracking-widest text-emerald-800 inline-flex items-center gap-1.5">
                ${icon('CheckCircle2', 'w-4 h-4')} ${esc(t('notableOutcomes'))}
              </span>
              <a href="/cases" data-nav="/cases" class="text-xs font-bold text-brand underline inline-flex items-center gap-1">
                ${esc(t('allCaseStudies'))} ${icon('ArrowRight', 'w-3.5 h-3.5')}
              </a>
            </div>
            <div class="grid grid-cols-2 gap-4">
              ${cases.map((c, idx) => `
                <a href="/cases" data-nav="/cases" class="mega-card rounded-xl border border-slate-200 overflow-hidden bg-white flex flex-col">
                  <div class="h-32 overflow-hidden relative bg-slate-100">
                    <img src="${esc(c.image || (idx === 0 ? '/images/courthouse-scales.jpg' : '/images/law-desk-gavel.jpg'))}" alt="${esc(c.title)}" loading="lazy" class="w-full h-full object-cover" />
                    <span class="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-700 text-white">${esc(c.outcome)}</span>
                  </div>
                  <div class="p-4">
                    <p class="font-legal text-xs font-bold text-ink line-clamp-2 leading-snug">${esc(c.title)}</p>
                    <p class="text-[11px] text-body mt-1.5 line-clamp-2">${esc(c.result)}</p>
                  </div>
                </a>
              `).join('')}
            </div>
          </div>
        </div>
      </div>

      <!-- MEGA MENU 3: BLOG -->
      <div data-mega-panel="blog" class="mega-panel">
        <div class="max-w-7xl mx-auto grid grid-cols-12">
          <div class="col-span-5 p-7 bg-[#EFF5F2] border-r border-slate-200">
            <div class="flex items-center gap-2 text-xs font-extrabold uppercase tracking-widest text-emerald-900 mb-4">
              ${icon('FolderKanban', 'w-4 h-4 text-emerald-700')}
              <span>${esc(t('legalArticleCategories'))}</span>
            </div>
            <div class="space-y-2.5">
              ${blogCats.map((cat, idx) => {
                const ac = getAccent('', idx);
                return `
                  <a href="/blog" data-nav-cat="${esc(cat.id)}"
                     class="mega-card flex items-center gap-3 p-3 rounded-xl bg-white border border-slate-200">
                    <span class="w-9 h-9 rounded-lg ${ac.chipBg} ${ac.chipText} border ${ac.chipBorder} flex items-center justify-center shrink-0">
                      ${icon(cat.icon || 'Tag', 'w-4 h-4')}
                    </span>
                    <div class="min-w-0">
                      <p class="text-sm font-bold text-ink truncate">${esc(cat.name)}</p>
                      <p class="text-[11px] text-muted truncate">${esc(cat.description || '')}</p>
                    </div>
                  </a>`;
              }).join('')}
            </div>
          </div>
          <div class="col-span-7 p-7 bg-white">
            <div class="flex items-center justify-between pb-3.5 mb-5 border-b border-slate-200">
              <span class="text-xs font-extrabold uppercase tracking-widest text-brand inline-flex items-center gap-1.5">
                ${icon('BookOpen', 'w-4 h-4 text-gold')} ${esc(t('latestPublications'))}
              </span>
              <a href="/blog" data-nav="/blog" class="text-xs font-bold text-brand underline inline-flex items-center gap-1">
                ${esc(t('allArticles'))} ${icon('ArrowRight', 'w-3.5 h-3.5')}
              </a>
            </div>
            <div class="grid grid-cols-2 gap-4">
              ${latestPosts.map(post => `
                <a href="/blog/${esc(post.slug)}" data-nav="/blog/${esc(post.slug)}" class="mega-card rounded-xl border border-slate-200 overflow-hidden bg-white flex flex-col">
                  <div class="h-32 overflow-hidden bg-slate-100">
                    <img src="${esc(post.image || '/images/tax-advisory-desk.jpg')}" alt="${esc(post.title)}" loading="lazy" class="w-full h-full object-cover object-top" />
                  </div>
                  <div class="p-4 flex-1 flex flex-col justify-between">
                    <div>
                      <p class="text-[11px] text-gold font-bold mb-1">${esc(post.date)} • ${esc(post.readTime)}</p>
                      <p class="font-legal text-xs font-bold text-ink line-clamp-2 leading-snug">${esc(post.title)}</p>
                    </div>
                    <span class="text-[11px] font-bold text-brand underline mt-2 inline-flex items-center gap-1">${esc(t('readArticle'))} ${icon('ArrowRight', 'w-3 h-3')}</span>
                  </div>
                </a>
              `).join('')}
            </div>
          </div>
        </div>
      </div>
    `;

    return `
      <header id="site-header" class="fixed top-0 left-0 right-0 z-50 bg-hero border-b border-white/15 shadow-md">
        <div class="relative">
          <div class="w-full px-3 sm:px-6 lg:px-8 xl:px-12">
            <div class="flex items-center justify-between gap-2 sm:gap-3 min-h-[72px] sm:min-h-[76px] py-1.5">
              <!-- Complete Full-Name Brand Logo (Zero Left Gap, Zero Truncation on Mobile & Desktop) -->
              <a href="/" data-nav="/" class="flex items-center gap-2 sm:gap-3 shrink-0 max-w-[calc(100%-122px)] sm:max-w-none">
                ${logo('w-9 h-9 sm:w-11 sm:h-11 shrink-0', s.logoUrl)}
                <div class="leading-tight">
                  <span class="block font-legal text-[15px] sm:text-lg xl:text-xl font-bold text-white tracking-tight whitespace-nowrap">${esc(s.siteName)}</span>
                  <span class="block text-[9.5px] sm:text-xs text-gold-light font-medium leading-snug">${esc(s.tagline)}</span>
                </div>
              </a>

              <!-- Desktop Navigation -->
              <nav class="hidden lg:flex items-center gap-0.5 xl:gap-1.5">${desktopLinks}</nav>

              <!-- Desktop Right Controls: Language Pill + Consultation CTA -->
              <div class="hidden lg:flex items-center gap-2 xl:gap-2.5 shrink-0">
                ${renderLangToggle(false)}
                <button data-open-consult="" class="btn-gold px-3.5 xl:px-5 py-2.5 rounded-lg text-xs xl:text-sm inline-flex items-center gap-1.5 xl:gap-2 whitespace-nowrap">
                  ${icon('Calendar', 'w-4 h-4')}
                  <span>${esc(h.ctaLabel || t('bookConsultation'))}</span>
                  ${icon('ArrowRight', 'w-4 h-4')}
                </button>
              </div>

              <!-- Mobile & Tablet Right Controls: 1-Tap Language Pill + Hamburger Menu -->
              <div class="flex lg:hidden items-center gap-1.5 sm:gap-2 shrink-0">
                ${renderLangToggle(true)}
                <button id="mobile-menu-btn" type="button" aria-label="Toggle Menu" class="p-1.5 sm:p-2 rounded-lg text-gold-light border border-white/25 bg-white/5">
                  ${icon(state.mobileMenuOpen ? 'X' : 'Menu', 'w-5 h-5 sm:w-6 sm:h-6')}
                </button>
              </div>
            </div>
          </div>

          <div class="hidden lg:block">${megaPanels}</div>
          <div id="mobile-drawer-root" class="lg:hidden"></div>
        </div>
      </header>
    `;
  }

  function renderMobileDrawer() {
    const root = document.getElementById('mobile-drawer-root');
    const toggleBtn = document.getElementById('mobile-menu-btn');
    if (toggleBtn) toggleBtn.innerHTML = icon(state.mobileMenuOpen ? 'X' : 'Menu', 'w-5 h-5 sm:w-6 sm:h-6');
    if (!root) return;
    if (!state.mobileMenuOpen) {
      root.innerHTML = '';
      return;
    }

    const h = state.data.header || {};
    const navLinks = (h.navLinks || []).filter(l => l.visible !== false);
    const services = state.data.services || [];
    const blogCats = (state.data.categories || []).filter(c => c.type === 'blog' || c.type === 'both' || !c.type);
    const caseCats = (state.data.categories || []).filter(c => c.type === 'case' || c.type === 'both' || !c.type);
    const navDefaultIcons = {
      '/': 'Home', '/about': 'UserCircle', '/services': 'Briefcase',
      '/cases': 'Scale', '/blog': 'BookOpen', '/contact': 'PhoneCall'
    };

    const itemsHtml = navLinks.map(link => {
      const active = link.href === '/' ? state.path === '/' : state.path.startsWith(link.href);
      const navIconName = link.icon || navDefaultIcons[link.href] || 'Scale';
      if ((link.href === '/services' || link.id === 'nav-services') && link.hasDropdown !== false) {
        return `
          <div class="rounded-xl overflow-hidden border border-slate-200 bg-white">
            <button id="mob-toggle-services" type="button" class="w-full px-4 py-3 text-sm font-bold flex items-center justify-between text-ink">
              <span class="flex items-center gap-2.5"><span class="text-brand">${icon(navIconName, 'w-4 h-4')}</span> ${esc(link.label)}</span>
              <span>${icon('ChevronDown', 'w-4 h-4 text-slate-500')}</span>
            </button>
            ${state.mobileServicesOpen ? `
              <div class="px-3 pb-3 space-y-1.5 border-t border-slate-200 pt-2 bg-[#F8FAFC]">
                <a href="/services" data-nav="/services" class="block px-3 py-2 text-xs font-extrabold text-brand underline">${esc(t('viewAllServices'))} &rarr;</a>
                ${services.map((srv, idx) => {
                  const ac = getAccent(srv.color, idx);
                  return `<a href="/services#${esc(srv.slug)}" data-nav="/services#${esc(srv.slug)}" class="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-bold text-ink bg-white border border-slate-200"><span class="w-7 h-7 rounded ${ac.chipBg} ${ac.chipText} flex items-center justify-center shrink-0">${icon(srv.icon, 'w-3.5 h-3.5')}</span><span>${esc(srv.title)}</span></a>`;
                }).join('')}
              </div>` : ''}
          </div>`;
      }
      if ((link.href === '/cases' || link.id === 'nav-cases') && link.hasDropdown !== false) {
        return `
          <div class="rounded-xl overflow-hidden border border-slate-200 bg-white">
            <button id="mob-toggle-cases" type="button" class="w-full px-4 py-3 text-sm font-bold flex items-center justify-between text-ink">
              <span class="flex items-center gap-2.5"><span class="text-gold">${icon(navIconName, 'w-4 h-4')}</span> ${esc(link.label)}</span>
              <span>${icon('ChevronDown', 'w-4 h-4 text-slate-500')}</span>
            </button>
            ${state.mobileCasesOpen ? `
              <div class="px-3 pb-3 space-y-1.5 border-t border-slate-200 pt-2 bg-[#F8FAFC]">
                <a href="/cases" data-nav="/cases" class="block px-3 py-2 text-xs font-extrabold text-brand underline">${esc(t('viewAllCaseStudies'))} &rarr;</a>
                ${caseCats.map(cat => `<a href="/cases" data-nav-case-cat="${esc(cat.id)}" class="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-ink bg-white border border-slate-200">${icon(cat.icon || 'Scale', 'w-3.5 h-3.5 text-gold')} <span>${esc(cat.name)}</span></a>`).join('')}
              </div>` : ''}
          </div>`;
      }
      if ((link.href === '/blog' || link.id === 'nav-blog') && link.hasDropdown !== false) {
        return `
          <div class="rounded-xl overflow-hidden border border-slate-200 bg-white">
            <button id="mob-toggle-blog" type="button" class="w-full px-4 py-3 text-sm font-bold flex items-center justify-between text-ink">
              <span class="flex items-center gap-2.5"><span class="text-emerald-700">${icon(navIconName, 'w-4 h-4')}</span> ${esc(link.label)}</span>
              <span>${icon('ChevronDown', 'w-4 h-4 text-slate-500')}</span>
            </button>
            ${state.mobileBlogOpen ? `
              <div class="px-3 pb-3 space-y-1.5 border-t border-slate-200 pt-2 bg-[#F8FAFC]">
                <a href="/blog" data-nav="/blog" class="block px-3 py-2 text-xs font-extrabold text-brand underline">${esc(t('viewAllArticles'))} &rarr;</a>
                ${blogCats.map(cat => `<a href="/blog" data-nav-cat="${esc(cat.id)}" class="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-ink bg-white border border-slate-200">${icon(cat.icon || 'Tag', 'w-3.5 h-3.5 text-emerald-700')} <span>${esc(cat.name)}</span></a>`).join('')}
              </div>` : ''}
          </div>`;
      }
      return `<a href="${esc(link.href)}" data-nav="${esc(link.href)}" class="flex items-center gap-2.5 px-4 py-3 rounded-xl text-sm font-bold ${active ? 'bg-brand text-white' : 'bg-white border border-slate-200 text-ink'}"><span class="${active ? 'text-gold-light' : 'text-brand'}">${icon(navIconName, 'w-4 h-4')}</span><span>${esc(link.label)}</span></a>`;
    }).join('');

    root.innerHTML = `
      <div class="bg-[#F4F6FA] border-t border-slate-200 px-4 py-4 space-y-2 max-h-[80vh] overflow-y-auto">
        ${itemsHtml}
        <div class="pt-2">
          <button data-open-consult="" class="w-full btn-gold py-3 rounded-xl text-sm flex items-center justify-center gap-2">
            ${icon('Calendar', 'w-4 h-4')} <span>${esc(h.ctaLabel || t('bookConsultation'))}</span> ${icon('ArrowRight', 'w-4 h-4')}
          </button>
        </div>
      </div>`;

    bindContainerNavAndModals(root);
    const mobSrv = document.getElementById('mob-toggle-services');
    if (mobSrv) mobSrv.addEventListener('click', () => { state.mobileServicesOpen = !state.mobileServicesOpen; renderMobileDrawer(); });
    const mobCases = document.getElementById('mob-toggle-cases');
    if (mobCases) mobCases.addEventListener('click', () => { state.mobileCasesOpen = !state.mobileCasesOpen; renderMobileDrawer(); });
    const mobBlog = document.getElementById('mob-toggle-blog');
    if (mobBlog) mobBlog.addEventListener('click', () => { state.mobileBlogOpen = !state.mobileBlogOpen; renderMobileDrawer(); });
  }

  function updateHeaderActiveState() {
    document.querySelectorAll('.nav-item-link').forEach(el => {
      const href = el.getAttribute('data-nav-track');
      const active = href === '/' ? state.path === '/' : state.path.startsWith(href);
      el.classList.toggle('text-gold-light', active);
      el.classList.toggle('text-slate-100', !active);
      el.classList.toggle('is-active', active);
    });
    renderMobileDrawer();
  }

  // ==================== HIGH-CONTRAST DARK SCRIM FOOTER (CENTERED ON MOBILE, 2-COL TABLET, 4-COL DESKTOP) ====================
  function renderFooter() {
    const s = state.data.settings || {};
    const f = state.data.footer || {};
    const waHref = f.socials?.whatsapp || getWaHref();
    const dev = f.developedBy || {
      visible: true, label: 'Developed by', name: 'R I Antor',
      url: 'https://antor.page.gd/', openInNewTab: true
    };
    const devUrl = String(dev.url || '').trim();
    const isExternalDev = /^https?:\/\//i.test(devUrl);
    const devLinkAttrs = isExternalDev
      ? `href="${esc(devUrl)}" target="${dev.openInNewTab !== false ? '_blank' : '_self'}" rel="noopener noreferrer"`
      : `href="${esc(devUrl || '/')}" data-nav="${esc(devUrl || '/')}"`;

    return `
      <footer id="site-footer" class="relative bg-hero border-t-2 border-[var(--accent-gold)] text-slate-200 overflow-hidden">
        <div class="bg-photo-layer">
          <img src="${esc(f.backgroundImage || '/images/courthouse-scales.jpg')}" alt="" loading="lazy" />
          <div class="scrim-footer"></div>
        </div>

        <div class="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-14 pb-24 sm:pb-10 z-10">
          <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10 pb-12 border-b border-white/15 text-center md:text-left">
            <!-- Col 1 -->
            <div class="flex flex-col items-center md:items-start space-y-4">
              <a href="/" data-nav="/" class="flex items-center justify-center md:justify-start gap-3">
                ${logo('w-11 h-11', s.logoUrl)}
                <div class="leading-tight text-left">
                  <span class="block font-legal text-lg font-bold text-white">${esc(s.siteName)}</span>
                  <span class="block text-xs font-bold text-gold-light">${esc(s.tagline)}</span>
                </div>
              </a>
              <p class="text-sm text-slate-300 leading-relaxed max-w-xs md:max-w-none">${esc(f.brandDescription)}</p>
              <div class="flex flex-wrap justify-center md:justify-start gap-2 pt-1">
                ${f.socials?.facebook ? `<a href="${esc(f.socials.facebook)}" target="_blank" rel="noreferrer" class="social-pill px-3 py-1.5 text-xs font-bold rounded-lg bg-white/10 border border-white/20 text-white inline-flex items-center gap-1">${esc(t('facebook'))} ${icon('ArrowUpRight', 'w-3 h-3')}</a>` : ''}
                <a href="${esc(waHref)}" target="_blank" rel="noreferrer" class="btn-whatsapp px-3 py-1.5 text-xs font-bold rounded-lg bg-emerald-600 border border-emerald-500 text-white inline-flex items-center gap-1">${icon('MessageCircle', 'w-3 h-3')} ${esc(t('whatsapp'))}</a>
                ${f.socials?.linkedin ? `<a href="${esc(f.socials.linkedin)}" target="_blank" rel="noreferrer" class="social-pill px-3 py-1.5 text-xs font-bold rounded-lg bg-white/10 border border-white/20 text-white inline-flex items-center gap-1">${esc(t('linkedin'))} ${icon('ArrowUpRight', 'w-3 h-3')}</a>` : ''}
                ${f.socials?.youtube ? `<a href="${esc(f.socials.youtube)}" target="_blank" rel="noreferrer" class="social-pill px-3 py-1.5 text-xs font-bold rounded-lg bg-white/10 border border-white/20 text-white inline-flex items-center gap-1">${esc(t('youtube'))} ${icon('ArrowUpRight', 'w-3 h-3')}</a>` : ''}
              </div>
            </div>

            <!-- Col 2 -->
            <div class="flex flex-col items-center md:items-start">
              <h4 class="font-legal text-base font-bold text-white mb-4 inline-flex items-center gap-2">
                <span class="w-1.5 h-4 bg-[var(--accent-gold-light)]"></span>
                ${esc(f.quickLinksTitle)}
              </h4>
              <ul class="space-y-2.5 text-sm flex flex-col items-center md:items-start">
                ${(f.quickLinks || []).map(item => `
                  <li>
                    <a href="${esc(item.href || '/')}" data-nav="${esc(item.href || '/')}" class="footer-link text-slate-200 font-medium inline-flex items-center gap-2">
                      ${icon('ChevronRight', 'w-3.5 h-3.5 text-gold-light')}
                      <span>${esc(item.label)}</span>
                    </a>
                  </li>`).join('')}
              </ul>
            </div>

            <!-- Col 3 -->
            <div class="flex flex-col items-center md:items-start">
              <h4 class="font-legal text-base font-bold text-white mb-4 inline-flex items-center gap-2">
                <span class="w-1.5 h-4 bg-[var(--accent-gold-light)]"></span>
                ${esc(f.practiceLinksTitle)}
              </h4>
              <ul class="space-y-2.5 text-sm flex flex-col items-center md:items-start">
                ${(f.practiceLinks || []).map(item => `
                  <li>
                    <a href="${esc(item.href || '/services')}" data-nav="${esc(item.href || '/services')}" class="footer-link text-slate-200 font-medium inline-flex items-center gap-2">
                      ${icon('Scale', 'w-3.5 h-3.5 text-gold-light')}
                      <span>${esc(item.label)}</span>
                    </a>
                  </li>`).join('')}
              </ul>
            </div>

            <!-- Col 4 -->
            <div class="flex flex-col items-center md:items-start">
              <h4 class="font-legal text-base font-bold text-white mb-4 inline-flex items-center gap-2">
                <span class="w-1.5 h-4 bg-emerald-400"></span>
                ${esc(f.contactTitle)}
              </h4>
              <ul class="space-y-3 text-sm text-slate-200 font-medium flex flex-col items-center md:items-start">
                <li class="flex flex-col md:flex-row items-center md:items-start gap-1.5 md:gap-2.5">
                  <span class="shrink-0 md:mt-1">${icon('Landmark', 'w-4 h-4 text-gold-light')}</span>
                  <span><strong class="text-white">${esc(t('courtChamber'))}:</strong> ${esc(s.officeAddress)}</span>
                </li>
                ${s.secondChamber ? `
                <li class="flex flex-col md:flex-row items-center md:items-start gap-1.5 md:gap-2.5">
                  <span class="shrink-0 md:mt-1">${icon('MapPin', 'w-4 h-4 text-gold-light')}</span>
                  <span><strong class="text-white">${esc(t('farmgateChamber'))}:</strong> ${esc(s.secondChamber)}</span>
                </li>` : ''}
                <li class="flex items-center justify-center md:justify-start gap-2">
                  ${icon('Phone', 'w-4 h-4 text-emerald-400 shrink-0')}
                  <a href="tel:${esc(s.whatsappNumber)}" class="font-bold text-white">${esc(s.phoneDisplay || s.whatsappNumber)}</a>
                </li>
                <li class="flex items-center justify-center md:justify-start gap-2">
                  ${icon('Mail', 'w-4 h-4 text-gold-light shrink-0')}
                  <a href="mailto:${esc(s.email)}" class="text-white break-all">${esc(s.email)}</a>
                </li>
                <li class="flex flex-col md:flex-row items-center md:items-start gap-1.5 md:gap-2.5">
                  <span class="shrink-0 md:mt-1">${icon('Clock', 'w-4 h-4 text-gold-light')}</span>
                  <span>${esc(s.officeHours)}</span>
                </li>
              </ul>
            </div>
          </div>

          <div class="pt-7 flex flex-col md:flex-row items-center justify-between gap-3 text-xs text-slate-300 text-center md:text-left">
            <p class="font-bold text-white">${esc(f.copyright)}</p>
            <p class="max-w-xl text-slate-300">${esc(f.disclaimer)}</p>
          </div>

          ${dev.visible !== false && dev.name ? `
            <div class="mt-6 pt-5 border-t border-white/15 flex items-center justify-center text-center">
              <div class="inline-flex flex-wrap items-center justify-center gap-1.5 px-4 py-1.5 rounded-full bg-white/10 border border-white/20 text-xs text-slate-200">
                <span class="font-medium">${esc(dev.label || 'Developed by')}</span>
                <a ${devLinkAttrs} class="font-extrabold text-gold-light underline inline-flex items-center gap-1">
                  <span>${esc(dev.name)}</span>
                  ${icon('ExternalLink', 'w-3 h-3')}
                </a>
              </div>
            </div>
          ` : ''}
        </div>
      </footer>
    `;
  }

  // ==================== PARTNER SHOWCASE (RIGHT AFTER HERO ON LANDING PAGE) ====================
  function renderPartnerShowcaseSection() {
    const p = state.data.partner || {};
    if (p.enabled === false || !p.name) return '';
    const highlights = p.highlights || [];
    const exps = p.experience || [];
    const curExp = exps.find(x => x.current) || exps[0];
    const cleanPhone = String(p.phone || '').replace(/[^0-9+]/g, '');
    const telHref = cleanPhone ? ('tel:' + (cleanPhone.startsWith('+') ? cleanPhone : (cleanPhone.startsWith('88') ? '+' + cleanPhone : '+88' + cleanPhone))) : '';
    const consultLabel = `${state.lang === 'bn' ? 'পার্টনার পরামর্শ' : 'Partner Consultation'} — ${p.name}`;

    return `
      <!-- SECTION 1.5: CHAMBER PARTNER SHOWCASE (IMMEDIATELY AFTER HERO) -->
      <section id="partner-showcase" class="sec-textured relative w-full bg-sec-partner border-t-2 border-[var(--accent-gold)] border-b border-[#D8CBB2] py-12 sm:py-16 lg:py-20 overflow-hidden">
        <div class="bg-pattern-guilloche"></div>
        <div class="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 z-10">
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">

            <!-- Left: Framed Crisp Studio Portrait -->
            <div class="lg:col-span-4">
              <div class="partner-portrait-frame rounded-2xl p-3 sm:p-3.5 max-w-[340px] sm:max-w-[360px] mx-auto bg-white">
                <div class="relative rounded-xl overflow-hidden bg-white border border-slate-200 aspect-[4/4.2]">
                  <img src="${esc(p.photo || '/images/partner-ash-hadul.png')}" alt="${esc(p.name)}"
                       class="w-full h-full object-cover object-top" />
                  <span class="absolute top-3 left-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-hero text-gold-light border border-[var(--accent-gold)]/70 text-[10.5px] font-extrabold uppercase tracking-widest shadow-md">
                    ${icon('ShieldCheck', 'w-3 h-3')} ${esc(p.roleLabel || t('partnerBadge'))}
                  </span>
                </div>
                <div class="pt-4 pb-1 px-1.5 text-center space-y-1">
                  <h3 class="font-legal text-lg sm:text-xl font-bold text-ink leading-snug">${esc(p.name)}</h3>
                  <p class="text-xs font-extrabold text-brand">${esc(p.designation)}</p>
                  <p class="text-[11px] font-medium text-muted">${esc(p.court)}</p>
                  <div class="flex flex-wrap items-center justify-center gap-2 pt-2.5">
                    ${telHref ? `<a href="${esc(telHref)}" aria-label="Call Partner" class="partner-pill inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#EDF3FC] hover:bg-[#DCE8FA] border border-[#C7D8F4] text-brand text-[11px] font-bold">${icon('PhoneCall', 'w-3 h-3')} ${esc(p.phoneDisplay || p.phone)}</a>` : ''}
                    ${p.linkedin ? `<a href="${esc(p.linkedin)}" target="_blank" rel="noopener noreferrer" aria-label="Partner LinkedIn" class="partner-pill inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0A66C2]/10 hover:bg-[#0A66C2]/20 border border-[#0A66C2]/25 text-[#0A66C2] text-[11px] font-bold">LinkedIn ${icon('ArrowUpRight', 'w-3 h-3')}</a>` : ''}
                  </div>
                </div>
              </div>
            </div>

            <!-- Right: Partner Bio, 4 Core Practice Pillars, Credentials Strip & CTAs -->
            <div class="lg:col-span-8 space-y-5">
              <div class="space-y-2.5">
                <span class="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-white border border-[#D8C7A4] text-brand text-[11px] sm:text-xs font-extrabold uppercase tracking-[0.18em] shadow-sm">
                  ${icon('Scale', 'w-3.5 h-3.5 text-gold')} ${esc(p.eyebrow)}
                </span>
                <h2 class="font-legal text-2xl sm:text-4xl font-bold text-ink leading-tight">
                  ${esc(p.sectionHeading || p.name)}
                </h2>
                <p class="text-sm sm:text-base font-bold text-gold leading-snug">
                  ${esc(p.designation)} — <span class="text-brand">${esc(p.court)}</span>
                </p>
                ${p.sectionSubtitle ? `<p class="text-xs sm:text-sm font-medium text-muted leading-snug">${esc(p.sectionSubtitle)}</p>` : ''}
              </div>

              <p class="text-sm sm:text-[15.5px] text-body leading-relaxed">
                ${esc(p.summary)}
              </p>

              <!-- 4 Core Expertise Cards -->
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-3.5 pt-1">
                ${highlights.map((hl, idx) => {
                  const ac = getAccent('', idx);
                  return `
                    <div class="hover-chip flex items-start gap-3 p-3.5 sm:p-4 rounded-xl bg-white border border-[#DFD6C5]">
                      <span class="w-9 h-9 rounded-lg ${ac.chipBg} ${ac.chipText} border ${ac.chipBorder} flex items-center justify-center shrink-0 mt-0.5">
                        ${icon(hl.icon || 'Scale', 'w-4 h-4')}
                      </span>
                      <div class="min-w-0 leading-snug">
                        <p class="font-legal text-sm font-bold text-ink">${esc(hl.title)}</p>
                        <p class="text-xs text-muted mt-0.5">${esc(hl.subtitle)}</p>
                      </div>
                    </div>`;
                }).join('')}
              </div>

              <!-- Quick Credentials & Chamber Strip -->
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1 text-xs">
                <div class="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-white/80 border border-[#DFD6C5]">
                  <span class="text-brand shrink-0">${icon('Award', 'w-4 h-4')}</span>
                  <span class="font-bold text-ink leading-tight">${esc(p.shortEducation || ((p.education && p.education[0]) ? `${p.education[0].degree} (${p.education[0].result})${p.education[1] ? ' & ' + p.education[1].degree : ''}` : 'LLM & LLB, IU'))}</span>
                </div>
                ${(curExp || p.currentRole) ? `
                <div class="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-white/80 border border-[#DFD6C5]">
                  <span class="text-gold shrink-0">${icon('Briefcase', 'w-4 h-4')}</span>
                  <span class="font-bold text-ink leading-tight line-clamp-1">${esc((curExp && curExp.org) || p.currentRole)}</span>
                </div>` : ''}
                <div class="flex items-start gap-2 px-3 py-2.5 rounded-xl bg-white/80 border border-[#DFD6C5]">
                  <span class="text-emerald-700 shrink-0 mt-0.5">${icon('MapPin', 'w-4 h-4')}</span>
                  <span class="font-bold text-ink leading-tight">${esc(p.shortChamber || p.chamberAddress || '')}</span>
                </div>
              </div>
              ${p.consultationFeeNote ? `<p class="text-xs font-bold text-emerald-900 bg-[#EAF6F1] border border-[#B7DFCC] rounded-xl px-3.5 py-2 inline-flex items-center gap-2">${icon('CheckCircle2', 'w-4 h-4 text-emerald-700 shrink-0')} <span>${esc(p.consultationFeeNote)}</span></p>` : ''}

              <!-- Action CTAs -->
              <div class="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3 pt-2">
                <a href="/partner" data-nav="/partner" class="btn-brand w-full sm:w-auto px-6 py-3 rounded-full text-xs sm:text-sm inline-flex items-center justify-center gap-2">
                  <span>${esc(t('viewFullPartnerProfile'))}</span>
                  ${icon('ArrowRight', 'w-4 h-4 text-gold-light')}
                </a>
                <button type="button" data-open-consult="${esc(consultLabel)}" class="btn-gold w-full sm:w-auto px-6 py-3 rounded-full text-xs sm:text-sm inline-flex items-center justify-center gap-2">
                  ${icon('Calendar', 'w-4 h-4')}
                  <span>${esc(t('consultWithPartner'))}</span>
                </button>
                <a href="/about#partner-profile" data-nav="/about#partner-profile" class="link-editorial justify-center sm:justify-start text-xs sm:text-sm text-brand px-1 py-1.5">
                  ${esc(t('viewInAbout'))} ${icon('ArrowUpRight', 'w-3.5 h-3.5')}
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>`;
  }

  // ==================== PAGE 1: HOME ====================
  function renderHomePage() {
    const d = state.data;
    const hero = d.hero || {};
    const tb = d.trustedBar || {};
    const vidSec = d.videoSection || {};
    const srvSec = d.servicesSection || {};
    const featuredServices = (d.services || []).filter(x => x.featured !== false);
    const wc = d.whyChoose || {};
    const casesSec = d.casesPage || {};
    const testSec = d.testimonialsSection || {};
    const posts = (d.posts || []).filter(p => p.published !== false).slice(0, 3);
    const cases = (d.cases || []).slice(0, 4);
    const reviews = d.testimonials || [];
    const cta = d.ctaBanner || {};
    const s = d.settings || {};

    return `
      <!-- SECTION 1: HERO -->
      <section class="hero-fullscreen sec-textured relative overflow-hidden bg-hero border-b border-white/15">
        <div class="hidden lg:block bg-photo-layer">
          <img src="${esc(hero.heroImage || '/images/hero-banner.jpg')}" alt="${esc(s.advocateName)}" style="object-position: right center;" />
          <div class="scrim-hero"></div>
        </div>
        <div class="bg-pattern-fluted"></div>

        <div class="lg:hidden relative w-full bg-hero border-b border-white/15 overflow-hidden">
          <img src="${esc(hero.heroImage || '/images/hero-banner.jpg')}" alt="${esc(s.advocateName)}"
               class="w-full h-[230px] sm:h-[340px] md:h-[400px] object-cover object-right-top" />
          <div class="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[var(--hero-bg)] to-transparent"></div>
        </div>

        <div class="relative w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 lg:py-16 flex-1 flex items-center z-10">
          <div class="w-full lg:w-[55%] space-y-4 sm:space-y-6">
            <div class="inline-flex flex-wrap items-center gap-2 px-3 sm:px-4 py-1.5 rounded-full border border-[var(--accent-gold)]/70 bg-[#0B1526]/85 text-gold-light text-[11px] sm:text-sm font-semibold">
              ${esc(hero.badge)}
            </div>

            <h1 class="font-legal text-[26px] sm:text-4xl md:text-5xl lg:text-[50px] font-bold leading-[1.2] text-white">
              ${esc(hero.headlineMain)}
              <span class="block text-gold-light mt-1 sm:mt-1.5">${esc(hero.headlineGold)}</span>
            </h1>

            <p class="text-sm sm:text-base text-slate-200 max-w-xl leading-relaxed">${esc(hero.subheadline)}</p>

            <div class="flex sm:inline-flex items-center gap-3 px-3.5 sm:px-4 py-3 rounded-xl bg-[#102038] border border-[var(--accent-gold)]/55 text-white w-full sm:w-auto">
              <span class="text-gold-light shrink-0">${icon('Award', 'w-5 h-5')}</span>
              <div class="leading-snug min-w-0">
                <p class="text-xs sm:text-sm font-bold text-white">${esc(s.advocateName)} — <span class="text-gold-light">${esc(s.consultationFeeNote)}</span></p>
                <p class="text-[11px] text-slate-300 mt-0.5">${esc(s.education)} • ${esc(t('advocateCourtSub'))}</p>
              </div>
            </div>

            <div class="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3 pt-1">
              <a href="${esc(getTelHref())}" class="btn-gold px-3.5 sm:px-7 py-3 sm:py-3.5 rounded-full text-xs sm:text-base inline-flex items-center justify-center gap-1.5 sm:gap-2">
                ${icon('PhoneCall', 'w-4 h-4 shrink-0')}
                <span class="truncate">${esc(hero.primaryBtnText)}</span>
              </a>
              <a href="${esc(getWaCallHref())}" target="_blank" rel="noopener noreferrer" class="btn-whatsapp px-3.5 sm:px-6 py-3 sm:py-3.5 rounded-full bg-emerald-600 text-white border border-emerald-400/50 text-xs sm:text-base font-bold inline-flex items-center justify-center gap-1.5 sm:gap-2">
                ${icon('MessageCircle', 'w-4 h-4 shrink-0')}
                <span class="truncate">${esc(hero.whatsappCallBtnText || t('whatsappCallBtn'))}</span>
              </a>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-4 pt-3 border-t border-white/15 max-w-xl">
              ${(hero.highlights || []).map((hl, idx) => `
                <div class="flex items-center gap-3 bg-white/[0.04] sm:bg-transparent border border-white/10 sm:border-0 rounded-xl px-3 py-2.5 sm:p-0 ${idx > 0 ? 'sm:border-l sm:border-[var(--accent-gold)]/35 sm:pl-4' : ''}">
                  <span class="text-gold-light shrink-0">${icon(hl.icon, 'w-5 h-5')}</span>
                  <div class="leading-tight">
                    <p class="text-xs sm:text-sm font-bold text-white">${esc(hl.title)}</p>
                    <p class="text-xs text-slate-300">${esc(hl.subtitle)}</p>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      </section>

      ${renderPartnerShowcaseSection()}

      <!-- SECTION 2: TRUSTED BY CLIENTS -->
      <section class="sec-textured relative w-full bg-sec-trusted border-b border-[#D5C6AA] py-9 sm:py-10 overflow-hidden">
        <div class="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 z-10">
          <div class="flex items-center justify-center gap-4 mb-6">
            <span class="h-[1px] w-12 sm:w-32 bg-gradient-to-r from-transparent to-[#B3832E]/70"></span>
            <p class="text-[11px] sm:text-xs uppercase tracking-[0.22em] text-brand font-extrabold text-center">${esc(tb.title)}</p>
            <span class="h-[1px] w-12 sm:w-32 bg-gradient-to-l from-transparent to-[#B3832E]/70"></span>
          </div>
          <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
            ${(tb.items || []).map((item, idx) => `
              <div class="trusted-seal flex items-center justify-start lg:justify-center gap-2.5 sm:gap-3.5 bg-white/85 lg:bg-transparent border border-[#D7CCB8] lg:border-0 rounded-xl p-3 lg:p-0 lg:px-3 ${idx > 0 ? 'lg:border-l lg:border-[#C9B99B]' : ''}">
                <span class="trusted-seal-icon w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-white border border-[#CEBE9F] flex items-center justify-center text-brand shrink-0">
                  ${icon(item.icon, 'w-4 h-4 sm:w-5 sm:h-5')}
                </span>
                <span class="text-xs sm:text-sm font-bold text-ink leading-snug">${esc(item.label)}</span>
              </div>
            `).join('')}
          </div>
        </div>
      </section>

      <!-- SECTION 2.5: FEATURED VIDEO BRIEFING (SCROLL AUTOPLAY) -->
      <section id="featured-video-section" class="sec-textured relative py-14 sm:py-20 bg-sec-briefing border-b border-[#D5DCE6] overflow-hidden">
        <div class="bg-pattern-ledger"></div>
        <div class="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 z-10">
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            <!-- Left: Mobile & Desktop Optimized 16:9 Video Frame -->
            <div class="lg:col-span-6 w-full">
              <div class="video-frame-wrapper">
              <div class="relative z-10 rounded-2xl overflow-hidden border border-[#C6D2E2] bg-[#081325] shadow-xl">
                <div class="h-1.5 bg-[var(--accent-gold)]"></div>
                <div id="scroll-video-player-host" data-video-url="${esc(s.introVideoUrl || '')}" class="video-embed-frame">
                  <button type="button" id="scroll-video-play-trigger" aria-label="Play Video Briefing"
                          class="video-poster-trigger group cursor-pointer text-left focus:outline-none">
                    <img src="${esc(hero.heroImage || '/images/hero-banner.jpg')}" alt="${esc(s.advocateName)}"
                         class="w-full h-full object-cover object-right-top transition-transform duration-500 group-hover:scale-105" />
                    <div class="absolute inset-0 bg-gradient-to-t from-[#091426]/90 via-[#091426]/35 to-transparent"></div>
                    <div class="absolute inset-0 flex flex-col items-center justify-center p-4 text-center">
                      <span class="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-[var(--accent-gold-light)] text-[#0E1726] flex items-center justify-center shadow-xl ring-4 ring-white/25 transition-transform duration-300 group-hover:scale-110">
                        ${icon('Play', 'w-6 h-6 sm:w-7 sm:h-7 ml-0.5', 'currentColor')}
                      </span>
                      <span class="mt-3 px-3.5 py-1 rounded-full bg-[#091426]/85 border border-[var(--accent-gold)]/60 text-gold-light text-xs sm:text-sm font-bold tracking-wide">
                        ${esc(state.lang === 'bn' ? 'ভিডিও ব্রিফিং প্লে করুন' : 'Tap to Play Briefing')}
                      </span>
                    </div>
                  </button>
                </div>
              </div>
              </div>
            </div>

            <!-- Right: Video Overview & Text Details -->
            <div class="lg:col-span-6 space-y-5">
              <span class="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-[#EDF3FC] border border-[#C7D8F4] text-brand text-xs font-extrabold uppercase tracking-widest">
                ${icon('Play', 'w-3 h-3 text-gold', 'currentColor')} ${esc(vidSec.eyebrow || 'FEATURED LEGAL BRIEFING')}
              </span>

              <h2 class="font-legal text-2xl sm:text-3xl lg:text-4xl font-bold text-ink leading-tight">
                ${esc(vidSec.heading || s.introVideoTitle || s.siteName)}
              </h2>

              <p class="text-sm sm:text-base text-body leading-relaxed">
                ${esc(vidSec.description || s.introVideoSummary || '')}
              </p>

              ${(vidSec.points && vidSec.points.length) ? `
                <ul class="space-y-2.5 pt-1">
                  ${vidSec.points.map(pt => `
                    <li class="flex items-start gap-2.5 text-sm text-ink font-semibold">
                      ${icon('CheckCircle2', 'w-4 h-4 text-emerald-700 shrink-0 mt-0.5')}
                      <span>${esc(pt)}</span>
                    </li>
                  `).join('')}
                </ul>
              ` : ''}

              <div class="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3 pt-2">
                <a href="${esc(getTelHref())}" class="btn-brand w-full sm:w-auto px-6 py-3 rounded-full text-xs sm:text-sm inline-flex items-center justify-center gap-2">
                  ${icon('PhoneCall', 'w-4 h-4 text-gold-light')}
                  <span>${esc(hero.primaryBtnText || t('callLabel'))}</span>
                </a>
                <a href="${esc(getWaHref(state.lang === 'bn' ? 'আসসালামু আলাইকুম, আমি হোয়াটসঅ্যাপে আইনি পরামর্শ নিতে চাই।' : 'Assalamu Alaikum, I would like legal consultation via WhatsApp.'))}" target="_blank" rel="noopener noreferrer"
                   class="btn-whatsapp w-full sm:w-auto px-5 py-3 rounded-full bg-emerald-700 border border-emerald-500/60 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2">
                  ${icon('MessageCircle', 'w-4 h-4')}
                  <span>${esc(t('whatsappMessageAlwaysOpen'))} (${esc(t('alwaysOpenTag'))})</span>
                </a>
              </div>

              ${vidSec.note ? `
                <p class="text-xs font-bold text-muted pt-1 inline-flex items-center gap-1.5">
                  ${icon('ShieldCheck', 'w-4 h-4 text-emerald-700 shrink-0')}
                  <span>${esc(vidSec.note)}</span>
                </p>
              ` : ''}
            </div>
          </div>
        </div>
      </section>

      <!-- SECTION 3: SPECIALIZED LEGAL SERVICES -->
      <section class="sec-textured relative py-14 sm:py-20 bg-sec-services border-b border-line overflow-hidden">
        <div class="bg-photo-layer">
          <img src="${esc(srvSec.backgroundImage || '/images/courthouse-scales.jpg')}" alt="" loading="lazy" />
          <div class="scrim-light-white"></div>
        </div>
        <div class="bg-pattern-ledger"></div>

        <div class="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 z-10">
          <div class="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-7 mb-10 border-b border-[#D9CEB8]">
            <div class="max-w-2xl">
              <p class="text-xs uppercase tracking-[0.22em] text-gold font-extrabold">${esc(srvSec.eyebrow)}</p>
              <h2 class="font-legal text-2xl sm:text-4xl font-bold text-ink mt-2">${esc(srvSec.heading)}</h2>
              <p class="text-sm sm:text-base text-body mt-2.5">${esc(srvSec.pageSubtitle)}</p>
            </div>
            <a href="/services" data-nav="/services" class="btn-brand px-6 py-3 rounded-lg text-xs sm:text-sm inline-flex items-center gap-2 shrink-0 w-fit">
              ${esc(t('viewAllServices'))} ${icon('ArrowRight', 'w-4 h-4')}
            </a>
          </div>

          <div class="flex flex-wrap justify-center gap-6">
            ${featuredServices.map((srv, idx) => {
              const ac = getAccent(srv.color, idx);
              const num = String(idx + 1).padStart(2, '0');
              return `
                <a href="/services#${esc(srv.slug)}" data-nav="/services#${esc(srv.slug)}"
                   class="min-card has-own-bar rounded-xl overflow-hidden flex flex-col justify-between w-full sm:w-[calc(50%-12px)] lg:w-[calc(33.333%-16px)]">
                  <div class="h-40 overflow-hidden relative bg-slate-100">
                    <img src="${esc(srv.image || '/images/law-desk-gavel.jpg')}" alt="${esc(srv.title)}" loading="lazy" class="card-media-zoom w-full h-full object-cover" />
                    <div class="card-top-stripe absolute top-0 inset-x-0 h-1 ${ac.bar}"></div>
                    <div class="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-[#081325]/45 to-transparent pointer-events-none"></div>
                    <span class="absolute top-3 right-3 px-2.5 py-0.5 rounded-md bg-[#081325]/80 border border-[var(--accent-gold-light)]/50 text-[11px] font-extrabold text-gold-light tracking-wider">${num}</span>
                  </div>
                  <div class="p-5 sm:p-6 flex-1 flex flex-col justify-between bg-white">
                    <div>
                      <div class="flex items-center gap-2.5 mb-3">
                        <span class="w-9 h-9 rounded-lg ${ac.chipBg} ${ac.chipText} border ${ac.chipBorder} flex items-center justify-center shrink-0">
                          ${icon(srv.icon, 'w-4 h-4')}
                        </span>
                        <h3 class="font-legal text-base sm:text-lg font-bold text-ink leading-snug">${esc(srv.title)}</h3>
                      </div>
                      <p class="text-sm text-body leading-relaxed">${esc(srv.shortDesc)}</p>
                    </div>
                    <div class="pt-4 mt-5 border-t border-slate-200 flex items-center justify-between text-xs font-extrabold ${ac.chipText} uppercase tracking-wider">
                      <span>${esc(t('explorePracticeArea'))}</span>
                      <span class="card-arrow inline-flex">${icon('ArrowRight', 'w-4 h-4')}</span>
                    </div>
                  </div>
                </a>`;
            }).join('')}
          </div>
        </div>
      </section>

      <!-- SECTION 4: WHY CHOOSE (DARK OXFORD NAVY CHAMBERS BAND FOR STRONG RHYTHM) -->
      <section class="sec-textured relative bg-sec-why-dark text-white border-y-2 border-[var(--accent-gold)]/70 py-14 sm:py-20 overflow-hidden">
        <div class="bg-photo-layer">
          <img src="${esc(wc.backgroundImage || '/images/courthouse-bg.jpg')}" alt="" loading="lazy" />
          <div class="scrim-dark-heritage"></div>
        </div>
        <div class="bg-pattern-fluted"></div>

        <div class="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 z-10">
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-8 sm:gap-10 items-center">
            <div class="lg:col-span-5">
              <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-[var(--accent-gold-light)]/45 text-[11px] font-extrabold uppercase tracking-[0.2em] text-gold-light">
                ${icon('ShieldCheck', 'w-3.5 h-3.5')} ${esc(t('chamberStandards'))}
              </span>
              <h2 class="font-legal text-2xl sm:text-4xl font-bold text-white leading-tight mt-3">${esc(wc.heading)}</h2>
              <p class="text-slate-200/90 text-sm sm:text-base mt-4 leading-relaxed">${esc(wc.description)}</p>
              <div class="mt-6">
                <a href="/about" data-nav="/about" class="link-editorial text-sm text-gold-light">
                  <span>${esc(t('meetAdvocate'))} ${esc(s.advocateName)}</span>
                  <span class="link-arrow inline-flex">${icon('ArrowRight', 'w-4 h-4')}</span>
                </a>
              </div>
            </div>
            <div class="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
              ${(wc.items || []).map((item) => `
                <div class="pillar-dark-card rounded-2xl p-4 sm:p-5 text-center">
                  <div class="pillar-icon-wrap w-12 h-12 rounded-xl bg-white/10 border border-[var(--accent-gold-light)]/40 text-gold-light flex items-center justify-center mx-auto mb-3.5">
                    ${icon(item.icon, 'w-5 h-5')}
                  </div>
                  <p class="font-legal text-sm font-bold text-white leading-snug">${esc(item.title)}</p>
                  <p class="text-xs font-medium text-slate-300 mt-1.5">${esc(item.subtitle)}</p>
                </div>`).join('')}
            </div>
          </div>
        </div>
      </section>

      <!-- SECTION 5: NOTABLE LEGAL OUTCOMES -->
      <section class="sec-textured relative py-14 sm:py-20 bg-sec-cases border-b border-[#C6D2E0] overflow-hidden">
        <div class="bg-photo-layer">
          <img src="${esc(casesSec.backgroundImage || '/images/law-desk-gavel.jpg')}" alt="" loading="lazy" />
          <div class="scrim-light-slate"></div>
        </div>
        <div class="bg-pattern-ledger"></div>

        <div class="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 z-10">
          <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 mb-10 border-b border-[#C9D5E3]">
            <div>
              <p class="text-xs uppercase tracking-[0.22em] text-brand font-extrabold">${esc(t('provenTrackRecord'))}</p>
              <h2 class="font-legal text-2xl sm:text-4xl font-bold text-ink mt-1.5">${esc(t('notableLegalOutcomes'))}</h2>
            </div>
            <a href="/cases" data-nav="/cases" class="link-editorial text-sm text-brand shrink-0">
              <span>${esc(t('viewAllCaseStudies'))}</span>
              <span class="link-arrow inline-flex">${icon('ArrowRight', 'w-4 h-4')}</span>
            </a>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
            ${cases.map((c, idx) => {
              const cat = getCategory(c.categoryId);
              const ac = getAccent('', idx);
              return `
                <button type="button" data-open-case="${esc(c.id)}" class="min-card case-dossier-card text-left rounded-xl p-5 sm:p-6 space-y-3.5 cursor-pointer flex flex-col justify-between h-full">
                  <div class="space-y-3.5 w-full">
                    <div class="flex items-center justify-between gap-2 flex-wrap">
                      <span class="px-3 py-1 rounded-md text-xs font-bold ${ac.chipBg} ${ac.chipText} border ${ac.chipBorder} inline-flex items-center gap-1.5">
                        ${icon(cat ? cat.icon : 'Scale', 'w-3.5 h-3.5')} ${esc(cat ? cat.name : t('caseStudy'))}
                      </span>
                      <span class="inline-flex items-center gap-1 px-3 py-1 rounded-md text-xs font-bold bg-[#EAF6F1] text-emerald-800 border border-[#B7DFCC]">
                        ${icon('CheckCircle2', 'w-3.5 h-3.5')} ${esc(c.outcome)} (${esc(c.year)})
                      </span>
                    </div>
                    <h3 class="font-legal text-lg sm:text-xl font-bold text-ink leading-snug">${esc(c.title)}</h3>
                    <p class="text-sm text-body leading-relaxed">${esc(c.summary)}</p>
                    <p class="text-xs text-ink bg-[#F5F8FC] px-3.5 py-2.5 rounded-lg border border-slate-200">
                      <strong class="text-brand">${esc(t('outcomeLabel'))}</strong> ${esc(c.result)}
                    </p>
                  </div>
                  <div class="w-full pt-3 mt-1 border-t border-slate-100 flex items-center justify-between text-xs font-extrabold text-brand uppercase tracking-wider">
                    <span>${esc(t('clickStrategy'))}</span>
                    <span class="card-arrow inline-flex">${icon('ArrowRight', 'w-4 h-4')}</span>
                  </div>
                </button>`;
            }).join('')}
          </div>
        </div>
      </section>

      <!-- SECTION 6: LATEST ARTICLES & INSIGHTS -->
      <section class="sec-textured relative py-14 sm:py-20 bg-sec-blog border-b border-[#DDD0B6] overflow-hidden">
        <div class="bg-pattern-ledger"></div>
        <div class="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 z-10">
          <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 mb-10 border-b border-[#DECFAF]">
            <div>
              <p class="text-xs uppercase tracking-[0.22em] text-gold font-extrabold">${esc(t('legalKnowledgeBase'))}</p>
              <h2 class="font-legal text-2xl sm:text-4xl font-bold text-ink mt-1.5">${esc(t('latestArticlesHeading'))}</h2>
            </div>
            <a href="/blog" data-nav="/blog" class="link-editorial text-sm text-brand shrink-0">
              <span>${esc(t('readAllArticles'))}</span>
              <span class="link-arrow inline-flex">${icon('ArrowRight', 'w-4 h-4')}</span>
            </a>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            ${posts.map((post, idx) => {
              const cat = getCategory(post.categoryId);
              const ac = getAccent('', idx);
              return `
                <a href="/blog/${esc(post.slug)}" data-nav="/blog/${esc(post.slug)}" class="min-card rounded-xl overflow-hidden flex flex-col">
                  <div class="relative h-48 overflow-hidden bg-slate-100">
                    <img src="${esc(post.image || '/images/tax-advisory-desk.jpg')}" alt="${esc(post.title)}" loading="lazy" class="card-media-zoom w-full h-full object-cover object-top" />
                    <span class="absolute top-3 left-3 px-3 py-1 rounded-md text-xs font-bold bg-white text-ink border border-slate-200">${esc(cat ? cat.name : t('legalUpdate'))}</span>
                  </div>
                  <div class="p-5 sm:p-6 flex-1 flex flex-col justify-between bg-white">
                    <div>
                      <div class="flex items-center gap-3 text-xs text-muted font-semibold mb-2.5">
                        <span class="inline-flex items-center gap-1">${icon('Calendar', 'w-3.5 h-3.5 text-brand')} ${esc(post.date)}</span>
                        <span class="inline-flex items-center gap-1">${icon('Clock', 'w-3.5 h-3.5 text-gold')} ${esc(post.readTime)}</span>
                      </div>
                      <h3 class="font-legal text-base sm:text-lg font-bold text-ink line-clamp-2 leading-snug">${esc(post.title)}</h3>
                      <p class="text-sm text-body mt-2.5 line-clamp-3 leading-relaxed">${esc(post.excerpt)}</p>
                    </div>
                    <span class="inline-flex items-center gap-1.5 text-xs font-extrabold ${ac.chipText} uppercase tracking-wider pt-4 mt-4 border-t border-slate-200">
                      ${esc(t('readFullArticle'))} <span class="card-arrow inline-flex">${icon('ArrowRight', 'w-3.5 h-3.5')}</span>
                    </span>
                  </div>
                </a>`;
            }).join('')}
          </div>
        </div>
      </section>

      <!-- SECTION 7: CLIENT TESTIMONIALS -->
      <section class="sec-textured relative py-14 sm:py-20 bg-sec-reviews border-b border-[#D8D3C8] overflow-hidden">
        <div class="bg-photo-layer">
          <img src="${esc(testSec.backgroundImage || '/images/tax-advisory-desk.jpg')}" alt="" loading="lazy" />
          <div class="scrim-light-lavender"></div>
        </div>
        <div class="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 z-10">
          <div class="text-center max-w-2xl mx-auto mb-12">
            <span class="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-white border border-slate-300 text-ink text-xs font-extrabold uppercase tracking-widest">
              ${icon('Star', 'w-3.5 h-3.5 text-amber-500', 'currentColor')} ${esc(testSec.eyebrow)}
            </span>
            <h2 class="font-legal text-2xl sm:text-4xl font-bold text-ink mt-3">${esc(testSec.heading)}</h2>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            ${reviews.map(r => `
              <div class="min-card quote-card rounded-2xl p-6 sm:p-7 flex flex-col justify-between">
                <span class="quote-mark-bg" aria-hidden="true">&ldquo;</span>
                <div class="relative z-10">
                  <div class="flex items-center gap-1 text-amber-500 mb-4">
                    ${Array.from({ length: r.rating || 5 }).map(() => icon('Star', 'w-4 h-4', 'currentColor')).join('')}
                  </div>
                  <p class="text-sm sm:text-[15px] text-ink leading-relaxed italic">&ldquo;${esc(r.quote)}&rdquo;</p>
                </div>
                <div class="relative z-10 pt-5 mt-5 border-t border-slate-200/80 flex items-center gap-3">
                  <span class="w-10 h-10 rounded-full bg-hero border border-[var(--accent-gold)]/55 text-gold-light font-legal font-bold text-sm flex items-center justify-center shrink-0">${esc((r.name || 'C').charAt(0))}</span>
                  <div>
                    <p class="font-bold text-ink text-sm">${esc(r.name)}</p>
                    <p class="text-xs font-semibold text-muted">${esc(r.role)}</p>
                  </div>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      </section>

      <!-- SECTION 8: FINAL CTA BANNER -->
      <section class="sec-textured relative py-14 sm:py-20 bg-sec-cta border-t-2 border-[var(--accent-gold)]/75 text-white overflow-hidden">
        <div class="bg-photo-layer">
          <img src="${esc(cta.backgroundImage || '/images/courthouse-scales.jpg')}" alt="" loading="lazy" />
          <div class="scrim-cta"></div>
        </div>
        <div class="bg-pattern-fluted"></div>
        <div class="relative max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-5 z-10">
          <span class="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white/10 border border-[var(--accent-gold-light)]/45 text-gold-light text-xs font-bold uppercase tracking-widest">
            ${icon('Scale', 'w-3.5 h-3.5')} ${esc(s.consultationFeeNote)}
          </span>
          <h2 class="font-legal text-2xl sm:text-4xl font-bold text-white leading-tight">${esc(cta.heading)}</h2>
          <div class="chambers-rule w-28 mx-auto opacity-85"></div>
          <p class="text-slate-200 max-w-2xl mx-auto text-sm sm:text-base leading-relaxed">${esc(cta.subheading)}</p>
          <div class="flex flex-col sm:flex-row flex-wrap justify-center items-stretch sm:items-center gap-3 sm:gap-4 pt-2 max-w-md sm:max-w-none mx-auto">
            <button data-open-consult="" class="btn-gold w-full sm:w-auto px-6 sm:px-8 py-3.5 rounded-full text-sm sm:text-base inline-flex items-center justify-center gap-2">
              ${icon('MessageCircle', 'w-4 h-4')}
              <span>${esc(cta.buttonText)}</span>
              ${icon('ArrowRight', 'w-4 h-4')}
            </button>
            <a href="/contact" data-nav="/contact" class="btn-ivory w-full sm:w-auto px-6 sm:px-7 py-3.5 rounded-full text-sm sm:text-base inline-flex items-center justify-center gap-2">
              ${icon('PhoneCall', 'w-4 h-4 text-brand')} ${esc(t('contactChamber'))}
            </a>
          </div>
        </div>
      </section>
    `;
  }

  function renderPageBanner(eyebrow, heading, subtitle, bgImage = '/images/courthouse-scales.jpg') {
    return `
      <section class="sec-textured relative overflow-hidden border-b-2 border-[var(--accent-gold)] py-12 sm:py-16 text-center bg-hero text-white">
        <div class="bg-photo-layer">
          <img src="${esc(bgImage)}" alt="" />
          <div class="scrim-dark-banner"></div>
        </div>
        <div class="bg-pattern-fluted"></div>
        <div class="relative max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 space-y-3.5 z-10">
          <span class="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-white/10 border border-[var(--accent-gold)]/60 text-gold-light text-xs font-bold uppercase tracking-widest">
            ${icon('Scale', 'w-3.5 h-3.5')} ${esc(eyebrow)}
          </span>
          <h1 class="font-legal text-2xl sm:text-4xl md:text-5xl font-bold text-white">${esc(heading)}</h1>
          <p class="text-slate-200 text-sm sm:text-base font-medium leading-relaxed">${esc(subtitle)}</p>
        </div>
      </section>`;
  }

  // ==================== PAGE 2: ABOUT ====================
  function renderAboutPage() {
    const a = state.data.aboutPage || {};
    const s = state.data.settings || {};
    return `
      <section class="sec-textured relative overflow-hidden bg-hero text-white border-b-2 border-[var(--accent-gold)] py-12 sm:py-20">
        <div class="bg-photo-layer">
          <img src="${esc(a.bannerImage || '/images/courthouse-scales.jpg')}" alt="" />
          <div class="scrim-dark-banner"></div>
        </div>
        <div class="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 z-10">
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div class="lg:col-span-5">
              <div class="bg-white p-3 rounded-2xl border border-slate-300 max-w-md mx-auto">
                <img src="${esc(a.portraitImage || '/images/advocate-portrait.jpg')}" alt="${esc(a.heading)}" class="w-full h-[280px] sm:h-[420px] object-cover object-top rounded-xl" />
                <div class="pt-3.5 pb-1 px-2 text-center">
                  <p class="font-legal text-lg sm:text-xl font-bold text-ink">${esc(a.heading)}</p>
                  <p class="text-xs font-bold text-brand mt-0.5">${esc(s.siteName)}</p>
                </div>
              </div>
            </div>
            <div class="lg:col-span-7 space-y-5">
              <span class="inline-block px-3.5 py-1 rounded-full bg-white/10 border border-[var(--accent-gold)]/60 text-gold-light text-xs font-bold uppercase tracking-widest">${esc(a.eyebrow)}</span>
              <h1 class="font-legal text-3xl sm:text-5xl font-bold text-white leading-tight">${esc(a.heading)}</h1>
              <p class="text-gold-light font-semibold text-base sm:text-lg">${esc(a.role)}</p>
              <div class="space-y-4 text-slate-200 text-sm sm:text-base leading-relaxed pt-1">
                ${(a.bioParagraphs || []).map(p => `<p>${esc(p)}</p>`).join('')}
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-xs sm:text-sm text-white font-medium">
                <div class="flex items-start gap-2.5 bg-white/10 border border-white/20 rounded-xl p-3.5">${icon('Landmark', 'w-4 h-4 text-gold-light shrink-0 mt-0.5')}<span><strong class="block text-gold-light text-xs uppercase">${esc(t('courtChamber'))}</strong>${esc(s.officeAddress)}</span></div>
                ${s.secondChamber ? `<div class="flex items-start gap-2.5 bg-white/10 border border-white/20 rounded-xl p-3.5">${icon('MapPin', 'w-4 h-4 text-gold-light shrink-0 mt-0.5')}<span><strong class="block text-gold-light text-xs uppercase">${esc(t('farmgateChamber'))}</strong>${esc(s.secondChamber)}</span></div>` : ''}
                <div class="flex items-center gap-2.5 bg-emerald-900/60 border border-emerald-400/50 rounded-xl p-3.5 sm:col-span-2">${icon('MessageCircle', 'w-4 h-4 text-emerald-300 shrink-0')}<span><strong class="text-white">${esc(s.consultationFeeNote)}</strong></span></div>
              </div>
              <div class="flex flex-col sm:flex-row flex-wrap gap-3 sm:gap-3.5 pt-3">
                <button data-open-consult="" class="btn-gold w-full sm:w-auto px-7 py-3 rounded-full text-sm inline-flex items-center justify-center gap-2">${icon('Calendar', 'w-4 h-4')} ${esc(t('bookConsultation'))} ${icon('ArrowRight', 'w-4 h-4')}</button>
                <a href="tel:${esc(s.whatsappNumber)}" class="w-full sm:w-auto px-6 py-3 rounded-full bg-white text-ink font-bold text-sm inline-flex items-center justify-center gap-2">${icon('Phone', 'w-4 h-4 text-brand')} ${esc(s.phoneDisplay)}</a>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section class="sec-textured w-full py-12 bg-white border-b border-line">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div class="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
            ${(a.stats || []).map((st, idx) => {
              const ac = getAccent('', idx);
              return `
                <div class="hover-chip rounded-xl p-5 sm:p-6 text-center ${ac.chipBg} border ${ac.chipBorder}">
                  <p class="font-legal text-2xl sm:text-4xl font-bold ${ac.chipText}">${esc(st.value)}</p>
                  <p class="text-xs sm:text-sm text-ink mt-1.5 font-bold">${esc(st.label)}</p>
                </div>`;
            }).join('')}
          </div>
        </div>
      </section>

      ${(() => {
        const p = state.data.partner || {};
        if (p.enabled === false || !p.name) return '';
        const cleanPhone = String(p.phone || '').replace(/[^0-9+]/g, '');
        const telHref = cleanPhone ? ('tel:' + (cleanPhone.startsWith('+') ? cleanPhone : (cleanPhone.startsWith('88') ? '+' + cleanPhone : '+88' + cleanPhone))) : '';
        const consultLabel = `${state.lang === 'bn' ? 'পার্টনার পরামর্শ' : 'Partner Consultation'} — ${p.name}`;
        return `
        <section id="partner-profile" class="sec-textured scroll-mt-24 py-14 sm:py-20 bg-sec-partner border-b border-[#DED3BE]">
          <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
            <div class="text-center max-w-2xl mx-auto">
              <span class="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-white border border-[#D8C7A4] text-brand text-xs font-extrabold uppercase tracking-widest">
                ${icon('Users', 'w-3.5 h-3.5 text-gold')} ${esc(p.roleLabel || t('partnerBadge'))}
              </span>
              <h2 class="font-legal text-2xl sm:text-4xl font-bold text-ink mt-2.5">${esc(p.name)}</h2>
              <p class="text-sm sm:text-base font-semibold text-brand mt-1">${esc(p.designation)} • ${esc(p.court)}</p>
              ${p.sectionSubtitle ? `<p class="text-xs sm:text-sm text-muted mt-2">${esc(p.sectionSubtitle)}</p>` : ''}
            </div>

            <div class="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
              <div class="lg:col-span-4">
                <div class="partner-portrait-frame rounded-2xl p-3 bg-white max-w-sm mx-auto">
                  <div class="rounded-xl overflow-hidden bg-white border border-slate-200 aspect-[4/4.2]">
                    <img src="${esc(p.photo || '/images/partner-ash-hadul.png')}" alt="${esc(p.name)}" class="w-full h-full object-cover object-top" />
                  </div>
                  <div class="pt-4 pb-1 px-2 text-center space-y-1.5">
                    <p class="font-legal text-lg font-bold text-ink">${esc(p.name)}</p>
                    <p class="text-xs font-extrabold text-brand">${esc(p.designation)}</p>
                    <p class="text-[11px] text-muted">${esc(p.chamberAddress)}</p>
                    <div class="flex flex-wrap justify-center gap-2 pt-2">
                      ${telHref ? `<a href="${esc(telHref)}" class="px-3 py-1.5 rounded-lg bg-[#EDF3FC] border border-[#C7D8F4] text-brand text-xs font-bold inline-flex items-center gap-1">${icon('PhoneCall', 'w-3 h-3')} ${esc(p.phoneDisplay || p.phone)}</a>` : ''}
                      ${p.email ? `<a href="mailto:${esc(p.email)}" class="px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-ink text-xs font-bold inline-flex items-center gap-1">${icon('Mail', 'w-3 h-3')} Email</a>` : ''}
                      ${p.linkedin ? `<a href="${esc(p.linkedin)}" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg bg-[#0A66C2]/10 border border-[#0A66C2]/25 text-[#0A66C2] text-xs font-bold inline-flex items-center gap-1">LinkedIn ${icon('ArrowUpRight', 'w-3 h-3')}</a>` : ''}
                    </div>
                  </div>
                </div>
              </div>

              <div class="lg:col-span-8 space-y-6">
                <div class="bg-white rounded-2xl border border-[#DFD6C5] p-5 sm:p-7 space-y-3 shadow-sm">
                  <h3 class="font-legal text-lg sm:text-xl font-bold text-ink">${esc(t('partnerSummaryTitle'))}</h3>
                  <p class="text-sm sm:text-base text-body leading-relaxed">${esc(p.summary)}</p>
                  <p class="text-xs sm:text-sm text-emerald-900 bg-[#EAF6F1] border border-[#B7DFCC] rounded-xl px-4 py-3 font-medium">
                    <strong class="font-extrabold">${esc(t('partnerSpecialQualTitle'))}:</strong> ${esc(p.specialQualification)}
                  </p>
                </div>

                <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div class="bg-white rounded-2xl border border-[#DFD6C5] p-5 space-y-3 shadow-sm">
                    <h3 class="font-legal text-base sm:text-lg font-bold text-ink flex items-center gap-2">${icon('Briefcase', 'w-4 h-4 text-gold')} ${esc(t('partnerExperienceHeading'))}</h3>
                    <div class="space-y-3">
                      ${(p.experience || []).map(ex => `
                        <div class="border-l-2 ${ex.current ? 'border-emerald-600' : 'border-slate-300'} pl-3 py-0.5">
                          <p class="text-sm font-bold text-ink">${esc(ex.role)} ${ex.current ? `<span class="ml-1 text-[10px] font-extrabold text-emerald-700">(${esc(t('presentLabel'))})</span>` : ''}</p>
                          <p class="text-xs font-semibold text-brand">${esc(ex.org)}</p>
                          <p class="text-[11px] text-muted">${esc(ex.period)}</p>
                        </div>
                      `).join('')}
                    </div>
                  </div>

                  <div class="bg-white rounded-2xl border border-[#DFD6C5] p-5 space-y-3 shadow-sm">
                    <h3 class="font-legal text-base sm:text-lg font-bold text-ink flex items-center gap-2">${icon('Award', 'w-4 h-4 text-brand')} ${esc(t('partnerEducationHeading'))}</h3>
                    <div class="space-y-2.5">
                      ${(p.education || []).map(ed => `
                        <div class="flex items-start justify-between gap-2 border-b border-slate-100 last:border-0 pb-2 last:pb-0">
                          <div class="min-w-0">
                            <p class="text-xs sm:text-sm font-bold text-ink">${esc(ed.degree)}</p>
                            <p class="text-[11px] text-muted">${esc(ed.institution)}</p>
                          </div>
                          <span class="text-[11px] font-extrabold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded shrink-0">${esc(ed.year)} • ${esc(ed.result)}</span>
                        </div>
                      `).join('')}
                    </div>
                  </div>
                </div>

                ${p.consultationFeeNote ? `<div class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm font-bold text-emerald-900">${icon('Award', 'w-4 h-4 text-emerald-700 shrink-0')} <span>${esc(p.consultationFeeNote)}</span></div>` : ''}
                <div class="flex flex-col sm:flex-row flex-wrap gap-3">
                  <a href="/partner" data-nav="/partner" class="btn-brand w-full sm:w-auto px-6 py-3 rounded-full text-sm inline-flex items-center justify-center gap-2">
                    <span>${esc(t('viewFullPartnerProfile'))}</span> ${icon('ArrowRight', 'w-4 h-4 text-gold-light')}
                  </a>
                  <button type="button" data-open-consult="${esc(consultLabel)}" class="btn-gold w-full sm:w-auto px-6 py-3 rounded-full text-sm inline-flex items-center justify-center gap-2">
                    ${icon('Calendar', 'w-4 h-4')} ${esc(t('consultWithPartner'))}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>`;
      })()}

      <section class="sec-textured py-14 sm:py-20 bg-sec-why">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div class="text-center max-w-2xl mx-auto mb-12">
            <p class="text-xs uppercase tracking-[0.22em] text-emerald-800 font-extrabold">${esc(t('qualificationsStanding'))}</p>
            <h2 class="font-legal text-2xl sm:text-4xl font-bold text-ink mt-1.5">${esc(t('legalCredentialsHeading'))}</h2>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-3 gap-6">
            ${(a.credentials || []).map((cr, idx) => {
              const ac = getAccent('', idx);
              return `
                <div class="min-card rounded-xl p-6 space-y-3">
                  <div class="w-11 h-11 rounded-lg ${ac.chipBg} ${ac.chipText} border ${ac.chipBorder} flex items-center justify-center">${icon('Award', 'w-5 h-5')}</div>
                  <h3 class="font-legal text-lg sm:text-xl font-bold text-ink">${esc(cr.title)}</h3>
                  <p class="text-xs font-extrabold ${ac.chipText} uppercase tracking-wider">${esc(cr.org)}</p>
                  <p class="text-sm text-body leading-relaxed">${esc(cr.desc)}</p>
                </div>`;
            }).join('')}
          </div>
        </div>
      </section>
    `;
  }

  // ==================== PAGE 3: SERVICES ====================
  function renderServicesPage() {
    const sec = state.data.servicesSection || {};
    const services = state.data.services || [];
    const faqs = state.data.faqs || [];

    return `
      ${renderPageBanner(sec.eyebrow, sec.heading, sec.pageSubtitle, sec.bannerImage || '/images/law-desk-gavel.jpg')}

      <section class="sec-textured py-14 sm:py-16 bg-sec-services">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-7">
          ${services.map((srv, idx) => {
            const ac = getAccent(srv.color, idx);
            return `
              <div id="${esc(srv.slug)}" class="min-card has-own-bar rounded-xl overflow-hidden scroll-mt-24">
                <div class="card-top-stripe h-1.5 ${ac.bar}"></div>
                <div class="p-5 sm:p-8 lg:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                  <div class="lg:col-span-5 space-y-4">
                    <div class="rounded-xl overflow-hidden border border-slate-200 h-44 bg-slate-100">
                      <img src="${esc(srv.image || '/images/law-desk-gavel.jpg')}" alt="${esc(srv.title)}" loading="lazy" class="w-full h-full object-cover" />
                    </div>
                    <div class="flex items-center gap-3.5">
                      <div class="w-11 h-11 rounded-xl ${ac.chipBg} ${ac.chipText} border ${ac.chipBorder} flex items-center justify-center shrink-0">${icon(srv.icon, 'w-5 h-5')}</div>
                      <h2 class="font-legal text-xl sm:text-2xl font-bold text-ink">${esc(srv.title)}</h2>
                    </div>
                    <p class="text-sm sm:text-base text-body leading-relaxed">${esc(srv.fullDesc || srv.shortDesc)}</p>
                    <div class="pt-1">
                      <button data-open-consult="${esc(srv.title)}" class="btn-brand w-full sm:w-auto px-6 py-3 rounded-full text-sm inline-flex items-center justify-center gap-2">
                        ${icon('Calendar', 'w-4 h-4 text-gold-light')} ${esc(t('consultOnService'))} ${icon('ArrowRight', 'w-4 h-4')}
                      </button>
                    </div>
                  </div>
                  <div class="lg:col-span-7 ${ac.chipBg} border ${ac.chipBorder} rounded-xl p-5 sm:p-6">
                    <h3 class="text-xs uppercase tracking-widest ${ac.chipText} font-extrabold mb-4">${esc(t('keyLegalCoverage'))}</h3>
                    <ul class="space-y-3">
                      ${(srv.features || []).map(feat => `
                        <li class="flex items-start gap-3 text-sm text-ink font-semibold">
                          ${icon('CheckCircle2', 'w-4 h-4 text-emerald-700 shrink-0 mt-0.5')}
                          <span>${esc(feat)}</span>
                        </li>
                      `).join('')}
                    </ul>
                  </div>
                </div>
              </div>`;
          }).join('')}
        </div>
      </section>

      <section class="sec-textured py-14 sm:py-16 bg-sec-trusted border-t border-[#E2D8C5]">
        <div class="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div class="text-center mb-10">
            <p class="text-xs uppercase tracking-[0.22em] text-brand font-extrabold">${esc(t('commonQuestions'))}</p>
            <h2 class="font-legal text-2xl sm:text-4xl font-bold text-ink mt-1.5">${esc(t('faqHeading'))}</h2>
          </div>
          <div class="space-y-3">
            ${faqs.map(faq => {
              const open = state.openFaqId === faq.id;
              return `
                <div class="faq-item ${open ? 'is-open' : ''} rounded-xl bg-white border border-slate-300 overflow-hidden">
                  <button data-toggle-faq="${esc(faq.id)}" aria-expanded="${open ? 'true' : 'false'}" class="w-full px-5 sm:px-6 py-4 text-left flex items-center justify-between gap-4 cursor-pointer hover:bg-[#FAF8F3] transition-colors">
                    <span class="font-legal text-sm sm:text-lg font-bold text-ink">${esc(faq.question)}</span>
                    <span class="faq-chev text-brand shrink-0">${icon('ChevronDown', 'w-5 h-5')}</span>
                  </button>
                  ${open ? `<div class="px-5 sm:px-6 pb-5 pt-3 text-sm text-body font-medium leading-relaxed bg-[#FAF8F3] border-t border-slate-200">${esc(faq.answer)}</div>` : ''}
                </div>`;
            }).join('')}
          </div>
        </div>
      </section>
    `;
  }

  // ==================== PAGE 4: CASES ====================
  function renderCasesPage() {
    const cp = state.data.casesPage || {};
    const allCases = state.data.cases || [];
    const cats = (state.data.categories || []).filter(c => c.type === 'case' || c.type === 'both' || !c.type);
    const filtered = state.caseFilter === 'all' ? allCases : allCases.filter(c => c.categoryId === state.caseFilter);

    return `
      ${renderPageBanner(cp.eyebrow, cp.heading, cp.subtitle, cp.bannerImage || '/images/law-desk-gavel.jpg')}

      <section class="sec-textured py-14 bg-sec-cases">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div class="flex flex-wrap justify-center gap-2.5 mb-10">
            <button data-case-filter="all" class="pill-filter px-4 py-2 rounded-full text-xs sm:text-sm font-bold ${state.caseFilter === 'all' ? 'btn-brand' : 'bg-white border border-slate-300 text-ink'}">${esc(t('allCases'))} (${allCases.length})</button>
            ${cats.map(cat => `
              <button data-case-filter="${esc(cat.id)}" class="pill-filter px-4 py-2 rounded-full text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 ${state.caseFilter === cat.id ? 'btn-brand' : 'bg-white border border-slate-300 text-ink'}">
                ${icon(cat.icon || 'Scale', 'w-3.5 h-3.5')} ${esc(cat.name)}
              </button>
            `).join('')}
          </div>

          ${filtered.length === 0 ? `<div class="text-center py-16 text-muted">${esc(t('noCasesFound'))}</div>` : `
            <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
              ${filtered.map((c, idx) => {
                const cat = getCategory(c.categoryId);
                const ac = getAccent('', idx);
                return `
                  <div data-open-case="${esc(c.id)}" class="min-card rounded-xl overflow-hidden cursor-pointer flex flex-col justify-between">
                    <div class="h-44 overflow-hidden relative bg-slate-100">
                      <img src="${esc(c.image || '/images/law-desk-gavel.jpg')}" alt="${esc(c.title)}" loading="lazy" class="card-media-zoom w-full h-full object-cover" />
                      <span class="absolute top-3 right-3 inline-flex items-center gap-1 px-3 py-1 rounded-md text-xs font-bold bg-emerald-700 text-white">${icon('CheckCircle2', 'w-3.5 h-3.5')} ${esc(c.outcome)} • ${esc(c.year)}</span>
                    </div>
                    <div class="p-6 space-y-3 flex-1 flex flex-col justify-between">
                      <div class="space-y-2.5">
                        <span class="inline-block px-3 py-1 rounded-md text-xs font-bold ${ac.chipBg} ${ac.chipText} border ${ac.chipBorder}">${esc(cat ? cat.name : t('caseStudy'))}</span>
                        <h2 class="font-legal text-lg sm:text-xl font-bold text-ink">${esc(c.title)}</h2>
                        <p class="text-xs font-bold text-gold">${esc(t('clientLabel'))} ${esc(c.clientType)}</p>
                        <p class="text-sm text-body leading-relaxed">${esc(c.summary)}</p>
                      </div>
                      <div class="pt-4 mt-3 border-t border-slate-200 flex items-center justify-between text-xs font-extrabold text-brand">
                        <span>${esc(t('clickStrategy'))}</span>
                        <span class="card-arrow inline-flex">${icon('ArrowRight', 'w-4 h-4')}</span>
                      </div>
                    </div>
                  </div>`;
              }).join('')}
            </div>
          `}
        </div>
      </section>
    `;
  }

  // ==================== PAGE 5: BLOG LISTING ====================
  function renderBlogPage() {
    const bp = state.data.blogPage || {};
    const cats = (state.data.categories || []).filter(c => c.type === 'blog' || c.type === 'both' || !c.type);
    const published = (state.data.posts || []).filter(p => p.published !== false);
    const q = state.blogSearch.trim().toLowerCase();
    const filtered = published.filter(post => {
      const catOk = state.blogFilter === 'all' || post.categoryId === state.blogFilter;
      const qOk = !q || post.title.toLowerCase().includes(q) || (post.excerpt || '').toLowerCase().includes(q);
      return catOk && qOk;
    });

    return `
      ${renderPageBanner(bp.eyebrow, bp.heading, bp.subtitle, bp.bannerImage || '/images/tax-advisory-desk.jpg')}

      <section class="sec-textured py-12 bg-sec-blog">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div class="flex flex-col md:flex-row items-center justify-between gap-5 mb-10">
            <div class="flex flex-wrap justify-center md:justify-start gap-2">
              <button data-blog-filter="all" class="pill-filter px-4 py-2 rounded-full text-xs sm:text-sm font-bold ${state.blogFilter === 'all' ? 'btn-brand' : 'bg-white border border-slate-300 text-ink'}">${esc(t('allTopics'))} (${published.length})</button>
              ${cats.map(cat => `
                <button data-blog-filter="${esc(cat.id)}" class="pill-filter px-4 py-2 rounded-full text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 ${state.blogFilter === cat.id ? 'btn-brand' : 'bg-white border border-slate-300 text-ink'}">
                  ${icon(cat.icon || 'Tag', 'w-3.5 h-3.5')} ${esc(cat.name)}
                </button>
              `).join('')}
            </div>

            <div class="relative w-full md:w-72">
              <span class="text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2">${icon('Search', 'w-4 h-4')}</span>
              <input id="blog-search-input" type="text" value="${esc(state.blogSearch)}" placeholder="${esc(t('searchArticlesPlaceholder'))}"
                     class="w-full pl-10 pr-4 py-2.5 rounded-full bg-white border border-slate-300 text-sm text-ink placeholder-slate-500 focus:outline-none focus:border-[var(--brand-primary)]" />
            </div>
          </div>

          <div id="blog-grid-container">${renderBlogCards(filtered)}</div>
        </div>
      </section>
    `;
  }

  function renderBlogCards(filtered) {
    if (!filtered.length) {
      return `<div class="text-center py-20 text-muted font-medium">${esc(t('noArticlesMatched'))}</div>`;
    }
    return `
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-7">
        ${filtered.map((post, idx) => {
          const cat = getCategory(post.categoryId);
          const ac = getAccent('', idx);
          return `
            <a href="/blog/${esc(post.slug)}" data-nav="/blog/${esc(post.slug)}" class="min-card rounded-xl overflow-hidden flex flex-col">
              <div class="relative h-52 overflow-hidden bg-slate-100">
                <img src="${esc(post.image || '/images/tax-advisory-desk.jpg')}" alt="${esc(post.title)}" loading="lazy" class="card-media-zoom w-full h-full object-cover object-top" />
                <span class="absolute top-3 left-3 px-3 py-1 rounded-md text-xs font-bold bg-white text-ink border border-slate-200">${esc(cat ? cat.name : t('legalUpdate'))}</span>
              </div>
              <div class="p-6 flex-1 flex flex-col justify-between bg-white">
                <div>
                  <div class="flex items-center gap-3 text-xs text-muted font-semibold mb-3">
                    <span class="inline-flex items-center gap-1">${icon('Calendar', 'w-3.5 h-3.5 text-brand')} ${esc(post.date)}</span>
                    <span class="inline-flex items-center gap-1">${icon('Clock', 'w-3.5 h-3.5 text-gold')} ${esc(post.readTime)}</span>
                  </div>
                  <h2 class="font-legal text-lg font-bold text-ink line-clamp-2 leading-snug">${esc(post.title)}</h2>
                  <p class="text-sm text-body mt-3 line-clamp-3 leading-relaxed">${esc(post.excerpt)}</p>
                </div>
                <span class="inline-flex items-center gap-1.5 text-xs font-extrabold ${ac.chipText} uppercase tracking-wider pt-4 mt-5 border-t border-slate-200">
                  ${esc(t('readArticle'))} ${icon('ArrowRight', 'w-3.5 h-3.5')}
                </span>
              </div>
            </a>`;
        }).join('')}
      </div>`;
  }

  // ==================== PAGE 6: SINGLE BLOG POST ====================
  function renderSinglePost(slug) {
    const post = (state.data.posts || []).find(p => p.slug === slug);
    if (!post) {
      return `
        <div class="min-h-[65vh] flex flex-col items-center justify-center px-4 text-center space-y-4 bg-sec-blog">
          <h1 class="font-legal text-3xl font-bold text-ink">${esc(t('articleNotFound'))}</h1>
          <p class="text-muted text-sm">${esc(t('articleNotFoundDesc'))}</p>
          <a href="/blog" data-nav="/blog" class="btn-brand px-6 py-2.5 rounded-full text-sm">${esc(t('backToBlog'))}</a>
        </div>`;
    }
    const cat = getCategory(post.categoryId);
    const related = (state.data.posts || []).filter(p => p.published !== false && p.slug !== slug).slice(0, 2);

    return `
      <article class="sec-textured bg-sec-blog py-10 sm:py-16">
        <div class="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <a href="/blog" data-nav="/blog" class="inline-flex items-center gap-2 text-sm font-extrabold text-brand underline mb-6">
            ${icon('ArrowLeft', 'w-4 h-4')} ${esc(t('backToAllArticles'))}
          </a>

          <div class="bg-white rounded-2xl border border-slate-300 p-5 sm:p-10">
            <div class="space-y-4 mb-8">
              <span class="inline-block px-3.5 py-1 rounded-md bg-[#EDF3FC] border border-[#C7D8F4] text-brand text-xs font-bold">${esc(cat ? cat.name : t('legalInsight'))}</span>
              <h1 class="font-legal text-2xl sm:text-4xl font-bold text-ink leading-tight">${esc(post.title)}</h1>
              <div class="flex flex-wrap items-center gap-4 sm:gap-5 text-xs sm:text-sm text-muted pt-2 border-t border-slate-200">
                <span class="inline-flex items-center gap-1.5 font-bold text-ink">${icon('User', 'w-4 h-4 text-brand')} ${esc(post.author)}</span>
                <span class="inline-flex items-center gap-1.5">${icon('Calendar', 'w-4 h-4 text-gold')} ${esc(post.date)}</span>
                <span class="inline-flex items-center gap-1.5">${icon('Clock', 'w-4 h-4 text-emerald-700')} ${esc(post.readTime)}</span>
                <button id="copy-post-link" class="sm:ml-auto inline-flex items-center gap-1.5 font-bold text-brand underline">${icon('Share2', 'w-4 h-4')} ${esc(t('shareLink'))}</button>
              </div>
            </div>

            <div class="rounded-xl overflow-hidden border border-slate-200 mb-8 bg-slate-100">
              <img src="${esc(post.image || '/images/tax-advisory-desk.jpg')}" alt="${esc(post.title)}" class="w-full max-h-[420px] object-cover object-top" />
            </div>

            <div class="space-y-5 text-base sm:text-[17px]">${renderRichContent(post.content)}</div>
          </div>

          <div class="mt-10 p-6 sm:p-8 rounded-xl bg-sec-cases border border-slate-300 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
            <div>
              <p class="text-xs uppercase tracking-widest text-brand font-extrabold">${esc(t('needPersonalLegal'))}</p>
              <h3 class="font-legal text-xl sm:text-2xl font-bold text-ink mt-1">${esc(t('consultWith'))} ${esc(state.data.settings.advocateName)}</h3>
              <p class="text-sm text-body mt-1 font-medium">${esc(state.data.settings.consultationFeeNote)}</p>
            </div>
            <button data-open-consult="${esc(cat ? cat.name : '')}" class="btn-brand px-6 py-3 rounded-full text-sm inline-flex items-center gap-2 shrink-0">
              ${icon('MessageCircle', 'w-4 h-4 text-gold-light')} ${esc(t('bookConsultation'))}
            </button>
          </div>

          ${related.length ? `
            <div class="mt-12">
              <h3 class="font-legal text-2xl font-bold text-ink mb-6">${esc(t('moreLegalInsights'))}</h3>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-6">
                ${related.map(rp => `
                  <a href="/blog/${esc(rp.slug)}" data-nav="/blog/${esc(rp.slug)}" class="min-card rounded-xl p-5 block">
                    <p class="text-xs text-gold font-bold mb-1.5">${esc(rp.date)}</p>
                    <h4 class="font-legal text-base font-bold text-ink line-clamp-2">${esc(rp.title)}</h4>
                    <p class="text-xs text-body mt-2 line-clamp-2">${esc(rp.excerpt)}</p>
                  </a>`).join('')}
              </div>
            </div>` : ''}
        </div>
      </article>
    `;
  }

  // ==================== PAGE 7: CONTACT ====================
  function renderContactPage() {
    const cp = state.data.contactPage || {};
    const s = state.data.settings || {};
    const services = state.data.services || [];
    const waDirectGreet = state.lang === 'bn'
      ? 'আসসালামু আলাইকুম, আমি আইনি পরামর্শ নিতে চাই।'
      : 'Assalamu Alaikum, I would like legal advice.';

    return `
      ${renderPageBanner(cp.eyebrow, cp.heading, cp.subtitle, cp.bannerImage || '/images/cyber-law-workspace.jpg')}

      <section class="sec-textured py-12 sm:py-20 bg-sec-trusted">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-8 sm:gap-10">
            <div class="lg:col-span-5 space-y-5">
              <div class="min-card rounded-xl p-5 sm:p-7 space-y-5">
                <h2 class="font-legal text-2xl font-bold text-ink">${esc(t('directChamberContact'))}</h2>
                <div class="space-y-4 text-sm">
                  <div class="flex items-start gap-3.5 p-3.5 rounded-xl bg-[#EAF6F1] border border-[#B7DFCC]">
                    <div class="w-10 h-10 rounded-lg bg-emerald-700 text-white flex items-center justify-center shrink-0">${icon('Award', 'w-5 h-5')}</div>
                    <div>
                      <p class="text-xs font-extrabold text-emerald-900 uppercase">${esc(t('consultationFeeTitle'))}</p>
                      <p class="text-ink font-extrabold text-base">${esc(s.consultationFee)}</p>
                      <p class="text-xs text-body font-semibold">${esc(s.consultationFeeNote)}</p>
                    </div>
                  </div>
                  <div class="flex items-start gap-3.5">
                    <div class="w-10 h-10 rounded-lg bg-[#EAF6F1] text-emerald-700 border border-[#B7DFCC] flex items-center justify-center shrink-0">${icon('Phone', 'w-5 h-5')}</div>
                    <div>
                      <p class="text-xs font-bold text-muted">${esc(t('phoneWhatsappLabel'))}</p>
                      <a href="tel:${esc(s.whatsappNumber)}" class="text-ink font-extrabold">${esc(s.phoneDisplay || s.whatsappNumber)}</a>
                    </div>
                  </div>
                  <div class="flex items-start gap-3.5">
                    <div class="w-10 h-10 rounded-lg bg-[#EDF3FC] text-brand border border-[#C7D8F4] flex items-center justify-center shrink-0">${icon('Mail', 'w-5 h-5')}</div>
                    <div class="min-w-0">
                      <p class="text-xs font-bold text-muted">${esc(t('emailLabel'))}</p>
                      <a href="mailto:${esc(s.email)}" class="text-ink font-extrabold break-all">${esc(s.email)}</a>
                    </div>
                  </div>
                  <div class="flex items-start gap-3.5">
                    <div class="w-10 h-10 rounded-lg bg-[#EDF3FC] text-brand border border-[#C7D8F4] flex items-center justify-center shrink-0">${icon('Landmark', 'w-5 h-5')}</div>
                    <div>
                      <p class="text-xs font-bold text-muted">${esc(t('judgeCourtChamber'))}</p>
                      <p class="text-ink font-bold">${esc(s.officeAddress)}</p>
                    </div>
                  </div>
                  ${s.secondChamber ? `
                  <div class="flex items-start gap-3.5">
                    <div class="w-10 h-10 rounded-lg bg-[#FBF4E4] text-gold border border-[#EAD3A0] flex items-center justify-center shrink-0">${icon('MapPin', 'w-5 h-5')}</div>
                    <div>
                      <p class="text-xs font-bold text-muted">${esc(t('farmgateChamber'))}</p>
                      <p class="text-ink font-bold">${esc(s.secondChamber)}</p>
                    </div>
                  </div>` : ''}
                  <div class="flex items-start gap-3.5">
                    <div class="w-10 h-10 rounded-lg bg-[#F0F0FC] text-indigo-800 border border-[#CFCFF2] flex items-center justify-center shrink-0">${icon('Clock', 'w-5 h-5')}</div>
                    <div>
                      <p class="text-xs font-bold text-muted">${esc(t('availabilityLabel'))}</p>
                      <p class="text-ink font-bold">${esc(s.officeHours)}</p>
                    </div>
                  </div>
                </div>
                <div class="pt-4 border-t border-slate-200">
                  <a href="${esc(getWaHref(waDirectGreet))}" target="_blank" rel="noreferrer"
                     class="btn-whatsapp w-full py-3 rounded-xl bg-emerald-700 border border-emerald-600 text-white font-bold text-sm flex items-center justify-center gap-2">
                    ${icon('MessageCircle', 'w-4 h-4')} ${esc(t('messageDirectlyWa'))}
                  </a>
                </div>
              </div>

              <div class="min-card rounded-xl p-5 flex items-center gap-4">
                <img src="${esc(cp.qrImage || '/images/whatsapp-qr.png')}" alt="WhatsApp QR Code" class="w-24 h-24 rounded-lg border border-slate-200 p-1 bg-white shrink-0" />
                <div class="space-y-1 min-w-0">
                  <p class="text-xs font-extrabold uppercase tracking-wider text-emerald-800">${esc(t('scanDirectWa'))}</p>
                  <p class="text-sm font-bold text-ink">${esc(s.advocateName)}</p>
                  <p class="text-xs text-body font-medium">${esc(t('qrDescPrefix'))} ${esc(s.consultationFee)}</p>
                </div>
              </div>
            </div>

            <div class="lg:col-span-7">
              <div class="min-card rounded-xl p-5 sm:p-8">
                <h2 class="font-legal text-2xl sm:text-3xl font-bold text-ink mb-2">${esc(t('sendConfidentialMsg'))}</h2>
                <p class="text-sm text-body font-medium mb-6">${esc(t('contactFormSub'))}</p>

                ${state.contactSubmitted ? `
                  <div class="py-10 text-center space-y-4">
                    <div class="w-16 h-16 rounded-full bg-[#EAF6F1] border border-[#B7DFCC] text-emerald-700 flex items-center justify-center mx-auto">${icon('CheckCircle2', 'w-8 h-8')}</div>
                    <h3 class="font-legal text-2xl font-bold text-ink">${esc(t('submittedTitle'))}</h3>
                    <p class="text-sm text-body max-w-md mx-auto">${esc(t('submittedContactDesc'))}</p>
                    <div class="flex flex-wrap items-center justify-center gap-3 pt-1">
                      <a href="${esc(state.lastContactWaUrl || getWaHref())}" target="_blank" rel="noreferrer" class="px-6 py-2.5 rounded-full bg-emerald-700 text-white text-sm font-bold inline-flex items-center gap-2">${icon('MessageCircle', 'w-4 h-4')} ${esc(t('openWaNow'))}</a>
                      <button id="contact-reset-btn" class="btn-brand px-6 py-2.5 rounded-full text-sm">${esc(t('sendAnotherMsg'))}</button>
                    </div>
                  </div>
                ` : `
                  <form id="contact-form" class="legal-form space-y-5">
                    <div id="contact-error" class="hidden p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm"></div>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label class="block text-xs font-bold text-ink mb-1.5">${esc(t('fullName'))}</label>
                        <input required name="name" type="text" placeholder="${esc(t('fullNamePh'))}" class="w-full px-4 py-3 rounded-lg bg-[#F8FAFC] border border-slate-300 text-sm text-ink placeholder-slate-500 focus:outline-none focus:border-[var(--brand-primary)] focus:bg-white" />
                      </div>
                      <div>
                        <label class="block text-xs font-bold text-ink mb-1.5">${esc(t('phoneWhatsapp'))}</label>
                        <input required name="phone" type="tel" placeholder="017XXXXXXXX" class="w-full px-4 py-3 rounded-lg bg-[#F8FAFC] border border-slate-300 text-sm text-ink placeholder-slate-500 focus:outline-none focus:border-[var(--brand-primary)] focus:bg-white" />
                      </div>
                    </div>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label class="block text-xs font-bold text-ink mb-1.5">${esc(t('emailAddr'))}</label>
                        <input name="email" type="email" placeholder="you@example.com" class="w-full px-4 py-3 rounded-lg bg-[#F8FAFC] border border-slate-300 text-sm text-ink placeholder-slate-500 focus:outline-none focus:border-[var(--brand-primary)] focus:bg-white" />
                      </div>
                      <div>
                        <label class="block text-xs font-bold text-ink mb-1.5">${esc(t('legalTopic'))}</label>
                        <select name="service" class="w-full px-4 py-3 rounded-lg bg-[#F8FAFC] border border-slate-300 text-sm text-ink focus:outline-none focus:border-[var(--brand-primary)] focus:bg-white">
                          ${services.map(sv => `<option value="${esc(sv.title)}">${esc(sv.title)}</option>`).join('')}
                          <option value="${esc(t('generalLegalInquiry'))}">${esc(t('generalLegalInquiry'))}</option>
                        </select>
                      </div>
                    </div>
                    <div>
                      <label class="block text-xs font-bold text-ink mb-1.5">${esc(t('subjectLabel'))}</label>
                      <input name="subject" type="text" placeholder="${esc(t('subjectPh'))}" class="w-full px-4 py-3 rounded-lg bg-[#F8FAFC] border border-slate-300 text-sm text-ink placeholder-slate-500 focus:outline-none focus:border-[var(--brand-primary)] focus:bg-white" />
                    </div>
                    <div>
                      <label class="block text-xs font-bold text-ink mb-1.5">${esc(t('messageLabel'))}</label>
                      <textarea required name="message" rows="5" placeholder="${esc(t('messagePh'))}" class="w-full px-4 py-3 rounded-lg bg-[#F8FAFC] border border-slate-300 text-sm text-ink placeholder-slate-500 focus:outline-none focus:border-[var(--brand-primary)] focus:bg-white"></textarea>
                    </div>
                    <button type="submit" id="contact-submit-btn" class="w-full btn-brand py-3.5 rounded-lg text-sm sm:text-base flex items-center justify-center gap-2">
                      ${icon('Send', 'w-4 h-4 text-gold-light')} <span>${esc(t('submitAndSendWa'))}</span>
                    </button>
                  </form>
                `}
              </div>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  // ==================== PAGE 8: DEDICATED PARTNER PROFILE (/partner) ====================
  function renderPartnerPage() {
    const p = state.data.partner || {};
    const s = state.data.settings || {};
    if (p.enabled === false || !p.name) {
      return `
        <div class="min-h-[60vh] flex flex-col items-center justify-center px-4 text-center space-y-4 bg-sec-partner">
          <h1 class="font-legal text-2xl sm:text-3xl font-bold text-ink">${esc(t('partnerBadge'))}</h1>
          <a href="/about" data-nav="/about" class="btn-brand px-6 py-2.5 rounded-full text-sm">${esc(t('backToAbout'))}</a>
        </div>`;
    }
    const cleanPhone = String(p.phone || '').replace(/[^0-9+]/g, '');
    const telHref = cleanPhone ? ('tel:' + (cleanPhone.startsWith('+') ? cleanPhone : (cleanPhone.startsWith('88') ? '+' + cleanPhone : '+88' + cleanPhone))) : '';
    const consultLabel = `${state.lang === 'bn' ? 'পার্টনার পরামর্শ' : 'Partner Consultation'} — ${p.name}`;

    return `
      <!-- Top Editorial Hero -->
      <section class="sec-textured relative overflow-hidden bg-hero text-white border-b-2 border-[var(--accent-gold)] py-12 sm:py-16">
        <div class="bg-photo-layer">
          <img src="${esc(p.bannerImage || '/images/courthouse-scales.jpg')}" alt="" />
          <div class="scrim-dark-banner"></div>
        </div>
        <div class="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 z-10">
          <a href="/about" data-nav="/about" class="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-gold-light hover:underline mb-6">
            ${icon('ArrowLeft', 'w-4 h-4')} ${esc(t('backToAbout'))}
          </a>

          <div class="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            <div class="lg:col-span-4">
              <div class="partner-portrait-frame bg-white p-3 rounded-2xl max-w-[340px] mx-auto">
                <div class="rounded-xl overflow-hidden bg-white border border-slate-200 aspect-[4/4.2]">
                  <img src="${esc(p.photo || '/images/partner-ash-hadul.png')}" alt="${esc(p.name)}" class="w-full h-full object-cover object-top" />
                </div>
                <div class="pt-3.5 pb-1 px-2 text-center">
                  <p class="font-legal text-lg font-bold text-ink">${esc(p.name)}</p>
                  <p class="text-xs font-extrabold text-brand mt-0.5">${esc(p.roleLabel || t('partnerBadge'))} • ${esc(s.siteName)}</p>
                </div>
              </div>
            </div>

            <div class="lg:col-span-8 space-y-4 sm:space-y-5">
              <span class="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-white/10 border border-[var(--accent-gold)]/65 text-gold-light text-xs font-bold uppercase tracking-widest">
                ${icon('ShieldCheck', 'w-3.5 h-3.5')} ${esc(p.eyebrow)}
              </span>
              <h1 class="font-legal text-3xl sm:text-5xl font-bold text-white leading-tight">${esc(p.name)}</h1>
              <p class="text-gold-light font-semibold text-base sm:text-lg">${esc(p.designation)} • ${esc(p.court)}</p>
              ${p.currentRole ? `<p class="text-xs sm:text-sm font-semibold text-emerald-200 inline-flex items-center gap-1.5">${icon('Briefcase', 'w-3.5 h-3.5 text-gold-light')} ${esc(p.currentRole)}</p>` : ''}
              <p class="text-slate-200 text-sm sm:text-base leading-relaxed max-w-3xl">${esc(p.summary)}</p>
              ${p.consultationFeeNote ? `<div class="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-900/60 border border-emerald-400/50 text-xs sm:text-sm font-bold text-white">${icon('Award', 'w-4 h-4 text-emerald-300 shrink-0')} <span>${esc(p.consultationFeeNote)}</span></div>` : ''}

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-xs sm:text-sm text-white">
                <div class="flex items-start gap-2.5 bg-white/10 border border-white/20 rounded-xl p-3.5">
                  ${icon('MapPin', 'w-4 h-4 text-gold-light shrink-0 mt-0.5')}
                  <span><strong class="block text-gold-light text-[11px] uppercase">${esc(t('partnerChamberLabel'))}</strong>${esc(p.chamberAddress)}</span>
                </div>
                <div class="flex items-start gap-2.5 bg-white/10 border border-white/20 rounded-xl p-3.5">
                  ${icon('Mail', 'w-4 h-4 text-gold-light shrink-0 mt-0.5')}
                  <span class="min-w-0"><strong class="block text-gold-light text-[11px] uppercase">${esc(t('emailLabel'))}</strong><a href="mailto:${esc(p.email)}" class="break-all hover:underline">${esc(p.email)}</a></span>
                </div>
              </div>

              <div class="flex flex-col sm:flex-row flex-wrap gap-3 pt-2">
                <button type="button" data-open-consult="${esc(consultLabel)}" class="btn-gold w-full sm:w-auto px-6 py-3 rounded-full text-sm inline-flex items-center justify-center gap-2">
                  ${icon('Calendar', 'w-4 h-4')} ${esc(t('consultWithPartner'))}
                </button>
                ${telHref ? `<a href="${esc(telHref)}" class="w-full sm:w-auto px-6 py-3 rounded-full bg-white text-ink font-bold text-sm inline-flex items-center justify-center gap-2">${icon('PhoneCall', 'w-4 h-4 text-brand')} ${esc(p.phoneDisplay || p.phone)}</a>` : ''}
                ${p.linkedin ? `<a href="${esc(p.linkedin)}" target="_blank" rel="noopener noreferrer" class="w-full sm:w-auto px-5 py-3 rounded-full bg-[#0A66C2] text-white font-bold text-sm inline-flex items-center justify-center gap-2 border border-white/20">LinkedIn ${icon('ArrowUpRight', 'w-4 h-4')}</a>` : ''}
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Career Objective & Special Qualification -->
      <section class="sec-textured py-12 bg-white border-b border-line">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 md:grid-cols-2 gap-6">
          <div class="min-card rounded-2xl p-6 sm:p-7 space-y-2.5 bg-[#FAF8F3] border-[#DFD6C5]">
            <div class="flex items-center gap-2.5 text-brand">
              <span class="w-9 h-9 rounded-lg bg-[#EDF3FC] border border-[#C7D8F4] flex items-center justify-center">${icon('Scale', 'w-4 h-4')}</span>
              <h2 class="font-legal text-lg sm:text-xl font-bold text-ink">${esc(t('partnerObjectiveTitle'))}</h2>
            </div>
            <p class="text-sm text-body leading-relaxed">${esc(p.objective)}</p>
          </div>
          <div class="min-card rounded-2xl p-6 sm:p-7 space-y-2.5 bg-[#ECF3EE] border-[#C9DBD0]">
            <div class="flex items-center gap-2.5 text-emerald-800">
              <span class="w-9 h-9 rounded-lg bg-white border border-[#B7DFCC] flex items-center justify-center">${icon('Award', 'w-4 h-4')}</span>
              <h2 class="font-legal text-lg sm:text-xl font-bold text-ink">${esc(t('partnerSpecialQualTitle'))}</h2>
            </div>
            <p class="text-sm text-body leading-relaxed">${esc(p.specialQualification)}</p>
          </div>
        </div>
      </section>

      <!-- Work Experience Timeline & Core Skills -->
      <section class="sec-textured py-14 sm:py-16 bg-sec-partner border-b border-[#DED3BE]">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10">
          <!-- Experience Timeline -->
          <div class="lg:col-span-5 space-y-5">
            <div>
              <p class="text-xs uppercase tracking-[0.22em] text-gold font-extrabold">${esc(p.experienceEyebrow || p.roleLabel || t('partnerBadge'))}</p>
              <h2 class="font-legal text-2xl sm:text-3xl font-bold text-ink mt-1">${esc(t('partnerExperienceHeading'))}</h2>
            </div>
            <div class="relative pl-6 border-l-2 border-[var(--accent-gold)]/55 space-y-5">
              ${(p.experience || []).map(ex => `
                <div class="relative bg-white rounded-xl border border-[#DFD6C5] p-4 sm:p-5 shadow-sm">
                  <span class="partner-timeline-dot absolute -left-[33px] top-5 w-3.5 h-3.5 rounded-full ${ex.current ? 'bg-emerald-600' : 'bg-[var(--accent-gold)]'} border-2 border-white"></span>
                  <div class="flex flex-wrap items-center justify-between gap-2 mb-1">
                    <h3 class="font-legal text-base font-bold text-ink">${esc(ex.role)}</h3>
                    ${ex.current ? `<span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-extrabold uppercase">${esc(t('presentLabel'))}</span>` : ''}
                  </div>
                  <p class="text-sm font-bold text-brand">${esc(ex.org)}</p>
                  <p class="text-xs text-muted font-medium mt-1 inline-flex items-center gap-1.5">${icon('Calendar', 'w-3.5 h-3.5 text-gold')} ${esc(ex.period)}</p>
                </div>
              `).join('')}
            </div>
          </div>

          <!-- Core Legal & Tax Skills -->
          <div class="lg:col-span-7 space-y-5">
            <div>
              <p class="text-xs uppercase tracking-[0.22em] text-brand font-extrabold">${esc(p.skillsEyebrow || 'Practice Capabilities')}</p>
              <h2 class="font-legal text-2xl sm:text-3xl font-bold text-ink mt-1">${esc(t('partnerSkillsHeading'))}</h2>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              ${(p.skills || []).map((sk, idx) => {
                const ac = getAccent('', idx);
                return `
                  <div class="hover-chip bg-white rounded-xl border border-[#DFD6C5] p-4 flex items-start gap-3">
                    <span class="w-8 h-8 rounded-lg ${ac.chipBg} ${ac.chipText} border ${ac.chipBorder} flex items-center justify-center shrink-0 mt-0.5">${icon('CheckCircle2', 'w-4 h-4')}</span>
                    <p class="text-sm text-ink font-semibold leading-relaxed">${esc(sk)}</p>
                  </div>`;
              }).join('')}
            </div>

            <!-- Languages, IT Skills & Interests -->
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-2">
              <div class="bg-white rounded-xl border border-[#DFD6C5] p-4">
                <p class="text-[11px] font-extrabold uppercase tracking-wider text-brand mb-2">${esc(t('partnerLanguagesTitle'))}</p>
                <div class="flex flex-wrap gap-1.5">${(p.languages || []).map(x => `<span class="px-2.5 py-1 rounded-md bg-[#EDF3FC] text-brand text-xs font-bold">${esc(x)}</span>`).join('')}</div>
              </div>
              <div class="bg-white rounded-xl border border-[#DFD6C5] p-4">
                <p class="text-[11px] font-extrabold uppercase tracking-wider text-gold mb-2">${esc(t('partnerItSkillsTitle'))}</p>
                <div class="flex flex-wrap gap-1.5">${(p.itSkills || []).map(x => `<span class="px-2.5 py-1 rounded-md bg-[#FBF4E4] text-[#8A5A10] text-xs font-bold">${esc(x)}</span>`).join('')}</div>
              </div>
              <div class="bg-white rounded-xl border border-[#DFD6C5] p-4">
                <p class="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800 mb-2">${esc(t('partnerInterestsTitle'))}</p>
                <div class="flex flex-wrap gap-1.5">${(p.interests || []).map(x => `<span class="px-2.5 py-1 rounded-md bg-[#EAF6F1] text-emerald-800 text-xs font-bold">${esc(x)}</span>`).join('')}</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Academic Qualifications -->
      <section class="sec-textured py-14 sm:py-16 bg-sec-why">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div class="text-center max-w-2xl mx-auto">
            <p class="text-xs uppercase tracking-[0.22em] text-emerald-800 font-extrabold">${esc(p.educationEyebrow || 'Academic Background')}</p>
            <h2 class="font-legal text-2xl sm:text-4xl font-bold text-ink mt-1.5">${esc(t('partnerEducationHeading'))}</h2>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            ${(p.education || []).map((ed, idx) => {
              const ac = getAccent('', idx);
              return `
                <div class="min-card rounded-2xl p-5 flex flex-col justify-between bg-white">
                  <div class="space-y-2.5">
                    <div class="flex items-center justify-between gap-2">
                      <span class="px-2.5 py-1 rounded-md ${ac.chipBg} ${ac.chipText} border ${ac.chipBorder} text-xs font-extrabold">${esc(ed.year)}</span>
                      <span class="px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-extrabold">${esc(ed.result)}</span>
                    </div>
                    <h3 class="font-legal text-lg font-bold text-ink">${esc(ed.degree)}</h3>
                    <p class="text-xs font-semibold text-muted">${esc(ed.major)}</p>
                  </div>
                  <p class="text-xs font-bold text-brand pt-3.5 mt-4 border-t border-slate-200">${esc(ed.institution)}</p>
                </div>`;
            }).join('')}
          </div>
        </div>
      </section>
    `;
  }

  // ==================== MODALS ====================
  function renderModalsHtml() {
    const s = state.data.settings || {};
    const services = state.data.services || [];
    let html = '';

    if (state.consultOpen) {
      const f = state.consultLastForm || {};
      html += `
        <div class="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/65">
          <div class="relative w-full max-w-lg bg-white border border-slate-300 rounded-2xl overflow-hidden page-reveal">
            <div class="px-5 sm:px-6 py-4 sm:py-5 bg-hero text-white flex items-center justify-between gap-2">
              <div class="min-w-0">
                <p class="text-[11px] sm:text-xs uppercase tracking-widest text-gold-light font-bold truncate">${esc(s.consultationFeeNote)}</p>
                <h3 class="font-legal text-lg sm:text-xl font-bold text-white mt-0.5">${esc(t('bookLegalConsultation'))}</h3>
              </div>
              <button id="close-consult-btn" class="p-2 rounded-lg text-white shrink-0">${icon('X', 'w-5 h-5')}</button>
            </div>
            <div class="p-5 sm:p-6 max-h-[82vh] overflow-y-auto bg-white">
              ${state.consultSubmitted ? `
                <div class="text-center py-6 space-y-4">
                  <div class="w-16 h-16 rounded-full bg-[#EAF6F1] border border-[#B7DFCC] text-emerald-700 flex items-center justify-center mx-auto">${icon('CheckCircle2', 'w-8 h-8')}</div>
                  <h4 class="font-legal text-2xl font-bold text-ink">${esc(t('submittedTitle'))}</h4>
                  <p class="text-sm text-body max-w-sm mx-auto">${esc(t('consultReceivedDesc1'))} <span class="text-brand font-bold">${esc(f.name)}</span>. ${esc(t('consultReceivedDesc2'))}</p>
                  <div class="flex flex-col sm:flex-row gap-3 justify-center pt-2">
                    <a href="${esc(state.lastConsultWaUrl || getWaHref())}" target="_blank" rel="noreferrer" class="px-5 py-2.5 rounded-lg bg-emerald-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2">${icon('MessageCircle', 'w-4 h-4')} ${esc(t('openWaNow'))}</a>
                    <button id="close-consult-done" class="px-5 py-2.5 rounded-lg bg-slate-100 border border-slate-300 text-ink text-sm font-bold">${esc(t('closeBtn'))}</button>
                  </div>
                </div>
              ` : `
                <form id="consult-form" class="legal-form space-y-4">
                  <div id="consult-error" class="hidden p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm"></div>
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label class="block text-xs font-bold text-ink mb-1.5">${esc(t('fullName'))}</label>
                      <input required name="name" type="text" placeholder="${esc(t('fullNamePh'))}" class="w-full px-3.5 py-2.5 rounded-lg bg-[#F8FAFC] border border-slate-300 text-sm text-ink focus:outline-none focus:border-[var(--brand-primary)] focus:bg-white" />
                    </div>
                    <div>
                      <label class="block text-xs font-bold text-ink mb-1.5">${esc(t('phoneWhatsapp'))}</label>
                      <input required name="phone" type="tel" placeholder="017XXXXXXXX" class="w-full px-3.5 py-2.5 rounded-lg bg-[#F8FAFC] border border-slate-300 text-sm text-ink focus:outline-none focus:border-[var(--brand-primary)] focus:bg-white" />
                    </div>
                  </div>
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label class="block text-xs font-bold text-ink mb-1.5">${esc(t('emailAddr'))}</label>
                      <input name="email" type="email" placeholder="you@example.com" class="w-full px-3.5 py-2.5 rounded-lg bg-[#F8FAFC] border border-slate-300 text-sm text-ink focus:outline-none focus:border-[var(--brand-primary)] focus:bg-white" />
                    </div>
                    <div>
                      <label class="block text-xs font-bold text-ink mb-1.5">${esc(t('preferredDate'))}</label>
                      <input name="preferredDate" type="date" class="w-full px-3.5 py-2.5 rounded-lg bg-[#F8FAFC] border border-slate-300 text-sm text-ink focus:outline-none focus:border-[var(--brand-primary)] focus:bg-white" />
                    </div>
                  </div>
                  <div>
                    <label class="block text-xs font-bold text-ink mb-1.5">${esc(t('practiceAreaLabel'))}</label>
                    <select name="service" class="w-full px-3.5 py-2.5 rounded-lg bg-[#F8FAFC] border border-slate-300 text-sm text-ink focus:outline-none focus:border-[var(--brand-primary)] focus:bg-white">
                      ${(state.consultService && !services.some(sv => sv.title === state.consultService)) ? `<option value="${esc(state.consultService)}" selected>${esc(state.consultService)}</option>` : ''}
                      ${services.map(sv => `<option value="${esc(sv.title)}" ${state.consultService === sv.title ? 'selected' : ''}>${esc(sv.title)}</option>`).join('')}
                      <option value="${esc(t('otherLegalMatter'))}">${esc(t('otherLegalMatter'))}</option>
                    </select>
                  </div>
                  <div>
                    <label class="block text-xs font-bold text-ink mb-1.5">${esc(t('briefCaseDetails'))}</label>
                    <textarea name="message" rows="3" placeholder="${esc(t('briefCasePh'))}" class="w-full px-3.5 py-2.5 rounded-lg bg-[#F8FAFC] border border-slate-300 text-sm text-ink focus:outline-none focus:border-[var(--brand-primary)] focus:bg-white"></textarea>
                  </div>
                  <div class="flex items-center gap-2 text-xs text-muted font-medium">
                    ${icon('ShieldCheck', 'w-4 h-4 text-emerald-700 shrink-0')}
                    <span>${esc(t('confidentialNote'))}</span>
                  </div>
                  <button type="submit" id="consult-submit-btn" class="w-full btn-brand py-3 rounded-lg text-sm flex items-center justify-center gap-2">
                    ${icon('MessageCircle', 'w-4 h-4 text-gold-light')} <span>${esc(t('submitConsultWa'))} (${esc(s.consultationFee)})</span>
                  </button>
                </form>
              `}
            </div>
          </div>
        </div>`;
    }

    if (state.callModalOpen) {
      const waCallGreet = state.lang === 'bn'
        ? 'আসসালামু আলাইকুম, আমি ফোনে / হোয়াটসঅ্যাপে আইনি পরামর্শ নিতে চাই।'
        : 'Assalamu Alaikum, I would like to call for a legal consultation.';
      html += `
        <div id="call-modal-backdrop" class="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/70">
          <div class="relative w-full max-w-md bg-white border border-slate-300 rounded-2xl overflow-hidden page-reveal">
            <div class="px-5 sm:px-6 py-4 bg-hero text-white flex items-center justify-between gap-2">
              <div class="flex items-center gap-2.5 min-w-0">
                <span class="w-9 h-9 rounded-full bg-[var(--accent-gold-light)] text-[#0E1726] flex items-center justify-center shrink-0">${icon('PhoneCall', 'w-4 h-4')}</span>
                <div class="min-w-0">
                  <p class="text-[10px] uppercase tracking-widest text-gold-light font-bold truncate">${esc(t('callModalEyebrow'))}</p>
                  <h3 class="font-legal text-base sm:text-lg font-bold text-white truncate">${esc(t('callModalTitle'))}</h3>
                </div>
              </div>
              <button id="close-call-btn" type="button" class="p-2 rounded-lg text-white shrink-0">${icon('X', 'w-5 h-5')}</button>
            </div>
            <div class="p-5 sm:p-6 space-y-3.5 bg-white">
              <p class="text-xs sm:text-sm text-body font-medium leading-relaxed">${esc(t('callModalSubtitle'))}</p>

              <a href="tel:${esc(s.whatsappNumber)}" class="w-full p-4 rounded-xl bg-brand text-white flex items-center justify-between gap-3 border border-[var(--brand-primary)]">
                <div class="flex items-center gap-3.5 min-w-0">
                  <span class="w-11 h-11 rounded-xl bg-white/15 text-gold-light flex items-center justify-center shrink-0">${icon('PhoneCall', 'w-5 h-5')}</span>
                  <div class="min-w-0">
                    <p class="text-sm sm:text-base font-bold text-white leading-tight">${esc(t('directPhoneCallTitle'))}</p>
                    <p class="text-xs text-slate-200 mt-0.5">${esc(t('directPhoneCallDesc'))}</p>
                    <p class="text-xs font-extrabold text-gold-light mt-1">${esc(s.phoneDisplay || s.whatsappNumber)}</p>
                  </div>
                </div>
                <span class="text-gold-light shrink-0">${icon('ArrowRight', 'w-5 h-5')}</span>
              </a>

              <a href="${esc(getWaHref(waCallGreet))}" target="_blank" rel="noopener noreferrer" class="w-full p-4 rounded-xl bg-emerald-700 text-white flex items-center justify-between gap-3 border border-emerald-800">
                <div class="flex items-center gap-3.5 min-w-0">
                  <span class="w-11 h-11 rounded-xl bg-white/15 text-white flex items-center justify-center shrink-0">${icon('MessageCircle', 'w-5 h-5')}</span>
                  <div class="min-w-0">
                    <p class="text-sm sm:text-base font-bold text-white leading-tight">${esc(t('whatsappCallTitle'))}</p>
                    <p class="text-xs text-emerald-100 mt-0.5">${esc(t('whatsappCallDesc'))}</p>
                    <p class="text-xs font-extrabold text-white mt-1">${esc(s.phoneDisplay || s.whatsappNumber)}</p>
                  </div>
                </div>
                <span class="text-white shrink-0">${icon('ArrowUpRight', 'w-5 h-5')}</span>
              </a>

              <div class="pt-1 text-center">
                <p class="text-[11px] text-muted font-semibold">${esc(s.consultationFeeNote)}</p>
              </div>
            </div>
          </div>
        </div>`;
    }

    if (state.videoOpen) {
      const vidUrl = String(s.introVideoUrl || '').trim();
      const isGDrive = isGoogleDriveUrl(vidUrl);
      const isFb = !isGDrive && isFacebookVideoUrl(vidUrl);
      const isReel = isFb && isFacebookReelUrl(vidUrl);
      const isMp4 = isDirectVideoFile(vidUrl);

      html += `
        <div id="video-modal-backdrop" class="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-950/80">
          <div class="relative w-full ${isReel ? 'max-w-md' : 'max-w-3xl'} bg-white border border-slate-300 rounded-2xl overflow-hidden page-reveal">
            <div class="px-4 sm:px-6 py-3.5 bg-hero text-white flex items-center justify-between gap-2">
              <div class="flex items-center gap-2.5 min-w-0">
                <span class="w-8 h-8 rounded-full bg-[var(--accent-gold-light)] text-[#0E1726] flex items-center justify-center shrink-0">${icon('Play', 'w-4 h-4', 'currentColor')}</span>
                <h3 class="font-legal text-sm sm:text-base font-bold text-white truncate">${esc(s.introVideoTitle || s.siteName)}</h3>
              </div>
              <button id="close-video-btn" type="button" class="p-2 rounded-lg text-white shrink-0">${icon('X', 'w-5 h-5')}</button>
            </div>
            <div class="p-4 sm:p-5 space-y-4 bg-white max-h-[86vh] overflow-y-auto">
              ${isGDrive ? `
                <div id="modal-gdrive-frame" class="video-embed-frame rounded-xl border border-slate-200">
                  <video id="modal-gdrive-native" poster="${esc(state.data.hero?.heroImage || '/images/hero-banner.jpg')}"
                         controls autoplay playsinline webkit-playsinline preload="metadata"
                         style="object-fit: contain; background: #000;">
                    ${toGoogleDriveDirectUrls(vidUrl).map(u => `<source src="${esc(u)}" type="video/mp4" />`).join('')}
                  </video>
                </div>
              ` : isMp4 ? `
                <div class="w-full rounded-xl overflow-hidden border border-slate-200 bg-black">
                  <video src="${esc(vidUrl)}" controls autoplay playsinline class="w-full max-h-[65vh] mx-auto"></video>
                </div>
              ` : isFb ? `
                <div class="${isReel ? 'w-full max-w-[340px] mx-auto aspect-[9/16] max-h-[66vh]' : 'aspect-video w-full'} rounded-xl overflow-hidden border border-slate-200 bg-black">
                  <iframe
                    src="${esc(toFacebookEmbedUrl(vidUrl))}"
                    title="${esc(s.introVideoTitle || 'Introduction Video')}"
                    class="w-full h-full border-0"
                    scrolling="no"
                    frameborder="0"
                    allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share"
                    allowfullscreen="true"></iframe>
                </div>
              ` : vidUrl ? `
                <div class="video-embed-frame rounded-xl border border-slate-200">
                  <iframe src="${esc(toEmbedVideoUrl(vidUrl))}" title="Introduction" allow="autoplay; fullscreen" allowfullscreen></iframe>
                </div>
              ` : `
                <div class="rounded-xl overflow-hidden border border-slate-200 bg-sec-trusted">
                  <img src="${esc(state.data.hero?.heroImage || '/images/hero-banner.jpg')}" alt="${esc(s.advocateName)}" class="w-full h-52 sm:h-60 object-cover object-right-top" />
                  <div class="p-5 bg-white border-t border-slate-200 space-y-2">
                    <span class="inline-block px-3 py-1 rounded-md bg-[#EDF3FC] border border-[#C7D8F4] text-brand text-xs font-bold">${esc(s.advocateName)}</span>
                    <p class="text-sm text-body font-medium leading-relaxed">${esc(s.introVideoSummary)}</p>
                  </div>
                </div>
              `}
              <div class="flex flex-wrap items-center justify-between gap-2.5">
                <div class="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                  <a href="${esc(getTelHref())}" class="flex-1 sm:flex-initial btn-gold px-4 py-2.5 rounded-lg text-xs sm:text-sm inline-flex items-center justify-center gap-2">${icon('PhoneCall', 'w-4 h-4')} ${esc(t('callLabel'))}</a>
                  <a href="${esc(getWaCallHref())}" target="_blank" rel="noopener noreferrer" class="flex-1 sm:flex-initial px-4 py-2.5 rounded-lg bg-emerald-600 text-white font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2">${icon('MessageCircle', 'w-4 h-4')} ${esc(t('whatsappCallBtn'))}</a>
                </div>
                <button type="button" id="video-book-btn" class="w-full sm:w-auto btn-brand px-5 py-2.5 rounded-lg text-xs sm:text-sm inline-flex items-center justify-center gap-2">${icon('Calendar', 'w-4 h-4 text-gold-light')} ${esc(t('bookConsultation'))}</button>
              </div>
            </div>
          </div>
        </div>`;
    }

    if (state.activeCase) {
      const c = state.activeCase;
      const cat = getCategory(c.categoryId);
      html += `
        <div class="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/65">
          <div class="w-full max-w-2xl bg-white border border-slate-300 rounded-2xl overflow-hidden page-reveal">
            <div class="px-5 sm:px-6 py-4 bg-hero text-white flex items-center justify-between">
              <span class="px-3 py-1 rounded-md text-xs font-bold bg-white/15 text-gold-light">${esc(cat ? cat.name : t('caseStudy'))} • ${esc(c.year)}</span>
              <button id="close-case-btn" class="p-1.5 rounded-lg text-white">${icon('X', 'w-5 h-5')}</button>
            </div>
            <div class="p-5 sm:p-6 space-y-4 max-h-[80vh] overflow-y-auto bg-white">
              <h3 class="font-legal text-xl sm:text-2xl font-bold text-ink">${esc(c.title)}</h3>
              <p class="text-xs text-emerald-800 font-extrabold">${esc(t('outcomeLabel'))} ${esc(c.outcome)} | ${esc(t('clientLabel'))} ${esc(c.clientType)}</p>
              <div class="space-y-3 text-sm text-body">
                <div class="p-4 rounded-xl bg-[#EDF3FC] border border-[#C7D8F4]"><p class="text-xs uppercase text-brand font-extrabold mb-1">${esc(t('caseOverview'))}</p><p>${esc(c.summary)}</p></div>
                <div class="p-4 rounded-xl bg-[#FBF4E4] border border-[#EAD3A0]"><p class="text-xs uppercase text-gold font-extrabold mb-1">${esc(t('legalStrategy'))}</p><p>${esc(c.strategy)}</p></div>
                <div class="p-4 rounded-xl bg-[#EAF6F1] border border-[#B7DFCC]"><p class="text-xs uppercase text-emerald-800 font-extrabold mb-1">${esc(t('finalOutcome'))}</p><p class="text-ink font-semibold">${esc(c.result)}</p></div>
              </div>
              <div class="pt-2 flex justify-end">
                <button data-open-consult="${esc(cat ? cat.name : '')}" class="btn-brand px-6 py-2.5 rounded-full text-sm inline-flex items-center gap-2">${icon('Calendar', 'w-4 h-4 text-gold-light')} ${esc(t('discussSimilarCase'))}</button>
              </div>
            </div>
          </div>
        </div>`;
    }

    return html;
  }

  // ==================== PERSISTENT SHELL MOUNTING ====================
  function renderRoute() {
    if (state.path === '/about') return renderAboutPage();
    if (state.path === '/partner' || state.path.startsWith('/partner/')) return renderPartnerPage();
    if (state.path === '/services') return renderServicesPage();
    if (state.path === '/cases') return renderCasesPage();
    if (state.path === '/blog') return renderBlogPage();
    if (state.path.startsWith('/blog/')) return renderSinglePost(state.path.replace('/blog/', ''));
    if (state.path === '/contact') return renderContactPage();
    return renderHomePage();
  }

  function mountShell() {
    const root = document.getElementById('app-react-stage') || document.getElementById('app');
    const waGreet = state.lang === 'bn'
      ? `আসসালামু আলাইকুম, আমি ${state.data.settings.siteName} থেকে আইনি পরামর্শ নিতে চাই।`
      : `Assalamu Alaikum, I would like legal consultation from ${state.data.settings.siteName}.`;
    const waHref = getWaHref(waGreet);

    root.innerHTML = `
      <div class="min-h-screen flex flex-col bg-white text-body">
        ${renderNavbar()}
        <main id="page-stage" class="flex-1 pt-[76px]"></main>
        ${renderFooter()}
        <div id="mega-backdrop" aria-hidden="true"></div>
        <div id="modal-root"></div>
        <button type="button" id="back-to-top-btn" aria-label="Back to top"
                class="fixed bottom-4 left-4 sm:bottom-5 sm:left-5 z-40 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-hero text-gold-light border border-[var(--accent-gold)]/70 shadow-lg flex items-center justify-center cursor-pointer">
          ${icon('ArrowUp', 'w-4 h-4 sm:w-5 sm:h-5')}
        </button>
        <a href="${esc(waHref)}" target="_blank" rel="noreferrer" aria-label="WhatsApp Message Always Open"
           class="btn-whatsapp fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-40 flex items-center gap-2.5 bg-emerald-700 text-white px-3.5 sm:px-4 py-2.5 rounded-full border border-emerald-500/70 shadow-lg">
          <span class="relative flex items-center justify-center shrink-0">
            ${icon('MessageCircle', 'w-5 h-5')}
            <span class="wa-live-dot absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-lime-300 border border-emerald-800"></span>
          </span>
          <span class="leading-tight text-left pr-0.5">
            <span class="block text-xs sm:text-sm font-extrabold leading-none">${esc(t('whatsappMessageAlwaysOpen'))}</span>
            <span class="block text-[10px] font-semibold text-emerald-100 mt-0.5">${esc(t('alwaysOpenTag'))}</span>
          </span>
        </a>
      </div>
    `;
    shellMounted = true;
    bindShellEvents();
    renderMobileDrawer();
  }

  function renderMainOnly(animate = true) {
    if (!shellMounted) mountShell();
    const stage = document.getElementById('page-stage');
    if (!stage) return;
    stage.innerHTML = `<div class="${animate ? 'page-reveal' : ''}">${renderRoute()}</div>`;
    bindMainEvents(stage);
    renderModalsOnly();
  }

  function renderModalsOnly() {
    const mRoot = document.getElementById('modal-root');
    if (!mRoot) return;
    mRoot.innerHTML = renderModalsHtml();
    bindModalEvents(mRoot);
  }

  function buildDirectWhatsAppUrl(payload) {
    const s = state.data.settings || {};
    const fee = s.consultationFee || (state.lang === 'bn' ? '১,০০০ টাকা' : 'BDT 1,000');
    const lines = state.lang === 'bn'
      ? [
          `আসসালামু আলাইকুম ${s.advocateName},`,
          `ওয়েবসাইট: ${s.siteName}`,
          `ধরন: ${payload.type === 'consultation' ? 'নতুন আইনি পরামর্শ বুকিং' : 'সরাসরি কন্টাক্ট মেসেজ'}`,
          `পরামর্শ ফি: ${fee}`,
          `------------------------`,
          `নাম: ${payload.name || ''}`,
          `মোবাইল: ${payload.phone || ''}`,
          payload.email ? `ইমেইল: ${payload.email}` : '',
          `সার্ভিস / বিষয়: ${payload.service || ''}`,
          payload.preferredDate ? `পছন্দের তারিখ: ${payload.preferredDate}` : '',
          payload.subject ? `সাবজেক্ট: ${payload.subject}` : '',
          payload.message ? `বিস্তারিত: ${payload.message}` : ''
        ]
      : [
          `Assalamu Alaikum ${s.advocateName},`,
          `Website: ${s.siteName}`,
          `Type: ${payload.type === 'consultation' ? 'New Legal Consultation Booking' : 'Direct Contact Message'}`,
          `Consultation Fee: ${fee}`,
          `------------------------`,
          `Name: ${payload.name || ''}`,
          `Phone: ${payload.phone || ''}`,
          payload.email ? `Email: ${payload.email}` : '',
          `Service / Topic: ${payload.service || ''}`,
          payload.preferredDate ? `Preferred Date: ${payload.preferredDate}` : '',
          payload.subject ? `Subject: ${payload.subject}` : '',
          payload.message ? `Details: ${payload.message}` : ''
        ];
    return getWaHref(lines.filter(Boolean).join('\n'));
  }

  function saveInquiryToSite(payload) {
    try {
      fetch('/api/inquiries.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        keepalive: true
      }).catch(() => {});
    } catch (_) {}
  }

  function bindContainerNavAndModals(container) {
    container.querySelectorAll('[data-nav]').forEach(el => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        navigate(el.getAttribute('data-nav'));
      });
    });
    container.querySelectorAll('[data-nav-cat]').forEach(el => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        navigate('/blog', { blogCategory: el.getAttribute('data-nav-cat') });
      });
    });
    container.querySelectorAll('[data-nav-case-cat]').forEach(el => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        navigate('/cases', { caseCategory: el.getAttribute('data-nav-case-cat') });
      });
    });
    container.querySelectorAll('[data-open-call]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        closeMega();
        state.activeCase = null;
        state.videoOpen = false;
        state.consultOpen = false;
        state.callModalOpen = true;
        state.mobileMenuOpen = false;
        renderMobileDrawer();
        renderModalsOnly();
      });
    });
    container.querySelectorAll('[data-open-consult]').forEach(btn => {
      btn.addEventListener('click', () => {
        closeMega();
        state.activeCase = null;
        state.videoOpen = false;
        state.consultService = btn.getAttribute('data-open-consult') || '';
        state.consultSubmitted = false;
        state.consultOpen = true;
        state.mobileMenuOpen = false;
        renderMobileDrawer();
        renderModalsOnly();
      });
    });
  }

  function bindShellEvents() {
    const header = document.getElementById('site-header');
    const footer = document.getElementById('site-footer');
    if (header) bindContainerNavAndModals(header);
    if (footer) bindContainerNavAndModals(footer);

    // Language Switcher Buttons (EN / বাংলা)
    document.querySelectorAll('[data-set-lang]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        setLanguage(btn.getAttribute('data-set-lang'));
      });
    });

    // Mega Menu Click + Hover Controller
    document.querySelectorAll('[data-mega-btn]').forEach(btn => {
      const key = btn.getAttribute('data-mega-btn');
      btn.addEventListener('mouseenter', () => {
        clearTimeout(megaCloseTimer);
        if (!megaLocked || activeMega === key) {
          setMegaState(key, megaLocked && activeMega === key);
        }
      });
      btn.addEventListener('mouseleave', () => scheduleMegaClose());
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (activeMega === key && megaLocked) closeMega();
        else setMegaState(key, true);
      });
    });

    document.querySelectorAll('[data-mega-panel]').forEach(panel => {
      panel.addEventListener('mouseenter', () => clearTimeout(megaCloseTimer));
      panel.addEventListener('mouseleave', () => scheduleMegaClose());
    });

    const mobileBtn = document.getElementById('mobile-menu-btn');
    if (mobileBtn) {
      mobileBtn.addEventListener('click', () => {
        state.mobileMenuOpen = !state.mobileMenuOpen;
        renderMobileDrawer();
      });
    }

    const megaBgEl = document.getElementById('mega-backdrop');
    if (megaBgEl) {
      megaBgEl.addEventListener('click', () => closeMega());
    }

    const backTopBtn = document.getElementById('back-to-top-btn');
    if (backTopBtn) {
      backTopBtn.addEventListener('click', () => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    }

    if (window.__ttdScrollHandler) {
      window.removeEventListener('scroll', window.__ttdScrollHandler);
    }
    window.__ttdScrollHandler = () => {
      const y = window.scrollY || 0;
      const hdr = document.getElementById('site-header');
      if (hdr) hdr.classList.toggle('is-scrolled', y > 18);
      const btt = document.getElementById('back-to-top-btn');
      if (btt) btt.classList.toggle('is-visible', y > 420);
    };
    window.addEventListener('scroll', window.__ttdScrollHandler, { passive: true });
    window.__ttdScrollHandler();
  }

  function initScrollAutoplayVideo(stage) {
    if (window.__ttdVideoObserver) {
      try { window.__ttdVideoObserver.disconnect(); } catch (_) {}
      window.__ttdVideoObserver = null;
    }
    if (window.__ttdVideoPreloadObserver) {
      try { window.__ttdVideoPreloadObserver.disconnect(); } catch (_) {}
      window.__ttdVideoPreloadObserver = null;
    }

    const host = stage.querySelector('#scroll-video-player-host');
    if (!host) return;
    const sectionEl = stage.querySelector('#featured-video-section') || host;
    const vidUrl = String(host.getAttribute('data-video-url') || '').trim();
    if (!vidUrl) return;

    const isGDrive = isGoogleDriveUrl(vidUrl);
    const isMp4 = isDirectVideoFile(vidUrl);
    const isYt = !isGDrive && isYouTubeUrl(vidUrl);
    const isFb = !isGDrive && !isYt && isFacebookVideoUrl(vidUrl);

    const isMobileViewport = () => {
      try {
        return window.matchMedia('(max-width: 1023px)').matches || window.matchMedia('(pointer: coarse)').matches;
      } catch (_) {
        return window.innerWidth < 1024;
      }
    };

    const posterUrl = state.data.hero?.heroImage || '/images/hero-banner.jpg';
    const initialPosterHtml = host.innerHTML;

    let mounted = false;
    let nativeVideoEl = null;
    let iframeEl = null;
    let isSectionRevealed = false;
    let driveFallbackTimer = null;

    function bindPosterTrigger() {
      const triggerBtn = host.querySelector('#scroll-video-play-trigger');
      if (triggerBtn) {
        triggerBtn.addEventListener('click', (e) => {
          e.preventDefault();
          isSectionRevealed = true;
          mountPlayer(true);
        });
      }
    }

    function resetToPoster() {
      if (driveFallbackTimer) {
        clearTimeout(driveFallbackTimer);
        driveFallbackTimer = null;
      }
      mounted = false;
      nativeVideoEl = null;
      iframeEl = null;
      host.innerHTML = initialPosterHtml;
      bindPosterTrigger();
    }

    function mountIframePlayer(userInitiated = false) {
      let src = '';
      if (isGDrive) {
        src = toGoogleDriveEmbedUrl(vidUrl, true);
      } else if (isYt) {
        const ytMatch = vidUrl.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|shorts\/|embed\/))([A-Za-z0-9_-]{6,})/);
        const muteFlag = userInitiated ? '0' : '1';
        src = ytMatch
          ? `https://www.youtube.com/embed/${ytMatch[1]}?autoplay=1&mute=${muteFlag}&playsinline=1&rel=0&modestbranding=1&enablejsapi=1`
          : toYouTubeAutoplayEmbedUrl(vidUrl);
      } else if (isFb) {
        const muteFlag = userInitiated ? '0' : '1';
        src = `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(vidUrl)}&show_text=false&autoplay=true&mute=${muteFlag}&t=0`;
      } else {
        src = toEmbedVideoUrl(vidUrl);
      }

      nativeVideoEl = null;
      host.innerHTML = `
        <iframe
          id="scroll-autoplay-iframe"
          src="${esc(src)}"
          title="Featured Legal Briefing Video"
          loading="eager"
          allow="autoplay; fullscreen; encrypted-media; picture-in-picture; web-share"
          allowfullscreen></iframe>`;

      iframeEl = host.querySelector('#scroll-autoplay-iframe');
      if (iframeEl && isYt) {
        iframeEl.addEventListener('load', () => {
          if (isSectionRevealed) {
            try {
              iframeEl.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'playVideo', args: '' }), '*');
            } catch (_) {}
          }
        }, { once: true });
      }
    }

    function mountNativeHtml5Player(sourceUrls, userInitiated = false, allowIframeFallback = false) {
      const startMuted = !userInitiated;
      const sourcesHtml = sourceUrls.map(u => `<source src="${esc(u)}" type="video/mp4" />`).join('');

      host.innerHTML = `
        <video id="scroll-autoplay-native"
               poster="${esc(posterUrl)}"
               ${startMuted ? 'muted' : ''}
               autoplay
               playsinline
               webkit-playsinline
               loop
               controls
               preload="metadata"
               style="object-fit: contain; background: #000;">
          ${sourcesHtml}
        </video>
        <button type="button" id="scroll-video-mute-btn"
                class="absolute bottom-12 right-3 z-20 px-3 py-1.5 rounded-full bg-[#091426]/90 border border-white/35 text-white text-[11px] font-bold btn-brand shadow-md">
          ${esc(startMuted ? t('unmuteVideo') : t('muteVideo'))}
        </button>`;

      iframeEl = null;
      nativeVideoEl = host.querySelector('#scroll-autoplay-native');
      const muteBtn = host.querySelector('#scroll-video-mute-btn');

      if (muteBtn && nativeVideoEl) {
        muteBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          nativeVideoEl.muted = !nativeVideoEl.muted;
          if (!nativeVideoEl.muted) {
            nativeVideoEl.volume = 1;
            nativeVideoEl.play().catch(() => {});
          }
          muteBtn.textContent = nativeVideoEl.muted ? t('unmuteVideo') : t('muteVideo');
        });
      }

      if (nativeVideoEl) {
        let streamReady = false;
        const triggerNativePlay = () => {
          if (!nativeVideoEl || !isSectionRevealed) return;
          const p = nativeVideoEl.play();
          if (p && typeof p.catch === 'function') {
            p.catch(() => {
              if (!nativeVideoEl) return;
              nativeVideoEl.muted = true;
              if (muteBtn) muteBtn.textContent = t('unmuteVideo');
              nativeVideoEl.play().catch(() => {});
            });
          }
        };

        nativeVideoEl.addEventListener('loadeddata', () => {
          streamReady = true;
          if (driveFallbackTimer) {
            clearTimeout(driveFallbackTimer);
            driveFallbackTimer = null;
          }
          triggerNativePlay();
        }, { once: true });

        nativeVideoEl.addEventListener('canplay', triggerNativePlay, { once: true });

        if (allowIframeFallback) {
          const fallbackToIframe = () => {
            if (!mounted || streamReady) return;
            mountIframePlayer(userInitiated);
          };
          const sources = nativeVideoEl.querySelectorAll('source');
          const lastSource = sources[sources.length - 1];
          if (lastSource) {
            lastSource.addEventListener('error', fallbackToIframe, { once: true });
          }
          driveFallbackTimer = setTimeout(() => {
            if (!streamReady && nativeVideoEl && nativeVideoEl.readyState < 2) {
              fallbackToIframe();
            }
          }, 3400);
        }

        triggerNativePlay();
      }
    }

    function mountPlayer(userInitiated = false) {
      if (mounted) return;
      if (!userInitiated && (host.offsetWidth === 0 || host.offsetHeight === 0)) {
        setTimeout(() => { if (!mounted && isSectionRevealed) mountPlayer(false); }, 160);
        return;
      }
      mounted = true;

      if (isMp4) {
        mountNativeHtml5Player([vidUrl], userInitiated, false);
        return;
      }

      // On mobile phones, use native HTML5 <video playsinline muted autoplay> via Google Drive direct stream URLs
      // (with automatic iframe fallback) so mobile Safari/Chrome plays cleanly without iframe black-box glitches!
      if (isGDrive && isMobileViewport()) {
        const directUrls = toGoogleDriveDirectUrls(vidUrl);
        if (directUrls.length) {
          mountNativeHtml5Player(directUrls, userInitiated, true);
          return;
        }
      }

      mountIframePlayer(userInitiated);
    }

    function handleSectionEnter() {
      isSectionRevealed = true;
      if (!mounted) {
        mountPlayer(false);
        return;
      }
      if (nativeVideoEl) {
        const p = nativeVideoEl.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            if (!nativeVideoEl) return;
            nativeVideoEl.muted = true;
            nativeVideoEl.play().catch(() => {});
          });
        }
      } else if (iframeEl && isYt) {
        try {
          iframeEl.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'playVideo', args: '' }), '*');
        } catch (_) {}
      }
    }

    function handleSectionLeave() {
      isSectionRevealed = false;
      if (!mounted) return;
      if (nativeVideoEl) {
        try { nativeVideoEl.pause(); } catch (_) {}
      } else if (iframeEl && isYt) {
        try {
          iframeEl.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'pauseVideo', args: '' }), '*');
        } catch (_) {}
      } else if (iframeEl) {
        // Google Drive & Facebook iframes cannot be paused via postMessage; cleanly reset to poster when user crosses out of section
        resetToPoster();
      }
    }

    bindPosterTrigger();

    if ('IntersectionObserver' in window) {
      setTimeout(() => {
        if (!document.body.contains(sectionEl)) return;
        // Observe the entire #featured-video-section:
        // Starts autoplay immediately when >= 20% of the section is revealed, and stops/pauses when user crosses out (< 20%)!
        window.__ttdVideoObserver = new IntersectionObserver((entries) => {
          entries.forEach(entry => {
            if (entry.isIntersecting && entry.intersectionRatio >= 0.2) {
              handleSectionEnter();
            } else {
              handleSectionLeave();
            }
          });
        }, { threshold: [0, 0.2, 0.5] });
        window.__ttdVideoObserver.observe(sectionEl);
      }, 240);
    } else {
      handleSectionEnter();
    }
  }

  function bindMainEvents(stage) {
    bindContainerNavAndModals(stage);
    initScrollAutoplayVideo(stage);

    const openVideo = stage.querySelector('#open-video-btn');
    if (openVideo) openVideo.addEventListener('click', () => { closeMega(); state.callModalOpen = false; state.consultOpen = false; state.videoOpen = true; renderModalsOnly(); });

    stage.querySelectorAll('[data-toggle-faq]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-toggle-faq');
        state.openFaqId = state.openFaqId === id ? null : id;
        renderMainOnly(false);
      });
    });

    stage.querySelectorAll('[data-case-filter]').forEach(btn => {
      btn.addEventListener('click', () => { state.caseFilter = btn.getAttribute('data-case-filter'); renderMainOnly(false); });
    });

    stage.querySelectorAll('[data-open-case]').forEach(card => {
      card.addEventListener('click', () => {
        const id = card.getAttribute('data-open-case');
        state.activeCase = (state.data.cases || []).find(c => c.id === id) || null;
        renderModalsOnly();
      });
    });

    stage.querySelectorAll('[data-blog-filter]').forEach(btn => {
      btn.addEventListener('click', () => { state.blogFilter = btn.getAttribute('data-blog-filter'); renderMainOnly(false); });
    });

    const blogSearch = stage.querySelector('#blog-search-input');
    if (blogSearch) {
      blogSearch.addEventListener('input', (e) => {
        state.blogSearch = e.target.value;
        const published = (state.data.posts || []).filter(p => p.published !== false);
        const q = state.blogSearch.trim().toLowerCase();
        const filtered = published.filter(post => {
          const catOk = state.blogFilter === 'all' || post.categoryId === state.blogFilter;
          const qOk = !q || post.title.toLowerCase().includes(q) || (post.excerpt || '').toLowerCase().includes(q);
          return catOk && qOk;
        });
        const container = stage.querySelector('#blog-grid-container');
        if (container) {
          container.innerHTML = renderBlogCards(filtered);
          bindContainerNavAndModals(container);
        }
      });
    }

    const copyBtn = stage.querySelector('#copy-post-link');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        navigator.clipboard?.writeText(window.location.href);
        copyBtn.innerHTML = `${icon('CheckCircle2', 'w-4 h-4 text-emerald-700')} ${esc(t('linkCopied'))}`;
      });
    }

    // Contact Form: Save to site backend Inbox AND open direct WhatsApp immediately!
    const contactForm = stage.querySelector('#contact-form');
    if (contactForm) {
      contactForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(contactForm);
        const payload = {
          type: 'contact',
          name: String(fd.get('name') || '').trim(),
          phone: String(fd.get('phone') || '').trim(),
          email: String(fd.get('email') || '').trim(),
          service: String(fd.get('service') || '').trim(),
          subject: String(fd.get('subject') || '').trim(),
          message: String(fd.get('message') || '').trim()
        };
        const waUrl = buildDirectWhatsAppUrl(payload);
        state.lastContactWaUrl = waUrl;
        state.contactSubmitted = true;

        // 1. Save message in website backend (/tech Client Inbox + optional email/API) & fire conversion pixels
        saveInquiryToSite(payload);
        trackConversionEvent('generate_lead', 'Lead', { content_name: payload.service || 'Contact Inquiry', currency: 'BDT', value: 1000 });
        // 2. Open direct WhatsApp with pre-filled details (just like before!)
        const win = window.open(waUrl, '_blank', 'noopener,noreferrer');
        if (!win) window.location.href = waUrl;
        renderMainOnly(false);
      });
    }

    const resetContact = stage.querySelector('#contact-reset-btn');
    if (resetContact) resetContact.addEventListener('click', () => { state.contactSubmitted = false; renderMainOnly(false); });
  }

  function bindModalEvents(mRoot) {
    bindContainerNavAndModals(mRoot);

    const closeConsult = mRoot.querySelector('#close-consult-btn');
    if (closeConsult) closeConsult.addEventListener('click', () => { state.consultOpen = false; renderModalsOnly(); });
    const closeConsultDone = mRoot.querySelector('#close-consult-done');
    if (closeConsultDone) closeConsultDone.addEventListener('click', () => { state.consultOpen = false; renderModalsOnly(); });

    const closeCall = mRoot.querySelector('#close-call-btn');
    if (closeCall) closeCall.addEventListener('click', () => { state.callModalOpen = false; renderModalsOnly(); });
    const callBackdrop = mRoot.querySelector('#call-modal-backdrop');
    if (callBackdrop) callBackdrop.addEventListener('click', (e) => { if (e.target === callBackdrop) { state.callModalOpen = false; renderModalsOnly(); } });

    const modalGdriveVid = mRoot.querySelector('#modal-gdrive-native');
    if (modalGdriveVid) {
      const vidUrl = String(state.data.settings?.introVideoUrl || '').trim();
      const switchModalToIframe = () => {
        const box = mRoot.querySelector('#modal-gdrive-frame');
        if (box && !box.querySelector('iframe')) {
          box.innerHTML = `<iframe src="${esc(toGoogleDriveEmbedUrl(vidUrl, true))}" title="Introduction Video" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen></iframe>`;
        }
      };
      let loadedOk = false;
      modalGdriveVid.addEventListener('loadeddata', () => { loadedOk = true; }, { once: true });
      const sources = modalGdriveVid.querySelectorAll('source');
      const lastSrc = sources[sources.length - 1];
      if (lastSrc) lastSrc.addEventListener('error', switchModalToIframe, { once: true });
      setTimeout(() => { if (!loadedOk && modalGdriveVid.readyState < 2) switchModalToIframe(); }, 3500);
      modalGdriveVid.play().catch(() => {
        modalGdriveVid.muted = true;
        modalGdriveVid.play().catch(() => {});
      });
    }

    const closeVideo = mRoot.querySelector('#close-video-btn');
    if (closeVideo) closeVideo.addEventListener('click', () => { state.videoOpen = false; renderModalsOnly(); });
    const videoBackdrop = mRoot.querySelector('#video-modal-backdrop');
    if (videoBackdrop) videoBackdrop.addEventListener('click', (e) => { if (e.target === videoBackdrop) { state.videoOpen = false; renderModalsOnly(); } });
    const videoCall = mRoot.querySelector('#video-call-btn');
    if (videoCall) videoCall.addEventListener('click', () => { state.videoOpen = false; state.callModalOpen = true; renderModalsOnly(); });
    const videoBook = mRoot.querySelector('#video-book-btn');
    if (videoBook) videoBook.addEventListener('click', () => { state.videoOpen = false; state.consultOpen = true; state.consultSubmitted = false; renderModalsOnly(); });

    const closeCase = mRoot.querySelector('#close-case-btn');
    if (closeCase) closeCase.addEventListener('click', () => { state.activeCase = null; renderModalsOnly(); });

    // Consultation Modal Form: Save to site backend Inbox AND open direct WhatsApp immediately!
    const consultForm = mRoot.querySelector('#consult-form');
    if (consultForm) {
      consultForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(consultForm);
        const payload = {
          type: 'consultation',
          name: String(fd.get('name') || '').trim(),
          phone: String(fd.get('phone') || '').trim(),
          email: String(fd.get('email') || '').trim(),
          service: String(fd.get('service') || '').trim(),
          preferredDate: String(fd.get('preferredDate') || '').trim(),
          subject: 'Consultation Booking: ' + String(fd.get('service') || ''),
          message: String(fd.get('message') || '').trim()
        };
        const waUrl = buildDirectWhatsAppUrl(payload);
        state.consultLastForm = payload;
        state.lastConsultWaUrl = waUrl;
        state.consultSubmitted = true;

        // 1. Save message in website backend (/tech Client Inbox + optional email/API) & fire conversion pixels
        saveInquiryToSite(payload);
        trackConversionEvent('generate_lead', 'Lead', { content_name: payload.service || 'Contact Inquiry', currency: 'BDT', value: 1000 });
        // 2. Open direct WhatsApp with pre-filled details (just like before!)
        const win = window.open(waUrl, '_blank', 'noopener,noreferrer');
        if (!win) window.location.href = waUrl;
        renderModalsOnly();
      });
    }
  }

  function bootApp() {
    const rootEl = document.getElementById('app');
    if (window.React && window.ReactDOM && window.ReactDOM.createRoot && rootEl) {
      const h = window.React.createElement;
      function ReactShellHost() {
        const containerRef = window.React.useRef(null);
        window.React.useEffect(() => {
          if (containerRef.current) {
            containerRef.current.id = 'app-react-stage';
            loadCMS();
          }
        }, []);
        return h('div', { ref: containerRef, 'data-react-runtime': '18' });
      }
      window.ReactDOM.createRoot(rootEl).render(h(ReactShellHost));
    } else {
      loadCMS();
    }
  }

  document.addEventListener('click', (e) => {
    const link = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!link) return;
    const href = link.getAttribute('href') || '';
    if (href.includes('wa.me/') || href.includes('whatsapp.com')) {
      trackConversionEvent('whatsapp_click', 'Contact', { contact_method: 'WhatsApp' });
    } else if (href.startsWith('tel:')) {
      trackConversionEvent('phone_call_click', 'Contact', { contact_method: 'PhoneCall' });
    }
  });

  bootApp();
})();
