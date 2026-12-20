(function () {
  const esc = window.escHtml;
  const icon = window.renderIcon;
  const logo = window.brandLogoSvg;

  const AVAILABLE_ICONS = [
    'Scale','ShieldCheck','Handshake','Landmark','Award','FileSpreadsheet',
    'Lock','ShieldAlert','Gem','Users','Zap','Briefcase','Gavel','Globe',
    'FileText','BookOpen','CheckCircle2','Home','UserCircle','PhoneCall','Tag'
  ];

  const slugify = (t) => String(t || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

  let state = {
    token: sessionStorage.getItem('ttd_admin_token') || '',
    data: JSON.parse(JSON.stringify(window.DEFAULT_SITE_DATA)),
    activeTab: 'dashboard',
    activePageKey: 'home', // 'home' | 'about' | 'services' | 'cases' | 'blog' | 'contact'
    collapsedSections: {},
    editingPost: null,
    postEditorMode: 'write', // 'write' or 'preview'
    postSearch: '',
    postCatFilter: 'all',
    postStatusFilter: 'all',
    inboxFilter: 'all',
    sidebarOpen: false,
    saving: false,
    dirty: false,
    loginError: '',
    updaterInfo: null,
    updaterLoading: false,
    updaterBusy: false,
    updaterResult: null,
    updaterError: '',
    updaterOptions: {
      preserveData: true,
      preserveUploads: true,
      preserveImages: true
    }
  };

  function getStoredGitHubCfg() {
    try {
      const raw = localStorage.getItem('ttd_github_sync_cfg');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return {
            repo: String(parsed.repo || '').trim(),
            branch: String(parsed.branch || 'main').trim() || 'main',
            token: String(parsed.token || '').trim()
          };
        }
      }
    } catch (_) {}
    return { repo: '', branch: 'main', token: '' };
  }

  function saveStoredGitHubCfg(cfg) {
    try {
      localStorage.setItem('ttd_github_sync_cfg', JSON.stringify({
        repo: String(cfg.repo || '').trim(),
        branch: String(cfg.branch || 'main').trim() || 'main',
        token: String(cfg.token || '').trim()
      }));
    } catch (_) {}
  }

  function buildAdminHeaders(extra = {}) {
    const h = Object.assign({}, extra);
    if (state.token) h['X-Admin-Auth'] = state.token;
    const gh = getStoredGitHubCfg();
    if (gh.repo) h['X-GitHub-Repo'] = gh.repo;
    if (gh.branch) h['X-GitHub-Branch'] = gh.branch;
    if (gh.token) h['X-GitHub-Token'] = gh.token;
    return h;
  }

  function isPermanentSyncActive() {
    const p = (state.data && state.data._persistence) || {};
    const gh = getStoredGitHubCfg();
    return Boolean(p.kvConfigured || p.githubConfigured || (gh.repo && gh.token));
  }

  async function fetchUpdaterInfo() {
    if (!state.token) return;
    state.updaterLoading = true;
    try {
      const res = await fetch('/api/update-zip.php?t=' + Date.now(), {
        headers: { 'X-Admin-Auth': state.token },
        cache: 'no-store'
      });
      if (res.ok) {
        state.updaterInfo = await res.json();
      }
    } catch (_) {}
    state.updaterLoading = false;
    if (state.activeTab === 'updater') render();
  }

  function markDirty() {
    state.dirty = true;
    const badge = document.getElementById('dirty-badge');
    if (badge) {
      badge.className = 'hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-300';
      badge.innerHTML = '<span class="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span> Unsaved Changes';
    }
  }

  function showToast(msg, isError = false) {
    let el = document.getElementById('admin-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'admin-toast';
      document.body.appendChild(el);
    }
    el.className = `fixed bottom-5 right-5 z-[200] px-5 py-3.5 rounded-xl text-white text-sm font-semibold flex items-center gap-2 transition-all ${isError ? 'bg-red-600' : 'bg-emerald-700'}`;
    el.innerHTML = `${icon(isError ? 'ShieldAlert' : 'CheckCircle2', 'w-4 h-4')} <span>${esc(msg)}</span>`;
    el.style.opacity = '1';
    clearTimeout(window.__ttdToastTimer);
    window.__ttdToastTimer = setTimeout(() => { el.style.opacity = '0'; }, 3400);
  }

  function formatInline(text) {
    return esc(text).replace(/\*\*(.+?)\*\*/g, '<strong class="font-bold text-slate-900">$1</strong>');
  }

  function renderRichPreview(raw) {
    const blocks = String(raw || '').split(/\n\n+/);
    return blocks.map(block => {
      const b = block.trim();
      if (!b) return '';
      if (b === '---') return '<hr class="my-5 border-slate-200" />';
      if (b.startsWith('### ')) return `<h3 class="font-legal text-lg font-bold text-slate-900 pt-2">${formatInline(b.slice(4))}</h3>`;
      if (b.startsWith('## ')) return `<h2 class="font-legal text-xl font-bold text-slate-900 pt-3">${formatInline(b.slice(3))}</h2>`;
      if (b.startsWith('> ')) return `<blockquote class="border-l-4 border-amber-500 bg-amber-50/70 px-4 py-3 rounded-r-lg italic text-slate-800">${formatInline(b.slice(2))}</blockquote>`;
      const lines = b.split('\n');
      if (lines.every(l => /^[-*]\s+/.test(l.trim()))) {
        return `<ul class="list-disc pl-6 space-y-1.5 text-slate-700">${lines.map(l => `<li>${formatInline(l.trim().replace(/^[-*]\s+/, ''))}</li>`).join('')}</ul>`;
      }
      return `<p class="whitespace-pre-line leading-relaxed text-slate-700">${formatInline(b)}</p>`;
    }).join('') || '<p class="text-slate-400 italic text-sm">Start writing to see live article preview...</p>';
  }

  async function loadCMS() {
    try {
      const headers = buildAdminHeaders();
      const res = await fetch('/api/cms.php?t=' + Date.now(), { headers, cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        if (json && json.settings) {
          state.data = Object.assign({}, window.DEFAULT_SITE_DATA, json);
          state.data.seo = Object.assign({}, window.DEFAULT_SITE_DATA.seo || {}, json.seo || {});
          state.data.analytics = Object.assign({}, window.DEFAULT_SITE_DATA.analytics || {}, json.analytics || {});
          state.data.partner = Object.assign({}, window.DEFAULT_SITE_DATA.partner || {}, json.partner || {});
          state.data.partner.bn = Object.assign({}, (window.DEFAULT_SITE_DATA.partner && window.DEFAULT_SITE_DATA.partner.bn) || {}, (json.partner && json.partner.bn) || {});
        }
      }
    } catch (_) {
      try {
        const local = localStorage.getItem('ttd_local_cms_fallback');
        if (local) state.data = JSON.parse(local);
      } catch (__) {}
    }
    window.__TTD_LOGO_URL = state.data.settings?.logoUrl || '/images/site-logo.svg';
    if (window.applyLegalTheme) window.applyLegalTheme(state.data.settings?.accentTheme || 'editorial-gold');
    render();
  }

  async function persistChanges(successMsg = 'সব পরিবর্তন সফলভাবে সেভ হয়েছে!') {
    state.saving = true;
    const saveBtn = document.getElementById('top-save-btn');
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.innerHTML = `${icon('Save', 'w-4 h-4 animate-spin')} <span>Saving...</span>`;
    }

    try {
      const payload = Object.assign({}, state.data, { _authToken: state.token });
      const res = await fetch('/api/cms.php', {
        method: 'POST',
        headers: buildAdminHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload)
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save changes');
      if (json.token) {
        state.token = json.token;
        sessionStorage.setItem('ttd_admin_token', json.token);
      }
      if (json.data) state.data = json.data;
      try { localStorage.setItem('ttd_local_cms_fallback', JSON.stringify(state.data)); } catch (_) {}
      state.dirty = false;
      window.__TTD_LOGO_URL = state.data.settings?.logoUrl || '/images/site-logo.svg';
    if (window.applyLegalTheme) window.applyLegalTheme(state.data.settings?.accentTheme || 'editorial-gold');
      showToast(successMsg);
      render();
    } catch (err) {
      if (window.location.protocol === 'file:') {
        localStorage.setItem('ttd_local_cms_fallback', JSON.stringify(state.data));
        state.dirty = false;
        showToast('Saved locally (upload to hosting for live PHP save).');
        render();
      } else {
        showToast('Error: ' + err.message, true);
      }
    } finally {
      state.saving = false;
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.innerHTML = `${icon('Save', 'w-4 h-4')} <span>Save Changes</span>`;
      }
    }
  }

  let __exportingZip = false;
  async function downloadFullLiveSiteZip() {
    if (__exportingZip) return;
    if (state.dirty) {
      await persistChanges('পরিবর্তনগুলো সেভ হয়েছে — এখন ফুল ওয়েবসাইট ZIP তৈরি হচ্ছে...');
    }
    __exportingZip = true;
    showToast('পুরো ওয়েবসাইটের A-to-Z জিপ ফাইল তৈরি হচ্ছে...');
    try {
      const res = await fetch('/api/export-site-zip.php?t=' + Date.now(), {
        method: 'POST',
        headers: buildAdminHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          _authToken: state.token,
          snapshot: state.data
        }),
        cache: 'no-store'
      });
      if (!res.ok) {
        let errMsg = 'Could not export website ZIP';
        try {
          const j = await res.json();
          if (j && j.error) errMsg = j.error;
        } catch (_) {}
        throw new Error(errMsg);
      }
      const blob = await res.blob();
      const disp = res.headers.get('Content-Disposition') || '';
      const fnMatch = disp.match(/filename="?([^";]+)"?/i);
      const fileName = fnMatch ? fnMatch[1] : ('tax-and-tech-legal-live-site-' + new Date().toISOString().slice(0, 10) + '.zip');

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      showToast('সফল! পুরো ওয়েবসাইটের A-to-Z জিপ ফাইল ডাউনলোড শুরু হয়েছে।');
    } catch (err) {
      showToast('Export error: ' + (err.message || 'Failed to generate ZIP'), true);
    } finally {
      __exportingZip = false;
    }
  }

  async function uploadImage(file, onSuccess) {
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    fd.append('token', state.token);
    showToast('ছবি আপলোড হচ্ছে...');
    try {
      const res = await fetch('/api/upload.php', {
        method: 'POST',
        headers: buildAdminHeaders(),
        body: fd
      });
      const json = await res.json();
      if (!res.ok || !json.url) throw new Error(json.error || 'Upload failed');
      onSuccess(json.url);
      markDirty();
      showToast('ছবি আপলোড হয়েছে! এখন Save Changes ক্লিক করুন।');
    } catch (err) {
      if (window.location.protocol === 'file:') {
        const reader = new FileReader();
        reader.onload = (e) => { onSuccess(e.target.result); markDirty(); showToast('Image attached locally.'); };
        reader.readAsDataURL(file);
      } else {
        showToast('Upload error: ' + err.message, true);
      }
    }
  }

  function getByPath(obj, path) {
    return path.split('.').reduce((acc, k) => (acc && acc[k] !== undefined ? acc[k] : ''), obj);
  }

  function setByPath(obj, path, value) {
    const parts = path.split('.');
    let cur = obj;
    for (let i = 0; i < parts.length - 1; i++) {
      const k = parts[i];
      if (cur[k] == null) cur[k] = {};
      cur = cur[k];
    }
    cur[parts[parts.length - 1]] = value;
  }

  const INPUT_CLS = 'w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-[var(--brand-primary)] transition-all';
  const LABEL_CLS = 'block text-xs font-bold text-slate-700 mb-1.5';
  const CARD_CLS = 'bg-white rounded-2xl border border-slate-200 p-6';

  function renderSectionCard(secKey, num, title, subtitle, iconName, bodyHtml) {
    const collapsed = !!state.collapsedSections[secKey];
    return `
      <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <button type="button" data-toggle-sec="${esc(secKey)}"
                class="w-full px-5 py-4 bg-slate-50 border-b ${collapsed ? 'border-transparent' : 'border-slate-200'} flex items-center justify-between gap-3 text-left hover:bg-slate-100/80 transition-colors">
          <div class="flex items-center gap-3 min-w-0">
            <span class="px-2.5 py-1 rounded-lg bg-hero text-gold-light text-[11px] font-extrabold tracking-wider shrink-0">SEC ${esc(num)}</span>
            <span class="w-9 h-9 rounded-xl bg-white border border-slate-200 text-brand flex items-center justify-center shrink-0">${icon(iconName || 'LayoutDashboard', 'w-4 h-4')}</span>
            <div class="min-w-0">
              <h4 class="font-legal text-sm sm:text-base font-bold text-slate-900 truncate">${esc(title)}</h4>
              ${subtitle ? `<p class="text-[11px] text-slate-500 truncate">${esc(subtitle)}</p>` : ''}
            </div>
          </div>
          <span class="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-bold text-slate-700 inline-flex items-center gap-1 shrink-0">
            <span>${collapsed ? 'Expand' : 'Collapse'}</span>
            <span style="transform:rotate(${collapsed ? '0deg' : '180deg'});display:inline-flex;transition:transform 200ms ease;">${icon('ChevronDown', 'w-3.5 h-3.5')}</span>
          </span>
        </button>
        ${collapsed ? '' : `<div class="p-5 sm:p-6 space-y-4">${bodyHtml}</div>`}
      </div>`;
  }

  function renderInlineImageUploader(label, bindPath, curVal, uid, heightCls = 'h-32') {
    const val = curVal || '/images/courthouse-scales.jpg';
    return `
      <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
        <label class="${LABEL_CLS} mb-0">${esc(label)}</label>
        <img id="prev-${uid}" src="${esc(val)}" class="w-full ${heightCls} object-cover rounded-lg border border-slate-200 bg-slate-100" />
        <div class="flex items-center gap-2">
          <input id="inp-${uid}" data-bind="${esc(bindPath)}" type="text" value="${esc(val)}" class="${INPUT_CLS} py-2 text-xs font-mono" />
          <label class="px-3 py-2 rounded-xl bg-hero text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 shrink-0">
            ${icon('Upload', 'w-3.5 h-3.5 text-gold-light')} Upload
            <input data-upload-target="${esc(bindPath)}" data-upload-input="inp-${uid}" data-upload-preview="prev-${uid}" type="file" accept="image/*" class="hidden" />
          </label>
        </div>
      </div>`;
  }

  // ==================== LOGIN SCREEN ====================
  function renderLogin() {
    const s = state.data.settings || {};
    return `
      <div class="min-h-screen bg-[#EEF2F7] flex items-center justify-center p-4">
        <div class="w-full max-w-md bg-white border border-slate-300 rounded-2xl overflow-hidden">
          <div class="bg-hero px-8 py-7 text-center space-y-2">
            <div class="flex justify-center">${logo('w-14 h-14', s.logoUrl)}</div>
            <h1 class="font-legal text-2xl font-bold text-white">${esc(s.siteName || 'Tax & Tech Legal')}</h1>
            <p class="text-xs uppercase tracking-widest text-gold-light font-semibold">Chamber CMS Admin Panel (/tech)</p>
          </div>
          <div class="p-8 space-y-5">
            <form id="admin-login-form" class="space-y-4">
              ${state.loginError ? `<div class="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">${esc(state.loginError)}</div>` : ''}
              <div>
                <label class="${LABEL_CLS}">Username</label>
                <input required name="username" type="text" placeholder="Enter admin username" class="${INPUT_CLS}" />
              </div>
              <div>
                <label class="${LABEL_CLS}">Password</label>
                <input required name="password" type="password" placeholder="••••" class="${INPUT_CLS}" />
              </div>
              <button type="submit" class="w-full btn-brand py-3 rounded-xl text-sm inline-flex items-center justify-center gap-2">
                ${icon('Lock', 'w-4 h-4 text-gold-light')} <span>Login to Admin Panel</span>
              </button>
            </form>
            <div class="text-center space-y-2 pt-3 border-t border-slate-200">
              <p class="text-xs text-slate-500">Protected Chamber Admin Access (/tech)</p>
              <a href="/" class="inline-flex items-center gap-1 text-xs font-bold text-brand underline">${icon('ArrowLeft', 'w-3.5 h-3.5')} Back to Live Website</a>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // ==================== TAB VIEWS ====================
  function renderTabContent() {
    const d = state.data;
    const unreadCount = (d.inquiries || []).filter(i => i.status === 'unread').length;

    // 1. DASHBOARD
    if (state.activeTab === 'dashboard') {
      const kpis = [
        { label: 'Editable Pages', val: '7 Pages', icon: 'LayoutDashboard', color: 'bg-indigo-50 text-indigo-700 border-indigo-200', tab: 'pages' },
        { label: 'Total Blog Posts', val: (d.posts || []).length, icon: 'FileText', color: 'bg-blue-50 text-blue-700 border-blue-200', tab: 'posts' },
        { label: 'Legal Services', val: (d.services || []).length, icon: 'Briefcase', color: 'bg-amber-50 text-amber-800 border-amber-200', tab: 'services' },
        { label: 'Unread Messages', val: unreadCount, icon: 'Inbox', color: 'bg-emerald-50 text-emerald-700 border-emerald-200', tab: 'inbox' }
      ];
      const recentInq = (d.inquiries || []).slice(0, 3);

      return `
        <div class="space-y-6">
          <div class="bg-hero rounded-2xl p-6 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-slate-800">
            <div>
              <p class="text-xs uppercase tracking-widest text-gold-light font-bold">Chamber CMS Control Center</p>
              <h3 class="font-legal text-2xl font-bold mt-1 text-white">${esc(d.settings.siteName)}</h3>
              <p class="text-xs sm:text-sm text-slate-300 mt-1">এখান থেকে প্রতিটি পেজের প্রতিটি সেকশন, প্রতিটি ব্লগ পোস্ট এডিট করুন এবং নিরাপদ ZIP আপডেটার দিয়ে কনটেন্ট না হারিয়েই ওয়েবসাইট আপডেট করুন।</p>
            </div>
            <div class="flex flex-wrap gap-2.5 shrink-0">
              <button data-tab="pages" class="btn-gold px-4 py-2.5 rounded-xl text-xs sm:text-sm inline-flex items-center gap-2">
                ${icon('Edit3', 'w-4 h-4')} Edit Pages &amp; Sections
              </button>
              <button type="button" data-export-full-zip class="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 border border-emerald-400/50 text-white font-bold text-xs sm:text-sm inline-flex items-center gap-2">
                ${icon('Download', 'w-4 h-4')} Download Full Site (.zip)
              </button>
              <button type="button" data-jump-password class="px-4 py-2.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-300/50 text-gold-light font-bold text-xs sm:text-sm inline-flex items-center gap-2">
                ${icon('Lock', 'w-4 h-4')} Change Password
              </button>
              <button data-quick-new-post class="px-4 py-2.5 rounded-xl bg-white/10 border border-white/25 text-white font-bold text-xs sm:text-sm inline-flex items-center gap-2">
                ${icon('Plus', 'w-4 h-4 text-gold-light')} New Post
              </button>
            </div>
          </div>

          <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
            ${kpis.map(k => `
              <button data-tab="${k.tab}" class="hover-chip bg-white rounded-2xl border border-slate-200 p-5 text-left">
                <div class="flex items-center justify-between mb-3">
                  <span class="w-10 h-10 rounded-xl border ${k.color} flex items-center justify-center">${icon(k.icon, 'w-5 h-5')}</span>
                  <span class="text-slate-400">${icon('ArrowUpRight', 'w-4 h-4')}</span>
                </div>
                <p class="font-legal text-2xl sm:text-3xl font-bold text-slate-900">${k.val}</p>
                <p class="text-xs font-semibold text-slate-500 mt-1">${esc(k.label)}</p>
              </button>
            `).join('')}
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div class="lg:col-span-7 ${CARD_CLS} space-y-4">
              <h3 class="font-legal text-lg font-bold text-slate-900 flex items-center gap-2">${icon('Sparkles', 'w-5 h-5 text-gold')} Quick Management Shortcuts</h3>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button data-tab="pages" class="hover-chip p-4 rounded-xl border border-slate-200 bg-slate-50 text-left flex items-center gap-3">
                  <span class="w-10 h-10 rounded-lg bg-hero text-gold-light flex items-center justify-center shrink-0">${icon('LayoutDashboard', 'w-5 h-5')}</span>
                  <div><p class="text-sm font-bold text-slate-900">Pages &amp; Sections Editor</p><p class="text-xs text-slate-500">৭টি পেজের (Partner সহ) প্রতিটি সেকশন এডিট করুন</p></div>
                </button>
                <button data-quick-new-post class="hover-chip p-4 rounded-xl border border-slate-200 bg-slate-50 text-left flex items-center gap-3">
                  <span class="w-10 h-10 rounded-lg bg-blue-100 text-blue-800 flex items-center justify-center shrink-0">${icon('Edit3', 'w-5 h-5')}</span>
                  <div><p class="text-sm font-bold text-slate-900">Blog Editorial Studio</p><p class="text-xs text-slate-500">নতুন আর্টিকেল লিখুন ও প্রতিটি পোস্ট এডিট করুন</p></div>
                </button>
                <button type="button" data-export-full-zip class="hover-chip p-4 rounded-xl border border-emerald-300 bg-emerald-50/80 text-left flex items-center gap-3">
                  <span class="w-10 h-10 rounded-lg bg-emerald-700 text-white flex items-center justify-center shrink-0">${icon('Download', 'w-5 h-5')}</span>
                  <div><p class="text-sm font-bold text-slate-900">Download Full Site (.zip)</p><p class="text-xs text-slate-600">সব এডিট ও ছবি সহ পুরো সাইট A-to-Z ডাউনলোড</p></div>
                </button>
                <button data-tab="header-footer" class="hover-chip p-4 rounded-xl border border-slate-200 bg-slate-50 text-left flex items-center gap-3">
                  <span class="w-10 h-10 rounded-lg bg-purple-100 text-purple-800 flex items-center justify-center shrink-0">${icon('PanelTop', 'w-5 h-5')}</span>
                  <div><p class="text-sm font-bold text-slate-900">Mega Menu &amp; Footer</p><p class="text-xs text-slate-500">মেগা মেনু, লিংক ও Developed By এডিট</p></div>
                </button>
              </div>
            </div>

            <div class="lg:col-span-5 ${CARD_CLS} space-y-4">
              <div class="flex items-center justify-between">
                <h3 class="font-legal text-lg font-bold text-slate-900 flex items-center gap-2">${icon('Inbox', 'w-5 h-5 text-gold')} Recent Inquiries</h3>
                <button data-tab="inbox" class="text-xs font-bold text-brand underline">View All</button>
              </div>
              ${recentInq.length ? `
                <div class="space-y-3">
                  ${recentInq.map(i => `
                    <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                      <div class="flex items-center justify-between">
                        <p class="text-sm font-bold text-slate-900">${esc(i.name)}</p>
                        <span class="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${i.status === 'unread' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}">${esc(i.status)}</span>
                      </div>
                      <p class="text-xs text-slate-500 mt-0.5">${esc(i.phone)} • ${esc(i.service)}</p>
                      <p class="text-xs text-slate-700 mt-1.5 line-clamp-2">${esc(i.message)}</p>
                    </div>
                  `).join('')}
                </div>
              ` : `<p class="text-xs text-slate-500 py-6 text-center">No client inquiries yet.</p>`}
            </div>
          </div>
        </div>
      `;
    }

    // 1B. UNIFIED PAGES & SECTIONS VISUAL EDITOR (EVERY PAGE, EVERY SECTION!)
    if (state.activeTab === 'pages') {
      const pageDefs = [
        { key: 'home', label: 'Home Page', count: 8, icon: 'Home', url: '/' },
        { key: 'about', label: 'About Page', count: 3, icon: 'UserCircle', url: '/about' },
        { key: 'partner', label: 'Partner Page', count: 5, icon: 'Users', url: '/partner' },
        { key: 'services', label: 'Services Page', count: 3, icon: 'Briefcase', url: '/services' },
        { key: 'cases', label: 'Cases Page', count: 2, icon: 'Scale', url: '/cases' },
        { key: 'blog', label: 'Blog Page', count: 2, icon: 'BookOpen', url: '/blog' },
        { key: 'contact', label: 'Contact Page', count: 2, icon: 'PhoneCall', url: '/contact' }
      ];
      const curPage = pageDefs.find(p => p.key === state.activePageKey) || pageDefs[0];
      let sectionsHtml = '';

      // --- PAGE 1: HOME PAGE (8 SECTIONS) ---
      if (curPage.key === 'home') {
        sectionsHtml = `
          ${renderSectionCard('home-1', '01', 'Hero Banner, Call Buttons & Highlights', 'Top badge, headline, Call Now / WhatsApp Call buttons, hero photo & 3 highlight items', 'Home', `
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div class="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div class="sm:col-span-2"><label class="${LABEL_CLS}">Top Badge</label><input data-bind="hero.badge" type="text" value="${esc(d.hero.badge)}" class="${INPUT_CLS}" /></div>
                <div><label class="${LABEL_CLS}">Headline (White Line)</label><input data-bind="hero.headlineMain" type="text" value="${esc(d.hero.headlineMain)}" class="${INPUT_CLS}" /></div>
                <div><label class="${LABEL_CLS}">Headline (Gold Line)</label><input data-bind="hero.headlineGold" type="text" value="${esc(d.hero.headlineGold)}" class="${INPUT_CLS}" /></div>
                <div class="sm:col-span-2"><label class="${LABEL_CLS}">Subheadline Description</label><textarea data-bind="hero.subheadline" rows="2" class="${INPUT_CLS}">${esc(d.hero.subheadline)}</textarea></div>
                <div><label class="${LABEL_CLS}">Primary Call Button Text</label><input data-bind="hero.primaryBtnText" type="text" value="${esc(d.hero.primaryBtnText)}" class="${INPUT_CLS}" /></div>
                <div><label class="${LABEL_CLS}">WhatsApp Call Button Text</label><input data-bind="hero.whatsappCallBtnText" type="text" value="${esc(d.hero.whatsappCallBtnText || 'WhatsApp Call')}" class="${INPUT_CLS}" /></div>
              </div>
              <div class="lg:col-span-4">
                ${renderInlineImageUploader('Hero Banner Photo', 'hero.heroImage', d.hero.heroImage || '/images/hero-banner.jpg', 'home-hero-img', 'h-44')}
              </div>
            </div>
            <div class="pt-3 border-t border-slate-200 space-y-2.5">
              <p class="text-xs font-extrabold uppercase tracking-wider text-slate-600">Hero Highlights (Shown Below Call Buttons)</p>
              <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
                ${(d.hero.highlights || []).map((hl, idx) => `
                  <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <select data-bind="hero.highlights.${idx}.icon" data-rerender="1" class="${INPUT_CLS} py-1.5 text-xs">
                      ${AVAILABLE_ICONS.map(ic => `<option value="${ic}" ${hl.icon === ic ? 'selected' : ''}>Icon: ${ic}</option>`).join('')}
                    </select>
                    <input data-bind="hero.highlights.${idx}.title" type="text" value="${esc(hl.title)}" placeholder="Title" class="${INPUT_CLS} py-1.5 text-xs font-bold" />
                    <input data-bind="hero.highlights.${idx}.subtitle" type="text" value="${esc(hl.subtitle)}" placeholder="Subtitle" class="${INPUT_CLS} py-1.5 text-xs" />
                  </div>
                `).join('')}
              </div>
            </div>
          `)}

          ${renderSectionCard('home-2', '02', 'Trusted By Clients Strip', 'Trust ribbon heading & 4 credibility badges', 'ShieldCheck', `
            <div><label class="${LABEL_CLS}">Strip Title</label><input data-bind="trustedBar.title" type="text" value="${esc(d.trustedBar.title)}" class="${INPUT_CLS}" /></div>
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              ${(d.trustedBar.items || []).map((item, idx) => `
                <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <select data-bind="trustedBar.items.${idx}.icon" data-rerender="1" class="${INPUT_CLS} py-1.5 text-xs">
                    ${AVAILABLE_ICONS.map(ic => `<option value="${ic}" ${item.icon === ic ? 'selected' : ''}>Icon: ${ic}</option>`).join('')}
                  </select>
                  <input data-bind="trustedBar.items.${idx}.label" type="text" value="${esc(item.label)}" class="${INPUT_CLS} py-1.5 text-xs font-bold" />
                </div>
              `).join('')}
            </div>
          `)}

          ${renderSectionCard('home-3', '03', 'Featured Video Section (Fast Auto-Play on Scroll)', 'Left auto-play video (MP4 upload, Google Drive, or YouTube) + Right text & bullet points', 'Play', `
            <div class="p-4 rounded-xl bg-blue-50/70 border border-blue-200 space-y-3">
              <div class="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div class="md:col-span-8">
                  <label class="${LABEL_CLS}">Video Source URL (Direct .MP4 / Google Drive / YouTube)</label>
                  <input id="home-video-url-inp" data-bind="settings.introVideoUrl" type="text" value="${esc(d.settings.introVideoUrl || '')}" placeholder="/uploads/video.mp4 or Google Drive link" class="${INPUT_CLS} font-mono text-xs bg-white" />
                </div>
                <div class="md:col-span-4">
                  <label class="w-full py-2.5 px-4 rounded-xl bg-hero text-white text-xs font-bold cursor-pointer flex items-center justify-center gap-2">
                    ${icon('Upload', 'w-4 h-4 text-gold-light')} Upload MP4 Video (Fastest!)
                    <input id="upload-mp4-input" type="file" accept="video/mp4,video/webm,video/quicktime" class="hidden" />
                  </label>
                </div>
              </div>
              <p class="text-[11px] text-slate-600">টিপস: সরাসরি <strong>.MP4 ভিডিও আপলোড</strong> করলে আপনার নিজের হোস্টিং থেকে ০.২ সেকেন্ডেই একদম ইনস্ট্যান্ট অটো-প্লে হবে। অথবা Google Drive / YouTube লিংকও দিতে পারেন।</p>
            </div>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div><label class="${LABEL_CLS}">Section Eyebrow Badge</label><input data-bind="videoSection.eyebrow" type="text" value="${esc(d.videoSection?.eyebrow || 'FEATURED LEGAL BRIEFING')}" class="${INPUT_CLS}" /></div>
              <div><label class="${LABEL_CLS}">Bottom Consultation Note</label><input data-bind="videoSection.note" type="text" value="${esc(d.videoSection?.note || '')}" class="${INPUT_CLS}" /></div>
              <div class="md:col-span-2"><label class="${LABEL_CLS}">Section Heading</label><input data-bind="videoSection.heading" type="text" value="${esc(d.videoSection?.heading || '')}" class="${INPUT_CLS}" /></div>
              <div class="md:col-span-2"><label class="${LABEL_CLS}">Section Description</label><textarea data-bind="videoSection.description" rows="3" class="${INPUT_CLS}">${esc(d.videoSection?.description || '')}</textarea></div>
              <div class="md:col-span-2"><label class="${LABEL_CLS}">Key Bullet Points (One per line)</label><textarea id="video-sec-points" rows="3" class="${INPUT_CLS} text-xs">${esc((d.videoSection?.points || []).join('\n'))}</textarea></div>
            </div>
          `)}

          ${renderSectionCard('home-4', '04', 'Specialized Legal Services Header & Background', 'Home services grid title, subtitle & background photo', 'Briefcase', `
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div class="lg:col-span-8 space-y-3">
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div><label class="${LABEL_CLS}">Eyebrow</label><input data-bind="servicesSection.eyebrow" type="text" value="${esc(d.servicesSection.eyebrow)}" class="${INPUT_CLS}" /></div>
                  <div><label class="${LABEL_CLS}">Heading</label><input data-bind="servicesSection.heading" type="text" value="${esc(d.servicesSection.heading)}" class="${INPUT_CLS}" /></div>
                </div>
                <div><label class="${LABEL_CLS}">Subtitle</label><textarea data-bind="servicesSection.pageSubtitle" rows="2" class="${INPUT_CLS}">${esc(d.servicesSection.pageSubtitle)}</textarea></div>
                <button type="button" data-select-page="services" class="px-4 py-2 rounded-xl bg-blue-50 border border-blue-200 text-brand text-xs font-bold inline-flex items-center gap-1.5">
                  ${icon('Edit3', 'w-3.5 h-3.5')} Edit All ${(d.services || []).length} Individual Services &rarr;
                </button>
              </div>
              <div class="lg:col-span-4">
                ${renderInlineImageUploader('Section Background Image', 'servicesSection.backgroundImage', d.servicesSection.backgroundImage || '/images/courthouse-scales.jpg', 'home-srv-bg')}
              </div>
            </div>
          `)}

          ${renderSectionCard('home-5', '05', 'Why Choose Us Section', 'Heading, description, background photo & 4 feature cards', 'Award', `
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div class="lg:col-span-8 space-y-3">
                <div><label class="${LABEL_CLS}">Section Heading</label><input data-bind="whyChoose.heading" type="text" value="${esc(d.whyChoose.heading)}" class="${INPUT_CLS}" /></div>
                <div><label class="${LABEL_CLS}">Description</label><textarea data-bind="whyChoose.description" rows="2" class="${INPUT_CLS}">${esc(d.whyChoose.description)}</textarea></div>
              </div>
              <div class="lg:col-span-4">
                ${renderInlineImageUploader('Section Background Image', 'whyChoose.backgroundImage', d.whyChoose.backgroundImage || '/images/courthouse-bg.jpg', 'home-why-bg')}
              </div>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
              ${(d.whyChoose.items || []).map((item, idx) => `
                <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <select data-bind="whyChoose.items.${idx}.icon" data-rerender="1" class="${INPUT_CLS} py-1.5 text-xs">
                    ${AVAILABLE_ICONS.map(ic => `<option value="${ic}" ${item.icon === ic ? 'selected' : ''}>Icon: ${ic}</option>`).join('')}
                  </select>
                  <input data-bind="whyChoose.items.${idx}.title" type="text" value="${esc(item.title)}" class="${INPUT_CLS} py-1.5 text-xs font-bold" />
                  <input data-bind="whyChoose.items.${idx}.subtitle" type="text" value="${esc(item.subtitle)}" class="${INPUT_CLS} py-1.5 text-xs" />
                </div>
              `).join('')}
            </div>
          `)}

          ${renderSectionCard('home-6', '06', 'Notable Legal Outcomes Section', 'Home case studies showcase background & quick link to edit cases', 'Scale', `
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
              <div class="lg:col-span-8 space-y-3">
                <p class="text-sm text-slate-700">The Home page automatically displays the top 4 Case Studies from your Cases Page.</p>
                <button type="button" data-select-page="cases" class="btn-brand px-4 py-2.5 rounded-xl text-xs inline-flex items-center gap-1.5">
                  ${icon('Edit3', 'w-3.5 h-3.5 text-gold-light')} Manage All ${(d.cases || []).length} Case Studies &rarr;
                </button>
              </div>
              <div class="lg:col-span-4">
                ${renderInlineImageUploader('Cases Section Background', 'casesPage.backgroundImage', d.casesPage.backgroundImage || '/images/law-desk-gavel.jpg', 'home-cases-bg')}
              </div>
            </div>
          `)}

          ${renderSectionCard('home-7', '07', 'Client Testimonials Section', 'Testimonials header, background & client reviews list', 'Star', `
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div class="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div><label class="${LABEL_CLS}">Eyebrow Badge</label><input data-bind="testimonialsSection.eyebrow" type="text" value="${esc(d.testimonialsSection?.eyebrow || '100% Recommended by Clients')}" class="${INPUT_CLS}" /></div>
                <div><label class="${LABEL_CLS}">Section Heading</label><input data-bind="testimonialsSection.heading" type="text" value="${esc(d.testimonialsSection?.heading || 'What Our Clients Say')}" class="${INPUT_CLS}" /></div>
              </div>
              <div class="lg:col-span-4">
                ${renderInlineImageUploader('Reviews Background Image', 'testimonialsSection.backgroundImage', d.testimonialsSection?.backgroundImage || '/images/tax-advisory-desk.jpg', 'home-rev-bg')}
              </div>
            </div>
            <div class="flex items-center justify-between pt-2">
              <p class="text-xs font-extrabold uppercase tracking-wider text-slate-600">Client Reviews (${(d.testimonials || []).length})</p>
              <button type="button" id="add-rev-btn" class="btn-gold px-3.5 py-2 rounded-xl text-xs inline-flex items-center gap-1">${icon('Plus', 'w-3.5 h-3.5')} Add Review</button>
            </div>
            <div class="space-y-3">
              ${(d.testimonials || []).map((rev, idx) => `
                <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input data-bind="testimonials.${idx}.name" type="text" value="${esc(rev.name)}" class="${INPUT_CLS} py-2 text-xs font-bold" />
                    <input data-bind="testimonials.${idx}.role" type="text" value="${esc(rev.role)}" class="${INPUT_CLS} py-2 text-xs" />
                    <button type="button" data-del-rev="${esc(rev.id)}" class="px-3 py-2 rounded-xl bg-red-50 text-red-600 text-xs font-bold">Remove</button>
                  </div>
                  <textarea data-bind="testimonials.${idx}.quote" rows="2" class="${INPUT_CLS} text-xs">${esc(rev.quote)}</textarea>
                </div>
              `).join('')}
            </div>
          `)}

          ${renderSectionCard('home-8', '08', 'Final CTA Banner Section', 'Bottom conversion banner heading, subtext, CTA button & photo', 'MessageCircle', `
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div class="lg:col-span-8 space-y-3">
                <div><label class="${LABEL_CLS}">CTA Heading</label><input data-bind="ctaBanner.heading" type="text" value="${esc(d.ctaBanner.heading)}" class="${INPUT_CLS}" /></div>
                <div><label class="${LABEL_CLS}">CTA Subheading</label><textarea data-bind="ctaBanner.subheading" rows="2" class="${INPUT_CLS}">${esc(d.ctaBanner.subheading)}</textarea></div>
                <div><label class="${LABEL_CLS}">CTA Button Label</label><input data-bind="ctaBanner.buttonText" type="text" value="${esc(d.ctaBanner.buttonText)}" class="${INPUT_CLS}" /></div>
              </div>
              <div class="lg:col-span-4">
                ${renderInlineImageUploader('CTA Banner Background', 'ctaBanner.backgroundImage', d.ctaBanner.backgroundImage || '/images/courthouse-scales.jpg', 'home-cta-bg')}
              </div>
            </div>
          `)}
        `;
      }

      // --- PAGE 2: ABOUT PAGE (3 SECTIONS) ---
      if (curPage.key === 'about') {
        sectionsHtml = `
          ${renderSectionCard('about-1', '01', 'Advocate Hero Profile, Bio & Photos', 'Eyebrow, advocate name, designation, biography paragraphs, portrait & top banner', 'UserCircle', `
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div class="lg:col-span-8 space-y-3">
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div><label class="${LABEL_CLS}">Eyebrow</label><input data-bind="aboutPage.eyebrow" type="text" value="${esc(d.aboutPage.eyebrow)}" class="${INPUT_CLS}" /></div>
                  <div><label class="${LABEL_CLS}">Advocate Heading</label><input data-bind="aboutPage.heading" type="text" value="${esc(d.aboutPage.heading)}" class="${INPUT_CLS}" /></div>
                </div>
                <div><label class="${LABEL_CLS}">Role &amp; Qualifications Line</label><input data-bind="aboutPage.role" type="text" value="${esc(d.aboutPage.role)}" class="${INPUT_CLS}" /></div>
                <div>
                  <label class="${LABEL_CLS}">Biography Paragraphs (প্রতিটি প্যারাগ্রাফের মাঝে ফাঁকা লাইন দিন)</label>
                  <textarea id="about-bio-text" rows="7" class="${INPUT_CLS}">${esc((d.aboutPage.bioParagraphs || []).join('\n\n'))}</textarea>
                </div>
              </div>
              <div class="lg:col-span-4 space-y-4">
                ${renderInlineImageUploader('Advocate Portrait Photo', 'aboutPage.portraitImage', d.aboutPage.portraitImage || '/images/advocate-portrait.jpg', 'about-portrait', 'h-44')}
                ${renderInlineImageUploader('About Page Banner Background', 'aboutPage.bannerImage', d.aboutPage.bannerImage || '/images/courthouse-scales.jpg', 'about-banner', 'h-28')}
              </div>
            </div>
          `)}

          ${renderSectionCard('about-2', '02', 'Chamber Achievement Stats Strip', '4 key stat boxes displayed below the Advocate profile', 'Award', `
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              ${(d.aboutPage.stats || []).map((st, idx) => `
                <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <label class="text-[11px] font-bold text-slate-500">Stat #${idx + 1}</label>
                  <input data-bind="aboutPage.stats.${idx}.value" type="text" value="${esc(st.value)}" class="${INPUT_CLS} py-1.5 font-bold text-brand" />
                  <input data-bind="aboutPage.stats.${idx}.label" type="text" value="${esc(st.label)}" class="${INPUT_CLS} py-1.5 text-xs" />
                </div>
              `).join('')}
            </div>
          `)}

          <div class="p-4 rounded-2xl bg-[#FBF9F4] border border-[#D8C7A4] flex flex-wrap items-center justify-between gap-3">
            <div>
              <p class="text-xs font-extrabold text-brand uppercase tracking-wider">Chamber Partner Profile</p>
              <p class="text-xs text-slate-700 mt-0.5">About পেজের নিচের <strong>${esc((d.partner && d.partner.name) || 'Advocate Ash-Hadul Islam Chowdhury')}</strong>-এর সব তথ্য, ছবি ও বাংলা অনুবাদ পরিবর্তন করতে Partner Page এডিটরে যান।</p>
            </div>
            <button type="button" data-select-page="partner" class="btn-brand px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5">
              ${icon('Users', 'w-3.5 h-3.5 text-gold-light')} Edit Partner Profile &rarr;
            </button>
          </div>

          ${renderSectionCard('about-3', '03', 'Legal Credentials & Bar Admissions', 'Add, edit or remove academic & professional credentials', 'Landmark', `
            <div class="flex justify-end">
              <button type="button" id="add-cred-btn" class="btn-gold px-4 py-2 rounded-xl text-xs inline-flex items-center gap-1.5">${icon('Plus', 'w-4 h-4')} Add Credential</button>
            </div>
            <div class="space-y-3">
              ${(d.aboutPage.credentials || []).map((cr, idx) => `
                <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <div class="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    <input data-bind="aboutPage.credentials.${idx}.title" type="text" value="${esc(cr.title)}" placeholder="Credential Title" class="${INPUT_CLS} sm:col-span-5 font-bold text-xs" />
                    <input data-bind="aboutPage.credentials.${idx}.org" type="text" value="${esc(cr.org)}" placeholder="Institution / Bar" class="${INPUT_CLS} sm:col-span-5 text-xs" />
                    <button type="button" data-del-cred="${esc(cr.id)}" class="sm:col-span-2 px-3 py-2 rounded-xl bg-red-50 text-red-600 text-xs font-bold">Remove</button>
                  </div>
                  <textarea data-bind="aboutPage.credentials.${idx}.desc" rows="2" placeholder="Description" class="${INPUT_CLS} text-xs">${esc(cr.desc)}</textarea>
                </div>
              `).join('')}
            </div>
          `)}
        `;
      }

      // --- PAGE 3: SERVICES PAGE (3 SECTIONS) ---
      if (curPage.key === 'services') {
        sectionsHtml = `
          ${renderSectionCard('srv-1', '01', 'Services Page Top Banner', 'Header eyebrow, heading, subtitle & banner image', 'Image', `
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div class="lg:col-span-8 space-y-3">
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div><label class="${LABEL_CLS}">Eyebrow</label><input data-bind="servicesSection.eyebrow" type="text" value="${esc(d.servicesSection.eyebrow)}" class="${INPUT_CLS}" /></div>
                  <div><label class="${LABEL_CLS}">Heading</label><input data-bind="servicesSection.heading" type="text" value="${esc(d.servicesSection.heading)}" class="${INPUT_CLS}" /></div>
                </div>
                <div><label class="${LABEL_CLS}">Page Subtitle</label><textarea data-bind="servicesSection.pageSubtitle" rows="2" class="${INPUT_CLS}">${esc(d.servicesSection.pageSubtitle)}</textarea></div>
              </div>
              <div class="lg:col-span-4">
                ${renderInlineImageUploader('Services Banner Image', 'servicesSection.bannerImage', d.servicesSection.bannerImage || '/images/law-desk-gavel.jpg', 'srv-top-banner')}
              </div>
            </div>
          `)}

          ${renderSectionCard('srv-2', '02', 'All Legal Practice Areas / Services (' + (d.services || []).length + ')', 'Edit title, icon, color, photo, description & deliverables for every service', 'Briefcase', `
            <div class="flex justify-end">
              <button type="button" id="add-srv-btn" class="btn-gold px-4 py-2 rounded-xl text-xs inline-flex items-center gap-1.5">${icon('Plus', 'w-4 h-4')} Add New Service</button>
            </div>
            <div class="space-y-4">
              ${(d.services || []).map((srv, idx) => `
                <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <div class="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                    <div class="md:col-span-1 flex justify-center">
                      <span class="w-10 h-10 rounded-xl bg-brand text-gold-light flex items-center justify-center">${icon(srv.icon, 'w-5 h-5')}</span>
                    </div>
                    <div class="md:col-span-5">
                      <input data-srv-title="${idx}" type="text" value="${esc(srv.title)}" class="${INPUT_CLS} font-bold bg-white" />
                    </div>
                    <div class="md:col-span-3">
                      <select data-bind="services.${idx}.icon" data-rerender="1" class="${INPUT_CLS} bg-white text-xs">
                        ${AVAILABLE_ICONS.map(ic => `<option value="${ic}" ${srv.icon === ic ? 'selected' : ''}>Icon: ${ic}</option>`).join('')}
                      </select>
                    </div>
                    <div class="md:col-span-1">
                      <select data-bind="services.${idx}.color" class="${INPUT_CLS} bg-white text-xs px-2">
                        ${['blue','emerald','amber','teal','rose','indigo'].map(c => `<option value="${c}" ${srv.color === c ? 'selected' : ''}>${c}</option>`).join('')}
                      </select>
                    </div>
                    <div class="md:col-span-2">
                      <button type="button" data-del-srv="${esc(srv.id)}" class="w-full py-2.5 rounded-xl bg-red-50 text-red-600 text-xs font-bold inline-flex items-center justify-center gap-1">${icon('Trash2', 'w-3.5 h-3.5')} Remove</button>
                    </div>
                  </div>
                  <div class="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                    <div class="md:col-span-6">
                      <input data-bind="services.${idx}.shortDesc" type="text" value="${esc(srv.shortDesc)}" placeholder="Short card & Mega Menu summary" class="${INPUT_CLS} text-xs bg-white" />
                    </div>
                    <div class="md:col-span-6 flex items-center gap-2">
                      <img id="srv-prev-${idx}" src="${esc(srv.image || '/images/law-desk-gavel.jpg')}" class="w-12 h-10 rounded-lg object-cover border border-slate-200 shrink-0" />
                      <input id="srv-img-${idx}" data-bind="services.${idx}.image" type="text" value="${esc(srv.image || '/images/law-desk-gavel.jpg')}" class="${INPUT_CLS} text-xs bg-white" />
                      <label class="px-3 py-2 rounded-xl bg-hero text-white text-xs font-bold cursor-pointer shrink-0 inline-flex items-center gap-1">${icon('Upload', 'w-3.5 h-3.5 text-gold-light')} Upload<input data-upload-target="services.${idx}.image" data-upload-input="srv-img-${idx}" data-upload-preview="srv-prev-${idx}" type="file" accept="image/*" class="hidden" /></label>
                    </div>
                  </div>
                  <textarea data-bind="services.${idx}.fullDesc" rows="2" placeholder="Full detailed service description" class="${INPUT_CLS} text-xs bg-white">${esc(srv.fullDesc)}</textarea>
                  <div>
                    <label class="${LABEL_CLS}">Key Deliverables (One per line)</label>
                    <textarea data-srv-features="${idx}" rows="3" class="${INPUT_CLS} text-xs bg-white">${esc((srv.features || []).join('\n'))}</textarea>
                  </div>
                </div>
              `).join('')}
            </div>
          `)}

          ${renderSectionCard('srv-3', '03', 'Frequently Asked Legal Questions (' + (d.faqs || []).length + ')', 'Edit, add or remove FAQ accordion items', 'HelpCircle', `
            <div class="flex justify-end">
              <button type="button" id="add-faq-btn" class="btn-gold px-4 py-2 rounded-xl text-xs inline-flex items-center gap-1">${icon('Plus', 'w-4 h-4')} Add FAQ</button>
            </div>
            <div class="space-y-3">
              ${(d.faqs || []).map((faq, idx) => `
                <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <div class="flex gap-2">
                    <input data-bind="faqs.${idx}.question" type="text" value="${esc(faq.question)}" class="${INPUT_CLS} font-bold bg-white" />
                    <button type="button" data-del-faq="${esc(faq.id)}" class="px-3.5 py-2 rounded-xl bg-red-50 text-red-600 text-xs font-bold">${icon('Trash2', 'w-4 h-4')}</button>
                  </div>
                  <textarea data-bind="faqs.${idx}.answer" rows="2" class="${INPUT_CLS} text-xs bg-white">${esc(faq.answer)}</textarea>
                </div>
              `).join('')}
            </div>
          `)}
        `;
      }

      // --- PAGE 4: CASES PAGE (2 SECTIONS) ---
      if (curPage.key === 'cases') {
        sectionsHtml = `
          ${renderSectionCard('cases-1', '01', 'Cases Page Top Banner & Background', 'Page eyebrow, heading, subtitle & banner photo', 'Image', `
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div class="lg:col-span-8 space-y-3">
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div><label class="${LABEL_CLS}">Eyebrow</label><input data-bind="casesPage.eyebrow" type="text" value="${esc(d.casesPage.eyebrow)}" class="${INPUT_CLS}" /></div>
                  <div><label class="${LABEL_CLS}">Heading</label><input data-bind="casesPage.heading" type="text" value="${esc(d.casesPage.heading)}" class="${INPUT_CLS}" /></div>
                </div>
                <div><label class="${LABEL_CLS}">Subtitle</label><textarea data-bind="casesPage.subtitle" rows="2" class="${INPUT_CLS}">${esc(d.casesPage.subtitle)}</textarea></div>
              </div>
              <div class="lg:col-span-4">
                ${renderInlineImageUploader('Cases Page Banner Image', 'casesPage.bannerImage', d.casesPage.bannerImage || '/images/law-desk-gavel.jpg', 'cases-top-banner')}
              </div>
            </div>
          `)}

          ${renderSectionCard('cases-2', '02', 'All Case Studies & Legal Outcomes (' + (d.cases || []).length + ')', 'Add, edit or delete case studies, strategies, outcomes & photos', 'Scale', `
            <div class="flex justify-end">
              <button type="button" id="add-case-btn" class="btn-gold px-4 py-2 rounded-xl text-xs inline-flex items-center gap-1.5">${icon('Plus', 'w-4 h-4')} Add Case Study</button>
            </div>
            <div class="space-y-4">
              ${(d.cases || []).map((c, idx) => `
                <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <div class="grid grid-cols-1 md:grid-cols-4 gap-3">
                    <input data-bind="cases.${idx}.title" type="text" value="${esc(c.title)}" class="${INPUT_CLS} md:col-span-2 font-bold bg-white" />
                    <select data-bind="cases.${idx}.categoryId" class="${INPUT_CLS} bg-white">
                      ${(d.categories || []).map(cat => `<option value="${esc(cat.id)}" ${c.categoryId === cat.id ? 'selected' : ''}>${esc(cat.name)}</option>`).join('')}
                    </select>
                    <button type="button" data-del-case="${esc(c.id)}" class="px-3 py-2 rounded-xl bg-red-50 text-red-600 text-xs font-bold inline-flex items-center justify-center gap-1">${icon('Trash2', 'w-3.5 h-3.5')} Delete</button>
                  </div>
                  <div class="grid grid-cols-1 sm:grid-cols-4 gap-3 items-center">
                    <input data-bind="cases.${idx}.outcome" type="text" value="${esc(c.outcome)}" placeholder="Outcome Badge" class="${INPUT_CLS} text-xs bg-white" />
                    <input data-bind="cases.${idx}.year" type="text" value="${esc(c.year)}" placeholder="Year" class="${INPUT_CLS} text-xs bg-white" />
                    <input data-bind="cases.${idx}.clientType" type="text" value="${esc(c.clientType)}" placeholder="Client Type" class="${INPUT_CLS} text-xs bg-white" />
                    <div class="flex items-center gap-1.5">
                      <img id="case-prev-${idx}" src="${esc(c.image || '/images/law-desk-gavel.jpg')}" class="w-10 h-9 rounded-lg object-cover border border-slate-200 shrink-0" />
                      <input id="case-img-${idx}" data-bind="cases.${idx}.image" type="text" value="${esc(c.image || '/images/law-desk-gavel.jpg')}" class="${INPUT_CLS} text-xs py-2 bg-white" />
                      <label class="px-2.5 py-2 rounded-xl bg-hero text-white text-xs font-bold cursor-pointer shrink-0">${icon('Upload', 'w-3.5 h-3.5 text-gold-light')}<input data-upload-target="cases.${idx}.image" data-upload-input="case-img-${idx}" data-upload-preview="case-prev-${idx}" type="file" accept="image/*" class="hidden" /></label>
                    </div>
                  </div>
                  <textarea data-bind="cases.${idx}.summary" rows="2" placeholder="Case Summary" class="${INPUT_CLS} text-xs bg-white">${esc(c.summary)}</textarea>
                  <textarea data-bind="cases.${idx}.strategy" rows="2" placeholder="Legal Strategy" class="${INPUT_CLS} text-xs bg-white">${esc(c.strategy || '')}</textarea>
                  <textarea data-bind="cases.${idx}.result" rows="2" placeholder="Final Outcome" class="${INPUT_CLS} text-xs bg-white">${esc(c.result)}</textarea>
                </div>
              `).join('')}
            </div>
          `)}
        `;
      }

      // --- PAGE 5: BLOG PAGE (2 SECTIONS) ---
      if (curPage.key === 'blog') {
        sectionsHtml = `
          ${renderSectionCard('blog-1', '01', 'Blog Page Top Banner', 'Blog header eyebrow, heading, subtitle & banner photo', 'BookOpen', `
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div class="lg:col-span-8 space-y-3">
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div><label class="${LABEL_CLS}">Eyebrow</label><input data-bind="blogPage.eyebrow" type="text" value="${esc(d.blogPage.eyebrow)}" class="${INPUT_CLS}" /></div>
                  <div><label class="${LABEL_CLS}">Heading</label><input data-bind="blogPage.heading" type="text" value="${esc(d.blogPage.heading)}" class="${INPUT_CLS}" /></div>
                </div>
                <div><label class="${LABEL_CLS}">Subtitle</label><textarea data-bind="blogPage.subtitle" rows="2" class="${INPUT_CLS}">${esc(d.blogPage.subtitle)}</textarea></div>
              </div>
              <div class="lg:col-span-4">
                ${renderInlineImageUploader('Blog Page Banner Image', 'blogPage.bannerImage', d.blogPage.bannerImage || '/images/tax-advisory-desk.jpg', 'blog-top-banner')}
              </div>
            </div>
          `)}

          ${renderSectionCard('blog-2', '02', 'All Published & Draft Blog Posts (' + (d.posts || []).length + ')', 'Click any post to open full Editorial Studio with formatting & live preview', 'FileText', `
            <div class="flex flex-wrap items-center justify-between gap-2">
              <button type="button" data-tab="posts" class="px-4 py-2 rounded-xl bg-slate-100 border border-slate-300 text-xs font-bold text-slate-800">Open Full Blog Studio &rarr;</button>
              <button type="button" data-quick-new-post class="btn-gold px-4 py-2 rounded-xl text-xs inline-flex items-center gap-1.5">${icon('Plus', 'w-4 h-4')} Write New Article</button>
            </div>
            <div class="space-y-2.5">
              ${(d.posts || []).map(p => `
                <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div class="flex items-center gap-3 min-w-0 flex-1">
                    <img src="${esc(p.image || '/images/tax-advisory-desk.jpg')}" class="w-14 h-11 rounded-lg object-cover border border-slate-200 shrink-0" />
                    <div class="min-w-0">
                      <p class="font-bold text-sm text-slate-900 truncate">${esc(p.title)}</p>
                      <p class="text-[11px] text-slate-500">${esc(p.date)} • ${p.published !== false ? 'Published' : 'Draft'}</p>
                    </div>
                  </div>
                  <div class="flex items-center gap-2 shrink-0">
                    <button type="button" data-edit-post="${esc(p.id)}" class="px-3 py-1.5 rounded-lg bg-hero text-white text-xs font-bold inline-flex items-center gap-1">${icon('Edit3', 'w-3.5 h-3.5')} Edit Post</button>
                    <button type="button" data-del-post="${esc(p.id)}" class="p-1.5 rounded-lg bg-red-50 text-red-600">${icon('Trash2', 'w-4 h-4')}</button>
                  </div>
                </div>
              `).join('')}
            </div>
          `)}
        `;
      }

      // --- PAGE 6: CONTACT PAGE (2 SECTIONS) ---
      if (curPage.key === 'contact') {
        sectionsHtml = `
          ${renderSectionCard('contact-1', '01', 'Contact Page Top Banner', 'Consultation fee eyebrow, heading, subtitle & banner photo', 'PhoneCall', `
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div class="lg:col-span-8 space-y-3">
                <div><label class="${LABEL_CLS}">Top Eyebrow</label><input data-bind="contactPage.eyebrow" type="text" value="${esc(d.contactPage.eyebrow)}" class="${INPUT_CLS}" /></div>
                <div><label class="${LABEL_CLS}">Heading</label><input data-bind="contactPage.heading" type="text" value="${esc(d.contactPage.heading)}" class="${INPUT_CLS}" /></div>
                <div><label class="${LABEL_CLS}">Subtitle</label><textarea data-bind="contactPage.subtitle" rows="2" class="${INPUT_CLS}">${esc(d.contactPage.subtitle)}</textarea></div>
              </div>
              <div class="lg:col-span-4">
                ${renderInlineImageUploader('Contact Banner Image', 'contactPage.bannerImage', d.contactPage.bannerImage || '/images/cyber-law-workspace.jpg', 'contact-top-banner')}
              </div>
            </div>
          `)}

          ${renderSectionCard('contact-2', '02', 'Chamber Contact Details, Fee & WhatsApp QR', 'Edit phone, WhatsApp, email, both chamber addresses, hours, consultation fee & QR image', 'MapPin', `
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div class="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div><label class="${LABEL_CLS}">WhatsApp / Phone Number</label><input data-bind="settings.whatsappNumber" type="text" value="${esc(d.settings.whatsappNumber)}" class="${INPUT_CLS}" /></div>
                <div><label class="${LABEL_CLS}">Formatted Phone Display</label><input data-bind="settings.phoneDisplay" type="text" value="${esc(d.settings.phoneDisplay)}" class="${INPUT_CLS}" /></div>
                <div><label class="${LABEL_CLS}">Email Address</label><input data-bind="settings.email" type="email" value="${esc(d.settings.email)}" class="${INPUT_CLS}" /></div>
                <div><label class="${LABEL_CLS}">Consultation Fee</label><input data-bind="settings.consultationFee" type="text" value="${esc(d.settings.consultationFee)}" class="${INPUT_CLS} font-bold" /></div>
                <div class="sm:col-span-2"><label class="${LABEL_CLS}">Consultation Fee Note</label><input data-bind="settings.consultationFeeNote" type="text" value="${esc(d.settings.consultationFeeNote)}" class="${INPUT_CLS}" /></div>
                <div class="sm:col-span-2"><label class="${LABEL_CLS}">Availability / Office Hours</label><input data-bind="settings.officeHours" type="text" value="${esc(d.settings.officeHours)}" class="${INPUT_CLS}" /></div>
                <div class="sm:col-span-2"><label class="${LABEL_CLS}">Judge Court Chamber Address</label><input data-bind="settings.officeAddress" type="text" value="${esc(d.settings.officeAddress)}" class="${INPUT_CLS}" /></div>
                <div class="sm:col-span-2"><label class="${LABEL_CLS}">Farmgate / Second Chamber Address</label><input data-bind="settings.secondChamber" type="text" value="${esc(d.settings.secondChamber || '')}" class="${INPUT_CLS}" /></div>
              </div>
              <div class="lg:col-span-4">
                ${renderInlineImageUploader('WhatsApp QR Code Image', 'contactPage.qrImage', d.contactPage.qrImage || '/images/whatsapp-qr.png', 'contact-qr', 'h-48 object-contain bg-white p-2')}
              </div>
            </div>
          `)}
        `;
      }

      // --- PAGE 7: CHAMBER PARTNER PAGE (5 FULL-CONTROL SECTIONS) ---
      if (curPage.key === 'partner') {
        if (!d.partner) d.partner = JSON.parse(JSON.stringify(window.DEFAULT_SITE_DATA.partner || {}));
        if (!d.partner.bn) d.partner.bn = JSON.parse(JSON.stringify((window.DEFAULT_SITE_DATA.partner && window.DEFAULT_SITE_DATA.partner.bn) || {}));
        const pr = d.partner;
        const pbn = pr.bn;
        const pSkillsText = Array.isArray(pr.skills) ? pr.skills.join('\n') : '';
        const pLangsText = Array.isArray(pr.languages) ? pr.languages.join(', ') : '';
        const pItText = Array.isArray(pr.itSkills) ? pr.itSkills.join(', ') : '';
        const pIntText = Array.isArray(pr.interests) ? pr.interests.join(', ') : '';
        const pBnSkillsText = Array.isArray(pbn.skills) ? pbn.skills.join('\n') : '';
        const pBnLangsText = Array.isArray(pbn.languages) ? pbn.languages.join(', ') : '';
        const pBnItText = Array.isArray(pbn.itSkills) ? pbn.itSkills.join(', ') : '';
        const pBnIntText = Array.isArray(pbn.interests) ? pbn.interests.join(', ') : '';

        sectionsHtml = `
          ${renderSectionCard('partner-1', '01', 'Partner Visibility, Advocate Name, Contact & Photos', 'Edit everything shown on Landing Page, About Page (/about#partner-profile), and /partner', 'Users', `
            <div class="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p class="text-xs font-extrabold text-emerald-950">Show Chamber Partner Section Site-Wide</p>
                <p class="text-[11px] text-emerald-800">অফ করলে হোম, অ্যাবাউট ও /partner পেজ থেকে এই অ্যাডভোকেট/পার্টনার সেকশন লুকানো থাকবে।</p>
              </div>
              <label class="inline-flex items-center gap-2 text-xs font-bold text-emerald-900 cursor-pointer">
                <input data-bind-check="partner.enabled" type="checkbox" class="w-4 h-4 accent-emerald-700" ${pr.enabled !== false ? 'checked' : ''} />
                Enabled
              </label>
            </div>
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div class="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div><label class="${LABEL_CLS}">Partner Full Name (with Advocate prefix)</label><input data-bind="partner.name" type="text" value="${esc(pr.name || '')}" placeholder="Advocate Ash-Hadul Islam Chowdhury" class="${INPUT_CLS} font-bold" /></div>
                <div><label class="${LABEL_CLS}">Role Badge (e.g. Partner)</label><input data-bind="partner.roleLabel" type="text" value="${esc(pr.roleLabel || 'Partner')}" class="${INPUT_CLS}" /></div>
                <div class="sm:col-span-2"><label class="${LABEL_CLS}">Eyebrow Tag</label><input data-bind="partner.eyebrow" type="text" value="${esc(pr.eyebrow || '')}" class="${INPUT_CLS}" /></div>
                <div><label class="${LABEL_CLS}">Designation</label><input data-bind="partner.designation" type="text" value="${esc(pr.designation || '')}" class="${INPUT_CLS}" /></div>
                <div><label class="${LABEL_CLS}">Court Affiliation</label><input data-bind="partner.court" type="text" value="${esc(pr.court || '')}" class="${INPUT_CLS}" /></div>
                <div><label class="${LABEL_CLS}">Phone Number (for tel: link)</label><input data-bind="partner.phone" type="text" value="${esc(pr.phone || '')}" class="${INPUT_CLS}" /></div>
                <div><label class="${LABEL_CLS}">Formatted Phone Display</label><input data-bind="partner.phoneDisplay" type="text" value="${esc(pr.phoneDisplay || '')}" class="${INPUT_CLS}" /></div>
                <div><label class="${LABEL_CLS}">Email Address</label><input data-bind="partner.email" type="email" value="${esc(pr.email || '')}" class="${INPUT_CLS}" /></div>
                <div><label class="${LABEL_CLS}">LinkedIn Profile URL</label><input data-bind="partner.linkedin" type="text" value="${esc(pr.linkedin || '')}" class="${INPUT_CLS}" /></div>
                <div class="sm:col-span-2"><label class="${LABEL_CLS}">Full Partner Chamber Address</label><input data-bind="partner.chamberAddress" type="text" value="${esc(pr.chamberAddress || '')}" class="${INPUT_CLS}" /></div>
                <div><label class="${LABEL_CLS}">Short Chamber Label (Home Strip)</label><input data-bind="partner.shortChamber" type="text" value="${esc(pr.shortChamber || '')}" placeholder="Suite no. 2, Floor- 2, Nakshi Homes, Segunbagicha, Dhaka" class="${INPUT_CLS}" /></div>
                <div><label class="${LABEL_CLS}">Short Education Label (Home Strip)</label><input data-bind="partner.shortEducation" type="text" value="${esc(pr.shortEducation || '')}" placeholder="LLM (3.43) & LLB (3.28), IU" class="${INPUT_CLS}" /></div>
                <div class="sm:col-span-2"><label class="${LABEL_CLS}">Current Position / Highlight Line (/partner Hero)</label><input data-bind="partner.currentRole" type="text" value="${esc(pr.currentRole || '')}" class="${INPUT_CLS}" /></div>
                <div class="sm:col-span-2"><label class="${LABEL_CLS}">Consultation Fee Note (Optional — leave blank to hide)</label><input data-bind="partner.consultationFeeNote" type="text" value="${esc(pr.consultationFeeNote || '')}" placeholder="e.g. Consultation Fee: BDT 1,000 (Chamber & Call)" class="${INPUT_CLS}" /></div>
              </div>
              <div class="lg:col-span-4 space-y-4">
                ${renderInlineImageUploader('Partner Portrait Photo', 'partner.photo', pr.photo || '/images/partner-ash-hadul.png', 'partner-photo-inp', 'h-52 object-contain bg-white p-1')}
                ${renderInlineImageUploader('/partner Page Banner Background', 'partner.bannerImage', pr.bannerImage || '/images/courthouse-scales.jpg', 'partner-banner-inp', 'h-28')}
              </div>
            </div>
          `)}

          ${renderSectionCard('partner-2', '02', 'Headings, Bio Summary & Practice Pillar Cards', 'Main text shown on Landing Page, About Page & /partner + add/remove pillar cards', 'FileText', `
            <div class="space-y-4">
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div><label class="${LABEL_CLS}">Landing Section Heading</label><input data-bind="partner.sectionHeading" type="text" value="${esc(pr.sectionHeading || '')}" class="${INPUT_CLS} font-bold" /></div>
                <div><label class="${LABEL_CLS}">Section Subtitle</label><input data-bind="partner.sectionSubtitle" type="text" value="${esc(pr.sectionSubtitle || '')}" class="${INPUT_CLS}" /></div>
              </div>
              <div><label class="${LABEL_CLS}">Professional Summary</label><textarea data-bind="partner.summary" rows="3" class="${INPUT_CLS}">${esc(pr.summary || '')}</textarea></div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div><label class="${LABEL_CLS}">Career Objective</label><textarea data-bind="partner.objective" rows="3" class="${INPUT_CLS}">${esc(pr.objective || '')}</textarea></div>
                <div><label class="${LABEL_CLS}">Special Qualification</label><textarea data-bind="partner.specialQualification" rows="3" class="${INPUT_CLS}">${esc(pr.specialQualification || '')}</textarea></div>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                <div><label class="${LABEL_CLS}">Experience Section Eyebrow</label><input data-bind="partner.experienceEyebrow" type="text" value="${esc(pr.experienceEyebrow || 'Partner')}" class="${INPUT_CLS} text-xs" /></div>
                <div><label class="${LABEL_CLS}">Skills Section Eyebrow</label><input data-bind="partner.skillsEyebrow" type="text" value="${esc(pr.skillsEyebrow || 'Practice Capabilities')}" class="${INPUT_CLS} text-xs" /></div>
                <div><label class="${LABEL_CLS}">Education Section Eyebrow</label><input data-bind="partner.educationEyebrow" type="text" value="${esc(pr.educationEyebrow || 'Academic Background')}" class="${INPUT_CLS} text-xs" /></div>
              </div>
              <div class="pt-3 border-t border-slate-200 space-y-2.5">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <p class="text-xs font-extrabold uppercase tracking-wider text-slate-600">Core Practice Pillar Cards (Home Showcase)</p>
                  <button type="button" id="add-partner-hl-btn" class="btn-gold px-3.5 py-1.5 rounded-xl text-xs inline-flex items-center gap-1">${icon('Plus', 'w-3.5 h-3.5')} Add Pillar Card</button>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  ${(pr.highlights || []).map((hl, idx) => `
                    <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                      <div class="flex items-center gap-2">
                        <select data-bind="partner.highlights.${idx}.icon" data-rerender="1" class="${INPUT_CLS} py-1.5 text-xs flex-1">
                          ${AVAILABLE_ICONS.map(ic => `<option value="${ic}" ${hl.icon === ic ? 'selected' : ''}>Icon: ${ic}</option>`).join('')}
                        </select>
                        <button type="button" data-del-partner-hl="${idx}" class="px-2.5 py-1.5 rounded-lg bg-red-50 text-red-600 text-xs font-bold shrink-0">Remove</button>
                      </div>
                      <input data-bind="partner.highlights.${idx}.title" type="text" value="${esc(hl.title)}" placeholder="Title" class="${INPUT_CLS} py-1.5 text-xs font-bold" />
                      <input data-bind="partner.highlights.${idx}.subtitle" type="text" value="${esc(hl.subtitle)}" placeholder="Subtitle" class="${INPUT_CLS} py-1.5 text-xs" />
                    </div>
                  `).join('')}
                </div>
              </div>
            </div>
          `)}

          ${renderSectionCard('partner-3', '03', 'Work Experience Timeline', 'Add, edit or remove partner career history items', 'Briefcase', `
            <div class="flex justify-end">
              <button type="button" id="add-partner-exp-btn" class="btn-gold px-4 py-2 rounded-xl text-xs inline-flex items-center gap-1.5">${icon('Plus', 'w-4 h-4')} Add Experience</button>
            </div>
            <div class="space-y-3">
              ${(pr.experience || []).map((ex, idx) => `
                <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <div class="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                    <input data-bind="partner.experience.${idx}.role" type="text" value="${esc(ex.role)}" placeholder="Role / Title" class="${INPUT_CLS} sm:col-span-3 font-bold text-xs" />
                    <input data-bind="partner.experience.${idx}.org" type="text" value="${esc(ex.org)}" placeholder="Organization / Chambers" class="${INPUT_CLS} sm:col-span-4 text-xs" />
                    <input data-bind="partner.experience.${idx}.period" type="text" value="${esc(ex.period)}" placeholder="Period" class="${INPUT_CLS} sm:col-span-3 text-xs" />
                    <button type="button" data-del-partner-exp="${esc(ex.id)}" class="sm:col-span-2 px-3 py-2 rounded-xl bg-red-50 text-red-600 text-xs font-bold">Remove</button>
                  </div>
                  <label class="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input data-bind-check="partner.experience.${idx}.current" type="checkbox" class="w-4 h-4 accent-emerald-700" ${ex.current ? 'checked' : ''} />
                    Current Active Position
                  </label>
                </div>
              `).join('')}
            </div>
          `)}

          ${renderSectionCard('partner-4', '04', 'Academic Qualifications, Skills & Languages', 'Manage degrees, skill bullets, languages, IT skills & interests', 'Award', `
            <div class="flex justify-end">
              <button type="button" id="add-partner-edu-btn" class="btn-gold px-4 py-2 rounded-xl text-xs inline-flex items-center gap-1.5">${icon('Plus', 'w-4 h-4')} Add Degree</button>
            </div>
            <div class="space-y-3">
              ${(pr.education || []).map((ed, idx) => `
                <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                  <input data-bind="partner.education.${idx}.degree" type="text" value="${esc(ed.degree)}" placeholder="Degree" class="${INPUT_CLS} sm:col-span-2 font-bold text-xs" />
                  <input data-bind="partner.education.${idx}.major" type="text" value="${esc(ed.major)}" placeholder="Major / Board" class="${INPUT_CLS} sm:col-span-3 text-xs" />
                  <input data-bind="partner.education.${idx}.result" type="text" value="${esc(ed.result)}" placeholder="CGPA/GPA" class="${INPUT_CLS} sm:col-span-2 text-xs" />
                  <input data-bind="partner.education.${idx}.year" type="text" value="${esc(ed.year)}" placeholder="Year" class="${INPUT_CLS} sm:col-span-1 text-xs" />
                  <input data-bind="partner.education.${idx}.institution" type="text" value="${esc(ed.institution)}" placeholder="Institution" class="${INPUT_CLS} sm:col-span-3 text-xs" />
                  <button type="button" data-del-partner-edu="${esc(ed.id)}" class="sm:col-span-1 px-2 py-2 rounded-xl bg-red-50 text-red-600 text-xs font-bold">✕</button>
                </div>
              `).join('')}
            </div>
            <div class="pt-4 border-t border-slate-200 space-y-3">
              <div>
                <label class="${LABEL_CLS}">Core Legal &amp; Tax Skills (1 per line)</label>
                <textarea id="partner-skills-textarea" rows="5" class="${INPUT_CLS} text-xs">${esc(pSkillsText)}</textarea>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div><label class="${LABEL_CLS}">Languages (comma-separated)</label><input id="partner-langs-input" type="text" value="${esc(pLangsText)}" class="${INPUT_CLS} text-xs" /></div>
                <div><label class="${LABEL_CLS}">IT Skills (comma-separated)</label><input id="partner-it-input" type="text" value="${esc(pItText)}" class="${INPUT_CLS} text-xs" /></div>
                <div><label class="${LABEL_CLS}">Interests (comma-separated)</label><input id="partner-int-input" type="text" value="${esc(pIntText)}" class="${INPUT_CLS} text-xs" /></div>
              </div>
            </div>
          `)}

          ${renderSectionCard('partner-5', '05', 'Bengali Version / বাংলা অনুবাদ (Optional Override)', 'Edit custom Bengali text for [বাংলা] mode — main field edits also sync automatically', 'Globe', `
            <p class="text-xs text-slate-600 bg-blue-50 border border-blue-200 rounded-xl p-3 leading-relaxed">
              উপরের ইংরেজি/মূল ফিল্ড পরিবর্তন করলে বাংলা মোডেও সেটি স্বয়ংক্রিয়ভাবে আপডেট হয়ে যাবে। আর আপনি যদি বাংলা মোডের জন্য আলাদা বাংলা লেখা সেট করতে চান, নিচের ফিল্ডগুলো পরিবর্তন করে <strong>Save Changes</strong> ক্লিক করুন।
            </p>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div><label class="${LABEL_CLS}">পূর্ণ নাম (বাংলা)</label><input data-bind="partner.bn.name" type="text" value="${esc(pbn.name || '')}" class="${INPUT_CLS} font-bold" /></div>
              <div><label class="${LABEL_CLS}">রোল ব্যাজ (বাংলা)</label><input data-bind="partner.bn.roleLabel" type="text" value="${esc(pbn.roleLabel || '')}" class="${INPUT_CLS}" /></div>
              <div><label class="${LABEL_CLS}">ল্যান্ডিং সেকশন হেডিং (বাংলা)</label><input data-bind="partner.bn.sectionHeading" type="text" value="${esc(pbn.sectionHeading || '')}" class="${INPUT_CLS} font-bold" /></div>
              <div><label class="${LABEL_CLS}">আইব্রো ট্যাগ (বাংলা)</label><input data-bind="partner.bn.eyebrow" type="text" value="${esc(pbn.eyebrow || '')}" class="${INPUT_CLS}" /></div>
              <div><label class="${LABEL_CLS}">পদবি (বাংলা)</label><input data-bind="partner.bn.designation" type="text" value="${esc(pbn.designation || '')}" class="${INPUT_CLS}" /></div>
              <div><label class="${LABEL_CLS}">আদালত (বাংলা)</label><input data-bind="partner.bn.court" type="text" value="${esc(pbn.court || '')}" class="${INPUT_CLS}" /></div>
              <div class="sm:col-span-2"><label class="${LABEL_CLS}">পূর্ণ চেম্বার ঠিকানা (বাংলা)</label><input data-bind="partner.bn.chamberAddress" type="text" value="${esc(pbn.chamberAddress || '')}" class="${INPUT_CLS}" /></div>
              <div><label class="${LABEL_CLS}">সংক্ষিপ্ত চেম্বার (Home Strip)</label><input data-bind="partner.bn.shortChamber" type="text" value="${esc(pbn.shortChamber || '')}" class="${INPUT_CLS}" /></div>
              <div><label class="${LABEL_CLS}">সংক্ষিপ্ত শিক্ষাগত যোগ্যতা (Home Strip)</label><input data-bind="partner.bn.shortEducation" type="text" value="${esc(pbn.shortEducation || '')}" class="${INPUT_CLS}" /></div>
              <div class="sm:col-span-2"><label class="${LABEL_CLS}">সাবটাইটেল (বাংলা)</label><input data-bind="partner.bn.sectionSubtitle" type="text" value="${esc(pbn.sectionSubtitle || '')}" class="${INPUT_CLS}" /></div>
              <div class="sm:col-span-2"><label class="${LABEL_CLS}">বর্তমান পদবি হাইলাইট (বাংলা)</label><input data-bind="partner.bn.currentRole" type="text" value="${esc(pbn.currentRole || '')}" class="${INPUT_CLS}" /></div>
              <div class="sm:col-span-2"><label class="${LABEL_CLS}">পরামর্শ ফি নোট (ঐচ্ছিক, বাংলা)</label><input data-bind="partner.bn.consultationFeeNote" type="text" value="${esc(pbn.consultationFeeNote || '')}" class="${INPUT_CLS}" /></div>
              <div class="sm:col-span-2"><label class="${LABEL_CLS}">পেশাগত পরিচিতি (Summary, বাংলা)</label><textarea data-bind="partner.bn.summary" rows="3" class="${INPUT_CLS}">${esc(pbn.summary || '')}</textarea></div>
              <div><label class="${LABEL_CLS}">ক্যারিয়ার উদ্দেশ্য (বাংলা)</label><textarea data-bind="partner.bn.objective" rows="2" class="${INPUT_CLS}">${esc(pbn.objective || '')}</textarea></div>
              <div><label class="${LABEL_CLS}">বিশেষ দক্ষতা ও যোগ্যতা (বাংলা)</label><textarea data-bind="partner.bn.specialQualification" rows="2" class="${INPUT_CLS}">${esc(pbn.specialQualification || '')}</textarea></div>
              <div class="sm:col-span-2">
                <label class="${LABEL_CLS}">মূল আইনি ও আয়কর দক্ষতা (প্রতি লাইনে ১টি, বাংলা)</label>
                <textarea id="partner-bn-skills-textarea" rows="4" class="${INPUT_CLS} text-xs">${esc(pBnSkillsText)}</textarea>
              </div>
              <div><label class="${LABEL_CLS}">ভাষা (কমা দিয়ে)</label><input id="partner-bn-langs-input" type="text" value="${esc(pBnLangsText)}" class="${INPUT_CLS} text-xs" /></div>
              <div><label class="${LABEL_CLS}">আইটি দক্ষতা (কমা দিয়ে)</label><input id="partner-bn-it-input" type="text" value="${esc(pBnItText)}" class="${INPUT_CLS} text-xs" /></div>
              <div><label class="${LABEL_CLS}">আগ্রহ (কমা দিয়ে)</label><input id="partner-bn-int-input" type="text" value="${esc(pBnIntText)}" class="${INPUT_CLS} text-xs" /></div>
            </div>
          `)}
        `;
      }

      return `
        <div class="space-y-5">
          <!-- Page Switcher Bar -->
          <div class="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p class="text-xs font-extrabold uppercase tracking-wider text-brand">Section-by-Section Page Editor</p>
                <p class="text-xs text-slate-500">যেকোনো পেজ সিলেক্ট করে তার প্রতিটি সেকশন আলাদা আলাদা করে এডিট করুন এবং শেষে Save Changes ক্লিক করুন।</p>
              </div>
              <div class="flex items-center gap-2">
                <a href="${esc(curPage.url)}" target="_blank" class="px-3 py-1.5 rounded-lg bg-blue-50 border border-blue-200 text-brand text-xs font-bold inline-flex items-center gap-1">
                  ${icon('ExternalLink', 'w-3.5 h-3.5')} Preview ${esc(curPage.label)}
                </a>
                <button type="button" id="expand-all-sec-btn" class="px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-300 text-slate-700 text-xs font-bold">Expand All</button>
                <button type="button" id="collapse-all-sec-btn" class="px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-300 text-slate-700 text-xs font-bold">Collapse All</button>
              </div>
            </div>
            <div class="flex flex-wrap gap-2">
              ${pageDefs.map(pg => {
                const active = pg.key === curPage.key;
                return `
                  <button type="button" data-select-page="${pg.key}"
                          class="px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 border ${active ? 'bg-hero text-white border-slate-900' : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'}">
                    <span class="${active ? 'text-gold-light' : 'text-brand'}">${icon(pg.icon, 'w-3.5 h-3.5')}</span>
                    <span>${esc(pg.label)}</span>
                    <span class="px-1.5 py-0.5 rounded-md text-[10px] ${active ? 'bg-white/15 text-gold-light' : 'bg-white border border-slate-200 text-slate-500'}">${pg.count} sec</span>
                  </button>`;
              }).join('')}
            </div>
          </div>

          <!-- Numbered Sections Stack -->
          <div class="space-y-4">
            ${sectionsHtml}
          </div>
        </div>
      `;
    }

    // 1C. SAFE ONE-CLICK ZIP SITE UPDATER (ADAPTS CODE UPDATES WITHOUT WIPING LIVE DATA!)
    if (state.activeTab === 'updater') {
      const info = state.updaterInfo || {};
      const backups = info.backups || [];
      const res = state.updaterResult;

      return `
        <div class="space-y-6">
          <div class="bg-hero rounded-2xl p-6 text-white space-y-2 border border-slate-800">
            <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[11px] font-bold uppercase tracking-wider">
              ${icon('ShieldCheck', 'w-3.5 h-3.5')} Full Live Site ZIP Export &amp; Safe Updater
            </div>
            <h3 class="font-legal text-2xl font-bold text-white">Export Full Live Website (.zip) &amp; Safe ZIP Updater</h3>
            <p class="text-xs sm:text-sm text-slate-300 max-w-3xl leading-relaxed">
              সাইটের ভেতর আপনি যা যা পরিবর্তন করেছেন (সব পেজ, পোস্ট, থিম কালার, GA4/Pixel, ও আপলোড করা ছবি/ভিডিও) সবকিছুসহ <strong>পুরো ওয়েবসাইটের A-to-Z জিপ ফাইল ডাউনলোড</strong> করুন—যাতে অন্য যেকোনো হোস্টিংয়ে Unzip করলেই হুবহু পুরো সাইট লাইভ হয়ে যায়।
            </p>
          </div>

          <!-- FULL LIVE WEBSITE A-TO-Z ZIP DOWNLOAD SYSTEM -->
          <div class="${CARD_CLS} space-y-4 border-2 border-emerald-300 bg-gradient-to-br from-emerald-50/70 via-white to-slate-50">
            <div class="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div class="space-y-1.5">
                <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300 text-[11px] font-extrabold">
                  ${icon('CheckCircle2', 'w-3.5 h-3.5')} A-to-Z Hosting-Ready Package
                </span>
                <h4 class="font-legal text-lg sm:text-xl font-bold text-slate-900">Download Complete Live Website (.zip)</h4>
                <p class="text-xs text-slate-600 max-w-2xl leading-relaxed">
                  এই বাটনে ক্লিক করলে আপনার এডিট করা <strong>সব পেজ টেক্সট, ব্লগ পোস্ট, সার্ভিস, থিম কালার, GA4 ট্যাগ, Meta Pixel, SEO সেটিংস, অ্যাডমিন লগইন এবং <code>/uploads/</code> ফোল্ডারের সব ছবি ও ভিডিও</strong> একসাথে একটি রেডি-টু-হোস্ট <code>.zip</code> ফাইলে ডাউনলোড হবে। অন্য হোস্টিংয়ের <code>public_html</code>-এ Extract করলেই সব A-to-Z চলে আসবে।
                </p>
              </div>
              <button type="button" data-export-full-zip class="btn-whatsapp px-6 py-3.5 rounded-xl bg-emerald-700 text-white border border-emerald-500 text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 shrink-0">
                ${icon('Download', 'w-4 h-4')} <span>Download Full Live Site (.zip)</span>
              </button>
            </div>
          </div>

          <div class="${CARD_CLS} space-y-5">
            <h4 class="font-legal text-lg font-bold text-slate-900 flex items-center gap-2">
              ${icon('Upload', 'w-5 h-5 text-gold')} Upload Website Update Package (.zip)
            </h4>

            ${state.updaterError ? `<div class="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold">${esc(state.updaterError)}</div>` : ''}

            <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
              <label class="p-3.5 rounded-xl border ${state.updaterOptions.preserveData ? 'bg-emerald-50 border-emerald-300' : 'bg-slate-50 border-slate-200'} cursor-pointer flex items-start gap-2.5">
                <input id="upd-opt-data" type="checkbox" class="mt-0.5 w-4 h-4 accent-emerald-700" ${state.updaterOptions.preserveData ? 'checked' : ''} />
                <div class="leading-snug">
                  <p class="text-xs font-extrabold text-slate-900">Preserve Live Content + Smart Merge</p>
                  <p class="text-[11px] text-slate-600 mt-0.5">আপনার এডিট করা পোস্ট, পেজ, সেটিংস ও ইনবক্স অক্ষত থাকবে এবং নতুন ফিচার কী অ্যাডাপ্ট হবে।</p>
                </div>
              </label>

              <label class="p-3.5 rounded-xl border ${state.updaterOptions.preserveUploads ? 'bg-emerald-50 border-emerald-300' : 'bg-slate-50 border-slate-200'} cursor-pointer flex items-start gap-2.5">
                <input id="upd-opt-uploads" type="checkbox" class="mt-0.5 w-4 h-4 accent-emerald-700" ${state.updaterOptions.preserveUploads ? 'checked' : ''} />
                <div class="leading-snug">
                  <p class="text-xs font-extrabold text-slate-900">Protect /uploads/ Folder</p>
                  <p class="text-[11px] text-slate-600 mt-0.5">অ্যাডমিন প্যানেল থেকে আপলোড করা সব ছবি ও ভিডিও ১০০% নিরাপদ থাকবে।</p>
                </div>
              </label>

              <label class="p-3.5 rounded-xl border ${state.updaterOptions.preserveImages ? 'bg-emerald-50 border-emerald-300' : 'bg-slate-50 border-slate-200'} cursor-pointer flex items-start gap-2.5">
                <input id="upd-opt-images" type="checkbox" class="mt-0.5 w-4 h-4 accent-emerald-700" ${state.updaterOptions.preserveImages ? 'checked' : ''} />
                <div class="leading-snug">
                  <p class="text-xs font-extrabold text-slate-900">Keep Existing /images/ Files</p>
                  <p class="text-[11px] text-slate-600 mt-0.5">আগের ছবিগুলো ওভাররাইট না করে শুধু নতুন ছবি থাকলে যোগ করবে।</p>
                </div>
              </label>
            </div>

            <form id="zip-updater-form" class="p-6 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 text-center space-y-4">
              <div class="w-12 h-12 rounded-2xl bg-hero text-gold-light flex items-center justify-center mx-auto">
                ${icon('Upload', 'w-6 h-6')}
              </div>
              <div>
                <p class="text-sm font-bold text-slate-900">Select Website Update ZIP Package (.zip)</p>
                <p class="text-xs text-slate-500 mt-0.5">
                  Server Upload Limit: <strong>${esc(info.uploadMaxFilesize || 'Check cPanel')}</strong>
                  ${info.zipEnabled === false ? ' • <span class="text-red-600 font-bold">PHP ZipArchive Disabled!</span>' : ' • <span class="text-emerald-700 font-bold">ZipArchive Ready ✓</span>'}
                </p>
              </div>
              <div class="flex flex-col sm:flex-row items-center justify-center gap-3">
                <input id="zip-file-input" type="file" accept=".zip,application/zip" required class="text-xs text-slate-700 bg-white border border-slate-300 rounded-xl px-3 py-2 max-w-xs w-full" />
                <button type="submit" id="zip-upload-submit" ${state.updaterBusy ? 'disabled' : ''} class="btn-gold px-6 py-2.5 rounded-xl text-xs sm:text-sm inline-flex items-center gap-2 shrink-0">
                  ${icon('Sparkles', 'w-4 h-4')} <span>${state.updaterBusy ? 'Applying Update...' : 'Upload & Adapt Update'}</span>
                </button>
              </div>
            </form>

            ${res ? `
              <div class="p-5 rounded-2xl bg-emerald-50 border border-emerald-300 space-y-3">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex items-center gap-2 text-emerald-900 font-extrabold text-sm">
                    ${icon('CheckCircle2', 'w-5 h-5 text-emerald-700')}
                    <span>${esc(res.message || 'Update Applied Successfully!')}</span>
                  </div>
                  <button type="button" id="reload-after-update" class="btn-brand px-4 py-2 rounded-xl text-xs">Reload Admin Panel</button>
                </div>
                <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                  <div class="p-3 rounded-xl bg-white border border-emerald-200"><p class="font-legal text-xl font-bold text-brand">${res.updatedCount || 0}</p><p class="text-[11px] font-bold text-slate-500">Code Files Updated</p></div>
                  <div class="p-3 rounded-xl bg-white border border-emerald-200"><p class="font-legal text-xl font-bold text-emerald-700">${res.preservedCount || 0}</p><p class="text-[11px] font-bold text-slate-500">Live Files Preserved</p></div>
                  <div class="p-3 rounded-xl bg-white border border-emerald-200"><p class="font-legal text-xl font-bold text-amber-700">${res.adaptedKeysCount || 0}</p><p class="text-[11px] font-bold text-slate-500">New Fields Adapted</p></div>
                  <div class="p-3 rounded-xl bg-white border border-emerald-200"><p class="text-xs font-mono font-bold text-slate-800 truncate">${esc(res.backupFile || 'Saved')}</p><p class="text-[11px] font-bold text-slate-500 mt-1">Auto-Backup Saved</p></div>
                </div>
                ${(res.adaptedKeys && res.adaptedKeys.length) ? `
                  <div class="text-xs text-slate-700 bg-white p-3 rounded-xl border border-emerald-200">
                    <strong>Newly Adapted Schema Keys:</strong> <span class="font-mono text-[11px]">${esc(res.adaptedKeys.join(', '))}</span>
                  </div>
                ` : ''}
                <details class="text-xs text-slate-700 bg-white p-3 rounded-xl border border-emerald-200">
                  <summary class="font-bold cursor-pointer">View Updated &amp; Preserved Files List</summary>
                  <div class="mt-2 grid grid-cols-1 md:grid-cols-2 gap-3 font-mono text-[11px]">
                    <div><p class="font-sans font-bold text-brand mb-1">Updated Files:</p>${(res.updatedFiles || []).map(f => `<div>✓ ${esc(f)}</div>`).join('') || 'None'}</div>
                    <div><p class="font-sans font-bold text-emerald-800 mb-1">Preserved Untouched:</p>${(res.preservedFiles || []).map(f => `<div>🛡 ${esc(f)}</div>`).join('') || 'None'}</div>
                  </div>
                </details>
              </div>
            ` : ''}
          </div>

          <!-- Automatic Safety Backups & 1-Click Restore -->
          <div class="${CARD_CLS} space-y-4">
            <div class="flex items-center justify-between gap-2">
              <div>
                <h4 class="font-legal text-base font-bold text-slate-900 flex items-center gap-2">${icon('ShieldCheck', 'w-4 h-4 text-emerald-700')} Automatic Pre-Update Backups</h4>
                <p class="text-xs text-slate-500">প্রতিবার জিপ আপডেট করার আগে স্বয়ংক্রিয়ভাবে ব্যাকআপ সংরক্ষণ করা হয়। প্রয়োজনে ১ ক্লিকেই রিস্টোর করুন।</p>
              </div>
              <button type="button" id="refresh-backups-btn" class="px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-300 text-xs font-bold text-slate-700">Refresh</button>
            </div>
            ${!backups.length ? `<p class="text-xs text-slate-500 py-4 text-center bg-slate-50 rounded-xl border border-slate-200">No automatic update backups recorded yet. Your first backup will appear here after your first ZIP update.</p>` : `
              <div class="space-y-2">
                ${backups.map(b => `
                  <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div class="flex flex-wrap items-center gap-2">
                        <p class="text-xs font-mono font-bold text-slate-900">${esc(b.filename)}</p>
                        <span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold ${b.type === 'full_snapshot' ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-slate-200 text-slate-700'}">
                          ${b.type === 'full_snapshot' ? 'Full Code + Data Snapshot' : 'Data Backup'}
                        </span>
                      </div>
                      <p class="text-[11px] text-slate-500 mt-0.5">${esc(b.createdAt)} • ${(b.size / 1024).toFixed(1)} KB</p>
                    </div>
                    <button type="button" data-restore-backup="${esc(b.filename)}" class="px-3.5 py-1.5 rounded-lg bg-hero text-white text-xs font-bold">Restore Backup</button>
                  </div>
                `).join('')}
              </div>
            `}
          </div>
        </div>`;
    }

    // 2. UPGRADED EDITORIAL BLOG STUDIO
    if (state.activeTab === 'posts') {
      if (state.editingPost) {
        const p = state.editingPost;
        const wordCount = String(p.content || '').trim() ? String(p.content || '').trim().split(/\s+/).length : 0;
        const estRead = Math.max(1, Math.ceil(wordCount / 180)) + ' min read';

        return `
          <div class="space-y-5">
            <!-- Sticky Editor Top Bar -->
            <div class="${CARD_CLS} py-4 flex flex-wrap items-center justify-between gap-3">
              <div class="flex items-center gap-3">
                <button id="cancel-post-btn" class="px-3 py-2 rounded-lg bg-slate-100 border border-slate-300 text-xs font-bold text-slate-800 inline-flex items-center gap-1.5">
                  ${icon('ArrowLeft', 'w-3.5 h-3.5')} All Posts
                </button>
                <div>
                  <h3 class="font-legal text-lg font-bold text-slate-900">${p.title ? 'Editing Article' : 'Create New Legal Article'}</h3>
                  <p class="text-[11px] text-slate-500" id="ep-word-stats">${wordCount} words • Est. ${estRead}</p>
                </div>
              </div>
              <div class="flex items-center gap-2">
                <div class="inline-flex rounded-lg border border-slate-300 overflow-hidden bg-slate-50 p-0.5">
                  <button type="button" data-ed-mode="write" class="px-3 py-1.5 rounded-md text-xs font-bold ${state.postEditorMode === 'write' ? 'bg-hero text-white' : 'text-slate-700'}">Write</button>
                  <button type="button" data-ed-mode="preview" class="px-3 py-1.5 rounded-md text-xs font-bold ${state.postEditorMode === 'preview' ? 'bg-hero text-white' : 'text-slate-700'}">Live Preview</button>
                </div>
                <button id="save-post-btn" class="btn-gold px-5 py-2 rounded-lg text-xs inline-flex items-center gap-1.5">
                  ${icon('Save', 'w-4 h-4')} Save &amp; Publish
                </button>
              </div>
            </div>

            <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <!-- Main Writing / Preview Canvas -->
              <div class="lg:col-span-8 ${CARD_CLS} space-y-4">
                ${state.postEditorMode === 'preview' ? `
                  <div class="space-y-5">
                    <div class="rounded-xl overflow-hidden border border-slate-200 h-60 bg-slate-100">
                      <img src="${esc(p.image || '/images/tax-advisory-desk.jpg')}" class="w-full h-full object-cover object-top" />
                    </div>
                    <div class="space-y-2 border-b border-slate-200 pb-4">
                      <span class="inline-block px-3 py-1 rounded bg-blue-50 text-brand text-xs font-bold">${esc(((d.categories || []).find(c => c.id === p.categoryId) || {}).name || 'Legal Update')}</span>
                      <h1 class="font-legal text-2xl sm:text-3xl font-bold text-slate-900">${esc(p.title || 'Untitled Article')}</h1>
                      <p class="text-xs text-slate-500">${esc(p.author)} • ${esc(p.date)} • ${esc(p.readTime || estRead)}</p>
                    </div>
                    <div class="space-y-4 text-sm sm:text-base">${renderRichPreview(p.content)}</div>
                  </div>
                ` : `
                  <div>
                    <label class="${LABEL_CLS}">Article Headline *</label>
                    <input id="ep-title" type="text" value="${esc(p.title)}" placeholder="Write a compelling legal headline..." class="${INPUT_CLS} text-base font-bold py-3" />
                  </div>
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label class="${LABEL_CLS}">URL Slug</label>
                      <input id="ep-slug" type="text" value="${esc(p.slug)}" placeholder="auto-generated-url-slug" class="${INPUT_CLS} font-mono text-xs" />
                    </div>
                    <div>
                      <label class="${LABEL_CLS}">Category</label>
                      <select id="ep-cat" class="${INPUT_CLS}">
                        ${(d.categories || []).map(c => `<option value="${esc(c.id)}" ${p.categoryId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label class="${LABEL_CLS}">Short Excerpt / Summary (কার্ডে ও SEO-তে দেখাবে)</label>
                    <textarea id="ep-excerpt" rows="2" placeholder="Write a concise 1-2 sentence summary..." class="${INPUT_CLS}">${esc(p.excerpt)}</textarea>
                  </div>
                  <div>
                    <div class="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <label class="text-xs font-bold text-slate-700">Full Article Body</label>
                      <div class="flex flex-wrap items-center gap-1">
                        <button type="button" data-fmt="h2" class="px-2.5 py-1 rounded bg-slate-100 border border-slate-300 text-[11px] font-bold text-slate-800">H2</button>
                        <button type="button" data-fmt="h3" class="px-2.5 py-1 rounded bg-slate-100 border border-slate-300 text-[11px] font-bold text-slate-800">H3</button>
                        <button type="button" data-fmt="bold" class="px-2.5 py-1 rounded bg-slate-100 border border-slate-300 text-[11px] font-bold text-slate-800">Bold</button>
                        <button type="button" data-fmt="bullet" class="px-2.5 py-1 rounded bg-slate-100 border border-slate-300 text-[11px] font-bold text-slate-800">• List</button>
                        <button type="button" data-fmt="quote" class="px-2.5 py-1 rounded bg-slate-100 border border-slate-300 text-[11px] font-bold text-slate-800">“ Quote</button>
                        <button type="button" data-fmt="hr" class="px-2.5 py-1 rounded bg-slate-100 border border-slate-300 text-[11px] font-bold text-slate-800">— Line</button>
                      </div>
                    </div>
                    <textarea id="ep-content" rows="13" placeholder="Write your full article here... Use the toolbar above for headings, bold text, bullet lists, and legal quotes." class="${INPUT_CLS} leading-relaxed">${esc(p.content)}</textarea>
                  </div>
                `}
              </div>

              <!-- Right Sidebar Settings -->
              <div class="lg:col-span-4 space-y-5">
                <div class="${CARD_CLS} space-y-3">
                  <label class="${LABEL_CLS}">Featured Cover Image</label>
                  <img id="ep-img-preview" src="${esc(p.image || '/images/tax-advisory-desk.jpg')}" class="w-full h-44 object-cover object-top rounded-xl border border-slate-200 bg-slate-100" />
                  <input id="ep-image" type="text" value="${esc(p.image)}" placeholder="/images/tax-advisory-desk.jpg" class="${INPUT_CLS} text-xs" />
                  <label class="w-full py-2.5 px-4 rounded-xl bg-hero text-white text-xs font-bold cursor-pointer flex items-center justify-center gap-2">
                    ${icon('Upload', 'w-4 h-4 text-gold-light')} Upload Featured Cover
                    <input id="ep-image-file" type="file" accept="image/*" class="hidden" />
                  </label>
                </div>

                <div class="${CARD_CLS} space-y-3.5">
                  <h4 class="text-xs font-extrabold uppercase tracking-wider text-slate-500">Publishing Details</h4>
                  <div>
                    <label class="${LABEL_CLS}">Author Name</label>
                    <input id="ep-author" type="text" value="${esc(p.author)}" class="${INPUT_CLS}" />
                  </div>
                  <div class="grid grid-cols-2 gap-3">
                    <div>
                      <label class="${LABEL_CLS}">Publish Date</label>
                      <input id="ep-date" type="date" value="${esc(p.date)}" class="${INPUT_CLS} text-xs" />
                    </div>
                    <div>
                      <label class="${LABEL_CLS}">Read Time</label>
                      <input id="ep-readtime" type="text" value="${esc(p.readTime || estRead)}" class="${INPUT_CLS} text-xs" />
                    </div>
                  </div>
                  <label class="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                    <span class="text-xs font-bold text-slate-900">Publish Live on Website</span>
                    <input id="ep-published" type="checkbox" class="w-4 h-4 accent-[#1B365D]" ${p.published !== false ? 'checked' : ''} />
                  </label>
                </div>
              </div>
            </div>
          </div>`;
      }

      const allPosts = d.posts || [];
      const pubCount = allPosts.filter(p => p.published !== false).length;
      const draftCount = allPosts.length - pubCount;
      const q = state.postSearch.trim().toLowerCase();
      const filteredPosts = allPosts.filter(p => {
        const matchQ = !q || p.title.toLowerCase().includes(q) || (p.excerpt || '').toLowerCase().includes(q);
        const matchCat = state.postCatFilter === 'all' || p.categoryId === state.postCatFilter;
        const isPub = p.published !== false;
        const matchStatus = state.postStatusFilter === 'all' || (state.postStatusFilter === 'published' ? isPub : !isPub);
        return matchQ && matchCat && matchStatus;
      });

      return `
        <div class="space-y-6">
          <!-- Blog Studio Top KPI Strip -->
          <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div class="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3.5">
              <span class="w-10 h-10 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center">${icon('FileText', 'w-5 h-5')}</span>
              <div><p class="font-legal text-2xl font-bold text-slate-900">${allPosts.length}</p><p class="text-xs font-semibold text-slate-500">Total Articles</p></div>
            </div>
            <div class="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3.5">
              <span class="w-10 h-10 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center">${icon('CheckCircle2', 'w-5 h-5')}</span>
              <div><p class="font-legal text-2xl font-bold text-slate-900">${pubCount}</p><p class="text-xs font-semibold text-slate-500">Published Live</p></div>
            </div>
            <div class="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3.5">
              <span class="w-10 h-10 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center">${icon('Edit3', 'w-5 h-5')}</span>
              <div><p class="font-legal text-2xl font-bold text-slate-900">${draftCount}</p><p class="text-xs font-semibold text-slate-500">Saved Drafts</p></div>
            </div>
            <div class="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3.5">
              <span class="w-10 h-10 rounded-lg bg-purple-50 border border-purple-200 text-purple-700 flex items-center justify-center">${icon('FolderKanban', 'w-5 h-5')}</span>
              <div><p class="font-legal text-2xl font-bold text-slate-900">${(d.categories || []).length}</p><p class="text-xs font-semibold text-slate-500">Categories</p></div>
            </div>
          </div>

          <!-- Blog Page Header & Banner Quick Settings -->
          <div class="${CARD_CLS} space-y-3">
            <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">${icon('BookOpen', 'w-4 h-4 text-gold')} Blog Page Header &amp; Banner Settings</h3>
            <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div><label class="${LABEL_CLS}">Eyebrow</label><input data-bind="blogPage.eyebrow" type="text" value="${esc(d.blogPage.eyebrow)}" class="${INPUT_CLS}" /></div>
              <div><label class="${LABEL_CLS}">Page Heading</label><input data-bind="blogPage.heading" type="text" value="${esc(d.blogPage.heading)}" class="${INPUT_CLS}" /></div>
              <div><label class="${LABEL_CLS}">Subtitle</label><input data-bind="blogPage.subtitle" type="text" value="${esc(d.blogPage.subtitle)}" class="${INPUT_CLS}" /></div>
            </div>
          </div>

          <!-- Filter & Search Control Bar -->
          <div class="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div class="flex flex-wrap items-center gap-2.5">
              <div class="relative w-full sm:w-64">
                <span class="text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2">${icon('Search', 'w-4 h-4')}</span>
                <input id="admin-post-search" type="text" value="${esc(state.postSearch)}" placeholder="Search articles..." class="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-50 border border-slate-300 text-sm text-slate-900 focus:outline-none focus:bg-white" />
              </div>
              <select id="admin-post-cat-filter" class="px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-300 text-xs font-bold text-slate-800">
                <option value="all" ${state.postCatFilter === 'all' ? 'selected' : ''}>All Categories</option>
                ${(d.categories || []).map(c => `<option value="${esc(c.id)}" ${state.postCatFilter === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
              </select>
              <div class="inline-flex rounded-xl border border-slate-300 bg-slate-50 p-0.5 text-xs font-bold">
                <button data-post-status="all" class="px-3 py-1.5 rounded-lg ${state.postStatusFilter === 'all' ? 'bg-hero text-white' : 'text-slate-700'}">All</button>
                <button data-post-status="published" class="px-3 py-1.5 rounded-lg ${state.postStatusFilter === 'published' ? 'bg-emerald-700 text-white' : 'text-slate-700'}">Published</button>
                <button data-post-status="draft" class="px-3 py-1.5 rounded-lg ${state.postStatusFilter === 'draft' ? 'bg-amber-600 text-white' : 'text-slate-700'}">Drafts</button>
              </div>
            </div>
            <button id="new-post-btn" class="btn-gold px-5 py-2.5 rounded-xl text-xs sm:text-sm inline-flex items-center justify-center gap-2 shrink-0">
              ${icon('Plus', 'w-4 h-4')} Write New Article
            </button>
          </div>

          <!-- Modern Visual Blog Cards Grid -->
          ${!filteredPosts.length ? `
            <div class="${CARD_CLS} text-center py-14 space-y-3">
              <p class="text-slate-500 text-sm">No blog articles match your current filter.</p>
              <button id="empty-new-post" class="btn-brand px-5 py-2.5 rounded-xl text-xs">Write Your First Article</button>
            </div>
          ` : `
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              ${filteredPosts.map(p => {
                const cat = (d.categories || []).find(c => c.id === p.categoryId);
                const isPub = p.published !== false;
                return `
                  <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col justify-between">
                    <div>
                      <div class="h-40 relative bg-slate-100 border-b border-slate-200 overflow-hidden">
                        <img src="${esc(p.image || '/images/tax-advisory-desk.jpg')}" class="w-full h-full object-cover object-top" />
                        <span class="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-white border border-slate-200 text-slate-900">${esc(cat ? cat.name : 'Uncategorized')}</span>
                        <button data-toggle-pub="${esc(p.id)}" title="Click to toggle Published / Draft"
                                class="absolute top-2.5 right-2.5 px-2.5 py-0.5 rounded-md text-[11px] font-bold ${isPub ? 'bg-emerald-700 text-white' : 'bg-amber-500 text-slate-950'}">
                          ${isPub ? 'Published' : 'Draft'}
                        </button>
                      </div>
                      <div class="p-4 space-y-2">
                        <div class="flex items-center gap-3 text-[11px] text-slate-500 font-semibold">
                          <span>${esc(p.date)}</span><span>•</span><span>${esc(p.readTime)}</span>
                        </div>
                        <h4 class="font-legal text-base font-bold text-slate-900 line-clamp-2 leading-snug">${esc(p.title)}</h4>
                        <p class="text-xs text-slate-600 line-clamp-2 leading-relaxed">${esc(p.excerpt)}</p>
                      </div>
                    </div>
                    <div class="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
                      <div class="flex items-center gap-1.5">
                        <button data-edit-post="${esc(p.id)}" class="px-3 py-1.5 rounded-lg bg-hero text-white text-xs font-bold inline-flex items-center gap-1">${icon('Edit3', 'w-3.5 h-3.5')} Edit</button>
                        <a href="/blog/${esc(p.slug)}" target="_blank" class="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-bold inline-flex items-center gap-1">${icon('ExternalLink', 'w-3.5 h-3.5')}</a>
                        <button data-dup-post="${esc(p.id)}" title="Duplicate Article" class="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-bold">Copy</button>
                      </div>
                      <button data-del-post="${esc(p.id)}" class="p-1.5 rounded-lg bg-red-50 border border-red-200 text-red-600">${icon('Trash2', 'w-4 h-4')}</button>
                    </div>
                  </div>`;
              }).join('')}
            </div>
          `}
        </div>`;
    }

    // 3. NEW DEDICATED ALL-PAGE IMAGES & BANNERS MANAGER
    if (state.activeTab === 'images') {
      const imageSlots = [
        { group: 'Home Page', title: 'Hero Full-Width Banner', path: 'hero.heroImage', fallback: '/images/hero-banner.jpg', hint: 'Recommended: 1600×720px landscape banner' },
        { group: 'Home Page', title: 'Services Section Background', path: 'servicesSection.backgroundImage', fallback: '/images/courthouse-scales.jpg', hint: 'Subtle law background behind Services cards' },
        { group: 'Home Page', title: 'Why Choose Section Background', path: 'whyChoose.backgroundImage', fallback: '/images/courthouse-bg.jpg', hint: 'Courthouse architecture background' },
        { group: 'Home Page', title: 'Notable Cases Background', path: 'casesPage.backgroundImage', fallback: '/images/law-desk-gavel.jpg', hint: 'Subtle background behind Home Case Outcomes' },
        { group: 'Home Page', title: 'Testimonials Section Background', path: 'testimonialsSection.backgroundImage', fallback: '/images/tax-advisory-desk.jpg', hint: 'Subtle background behind Client Reviews' },
        { group: 'Home Page', title: 'Bottom CTA Banner Background', path: 'ctaBanner.backgroundImage', fallback: '/images/courthouse-scales.jpg', hint: 'Dark-overlay CTA banner photo' },
        { group: 'About Page', title: 'Advocate Portrait Photo', path: 'aboutPage.portraitImage', fallback: '/images/advocate-portrait.jpg', hint: 'Advocate profile portrait (also used in Mega Menu)' },
        { group: 'About Page', title: 'About Page Header Background', path: 'aboutPage.bannerImage', fallback: '/images/courthouse-scales.jpg', hint: 'Full-width header background on /about' },
        { group: 'Partner Page', title: 'Chamber Partner Portrait Photo', path: 'partner.photo', fallback: '/images/partner-ash-hadul.png', hint: 'Partner profile portrait (Home Showcase, About & /partner)' },
        { group: 'Partner Page', title: 'Partner Page Banner Background', path: 'partner.bannerImage', fallback: '/images/courthouse-scales.jpg', hint: 'Full-width header background on /partner' },
        { group: 'Services Page', title: 'Services Page Top Banner', path: 'servicesSection.bannerImage', fallback: '/images/law-desk-gavel.jpg', hint: 'Full-width header background on /services' },
        { group: 'Cases Page', title: 'Cases Page Top Banner', path: 'casesPage.bannerImage', fallback: '/images/law-desk-gavel.jpg', hint: 'Full-width header background on /cases' },
        { group: 'Blog Page', title: 'Blog Page Top Banner', path: 'blogPage.bannerImage', fallback: '/images/tax-advisory-desk.jpg', hint: 'Full-width header background on /blog' },
        { group: 'Contact Page', title: 'Contact Page Top Banner', path: 'contactPage.bannerImage', fallback: '/images/cyber-law-workspace.jpg', hint: 'Full-width header background on /contact' },
        { group: 'Contact Page', title: 'WhatsApp QR Code Image', path: 'contactPage.qrImage', fallback: '/images/whatsapp-qr.png', hint: 'Scannable WhatsApp QR shown on Contact page' },
        { group: 'Global Footer', title: 'Footer Background Photo', path: 'footer.backgroundImage', fallback: '/images/courthouse-scales.jpg', hint: 'Shown beneath dark navy footer overlay across all pages' }
      ];

      return `
        <div class="space-y-6">
          <div class="bg-hero rounded-2xl p-6 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p class="text-xs uppercase tracking-widest text-gold-light font-bold">Visual Media Manager</p>
              <h3 class="font-legal text-2xl font-bold text-white mt-1">All Page Banners, Backgrounds &amp; Photos</h3>
              <p class="text-xs sm:text-sm text-slate-300 mt-1">এখান থেকে হোম, অ্যাবাউট, সার্ভিস, কেস, ব্লগ, কন্টাক্ট এবং ফুটারের প্রতিটি ছবি এক জায়গা থেকেই আপলোড ও পরিবর্তন করুন।</p>
            </div>
            <button data-tab="services" class="btn-gold px-4 py-2.5 rounded-xl text-xs shrink-0">Edit Service Card Photos &rarr;</button>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            ${imageSlots.map((slot, i) => {
              const curVal = getByPath(d, slot.path) || slot.fallback;
              const inpId = 'pm-inp-' + i;
              const prevId = 'pm-prev-' + i;
              return `
                <div class="bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col justify-between">
                  <div>
                    <div class="h-40 relative bg-slate-100 border-b border-slate-200 overflow-hidden">
                      <img id="${prevId}" src="${esc(curVal)}" class="w-full h-full object-cover object-center" />
                      <span class="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded bg-hero text-gold-light text-[10px] font-bold uppercase tracking-wider">${esc(slot.group)}</span>
                    </div>
                    <div class="p-4 space-y-2.5">
                      <div>
                        <h4 class="font-legal text-sm font-bold text-slate-900">${esc(slot.title)}</h4>
                        <p class="text-[11px] text-slate-500 mt-0.5">${esc(slot.hint)}</p>
                      </div>
                      <input id="${inpId}" data-bind="${esc(slot.path)}" type="text" value="${esc(curVal)}" class="${INPUT_CLS} py-2 text-xs font-mono" />
                    </div>
                  </div>
                  <div class="px-4 pb-4">
                    <label class="w-full py-2.5 px-3 rounded-xl bg-brand text-white text-xs font-bold cursor-pointer flex items-center justify-center gap-2">
                      ${icon('Upload', 'w-4 h-4 text-gold-light')} Upload New Image
                      <input data-upload-target="${esc(slot.path)}" data-upload-input="${inpId}" data-upload-preview="${prevId}" type="file" accept="image/*" class="hidden" />
                    </label>
                  </div>
                </div>`;
            }).join('')}
          </div>
        </div>`;
    }

    // 4. CATEGORIES
    if (state.activeTab === 'categories') {
      return `
        <div class="space-y-6">
          <div class="${CARD_CLS} space-y-4">
            <h3 class="font-legal text-lg font-bold text-slate-900 flex items-center gap-2">${icon('Plus', 'w-5 h-5 text-gold')} Add New Category</h3>
            <div class="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input id="new-cat-name" type="text" placeholder="Category Name (e.g. VAT & Customs)" class="${INPUT_CLS} sm:col-span-2" />
              <select id="new-cat-icon" class="${INPUT_CLS}">
                ${AVAILABLE_ICONS.map(ic => `<option value="${ic}">Icon: ${ic}</option>`).join('')}
              </select>
              <select id="new-cat-type" class="${INPUT_CLS}">
                <option value="both">Blog &amp; Cases</option>
                <option value="blog">Blog Only</option>
                <option value="case">Cases Only</option>
              </select>
            </div>
            <div class="flex flex-col sm:flex-row gap-3">
              <input id="new-cat-desc" type="text" placeholder="Short description (shown inside Mega Menu)" class="${INPUT_CLS} flex-1" />
              <button id="add-cat-btn" class="btn-gold px-6 py-2.5 rounded-xl text-sm inline-flex items-center justify-center gap-2 shrink-0">${icon('Plus', 'w-4 h-4')} Add Category</button>
            </div>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            ${(d.categories || []).map((cat, idx) => `
              <div class="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                <div class="flex items-center gap-3">
                  <span class="w-10 h-10 rounded-xl bg-brand text-gold-light flex items-center justify-center shrink-0">${icon(cat.icon || 'Tag', 'w-5 h-5')}</span>
                  <input data-cat-name="${idx}" type="text" value="${esc(cat.name)}" class="${INPUT_CLS} font-bold" />
                  <button data-del-cat="${esc(cat.id)}" class="p-2.5 rounded-xl bg-red-50 text-red-600">${icon('Trash2', 'w-4 h-4')}</button>
                </div>
                <div class="grid grid-cols-2 gap-2">
                  <select data-bind="categories.${idx}.icon" data-rerender="1" class="${INPUT_CLS} text-xs py-2">
                    ${AVAILABLE_ICONS.map(ic => `<option value="${ic}" ${(cat.icon || 'Tag') === ic ? 'selected' : ''}>Icon: ${ic}</option>`).join('')}
                  </select>
                  <input data-bind="categories.${idx}.description" type="text" value="${esc(cat.description || '')}" placeholder="Description" class="${INPUT_CLS} text-xs py-2" />
                </div>
              </div>
            `).join('')}
          </div>
        </div>`;
    }

    // 5. HOME & HERO
    if (state.activeTab === 'home') {
      return `
        <div class="space-y-6">
          <div class="${CARD_CLS} space-y-5">
            <h3 class="font-legal text-lg font-bold text-slate-900 flex items-center gap-2">${icon('Home', 'w-5 h-5 text-gold')} Hero Section &amp; Main Banner</h3>
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div class="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div><label class="${LABEL_CLS}">Top Badge</label><input data-bind="hero.badge" type="text" value="${esc(d.hero.badge)}" class="${INPUT_CLS}" /></div>
                <div><label class="${LABEL_CLS}">Primary CTA Button</label><input data-bind="hero.primaryBtnText" type="text" value="${esc(d.hero.primaryBtnText)}" class="${INPUT_CLS}" /></div>
                <div><label class="${LABEL_CLS}">Headline (White Line)</label><input data-bind="hero.headlineMain" type="text" value="${esc(d.hero.headlineMain)}" class="${INPUT_CLS}" /></div>
                <div><label class="${LABEL_CLS}">Headline (Gold Line)</label><input data-bind="hero.headlineGold" type="text" value="${esc(d.hero.headlineGold)}" class="${INPUT_CLS}" /></div>
                <div class="sm:col-span-2"><label class="${LABEL_CLS}">Subheadline Description</label><textarea data-bind="hero.subheadline" rows="2" class="${INPUT_CLS}">${esc(d.hero.subheadline)}</textarea></div>
                <div><label class="${LABEL_CLS}">WhatsApp Call Button Text</label><input data-bind="hero.whatsappCallBtnText" type="text" value="${esc(d.hero.whatsappCallBtnText || 'WhatsApp Call')}" class="${INPUT_CLS}" /></div>
                <div><label class="${LABEL_CLS}">Play Video Button Text</label><input data-bind="hero.secondaryBtnText" type="text" value="${esc(d.hero.secondaryBtnText)}" class="${INPUT_CLS}" /></div>
              </div>
              <div class="lg:col-span-4 p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <label class="${LABEL_CLS}">Full-Width Hero Banner Preview</label>
                <img id="hero-img-preview" src="${esc(d.hero.heroImage || '/images/hero-banner.jpg')}" class="w-full h-40 object-cover object-right rounded-xl border border-slate-200" />
                <input id="hero-img-url" data-bind="hero.heroImage" type="text" value="${esc(d.hero.heroImage)}" class="${INPUT_CLS} text-xs" />
                <label class="w-full py-2.5 px-4 rounded-xl bg-hero text-white text-xs font-bold cursor-pointer flex items-center justify-center gap-2">
                  ${icon('Upload', 'w-4 h-4 text-gold-light')} Upload Hero Banner
                  <input data-upload-target="hero.heroImage" data-upload-input="hero-img-url" data-upload-preview="hero-img-preview" type="file" accept="image/*" class="hidden" />
                </label>
              </div>
            </div>
          </div>

          <div class="${CARD_CLS} space-y-4">
            <h3 class="font-legal text-lg font-bold text-slate-900">Trusted By Clients Strip</h3>
            <input data-bind="trustedBar.title" type="text" value="${esc(d.trustedBar.title)}" class="${INPUT_CLS}" />
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              ${(d.trustedBar.items || []).map((item, idx) => `<input data-bind="trustedBar.items.${idx}.label" type="text" value="${esc(item.label)}" class="${INPUT_CLS} text-xs" />`).join('')}
            </div>
          </div>

          <div class="${CARD_CLS} space-y-4">
            <h3 class="font-legal text-lg font-bold text-slate-900 flex items-center gap-2">${icon('Play', 'w-5 h-5 text-gold')} Featured Video Section (Auto-Play on Scroll)</h3>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div><label class="${LABEL_CLS}">Video URL (Google Drive / MP4 / YouTube)</label><input data-bind="settings.introVideoUrl" type="text" value="${esc(d.settings.introVideoUrl || '')}" class="${INPUT_CLS}" /></div>
              <div><label class="${LABEL_CLS}">Eyebrow Badge</label><input data-bind="videoSection.eyebrow" type="text" value="${esc(d.videoSection?.eyebrow || 'FEATURED LEGAL BRIEFING')}" class="${INPUT_CLS}" /></div>
              <div class="md:col-span-2"><label class="${LABEL_CLS}">Video Section Heading</label><input data-bind="videoSection.heading" type="text" value="${esc(d.videoSection?.heading || '')}" class="${INPUT_CLS}" /></div>
              <div class="md:col-span-2"><label class="${LABEL_CLS}">Video Section Description</label><textarea data-bind="videoSection.description" rows="3" class="${INPUT_CLS}">${esc(d.videoSection?.description || '')}</textarea></div>
              <div class="md:col-span-2"><label class="${LABEL_CLS}">Key Bullet Points (one per line)</label><textarea id="video-sec-points" rows="3" class="${INPUT_CLS} text-xs">${esc((d.videoSection?.points || []).join('\n'))}</textarea></div>
            </div>
          </div>

          <div class="${CARD_CLS} space-y-4">
            <h3 class="font-legal text-lg font-bold text-slate-900">Why Choose Section &amp; Bottom CTA</h3>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div><label class="${LABEL_CLS}">Why Choose Heading</label><input data-bind="whyChoose.heading" type="text" value="${esc(d.whyChoose.heading)}" class="${INPUT_CLS}" /></div>
              <div><label class="${LABEL_CLS}">Bottom CTA Heading</label><input data-bind="ctaBanner.heading" type="text" value="${esc(d.ctaBanner.heading)}" class="${INPUT_CLS}" /></div>
              <div><label class="${LABEL_CLS}">Why Choose Description</label><textarea data-bind="whyChoose.description" rows="2" class="${INPUT_CLS}">${esc(d.whyChoose.description)}</textarea></div>
              <div><label class="${LABEL_CLS}">Bottom CTA Subheading</label><textarea data-bind="ctaBanner.subheading" rows="2" class="${INPUT_CLS}">${esc(d.ctaBanner.subheading)}</textarea></div>
            </div>
          </div>

          <div class="${CARD_CLS} space-y-4">
            <div class="flex items-center justify-between">
              <h3 class="font-legal text-lg font-bold text-slate-900">Client Testimonials</h3>
              <button id="add-rev-btn" class="btn-gold px-3.5 py-2 rounded-xl text-xs inline-flex items-center gap-1">${icon('Plus', 'w-3.5 h-3.5')} Add Review</button>
            </div>
            <div class="space-y-3">
              ${(d.testimonials || []).map((rev, idx) => `
                <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input data-bind="testimonials.${idx}.name" type="text" value="${esc(rev.name)}" class="${INPUT_CLS} py-2 text-xs font-bold" />
                    <input data-bind="testimonials.${idx}.role" type="text" value="${esc(rev.role)}" class="${INPUT_CLS} py-2 text-xs" />
                    <button data-del-rev="${esc(rev.id)}" class="px-3 py-2 rounded-xl bg-red-50 text-red-600 text-xs font-bold">Remove</button>
                  </div>
                  <textarea data-bind="testimonials.${idx}.quote" rows="2" class="${INPUT_CLS} text-xs">${esc(rev.quote)}</textarea>
                </div>
              `).join('')}
            </div>
          </div>
        </div>`;
    }

    // 6. ABOUT PAGE
    if (state.activeTab === 'about') {
      return `
        <div class="space-y-6">
          <div class="${CARD_CLS} space-y-5">
            <h3 class="font-legal text-lg font-bold text-slate-900 flex items-center gap-2">${icon('UserCircle', 'w-5 h-5 text-gold')} About Advocate Profile</h3>
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div class="lg:col-span-8 space-y-4">
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div><label class="${LABEL_CLS}">Advocate Name</label><input data-bind="aboutPage.heading" type="text" value="${esc(d.aboutPage.heading)}" class="${INPUT_CLS}" /></div>
                  <div><label class="${LABEL_CLS}">Role / Designation</label><input data-bind="aboutPage.role" type="text" value="${esc(d.aboutPage.role)}" class="${INPUT_CLS}" /></div>
                </div>
                <div>
                  <label class="${LABEL_CLS}">Biography Paragraphs (প্রতিটি প্যারাগ্রাফের মাঝে ফাঁকা লাইন দিন)</label>
                  <textarea id="about-bio-text" rows="8" class="${INPUT_CLS}">${esc((d.aboutPage.bioParagraphs || []).join('\n\n'))}</textarea>
                </div>
              </div>
              <div class="lg:col-span-4 p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <label class="${LABEL_CLS}">Advocate Portrait Preview</label>
                <img id="about-img-preview" src="${esc(d.aboutPage.portraitImage || '/images/advocate-portrait.jpg')}" class="w-full h-52 object-cover object-top rounded-xl border border-slate-200" />
                <input id="about-img-url" data-bind="aboutPage.portraitImage" type="text" value="${esc(d.aboutPage.portraitImage)}" class="${INPUT_CLS} text-xs" />
                <label class="w-full py-2.5 px-4 rounded-xl bg-hero text-white text-xs font-bold cursor-pointer flex items-center justify-center gap-2">
                  ${icon('Upload', 'w-4 h-4 text-gold-light')} Upload Portrait Photo
                  <input data-upload-target="aboutPage.portraitImage" data-upload-input="about-img-url" data-upload-preview="about-img-preview" type="file" accept="image/*" class="hidden" />
                </label>
              </div>
            </div>
          </div>

          <div class="${CARD_CLS} space-y-4">
            <h3 class="font-legal text-lg font-bold text-slate-900">Chamber Achievement Stats</h3>
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              ${(d.aboutPage.stats || []).map((st, idx) => `
                <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <input data-bind="aboutPage.stats.${idx}.value" type="text" value="${esc(st.value)}" class="${INPUT_CLS} py-1.5 font-bold text-brand" />
                  <input data-bind="aboutPage.stats.${idx}.label" type="text" value="${esc(st.label)}" class="${INPUT_CLS} py-1.5 text-xs" />
                </div>
              `).join('')}
            </div>
          </div>
        </div>`;
    }

    // 7. SERVICES & FAQS
    if (state.activeTab === 'services') {
      return `
        <div class="space-y-6">
          <div class="${CARD_CLS} grid grid-cols-1 md:grid-cols-3 gap-3">
            <div><label class="${LABEL_CLS}">Eyebrow</label><input data-bind="servicesSection.eyebrow" type="text" value="${esc(d.servicesSection.eyebrow)}" class="${INPUT_CLS}" /></div>
            <div><label class="${LABEL_CLS}">Heading</label><input data-bind="servicesSection.heading" type="text" value="${esc(d.servicesSection.heading)}" class="${INPUT_CLS}" /></div>
            <div><label class="${LABEL_CLS}">Subtitle</label><input data-bind="servicesSection.pageSubtitle" type="text" value="${esc(d.servicesSection.pageSubtitle)}" class="${INPUT_CLS}" /></div>
          </div>

          <div class="flex justify-between items-center">
            <h3 class="font-legal text-lg font-bold text-slate-900">Practice Areas (Services &amp; Photos)</h3>
            <button id="add-srv-btn" class="btn-gold px-4 py-2 rounded-xl text-xs inline-flex items-center gap-1.5">${icon('Plus', 'w-4 h-4')} Add Service</button>
          </div>

          ${(d.services || []).map((srv, idx) => `
            <div class="${CARD_CLS} space-y-3">
              <div class="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                <div class="md:col-span-1 flex justify-center">
                  <span class="w-11 h-11 rounded-xl bg-brand text-gold-light flex items-center justify-center">${icon(srv.icon, 'w-5 h-5')}</span>
                </div>
                <div class="md:col-span-5">
                  <input data-srv-title="${idx}" type="text" value="${esc(srv.title)}" class="${INPUT_CLS} font-bold" />
                </div>
                <div class="md:col-span-4">
                  <select data-bind="services.${idx}.icon" data-rerender="1" class="${INPUT_CLS}">
                    ${AVAILABLE_ICONS.map(ic => `<option value="${ic}" ${srv.icon === ic ? 'selected' : ''}>Icon: ${ic}</option>`).join('')}
                  </select>
                </div>
                <div class="md:col-span-2">
                  <button data-del-srv="${esc(srv.id)}" class="w-full py-2.5 rounded-xl bg-red-50 text-red-600 text-xs font-bold inline-flex items-center justify-center gap-1">${icon('Trash2', 'w-3.5 h-3.5')} Remove</button>
                </div>
              </div>
              <div class="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                <div class="md:col-span-6">
                  <input data-bind="services.${idx}.shortDesc" type="text" value="${esc(srv.shortDesc)}" placeholder="Short card & Mega Menu summary" class="${INPUT_CLS} text-xs" />
                </div>
                <div class="md:col-span-6 flex items-center gap-2">
                  <img id="srv-prev-${idx}" src="${esc(srv.image || '/images/law-desk-gavel.jpg')}" class="w-12 h-10 rounded-lg object-cover border border-slate-200 shrink-0" />
                  <input id="srv-img-${idx}" data-bind="services.${idx}.image" type="text" value="${esc(srv.image || '/images/law-desk-gavel.jpg')}" class="${INPUT_CLS} text-xs" />
                  <label class="px-3 py-2.5 rounded-xl bg-blue-50 border border-blue-200 text-brand text-xs font-bold cursor-pointer shrink-0 inline-flex items-center gap-1">${icon('Upload', 'w-3.5 h-3.5')} Upload<input data-upload-target="services.${idx}.image" data-upload-input="srv-img-${idx}" data-upload-preview="srv-prev-${idx}" type="file" accept="image/*" class="hidden" /></label>
                </div>
              </div>
              <textarea data-bind="services.${idx}.fullDesc" rows="2" placeholder="Full detailed service description" class="${INPUT_CLS} text-xs">${esc(srv.fullDesc)}</textarea>
              <div>
                <label class="${LABEL_CLS}">Key Deliverables (one per line)</label>
                <textarea data-srv-features="${idx}" rows="3" class="${INPUT_CLS} text-xs">${esc((srv.features || []).join('\n'))}</textarea>
              </div>
            </div>
          `).join('')}

          <div class="pt-4 space-y-3">
            <div class="flex justify-between items-center">
              <h3 class="font-legal text-lg font-bold text-slate-900">Frequently Asked Legal Questions (FAQs)</h3>
              <button id="add-faq-btn" class="btn-gold px-4 py-2 rounded-xl text-xs inline-flex items-center gap-1">${icon('Plus', 'w-4 h-4')} Add FAQ</button>
            </div>
            ${(d.faqs || []).map((faq, idx) => `
              <div class="${CARD_CLS} p-4 space-y-2.5">
                <div class="flex gap-2">
                  <input data-bind="faqs.${idx}.question" type="text" value="${esc(faq.question)}" class="${INPUT_CLS} font-bold" />
                  <button data-del-faq="${esc(faq.id)}" class="px-3.5 py-2 rounded-xl bg-red-50 text-red-600 text-xs font-bold">${icon('Trash2', 'w-4 h-4')}</button>
                </div>
                <textarea data-bind="faqs.${idx}.answer" rows="2" class="${INPUT_CLS} text-xs">${esc(faq.answer)}</textarea>
              </div>
            `).join('')}
          </div>
        </div>`;
    }

    // 8. CASES (Now with individual Case Photo Uploader too!)
    if (state.activeTab === 'cases') {
      return `
        <div class="space-y-4">
          <div class="flex justify-between items-center">
            <h3 class="font-legal text-lg font-bold text-slate-900">Notable Case Studies, Outcomes &amp; Photos</h3>
            <button id="add-case-btn" class="btn-gold px-4 py-2 rounded-xl text-xs inline-flex items-center gap-1.5">${icon('Plus', 'w-4 h-4')} Add Case Study</button>
          </div>
          ${(d.cases || []).map((c, idx) => `
            <div class="${CARD_CLS} space-y-3">
              <div class="grid grid-cols-1 md:grid-cols-4 gap-3">
                <input data-bind="cases.${idx}.title" type="text" value="${esc(c.title)}" class="${INPUT_CLS} md:col-span-2 font-bold" />
                <select data-bind="cases.${idx}.categoryId" class="${INPUT_CLS}">
                  ${(d.categories || []).map(cat => `<option value="${esc(cat.id)}" ${c.categoryId === cat.id ? 'selected' : ''}>${esc(cat.name)}</option>`).join('')}
                </select>
                <button data-del-case="${esc(c.id)}" class="px-3 py-2 rounded-xl bg-red-50 text-red-600 text-xs font-bold inline-flex items-center justify-center gap-1">${icon('Trash2', 'w-3.5 h-3.5')} Delete</button>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-4 gap-3 items-center">
                <input data-bind="cases.${idx}.outcome" type="text" value="${esc(c.outcome)}" placeholder="Outcome Badge" class="${INPUT_CLS} text-xs" />
                <input data-bind="cases.${idx}.year" type="text" value="${esc(c.year)}" placeholder="Year" class="${INPUT_CLS} text-xs" />
                <input data-bind="cases.${idx}.clientType" type="text" value="${esc(c.clientType)}" placeholder="Client Type" class="${INPUT_CLS} text-xs" />
                <div class="flex items-center gap-1.5">
                  <img id="case-prev-${idx}" src="${esc(c.image || '/images/law-desk-gavel.jpg')}" class="w-10 h-9 rounded-lg object-cover border border-slate-200 shrink-0" />
                  <input id="case-img-${idx}" data-bind="cases.${idx}.image" type="text" value="${esc(c.image || '/images/law-desk-gavel.jpg')}" class="${INPUT_CLS} text-xs py-2" />
                  <label class="px-2.5 py-2 rounded-xl bg-blue-50 border border-blue-200 text-brand text-xs font-bold cursor-pointer shrink-0">${icon('Upload', 'w-3.5 h-3.5')}<input data-upload-target="cases.${idx}.image" data-upload-input="case-img-${idx}" data-upload-preview="case-prev-${idx}" type="file" accept="image/*" class="hidden" /></label>
                </div>
              </div>
              <textarea data-bind="cases.${idx}.summary" rows="2" placeholder="Case Summary" class="${INPUT_CLS} text-xs">${esc(c.summary)}</textarea>
              <textarea data-bind="cases.${idx}.strategy" rows="2" placeholder="Legal Strategy" class="${INPUT_CLS} text-xs">${esc(c.strategy || '')}</textarea>
              <textarea data-bind="cases.${idx}.result" rows="2" placeholder="Final Outcome" class="${INPUT_CLS} text-xs">${esc(c.result)}</textarea>
            </div>
          `).join('')}
        </div>`;
    }

    // 9. HEADER, MEGA MENU & FOOTER
    if (state.activeTab === 'header-footer') {
      return `
        <div class="space-y-6">
          <div class="${CARD_CLS} space-y-4">
            <h3 class="font-legal text-lg font-bold text-slate-900 flex items-center gap-2">${icon('PanelTop', 'w-5 h-5 text-gold')} Header, Brand Name &amp; Mega Menu Controls</h3>
            <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div><label class="${LABEL_CLS}">Site Name</label><input data-bind="settings.siteName" type="text" value="${esc(d.settings.siteName)}" class="${INPUT_CLS}" /></div>
              <div><label class="${LABEL_CLS}">Tagline</label><input data-bind="settings.tagline" type="text" value="${esc(d.settings.tagline)}" class="${INPUT_CLS}" /></div>
              <div><label class="${LABEL_CLS}">Header CTA Button</label><input data-bind="header.ctaLabel" type="text" value="${esc(d.header.ctaLabel)}" class="${INPUT_CLS}" /></div>
            </div>

            <div class="pt-2 space-y-2">
              <p class="text-xs font-bold text-slate-700">Top Navigation Menu Items (Show/Hide, Rename, Icon &amp; Mega Menu Dropdown)</p>
              <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                ${(d.header.navLinks || []).map((nav, idx) => `
                  <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <div class="flex items-center gap-2">
                      <input data-bind-check="header.navLinks.${idx}.visible" type="checkbox" class="w-4 h-4 accent-[#1B365D]" ${nav.visible !== false ? 'checked' : ''} />
                      <span class="w-7 h-7 rounded-lg bg-brand text-gold-light flex items-center justify-center shrink-0">${icon(nav.icon || 'Scale', 'w-3.5 h-3.5')}</span>
                      <input data-bind="header.navLinks.${idx}.label" type="text" value="${esc(nav.label)}" class="flex-1 bg-white px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-bold text-slate-900" />
                    </div>
                    <select data-bind="header.navLinks.${idx}.icon" data-rerender="1" class="w-full px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-[11px] text-slate-700">
                      ${AVAILABLE_ICONS.map(ic => `<option value="${ic}" ${(nav.icon || 'Scale') === ic ? 'selected' : ''}>Menu Icon: ${ic}</option>`).join('')}
                    </select>
                    ${(nav.href === '/services' || nav.href === '/cases' || nav.href === '/blog') ? `
                      <label class="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700 cursor-pointer pt-0.5">
                        <input data-bind-check="header.navLinks.${idx}.hasDropdown" type="checkbox" class="w-3.5 h-3.5" ${nav.hasDropdown !== false ? 'checked' : ''} />
                        Enable Mega Menu Dropdown
                      </label>` : ''}
                  </div>
                `).join('')}
              </div>
            </div>
          </div>

          <div class="${CARD_CLS} space-y-5">
            <h3 class="font-legal text-lg font-bold text-slate-900">Footer Content, Links, Socials &amp; Developed By</h3>
            <div><label class="${LABEL_CLS}">Footer Brand Description</label><textarea data-bind="footer.brandDescription" rows="2" class="${INPUT_CLS}">${esc(d.footer.brandDescription)}</textarea></div>

            <div class="space-y-2">
              <div class="flex items-center justify-between">
                <label class="${LABEL_CLS} mb-0">Footer Quick Links</label>
                <button id="add-fl-btn" class="text-xs font-bold text-brand underline">+ Add Link</button>
              </div>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                ${(d.footer.quickLinks || []).map((fl, idx) => `
                  <div class="flex gap-2">
                    <input data-bind="footer.quickLinks.${idx}.label" type="text" value="${esc(fl.label)}" class="${INPUT_CLS} py-2 text-xs" />
                    <input data-bind="footer.quickLinks.${idx}.href" type="text" value="${esc(fl.href)}" class="w-28 px-2.5 py-2 rounded-xl bg-slate-50 border border-slate-300 text-xs font-mono text-brand" />
                    <button data-del-fl="${esc(fl.id)}" class="px-3 rounded-xl bg-red-50 text-red-600 text-xs font-bold">X</button>
                  </div>
                `).join('')}
              </div>
            </div>

            <div class="space-y-2">
              <div class="flex items-center justify-between">
                <label class="${LABEL_CLS} mb-0">Footer Practice Area Links</label>
                <button id="add-pl-btn" class="text-xs font-bold text-brand underline">+ Add Practice Link</button>
              </div>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                ${(d.footer.practiceLinks || []).map((pl, idx) => `
                  <div class="flex gap-2">
                    <input data-bind="footer.practiceLinks.${idx}.label" type="text" value="${esc(pl.label)}" class="${INPUT_CLS} py-2 text-xs" />
                    <input data-bind="footer.practiceLinks.${idx}.href" type="text" value="${esc(pl.href)}" class="w-28 px-2.5 py-2 rounded-xl bg-slate-50 border border-slate-300 text-xs font-mono text-brand" />
                    <button data-del-pl="${esc(pl.id)}" class="px-3 rounded-xl bg-red-50 text-red-600 text-xs font-bold">X</button>
                  </div>
                `).join('')}
              </div>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div><label class="${LABEL_CLS}">Facebook URL</label><input data-bind="footer.socials.facebook" type="text" value="${esc(d.footer.socials?.facebook || '')}" class="${INPUT_CLS}" /></div>
              <div><label class="${LABEL_CLS}">WhatsApp Link</label><input data-bind="footer.socials.whatsapp" type="text" value="${esc(d.footer.socials?.whatsapp || '')}" class="${INPUT_CLS}" /></div>
              <div><label class="${LABEL_CLS}">LinkedIn URL</label><input data-bind="footer.socials.linkedin" type="text" value="${esc(d.footer.socials?.linkedin || '')}" class="${INPUT_CLS}" /></div>
              <div><label class="${LABEL_CLS}">YouTube URL</label><input data-bind="footer.socials.youtube" type="text" value="${esc(d.footer.socials?.youtube || '')}" class="${INPUT_CLS}" /></div>
              <div><label class="${LABEL_CLS}">Copyright Text</label><input data-bind="footer.copyright" type="text" value="${esc(d.footer.copyright)}" class="${INPUT_CLS}" /></div>
              <div><label class="${LABEL_CLS}">Legal Disclaimer</label><input data-bind="footer.disclaimer" type="text" value="${esc(d.footer.disclaimer)}" class="${INPUT_CLS}" /></div>
            </div>

            <div class="mt-4 pt-5 border-t border-slate-200 space-y-4">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <h4 class="font-legal text-base font-bold text-slate-900 flex items-center gap-2">
                  ${icon('Sparkles', 'w-4 h-4 text-gold')} Developed By Credit (ফুটারের একদম নিচে)
                </h4>
                <label class="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                  <input data-bind-check="footer.developedBy.visible" type="checkbox" class="w-4 h-4" ${d.footer.developedBy?.visible !== false ? 'checked' : ''} />
                  Show "Developed by" Credit
                </label>
              </div>
              <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div><label class="${LABEL_CLS}">Prefix Label</label><input data-bind="footer.developedBy.label" type="text" value="${esc(d.footer.developedBy?.label || 'Developed by')}" class="${INPUT_CLS}" /></div>
                <div><label class="${LABEL_CLS}">Developer Name (এডিট করুন)</label><input data-bind="footer.developedBy.name" type="text" value="${esc(d.footer.developedBy?.name || 'R I Antor')}" class="${INPUT_CLS} font-bold" /></div>
                <div><label class="${LABEL_CLS}">Target Website / Page Link</label><input data-bind="footer.developedBy.url" type="text" value="${esc(d.footer.developedBy?.url || 'https://antor.page.gd/')}" class="${INPUT_CLS}" /></div>
              </div>
              <label class="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer">
                <input data-bind-check="footer.developedBy.openInNewTab" type="checkbox" class="w-4 h-4" ${d.footer.developedBy?.openInNewTab !== false ? 'checked' : ''} />
                Open external website link in a new tab
              </label>
            </div>
          </div>
        </div>`;
    }

    // 10. CLIENT INBOX
    if (state.activeTab === 'inbox') {
      const all = d.inquiries || [];
      const list = state.inboxFilter === 'unread' ? all.filter(i => i.status === 'unread') : all;

      return `
        <div class="space-y-4">
          <div class="flex items-center gap-2">
            <button data-inq-filter="all" class="px-4 py-2 rounded-xl text-xs font-bold ${state.inboxFilter === 'all' ? 'btn-brand' : 'bg-white border border-slate-200 text-slate-700'}">All Messages (${all.length})</button>
            <button data-inq-filter="unread" class="px-4 py-2 rounded-xl text-xs font-bold ${state.inboxFilter === 'unread' ? 'btn-brand' : 'bg-white border border-slate-200 text-slate-700'}">Unread (${unreadCount})</button>
          </div>

          ${!list.length ? `<div class="${CARD_CLS} text-center text-slate-500 py-12">No messages in this view.</div>` : list.map(inq => {
            const digits = String(inq.phone || '').replace(/[^0-9]/g, '');
            const waLink = `https://wa.me/${digits.startsWith('88') ? digits : '88' + digits}`;
            return `
              <div class="bg-white rounded-2xl border ${inq.status === 'unread' ? 'border-[var(--accent-gold)]' : 'border-slate-200'} p-5 space-y-2.5">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex items-center gap-2 flex-wrap">
                    <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase bg-blue-50 text-brand">${esc(inq.type)}</span>
                    <span class="font-bold text-slate-900 text-sm">${esc(inq.name)}</span>
                    <span class="text-xs text-slate-500 font-medium">(${esc(inq.phone)})</span>
                    ${inq.status === 'unread' ? '<span class="px-2 py-0.5 rounded-full text-[10px] bg-emerald-100 text-emerald-700 font-bold">NEW</span>' : ''}
                    ${inq.whatsappStatus === 'sent' ? '<span class="px-2 py-0.5 rounded-full text-[10px] bg-emerald-700 text-white font-bold">WhatsApp Auto-Sent ✓</span>' : (inq.whatsappStatus === 'failed' ? `<span title="${esc(inq.whatsappDetail || '')}" class="px-2 py-0.5 rounded-full text-[10px] bg-red-100 text-red-700 font-bold">WA Failed</span>` : '<span class="px-2 py-0.5 rounded-full text-[10px] bg-slate-200 text-slate-700 font-bold">Saved in Inbox</span>')}
                  </div>
                  <div class="flex items-center gap-2">
                    ${inq.status === 'unread' ? `<button data-read-inq="${esc(inq.id)}" class="px-3 py-1.5 rounded-lg bg-slate-100 text-xs font-bold text-slate-700">Mark Read</button>` : ''}
                    <a href="${esc(waLink)}" target="_blank" rel="noreferrer" class="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1">${icon('MessageCircle', 'w-3.5 h-3.5')} WhatsApp Reply</a>
                    <button data-del-inq="${esc(inq.id)}" class="p-1.5 rounded-lg bg-red-50 text-red-600">${icon('Trash2', 'w-4 h-4')}</button>
                  </div>
                </div>
                <p class="text-xs font-semibold text-gold">Topic: ${esc(inq.service)} ${inq.preferredDate ? '• Preferred Date: ' + esc(inq.preferredDate) : ''}</p>
                ${inq.subject ? `<p class="text-xs font-bold text-slate-800">Subject: ${esc(inq.subject)}</p>` : ''}
                <p class="text-sm text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-200">${esc(inq.message)}</p>
              </div>`;
          }).join('')}
        </div>`;
    }

    // 11. SETTINGS & THEME
    const currentTheme = d.settings.accentTheme || 'editorial-gold';
    const themes = window.TTD_THEMES || {};

    return `
      <div class="space-y-6">
        <div class="${CARD_CLS} space-y-4">
          <h3 class="font-legal text-lg font-bold text-slate-900 flex items-center gap-2">${icon('Palette', 'w-5 h-5 text-gold')} Website Color Theme</h3>
          <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
            ${Object.keys(themes).map(key => {
              const t = themes[key];
              const selected = currentTheme === key;
              return `
                <button data-pick-theme="${key}" class="p-4 rounded-2xl border-2 text-left ${selected ? 'border-[var(--accent-gold)] bg-amber-50/40' : 'border-slate-200 bg-white'}">
                  <div class="flex items-center gap-2 mb-3">
                    <span class="w-7 h-7 rounded-full border border-black/10" style="background:${t.heroBg}"></span>
                    <span class="w-7 h-7 rounded-full border border-black/10" style="background:${t.gold}"></span>
                    <span class="w-7 h-7 rounded-full border border-black/10" style="background:${t.secTrusted}"></span>
                    ${selected ? `<span class="ml-auto text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">Active</span>` : ''}
                  </div>
                  <p class="font-bold text-sm text-slate-900">${esc(t.name)}</p>
                  <p class="text-xs text-slate-500 mt-0.5">${esc(t.desc)}</p>
                </button>`;
            }).join('')}
          </div>
        </div>

        <!-- GITHUB + VERCEL PERMANENT AUTO-SYNC -->
        ${(() => {
          const p = d._persistence || {};
          const storedGh = getStoredGitHubCfg();
          const activeRepo = p.githubRepo || storedGh.repo || '';
          const activeBranch = p.githubBranch || storedGh.branch || 'main';
          const isEnvSynced = Boolean(p.githubConfigured && p.githubSource === 'vercel_env');
          const isSynced = isPermanentSyncActive();
          return `
            <div id="github-vercel-sync-card" class="${CARD_CLS} space-y-4 border-2 ${isSynced ? 'border-emerald-300 bg-gradient-to-br from-emerald-50/60 via-white to-slate-50' : 'border-amber-300 bg-gradient-to-br from-amber-50/70 via-white to-slate-50'}">
              <div class="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
                <div>
                  <h3 class="font-legal text-lg font-bold text-slate-900 flex items-center gap-2">
                    ${icon('Globe', 'w-5 h-5 text-brand')} GitHub + Vercel Permanent Storage (পরিবর্তন স্থায়ী করার সিস্টেম)
                  </h3>
                  <p class="text-xs text-slate-600 mt-1">
                    Vercel সার্ভারলেস হোস্টিংয়ে আপনার সব পরিবর্তন (টেক্সট, ছবি, লোগো, GA4, Meta Pixel, পাসওয়ার্ড) যেন কখনো হারিয়ে না যায় এবং সরাসরি আপনার GitHub রিপোজিটরিতে স্থায়ীভাবে সেভ হয়, সেজন্য নিচের GitHub Sync চালু রাখুন।
                  </p>
                </div>
                <span class="px-3 py-1 rounded-full text-[11px] font-extrabold ${isSynced ? 'bg-emerald-100 text-emerald-900 border border-emerald-300' : 'bg-amber-100 text-amber-950 border border-amber-300'}">
                  ${isEnvSynced ? 'Vercel Env GitHub Sync Active ✓' : (isSynced ? 'GitHub Auto-Sync Active ✓' : 'Action Needed: Connect GitHub')}
                </span>
              </div>

              ${isEnvSynced ? `
                <div class="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 font-semibold">
                  ✓ আপনার Vercel Environment Variables থেকে <strong>${esc(activeRepo)}</strong> (<code>${esc(activeBranch)}</code>) রিপোজিটরি যুক্ত আছে। এখন যেকোনো পরিবর্তন সেভ করলে অটোমেটিক GitHub-এ কমিট ও Vercel-এ স্থায়ীভাবে সেভ হবে।
                </div>
              ` : `
                <form id="github-sync-form" class="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-end">
                  <div class="md:col-span-4">
                    <label class="${LABEL_CLS}">GitHub Repository (username/repo) *</label>
                    <input required name="ghRepo" type="text" value="${esc(activeRepo)}" placeholder="e.g. riaantor/tax-and-tech-legal" class="${INPUT_CLS} font-mono text-xs bg-white" />
                  </div>
                  <div class="md:col-span-2">
                    <label class="${LABEL_CLS}">Branch *</label>
                    <input required name="ghBranch" type="text" value="${esc(activeBranch)}" placeholder="main" class="${INPUT_CLS} font-mono text-xs bg-white" />
                  </div>
                  <div class="md:col-span-4">
                    <label class="${LABEL_CLS}">GitHub Personal Access Token (Contents: Read &amp; Write) *</label>
                    <input required name="ghToken" type="password" value="${esc(storedGh.token)}" placeholder="ghp_xxxxxxxxxxxx বা github_pat_..." class="${INPUT_CLS} font-mono text-xs bg-white" />
                  </div>
                  <div class="md:col-span-2">
                    <button type="submit" id="save-gh-sync-btn" class="w-full btn-brand py-2.5 px-3 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5">
                      ${icon('CheckCircle2', 'w-4 h-4 text-gold-light')} <span>Save &amp; Sync</span>
                    </button>
                  </div>
                </form>
                <p class="text-[11px] text-slate-600 leading-relaxed">
                  <strong>টিপস:</strong> স্থায়ীভাবে সব ডিভাইসে চালু রাখতে Vercel Project &rarr; <strong>Settings &rarr; Environment Variables</strong>-এ <code>GITHUB_TOKEN</code>, <code>GITHUB_REPO</code> (<code>username/repo</code>) এবং <code>GITHUB_BRANCH</code> (<code>main</code>) যোগ করে Redeploy দিন।
                </p>
              `}
            </div>
          `;
        })()}

        <!-- WEBSITE LOGO & FAVICON SETTINGS -->
        <div class="${CARD_CLS} space-y-4 border-2 border-amber-200 bg-gradient-to-br from-amber-50/40 via-white to-slate-50">
          <div class="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
            <div>
              <h3 class="font-legal text-lg font-bold text-slate-900 flex items-center gap-2">
                ${icon('ShieldCheck', 'w-5 h-5 text-gold')} Website Logo &amp; Browser Favicon (সাইটের লোগো)
              </h3>
              <p class="text-xs text-slate-600 mt-1">
                হেডার, ফুটার, অ্যাডমিন প্যানেল এবং ব্রাউজার ট্যাবে দেখানোর জন্য আপনার কাস্টম লোগো (PNG, SVG, WEBP, JPG) আপলোড করুন অথবা ডিফল্ট চেম্বার লোগো ব্যবহার করুন।
              </p>
            </div>
            <button type="button" id="reset-default-logo-btn" class="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-xs font-bold text-slate-800">
              Reset Default Crest Logo
            </button>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
            <div class="md:col-span-4 flex flex-col items-center justify-center p-5 rounded-2xl bg-hero border border-slate-800 text-center space-y-2">
              <img id="prev-site-logo" src="${esc(d.settings.logoUrl || '/images/site-logo.svg')}" alt="Site Logo Preview" class="w-20 h-20 object-contain rounded-xl" />
              <p class="font-legal text-sm font-bold text-white">${esc(d.settings.siteName || 'Tax & Tech Legal')}</p>
              <p class="text-[11px] text-gold-light">${esc(d.settings.tagline || '')}</p>
            </div>
            <div class="md:col-span-8 space-y-3">
              <div>
                <label class="${LABEL_CLS}">Logo Image URL or Data URI</label>
                <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <input id="inp-site-logo" data-bind="settings.logoUrl" type="text" value="${esc(d.settings.logoUrl || '/images/site-logo.svg')}" placeholder="/images/site-logo.svg" class="${INPUT_CLS} font-mono text-xs" />
                  <label class="px-4 py-2.5 rounded-xl bg-hero text-white text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-2 shrink-0">
                    ${icon('Upload', 'w-4 h-4 text-gold-light')} Upload Logo
                    <input data-upload-target="settings.logoUrl" data-upload-input="inp-site-logo" data-upload-preview="prev-site-logo" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif" class="hidden" />
                  </label>
                </div>
              </div>
              <p class="text-[11px] text-slate-500">
                পরামর্শ: স্বচ্ছ ব্যাকগ্রাউন্ডের (Transparent PNG বা SVG, 256×256px) লোগো সবচেয়ে ভালো দেখাবে। আপলোড করার পর উপরে <strong>Save Changes</strong> ক্লিক করুন।
              </p>
            </div>
          </div>
        </div>

        <div class="${CARD_CLS} space-y-4">
          <h3 class="font-legal text-lg font-bold text-slate-900 flex items-center gap-2">${icon('Settings', 'w-5 h-5 text-gold')} Chamber Contact, Fee, SEO &amp; Login Security</h3>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div><label class="${LABEL_CLS}">Advocate Name</label><input data-bind="settings.advocateName" type="text" value="${esc(d.settings.advocateName)}" class="${INPUT_CLS}" /></div>
            <div><label class="${LABEL_CLS}">WhatsApp / Phone Number</label><input data-bind="settings.whatsappNumber" type="text" value="${esc(d.settings.whatsappNumber)}" class="${INPUT_CLS}" /></div>
            <div><label class="${LABEL_CLS}">Formatted Phone Display</label><input data-bind="settings.phoneDisplay" type="text" value="${esc(d.settings.phoneDisplay)}" class="${INPUT_CLS}" /></div>
            <div><label class="${LABEL_CLS}">Email Address</label><input data-bind="settings.email" type="email" value="${esc(d.settings.email)}" class="${INPUT_CLS}" /></div>
            <div><label class="${LABEL_CLS}">Office Hours</label><input data-bind="settings.officeHours" type="text" value="${esc(d.settings.officeHours)}" class="${INPUT_CLS}" /></div>
            <div><label class="${LABEL_CLS}">Home District</label><input data-bind="settings.homeDistrict" type="text" value="${esc(d.settings.homeDistrict || '')}" class="${INPUT_CLS}" /></div>
            <div><label class="${LABEL_CLS}">Education / Qualifications</label><input data-bind="settings.education" type="text" value="${esc(d.settings.education || '')}" class="${INPUT_CLS}" /></div>
            <div><label class="${LABEL_CLS}">Consultation Fee (পরামর্শ ফি)</label><input data-bind="settings.consultationFee" type="text" value="${esc(d.settings.consultationFee || '১০০০ টাকা')}" class="${INPUT_CLS} font-bold" /></div>
            <div class="md:col-span-2"><label class="${LABEL_CLS}">Consultation Fee Display Note</label><input data-bind="settings.consultationFeeNote" type="text" value="${esc(d.settings.consultationFeeNote || '')}" class="${INPUT_CLS}" /></div>
            <div class="md:col-span-2"><label class="${LABEL_CLS}">Chamber 1 — Judge Court Address</label><input data-bind="settings.officeAddress" type="text" value="${esc(d.settings.officeAddress)}" class="${INPUT_CLS}" /></div>
            <div class="md:col-span-2"><label class="${LABEL_CLS}">Chamber 2 — Farmgate / Evening Chamber</label><input data-bind="settings.secondChamber" type="text" value="${esc(d.settings.secondChamber || '')}" class="${INPUT_CLS}" /></div>
            <div><label class="${LABEL_CLS}">SEO Page Title</label><input data-bind="settings.seoTitle" type="text" value="${esc(d.settings.seoTitle)}" class="${INPUT_CLS}" /></div>
            <div><label class="${LABEL_CLS}">Hero Play Now Video URL (Google Drive / YouTube / Facebook / MP4)</label><input data-bind="settings.introVideoUrl" type="text" value="${esc(d.settings.introVideoUrl || '')}" placeholder="https://drive.google.com/file/d/.../view" class="${INPUT_CLS}" /></div>
            <div><label class="${LABEL_CLS}">Direct WhatsApp Call Link (Optional — leave blank for wa.me)</label><input data-bind="settings.whatsappCallLink" type="text" value="${esc(d.settings.whatsappCallLink || '')}" placeholder="https://call.whatsapp.com/voice/..." class="${INPUT_CLS}" /></div>
          </div>
        </div>

        <!-- SECURE ADMIN CREDENTIALS & BRUTE-FORCE PROTECTED LOGIN SETTINGS -->
        <div class="${CARD_CLS} space-y-5 border-2 border-slate-300">
          <div class="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
            <div>
              <h3 class="font-legal text-lg font-bold text-slate-900 flex items-center gap-2">
                ${icon('Lock', 'w-5 h-5 text-brand')} Admin Login Credentials &amp; Security (ইউজারনেম ও পাসওয়ার্ড পরিবর্তন)
              </h3>
              <p class="text-xs text-slate-600 mt-1">
                পাসওয়ার্ড সার্ভারে <strong>Bcrypt Hash</strong> আকারে এনক্রিপ্টেড থাকে এবং ৫ বার ভুল চেষ্টায় অটোমেটিক ১৫ মিনিট ব্রুট-ফোর্স লকআউট চালু রয়েছে।
              </p>
            </div>
            <span class="px-3 py-1 rounded-full text-[11px] font-extrabold bg-emerald-50 text-emerald-800 border border-emerald-200">
              Bcrypt + Brute-Force Guard Active
            </span>
          </div>

          ${d.settings.mustChangeDefaultPassword ? `
            <div class="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs font-semibold flex items-center gap-2.5">
              ${icon('ShieldAlert', 'w-4 h-4 text-amber-700 shrink-0')}
              <span>নিরাপত্তা সতর্কতা: আপনি এখনো ডিফল্ট পাসওয়ার্ড (<code>1234</code>) ব্যবহার করছেন। অনুগ্রহ করে নিচ থেকে নতুন ইউজারনেম ও শক্তিশালী পাসওয়ার্ড সেট করুন।</span>
            </div>
          ` : ''}

          <form id="change-credentials-form" class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label class="${LABEL_CLS}">Current Password (বর্তমান পাসওয়ার্ড) *</label>
              <input required name="currentPassword" type="password" autocomplete="current-password" placeholder="বর্তমান পাসওয়ার্ড দিন" class="${INPUT_CLS}" />
            </div>
            <div>
              <label class="${LABEL_CLS}">New Admin Username (নতুন ইউজারনেম) *</label>
              <input required name="newUsername" type="text" minlength="4" maxlength="40" value="${esc(d.settings.adminUsername || 'smtamim')}" placeholder="admin" class="${INPUT_CLS} font-mono font-bold" />
            </div>
            <div>
              <label class="${LABEL_CLS}">New Password (কমপক্ষে ৮ অক্ষর) *</label>
              <input required name="newPassword" type="password" minlength="8" autocomplete="new-password" placeholder="নতুন শক্তিশালী পাসওয়ার্ড" class="${INPUT_CLS}" />
            </div>
            <div>
              <label class="${LABEL_CLS}">Confirm New Password (পুনরায় নতুন পাসওয়ার্ড) *</label>
              <input required name="confirmPassword" type="password" minlength="8" autocomplete="new-password" placeholder="আবার নতুন পাসওয়ার্ড দিন" class="${INPUT_CLS}" />
            </div>
            <div class="md:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-1">
              <p class="text-[11px] text-slate-500">পরিবর্তন সেভ করলে পুরোনো সব লগইন সেশন বাতিল হয়ে নতুন সিকিউর টোকেন চালু হবে। (Vercel-এ স্থায়ী ব্যাকআপের জন্য পরিবর্তনের পর Full Site .zip ডাউনলোড বা KV/Env সেট করতে পারবেন)</p>
              <button type="submit" id="save-creds-btn" class="btn-brand px-5 py-2.5 rounded-xl text-xs sm:text-sm inline-flex items-center gap-2">
                ${icon('ShieldCheck', 'w-4 h-4 text-gold-light')} <span>Update Username &amp; Password</span>
              </button>
            </div>
          </form>
        </div>

        <!-- SILENT AUTOMATIC DIRECT WHATSAPP DELIVERY SETTINGS -->
        <div class="${CARD_CLS} space-y-5 border-2 border-emerald-200">
          <div class="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
            <div>
              <h3 class="font-legal text-lg font-bold text-slate-900 flex items-center gap-2">
                ${icon('MessageCircle', 'w-5 h-5 text-emerald-700')} Silent Auto-WhatsApp Delivery (অটোমেটিক WhatsApp মেসেজ)
              </h3>
              <p class="text-xs text-slate-600 mt-1">ভিজিটর ফর্ম সাবমিট করলে স্ক্রিনে শুধু <strong>Submit Done</strong> দেখাবে, আর সার্ভার থেকে অটোমেটিক আপনার WhatsApp-এ মেসেজ চলে যাবে।</p>
            </div>
            <label class="inline-flex items-center gap-2 text-xs font-bold text-emerald-900 bg-emerald-50 border border-emerald-200 px-3.5 py-2 rounded-xl cursor-pointer">
              <input data-bind-check="settings.waAutoEnabled" type="checkbox" class="w-4 h-4 accent-emerald-700" ${d.settings.waAutoEnabled !== false ? 'checked' : ''} />
              Enable Auto-WhatsApp
            </label>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label class="${LABEL_CLS}">Receiver WhatsApp Number (with 880)</label>
              <input data-bind="settings.waTargetNumber" type="text" value="${esc(d.settings.waTargetNumber || '8801776754726')}" placeholder="8801776754726" class="${INPUT_CLS} font-mono font-bold" />
            </div>
            <div>
              <label class="${LABEL_CLS}">WhatsApp Server Gateway</label>
              <select data-bind="settings.waProvider" data-rerender="1" class="${INPUT_CLS} font-bold">
                <option value="callmebot" ${(d.settings.waProvider || 'callmebot') === 'callmebot' ? 'selected' : ''}>CallMeBot (100% Free — ৩০ সেকেন্ডে চালু করুন)</option>
                <option value="meta" ${d.settings.waProvider === 'meta' ? 'selected' : ''}>Meta WhatsApp Cloud API (Official Business)</option>
                <option value="ultramsg" ${d.settings.waProvider === 'ultramsg' ? 'selected' : ''}>UltraMsg WhatsApp Gateway</option>
                <option value="webhook" ${d.settings.waProvider === 'webhook' ? 'selected' : ''}>Custom Webhook (Make / n8n / Zapier / Evolution)</option>
              </select>
            </div>
          </div>

          ${(d.settings.waProvider || 'callmebot') === 'callmebot' ? `
            <div class="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-3">
              <p class="text-xs font-extrabold text-emerald-900">৩০ সেকেন্ডে ফ্রি CallMeBot API Key চালু করার নিয়ম:</p>
              <ol class="text-xs text-slate-800 space-y-1 list-decimal pl-5">
                <li>আপনার ফোন (<strong>01776754726</strong>) থেকে <strong>+34 644 71 98 38</strong> নম্বরটি সেভ করুন।</li>
                <li>WhatsApp-এ ওই নম্বরে লিখুন: <code class="px-1.5 py-0.5 rounded bg-white border border-emerald-300 font-mono font-bold">I allow callmebot to send me messages</code></li>
                <li>২ সেকেন্ডের মধ্যে CallMeBot আপনাকে একটি <strong>API Key</strong> দেবে — সেটি নিচে বসিয়ে <strong>Save Changes</strong> ক্লিক করুন!</li>
              </ol>
              <div>
                <label class="${LABEL_CLS}">CallMeBot API Key ${d.settings._waSecretsConfigured?.waCallmebotKey ? '<span class="text-emerald-700">(Configured ✓)</span>' : ''}</label>
                <input data-bind="settings.waCallmebotKey" type="text" value="${esc(d.settings.waCallmebotKey || '')}" placeholder="e.g. 1234567" class="${INPUT_CLS} font-mono bg-white" />
              </div>
            </div>
          ` : ''}

          ${d.settings.waProvider === 'meta' ? `
            <div class="p-4 rounded-xl bg-blue-50 border border-blue-200 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label class="${LABEL_CLS}">Meta Phone Number ID</label>
                <input data-bind="settings.waMetaPhoneId" type="text" value="${esc(d.settings.waMetaPhoneId || '')}" placeholder="e.g. 109283746501234" class="${INPUT_CLS} font-mono bg-white" />
              </div>
              <div>
                <label class="${LABEL_CLS}">Meta Permanent Access Token ${d.settings._waSecretsConfigured?.waMetaToken ? '<span class="text-emerald-700">(Configured ✓)</span>' : ''}</label>
                <input data-bind="settings.waMetaToken" type="password" value="${esc(d.settings.waMetaToken || '')}" placeholder="EAAG..." class="${INPUT_CLS} font-mono bg-white" />
              </div>
            </div>
          ` : ''}

          ${d.settings.waProvider === 'ultramsg' ? `
            <div class="p-4 rounded-xl bg-amber-50 border border-amber-200 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label class="${LABEL_CLS}">UltraMsg Instance ID</label>
                <input data-bind="settings.waUltramsgInstance" type="text" value="${esc(d.settings.waUltramsgInstance || '')}" placeholder="e.g. instance98765" class="${INPUT_CLS} font-mono bg-white" />
              </div>
              <div>
                <label class="${LABEL_CLS}">UltraMsg Token ${d.settings._waSecretsConfigured?.waUltramsgToken ? '<span class="text-emerald-700">(Configured ✓)</span>' : ''}</label>
                <input data-bind="settings.waUltramsgToken" type="password" value="${esc(d.settings.waUltramsgToken || '')}" placeholder="your-token" class="${INPUT_CLS} font-mono bg-white" />
              </div>
            </div>
          ` : ''}

          ${d.settings.waProvider === 'webhook' ? `
            <div class="p-4 rounded-xl bg-purple-50 border border-purple-200 space-y-2">
              <label class="${LABEL_CLS}">Custom Webhook URL (POST JSON with phone, message, inquiry)</label>
              <input data-bind="settings.waWebhookUrl" type="text" value="${esc(d.settings.waWebhookUrl || '')}" placeholder="https://hook.eu1.make.com/..." class="${INPUT_CLS} font-mono bg-white" />
            </div>
          ` : ''}

          <div class="flex flex-wrap items-center justify-between gap-3 pt-2">
            <label class="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
              <input data-bind-check="settings.emailNotifyEnabled" type="checkbox" class="w-4 h-4 accent-[#1B365D]" ${d.settings.emailNotifyEnabled !== false ? 'checked' : ''} />
              Also send backup email alert to ${esc(d.settings.email)}
            </label>
            <button type="button" id="test-wa-btn" class="px-4 py-2.5 rounded-xl bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-2">
              ${icon('Send', 'w-3.5 h-3.5')} Send Test WhatsApp Message
            </button>
          </div>
        </div>

        <!-- QUICK GA4 TAG, META PIXEL & CONVERSION TRACKING IN SETTINGS -->
        <div class="${CARD_CLS} space-y-5 border-2 border-blue-300 bg-gradient-to-b from-white to-slate-50/70">
          <div class="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
            <div>
              <h3 class="font-legal text-lg font-bold text-slate-900 flex items-center gap-2">
                ${icon('Zap', 'w-5 h-5 text-brand')} Meta Pixel, GA4 Tag &amp; Analytics Tracking
              </h3>
              <p class="text-xs text-slate-600 mt-1">
                এখানে <strong>Google Analytics 4 (GA4)</strong> ও <strong>Meta Pixel ID</strong> বসিয়ে <strong>Save Changes</strong> দিলেই ফর্ম সাবমিশন ও WhatsApp ক্লিক ট্র্যাকিং চালু হয়ে যাবে।
              </p>
            </div>
            <button type="button" id="jump-to-seo-tab-btn" class="px-3.5 py-2 rounded-xl bg-blue-50 border border-blue-200 text-brand text-xs font-extrabold inline-flex items-center gap-1.5 hover:bg-blue-100">
              ${icon('Globe', 'w-3.5 h-3.5')} Full SEO, GEO &amp; Pixel Center &rarr;
            </button>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label class="${LABEL_CLS}">Google Analytics 4 Tag / Measurement ID (G-XXXX বা পুরো কোড)</label>
              <input id="quick-ga4-input" data-bind="analytics.ga4MeasurementId" type="text" value="${esc((d.analytics && d.analytics.ga4MeasurementId) || '')}" placeholder="G-XXXXXXXXXX" class="${INPUT_CLS} font-mono font-bold bg-white" />
            </div>
            <div>
              <label class="${LABEL_CLS}">Meta Pixel ID / Pixel Code (ID বা পুরো কোড)</label>
              <input id="quick-pixel-input" data-bind="analytics.metaPixelId" type="text" value="${esc((d.analytics && d.analytics.metaPixelId) || '')}" placeholder="e.g. 123456789012345" class="${INPUT_CLS} font-mono font-bold bg-white" />
            </div>
            <div>
              <label class="${LABEL_CLS}">Google Tag Manager ID (GTM — Optional)</label>
              <input data-bind="analytics.gtmContainerId" type="text" value="${esc((d.analytics && d.analytics.gtmContainerId) || '')}" placeholder="GTM-XXXXXXX" class="${INPUT_CLS} font-mono bg-white" />
            </div>
            <div>
              <label class="${LABEL_CLS}">Google Search Console Verification Code</label>
              <input data-bind="analytics.gscVerification" type="text" value="${esc((d.analytics && d.analytics.gscVerification) || '')}" placeholder="google-site-verification code" class="${INPUT_CLS} font-mono bg-white" />
            </div>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label class="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
              <input data-bind-check="analytics.trackConversions" type="checkbox" class="w-4 h-4 accent-[#1B365D]" ${(!d.analytics || d.analytics.trackConversions !== false) ? 'checked' : ''} />
              Enable Auto Conversion Events (GA4 <code>generate_lead</code> + Meta <code>Lead</code> &amp; <code>Contact</code>)
            </label>
            <span class="text-[11px] font-bold text-emerald-700">
              ${((d.analytics && d.analytics.ga4MeasurementId) || (d.analytics && d.analytics.metaPixelId)) ? '✓ Tracking Configured' : 'Ready to configure'}
            </span>
          </div>
        </div>

        <div class="${CARD_CLS} flex flex-wrap items-center justify-between gap-4">
          <div>
            <h4 class="font-legal text-base font-bold text-slate-900">Full Website ZIP Export &amp; Data Backup</h4>
            <p class="text-xs text-slate-500">সব এডিট ও ছবি সহ পুরো সাইট A-to-Z জিপ হিসেবে ডাউনলোড করুন অথবা JSON ব্যাকআপ নিন।</p>
          </div>
          <div class="flex flex-wrap gap-2.5">
            <button type="button" data-export-full-zip class="px-4 py-2.5 rounded-xl bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5">${icon('Download', 'w-4 h-4')} Download Full Site (.zip)</button>
            <button id="export-json-btn" class="px-4 py-2.5 rounded-xl bg-slate-100 border border-slate-300 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5">${icon('Download', 'w-4 h-4')} Export JSON</button>
            <label class="px-4 py-2.5 rounded-xl bg-hero text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5">
              ${icon('Upload', 'w-4 h-4 text-gold-light')} Import JSON
              <input id="import-json-input" type="file" accept=".json" class="hidden" />
            </label>
          </div>
        </div>
      </div>`;
  }

    // 9. TECHNICAL SEO, BILINGUAL SEO, GEO & ANALYTICS / PIXELS SUITE
    if (state.activeTab === 'seo-analytics') {
      if (!d.seo) d.seo = Object.assign({}, window.DEFAULT_SITE_DATA.seo || {});
      if (!d.analytics) d.analytics = Object.assign({}, window.DEFAULT_SITE_DATA.analytics || {});
      const seo = d.seo;
      const an = d.analytics;
      const topicsText = Array.isArray(seo.geoExpertiseTopics) ? seo.geoExpertiseTopics.join('\n') : '';

      return `
        <div class="space-y-6">
          <div class="bg-hero rounded-2xl p-6 text-white space-y-2 border border-slate-800">
            <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 border border-amber-300/40 text-gold-light text-[11px] font-bold uppercase tracking-wider">
              ${icon('Globe', 'w-3.5 h-3.5')} Technical SEO + Bilingual (EN/BN) + GEO + Conversion Pixels
            </div>
            <h3 class="font-legal text-2xl font-bold text-white">SEO, GEO (AI Search) &amp; Analytics Control Center</h3>
            <p class="text-xs sm:text-sm text-slate-300 max-w-3xl leading-relaxed">
              Google Search, Bing, ChatGPT, Gemini, Perplexity এবং Meta Ads-এর জন্য সাইটের সব মেটা ট্যাগ, বাইলিঙ্গুয়াল <code>hreflang</code>, JSON-LD Schema, <code>/sitemap.xml</code>, <code>/llms.txt</code>, GA4 এবং Meta Pixel এখান থেকেই নিয়ন্ত্রণ করুন।
            </p>
            <div class="flex flex-wrap gap-2 pt-2">
              <a href="/sitemap.xml" target="_blank" class="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-mono text-gold-light border border-white/15">↗ /sitemap.xml</a>
              <a href="/robots.txt" target="_blank" class="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-mono text-gold-light border border-white/15">↗ /robots.txt</a>
              <a href="/llms.txt" target="_blank" class="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-mono text-gold-light border border-white/15">↗ /llms.txt (GEO AI)</a>
            </div>
          </div>

          <!-- A. ANALYTICS, META PIXEL & WEBMASTER TAGS -->
          <div class="${CARD_CLS} space-y-5 border-2 border-blue-200">
            <div class="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
              <div>
                <h4 class="font-legal text-lg font-bold text-slate-900 flex items-center gap-2">
                  ${icon('Zap', 'w-5 h-5 text-brand')} GA4, Meta Pixel, GTM &amp; Webmaster Verification
                </h4>
                <p class="text-xs text-slate-600 mt-0.5">শুধু আইডি বসিয়ে <strong>Save Changes</strong> ক্লিক করলেই পুরো সাইটে অটোমেটিক ট্র্যাকিং ও কনভার্সন ইভেন্ট চালু হয়ে যাবে।</p>
              </div>
              <label class="inline-flex items-center gap-2 text-xs font-bold text-brand bg-blue-50 border border-blue-200 px-3.5 py-2 rounded-xl cursor-pointer">
                <input data-bind-check="analytics.trackConversions" type="checkbox" class="w-4 h-4 accent-[#1B365D]" ${an.trackConversions !== false ? 'checked' : ''} />
                Auto-Track Lead &amp; WhatsApp Conversions
              </label>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label class="${LABEL_CLS}">Google Analytics 4 Measurement ID (GA4)</label>
                <input data-bind="analytics.ga4MeasurementId" type="text" value="${esc(an.ga4MeasurementId || '')}" placeholder="G-XXXXXXXXXX" class="${INPUT_CLS} font-mono font-bold" />
              </div>
              <div>
                <label class="${LABEL_CLS}">Meta Pixel ID (Facebook Pixel)</label>
                <input data-bind="analytics.metaPixelId" type="text" value="${esc(an.metaPixelId || '')}" placeholder="e.g. 123456789012345" class="${INPUT_CLS} font-mono font-bold" />
              </div>
              <div>
                <label class="${LABEL_CLS}">Google Tag Manager Container ID (GTM)</label>
                <input data-bind="analytics.gtmContainerId" type="text" value="${esc(an.gtmContainerId || '')}" placeholder="GTM-XXXXXXX" class="${INPUT_CLS} font-mono" />
              </div>
              <div>
                <label class="${LABEL_CLS}">Microsoft Clarity Project ID (Heatmaps)</label>
                <input data-bind="analytics.clarityProjectId" type="text" value="${esc(an.clarityProjectId || '')}" placeholder="e.g. k9x8y7z6w5" class="${INPUT_CLS} font-mono" />
              </div>
              <div>
                <label class="${LABEL_CLS}">Google Search Console Verification Code</label>
                <input data-bind="analytics.gscVerification" type="text" value="${esc(an.gscVerification || '')}" placeholder="google-site-verification content code" class="${INPUT_CLS} font-mono" />
              </div>
              <div>
                <label class="${LABEL_CLS}">Bing Webmaster Verification Code</label>
                <input data-bind="analytics.bingVerification" type="text" value="${esc(an.bingVerification || '')}" placeholder="msvalidate.01 content code" class="${INPUT_CLS} font-mono" />
              </div>
              <div class="md:col-span-2">
                <label class="${LABEL_CLS}">Facebook Domain Verification Code</label>
                <input data-bind="analytics.fbDomainVerification" type="text" value="${esc(an.fbDomainVerification || '')}" placeholder="facebook-domain-verification content code" class="${INPUT_CLS} font-mono" />
              </div>
              <div>
                <label class="${LABEL_CLS}">Custom Head Tracking Scripts (Optional HTML/JS)</label>
                <textarea data-bind="analytics.customHeadScripts" rows="3" placeholder="<!-- Custom <script> or <meta> tags for <head> -->" class="${INPUT_CLS} font-mono text-xs">${esc(an.customHeadScripts || '')}</textarea>
              </div>
              <div>
                <label class="${LABEL_CLS}">Custom Body Scripts (Optional HTML/JS)</label>
                <textarea data-bind="analytics.customBodyScripts" rows="3" placeholder="<!-- Custom pixel or chat script before </body> -->" class="${INPUT_CLS} font-mono text-xs">${esc(an.customBodyScripts || '')}</textarea>
              </div>
            </div>
          </div>

          <!-- B. TECHNICAL & BILINGUAL SEO SETTINGS -->
          <div class="${CARD_CLS} space-y-5">
            <div class="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
              <div>
                <h4 class="font-legal text-lg font-bold text-slate-900 flex items-center gap-2">
                  ${icon('ShieldCheck', 'w-5 h-5 text-emerald-700')} Technical &amp; Bilingual SEO (English + বাংলা)
                </h4>
                <p class="text-xs text-slate-600 mt-0.5">Canonical URL, Open Graph কার্ড, Search Indexing এবং বাংলা-ইংরেজি কীওয়ার্ড অপ্টিমাইজেশন।</p>
              </div>
              <label class="inline-flex items-center gap-2 text-xs font-bold text-emerald-900 bg-emerald-50 border border-emerald-200 px-3.5 py-2 rounded-xl cursor-pointer">
                <input data-bind-check="seo.robotsIndex" type="checkbox" class="w-4 h-4 accent-emerald-700" ${seo.robotsIndex !== false ? 'checked' : ''} />
                Allow Search Engine Indexing (index, follow)
              </label>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label class="${LABEL_CLS}">Primary Domain / Canonical Base URL</label>
                <input data-bind="seo.canonicalBaseUrl" type="text" value="${esc(seo.canonicalBaseUrl || '')}" placeholder="https://taxandtechlegal.com" class="${INPUT_CLS} font-mono" />
              </div>
              <div>
                <label class="${LABEL_CLS}">Consultation Price Range (Schema)</label>
                <input data-bind="seo.priceRange" type="text" value="${esc(seo.priceRange || 'BDT 1,000')}" class="${INPUT_CLS}" />
              </div>
              <div class="md:col-span-2">
                <label class="${LABEL_CLS}">Default SEO Title (Home &amp; Fallback)</label>
                <input data-bind="seo.seoTitle" type="text" value="${esc(seo.seoTitle || d.settings.seoTitle || '')}" class="${INPUT_CLS}" />
              </div>
              <div class="md:col-span-2">
                <label class="${LABEL_CLS}">Default Meta Description</label>
                <textarea data-bind="seo.seoDescription" rows="2" class="${INPUT_CLS}">${esc(seo.seoDescription || d.settings.seoDescription || '')}</textarea>
              </div>
              <div>
                <label class="${LABEL_CLS}">English SEO Keywords</label>
                <textarea data-bind="seo.keywordsEn" rows="3" class="${INPUT_CLS} text-xs">${esc(seo.keywordsEn || '')}</textarea>
              </div>
              <div>
                <label class="${LABEL_CLS}">Bengali SEO Keywords (বাংলা কীওয়ার্ড)</label>
                <textarea data-bind="seo.keywordsBn" rows="3" class="${INPUT_CLS} text-xs">${esc(seo.keywordsBn || '')}</textarea>
              </div>
              <div class="md:col-span-2">
                ${renderInlineImageUploader('Default Social Share (Open Graph / WhatsApp Link Preview) Image', 'seo.ogImage', seo.ogImage || '/images/hero-banner.jpg', 'seo-og-img', 'h-36')}
              </div>
            </div>
          </div>

          <!-- C. GEO (GENERATIVE ENGINE OPTIMIZATION FOR AI SEARCH) -->
          <div class="${CARD_CLS} space-y-5 border-2 border-amber-200">
            <div class="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
              <div>
                <h4 class="font-legal text-lg font-bold text-slate-900 flex items-center gap-2">
                  ${icon('Sparkles', 'w-5 h-5 text-gold')} GEO — Generative Engine Optimization (ChatGPT, Gemini, Perplexity)
                </h4>
                <p class="text-xs text-slate-600 mt-0.5">AI সার্চ ইঞ্জিনগুলোতে আপনার চেম্বারের তথ্য সঠিকভাবে উদ্ধৃত (Cite) হওয়ার জন্য স্ট্রাকচার্ড কনটেক্সট ও <code>/llms.txt</code> সেটিংস।</p>
              </div>
              <label class="inline-flex items-center gap-2 text-xs font-bold text-amber-950 bg-amber-50 border border-amber-300 px-3.5 py-2 rounded-xl cursor-pointer">
                <input data-bind-check="seo.geoAllowAiCrawlers" type="checkbox" class="w-4 h-4 accent-amber-700" ${seo.geoAllowAiCrawlers !== false ? 'checked' : ''} />
                Allow AI Search Bots (GPTBot, Gemini, Perplexity)
              </label>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div class="md:col-span-2">
                <label class="${LABEL_CLS}">Authoritative AI Chamber Summary (Used in JSON-LD &amp; /llms.txt)</label>
                <textarea data-bind="seo.geoAiSummary" rows="3" class="${INPUT_CLS}">${esc(seo.geoAiSummary || '')}</textarea>
              </div>
              <div class="md:col-span-2">
                <label class="${LABEL_CLS}">Core Expertise Topics (1 topic per line — Schema knowsAbout)</label>
                <textarea id="geo-topics-textarea" rows="4" class="${INPUT_CLS} text-xs font-medium">${esc(topicsText)}</textarea>
              </div>
              <div>
                <label class="${LABEL_CLS}">Geo Region Code</label>
                <input data-bind="seo.geoRegion" type="text" value="${esc(seo.geoRegion || 'BD-13')}" class="${INPUT_CLS} font-mono" />
              </div>
              <div>
                <label class="${LABEL_CLS}">Geo Placename</label>
                <input data-bind="seo.geoPlacename" type="text" value="${esc(seo.geoPlacename || 'Dhaka, Bangladesh')}" class="${INPUT_CLS}" />
              </div>
              <div>
                <label class="${LABEL_CLS}">Chamber Latitude</label>
                <input data-bind="seo.geoLatitude" type="text" value="${esc(seo.geoLatitude || '23.7099')}" class="${INPUT_CLS} font-mono" />
              </div>
              <div>
                <label class="${LABEL_CLS}">Chamber Longitude</label>
                <input data-bind="seo.geoLongitude" type="text" value="${esc(seo.geoLongitude || '90.4125')}" class="${INPUT_CLS} font-mono" />
              </div>
            </div>
          </div>
        </div>`;
    }

  // ==================== MAIN ADMIN RENDER ====================
  function render() {
    const root = document.getElementById('admin-root');
    if (!state.token) {
      root.innerHTML = renderLogin();
      const loginForm = document.getElementById('admin-login-form');
      if (loginForm) {
        loginForm.addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(loginForm);
          const username = fd.get('username');
          const password = fd.get('password');
          state.loginError = '';
          try {
            const res = await fetch('/api/auth.php', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ username, password })
            });
            const rawText = await res.text();
            let json = null;
            try { json = JSON.parse(rawText); } catch (_) {}
            if (!json || typeof json !== 'object') {
              state.loginError = `Server returned HTTP ${res.status} (non-JSON response). Please verify PHP 7.4+ and data/ folder permissions (755).`;
              render();
              return;
            }
            if (!res.ok || !json.authenticated) {
              state.loginError = json.error || 'Invalid username or password';
              render();
              return;
            }
            state.token = json.token;
            sessionStorage.setItem('ttd_admin_token', json.token);
            await loadCMS();
          } catch (err) {
            if (window.location.protocol === 'file:' && username === 'smtamim' && password === 'tamimbhai') {
              state.token = btoa('smtamim:tamimbhai');
              sessionStorage.setItem('ttd_admin_token', state.token);
              render();
            } else {
              state.loginError = 'Network/Server error: ' + (err && err.message ? err.message : 'Unable to reach /api/auth.php');
              render();
            }
          }
        });
      }
      return;
    }

    const unreadCount = (state.data.inquiries || []).filter(i => i.status === 'unread').length;
    const menu = [
      { id: 'dashboard', label: 'Dashboard', icon: 'LayoutDashboard' },
      { id: 'pages', label: 'Pages & Sections', icon: 'Edit3' },
      { id: 'posts', label: 'Blog Posts', icon: 'FileText' },
      { id: 'updater', label: 'Export & Update (ZIP)', icon: 'Upload' },
      { id: 'images', label: 'All Page Images', icon: 'Image' },
      { id: 'categories', label: 'Categories', icon: 'FolderKanban' },
      { id: 'header-footer', label: 'Mega Menu & Footer', icon: 'PanelTop' },
      { id: 'inbox', label: 'Client Inbox', icon: 'Inbox', badge: unreadCount },
      { id: 'seo-analytics', label: 'SEO, GA4 & Meta Pixel', icon: 'Globe' },
      { id: 'settings', label: 'Theme & Settings', icon: 'Settings' }
    ];

    root.innerHTML = `
      <div class="min-h-screen bg-[#F3F5F9] text-slate-800 flex">
        ${state.sidebarOpen ? '<div id="sidebar-backdrop" class="fixed inset-0 bg-slate-950/50 z-30 lg:hidden"></div>' : ''}

        <aside class="fixed lg:static inset-y-0 left-0 z-40 bg-white border-r border-slate-200 text-gray-900 flex flex-col transition-transform duration-200 ${state.sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}" style="width:272px;">
          <div class="p-5 border-b border-slate-200 flex items-center justify-between bg-hero text-white">
            <div class="flex items-center gap-3">
              ${logo('w-10 h-10', state.data.settings?.logoUrl)}
              <div class="leading-tight">
                <p class="font-legal text-sm font-bold text-white">${esc(state.data.settings.siteName)}</p>
                <p class="text-[10px] uppercase tracking-widest text-gold-light font-extrabold">/tech CMS Admin</p>
              </div>
            </div>
            <button id="close-sidebar-btn" class="lg:hidden p-1.5 rounded-lg text-white">${icon('X', 'w-5 h-5')}</button>
          </div>

          <nav class="flex-1 p-3 space-y-1 overflow-y-auto">
            ${menu.map(m => {
              const active = state.activeTab === m.id;
              return `
                <button data-tab="${m.id}" class="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-bold ${active ? 'bg-hero text-white' : 'text-gray-800'}">
                  <span class="flex items-center gap-3">
                    <span class="${active ? 'text-gold-light' : 'text-brand'}">${icon(m.icon, 'w-4 h-4')}</span>
                    <span>${esc(m.label)}</span>
                  </span>
                  ${m.badge ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${active ? 'bg-gold-light text-slate-950 bg-[#E6C47A]' : 'bg-emerald-700 text-white'}">${m.badge}</span>` : ''}
                </button>`;
            }).join('')}
          </nav>

          <div class="p-4 border-t border-slate-200 space-y-2 bg-[#F8FAFC]">
            <a href="/" target="_blank" class="w-full py-2.5 px-3 rounded-xl bg-blue-50 border border-blue-200 text-xs font-bold text-brand flex items-center justify-center gap-2">
              ${icon('ExternalLink', 'w-3.5 h-3.5')} Visit Live Website
            </a>
            <button id="logout-btn" class="w-full py-2.5 px-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700 flex items-center justify-center gap-2">
              ${icon('LogOut', 'w-3.5 h-3.5')} Logout
            </button>
          </div>
        </aside>

        <div class="flex-1 flex flex-col min-w-0">
          <header class="sticky top-0 z-20 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
            <div class="flex items-center gap-3">
              <button id="open-sidebar-btn" class="lg:hidden p-2 rounded-xl bg-slate-100 text-brand">${icon('Menu', 'w-5 h-5')}</button>
              <h2 class="font-legal text-lg sm:text-xl font-bold text-slate-900">${esc((menu.find(m => m.id === state.activeTab) || {}).label || 'Admin')}</h2>
            </div>

            <div class="flex items-center gap-2 sm:gap-3">
              <button type="button" data-jump-github-sync class="hidden md:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${isPermanentSyncActive() ? 'bg-emerald-50 text-emerald-800 border-emerald-300' : 'bg-amber-50 text-amber-900 border-amber-300'}">
                <span class="w-2 h-2 rounded-full ${isPermanentSyncActive() ? 'bg-emerald-600' : 'bg-amber-500 animate-pulse'}"></span>
                ${isPermanentSyncActive() ? 'GitHub/Cloud Sync: Active ✓' : 'Setup Permanent GitHub Sync'}
              </button>
              <span id="dirty-badge" class="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${state.dirty ? 'bg-amber-100 text-amber-800 border border-amber-300' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'}">
                <span class="w-2 h-2 rounded-full ${state.dirty ? 'bg-amber-500 animate-pulse' : 'bg-emerald-500'}"></span>
                ${state.dirty ? 'Unsaved Changes' : 'All Saved'}
              </span>
              <button id="top-save-btn" class="btn-gold px-4 sm:px-5 py-2.5 rounded-xl text-xs sm:text-sm inline-flex items-center gap-2">
                ${icon('Save', 'w-4 h-4')} <span>Save Changes</span>
              </button>
            </div>
          </header>

          <main class="p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto">
            ${renderTabContent()}
          </main>
        </div>
      </div>
    `;

    bindAdminEvents();
  }

  function startNewPost() {
    state.editingPost = {
      id: 'post-' + Date.now(),
      title: '',
      slug: '',
      categoryId: (state.data.categories && state.data.categories[0]) ? state.data.categories[0].id : '',
      author: state.data.settings.advocateName || 'Advocate S. M. Mahmudul (Tamim)',
      date: new Date().toISOString().slice(0, 10),
      readTime: '4 min read',
      image: '/images/tax-advisory-desk.jpg',
      published: true,
      excerpt: '',
      content: ''
    };
    state.postEditorMode = 'write';
    state.activeTab = 'posts';
    render();
  }

  function syncCurrentPostInputs() {
    if (!state.editingPost) return;
    const t = document.getElementById('ep-title');
    if (!t) return;
    state.editingPost.title = t.value;
    state.editingPost.slug = document.getElementById('ep-slug')?.value || '';
    state.editingPost.categoryId = document.getElementById('ep-cat')?.value || '';
    state.editingPost.excerpt = document.getElementById('ep-excerpt')?.value || '';
    state.editingPost.content = document.getElementById('ep-content')?.value || '';
    state.editingPost.image = document.getElementById('ep-image')?.value || '';
    state.editingPost.author = document.getElementById('ep-author')?.value || '';
    state.editingPost.date = document.getElementById('ep-date')?.value || '';
    state.editingPost.readTime = document.getElementById('ep-readtime')?.value || '';
    state.editingPost.published = document.getElementById('ep-published')?.checked !== false;
  }

  function bindAdminEvents() {
    const openSb = document.getElementById('open-sidebar-btn');
    if (openSb) openSb.addEventListener('click', () => { state.sidebarOpen = true; render(); });
    const closeSb = document.getElementById('close-sidebar-btn');
    if (closeSb) closeSb.addEventListener('click', () => { state.sidebarOpen = false; render(); });
    const backdrop = document.getElementById('sidebar-backdrop');
    if (backdrop) backdrop.addEventListener('click', () => { state.sidebarOpen = false; render(); });

    document.querySelectorAll('[data-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-tab');
        if (['home', 'about', 'partner', 'services', 'cases', 'contact'].includes(target)) {
          state.activeTab = 'pages';
          state.activePageKey = target;
        } else {
          state.activeTab = target;
        }
        state.editingPost = null;
        state.sidebarOpen = false;
        render();
        if (state.activeTab === 'updater') fetchUpdaterInfo();
      });
    });

    // Page & Section Switchers inside Pages & Sections tab
    document.querySelectorAll('[data-select-page]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.activeTab = 'pages';
        state.activePageKey = btn.getAttribute('data-select-page');
        render();
      });
    });

    document.querySelectorAll('[data-toggle-sec]').forEach(btn => {
      btn.addEventListener('click', () => {
        const k = btn.getAttribute('data-toggle-sec');
        state.collapsedSections[k] = !state.collapsedSections[k];
        render();
      });
    });

    const expandAllSec = document.getElementById('expand-all-sec-btn');
    if (expandAllSec) expandAllSec.addEventListener('click', () => { state.collapsedSections = {}; render(); });
    const collapseAllSec = document.getElementById('collapse-all-sec-btn');
    if (collapseAllSec) collapseAllSec.addEventListener('click', () => {
      document.querySelectorAll('[data-toggle-sec]').forEach(b => {
        state.collapsedSections[b.getAttribute('data-toggle-sec')] = true;
      });
      render();
    });

    // Direct MP4 / WebM video upload for fastest auto-play
    const mp4Input = document.getElementById('upload-mp4-input');
    if (mp4Input) {
      mp4Input.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        uploadImage(file, (url) => {
          state.data.settings.introVideoUrl = url;
          const inp = document.getElementById('home-video-url-inp');
          if (inp) inp.value = url;
          showToast('ভিডিও আপলোড সম্পন্ন! Save Changes ক্লিক করুন।');
        });
      });
    }

    // About Page Credentials Add / Delete
    const addCred = document.getElementById('add-cred-btn');
    if (addCred) addCred.addEventListener('click', () => {
      if (!state.data.aboutPage.credentials) state.data.aboutPage.credentials = [];
      state.data.aboutPage.credentials.push({ id: 'cr-' + Date.now(), title: 'New Qualification', org: 'Institution / Bar', desc: 'Details...' });
      markDirty();
      render();
    });
    document.querySelectorAll('[data-del-cred]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.data.aboutPage.credentials = (state.data.aboutPage.credentials || []).filter(c => c.id !== btn.getAttribute('data-del-cred'));
        markDirty();
        render();
      });
    });

    // Partner Highlight Pillar Cards Add / Delete
    const addPHl = document.getElementById('add-partner-hl-btn');
    if (addPHl) addPHl.addEventListener('click', () => {
      if (!state.data.partner) state.data.partner = {};
      if (!Array.isArray(state.data.partner.highlights)) state.data.partner.highlights = [];
      state.data.partner.highlights.push({ icon: 'Scale', title: 'New Practice Pillar', subtitle: 'Short practice description' });
      markDirty(); render();
    });
    document.querySelectorAll('[data-del-partner-hl]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-del-partner-hl'));
        if (Array.isArray(state.data.partner?.highlights)) {
          state.data.partner.highlights.splice(idx, 1);
          markDirty(); render();
        }
      });
    });

    // Partner Experience / Education / Skills Bindings
    const addPExp = document.getElementById('add-partner-exp-btn');
    if (addPExp) addPExp.addEventListener('click', () => {
      if (!state.data.partner) state.data.partner = {};
      if (!Array.isArray(state.data.partner.experience)) state.data.partner.experience = [];
      state.data.partner.experience.unshift({ id: 'pexp-' + Date.now(), role: 'Associate', org: 'Law Firm Name', period: '2026 – Present', current: false });
      markDirty(); render();
    });
    document.querySelectorAll('[data-del-partner-exp]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.data.partner.experience = (state.data.partner.experience || []).filter(x => x.id !== btn.getAttribute('data-del-partner-exp'));
        markDirty(); render();
      });
    });

    const addPEdu = document.getElementById('add-partner-edu-btn');
    if (addPEdu) addPEdu.addEventListener('click', () => {
      if (!state.data.partner) state.data.partner = {};
      if (!Array.isArray(state.data.partner.education)) state.data.partner.education = [];
      state.data.partner.education.push({ id: 'pedu-' + Date.now(), degree: 'Degree', major: 'Major', result: 'Result', year: '2026', institution: 'Institution' });
      markDirty(); render();
    });
    document.querySelectorAll('[data-del-partner-edu]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.data.partner.education = (state.data.partner.education || []).filter(x => x.id !== btn.getAttribute('data-del-partner-edu'));
        markDirty(); render();
      });
    });

    const pSkillsTa = document.getElementById('partner-skills-textarea');
    if (pSkillsTa) pSkillsTa.addEventListener('input', () => {
      if (!state.data.partner) state.data.partner = {};
      state.data.partner.skills = pSkillsTa.value.split('\n').map(s => s.trim()).filter(Boolean);
      markDirty();
    });
    const bindCommaList = (elId, key) => {
      const el = document.getElementById(elId);
      if (el) el.addEventListener('input', () => {
        if (!state.data.partner) state.data.partner = {};
        state.data.partner[key] = el.value.split(',').map(s => s.trim()).filter(Boolean);
        markDirty();
      });
    };
    bindCommaList('partner-langs-input', 'languages');
    bindCommaList('partner-it-input', 'itSkills');
    bindCommaList('partner-int-input', 'interests');

    const pBnSkillsTa = document.getElementById('partner-bn-skills-textarea');
    if (pBnSkillsTa) pBnSkillsTa.addEventListener('input', () => {
      if (!state.data.partner) state.data.partner = {};
      if (!state.data.partner.bn) state.data.partner.bn = {};
      state.data.partner.bn.skills = pBnSkillsTa.value.split('\n').map(s => s.trim()).filter(Boolean);
      markDirty();
    });
    const bindBnCommaList = (elId, key) => {
      const el = document.getElementById(elId);
      if (el) el.addEventListener('input', () => {
        if (!state.data.partner) state.data.partner = {};
        if (!state.data.partner.bn) state.data.partner.bn = {};
        state.data.partner.bn[key] = el.value.split(',').map(s => s.trim()).filter(Boolean);
        markDirty();
      });
    };
    bindBnCommaList('partner-bn-langs-input', 'languages');
    bindBnCommaList('partner-bn-it-input', 'itSkills');
    bindBnCommaList('partner-bn-int-input', 'interests');

    // Safe ZIP Site Updater Controls
    const optData = document.getElementById('upd-opt-data');
    if (optData) optData.addEventListener('change', () => { state.updaterOptions.preserveData = optData.checked; render(); });
    const optUploads = document.getElementById('upd-opt-uploads');
    if (optUploads) optUploads.addEventListener('change', () => { state.updaterOptions.preserveUploads = optUploads.checked; render(); });
    const optImages = document.getElementById('upd-opt-images');
    if (optImages) optImages.addEventListener('change', () => { state.updaterOptions.preserveImages = optImages.checked; render(); });

    const refreshBackups = document.getElementById('refresh-backups-btn');
    if (refreshBackups) refreshBackups.addEventListener('click', () => fetchUpdaterInfo());

    const reloadAfterUpd = document.getElementById('reload-after-update');
    if (reloadAfterUpd) reloadAfterUpd.addEventListener('click', () => window.location.reload());

    const zipForm = document.getElementById('zip-updater-form');
    if (zipForm) {
      zipForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fileEl = document.getElementById('zip-file-input');
        const file = fileEl && fileEl.files && fileEl.files[0];
        if (!file) return showToast('দয়া করে একটি .zip ফাইল সিলেক্ট করুন', true);
        state.updaterBusy = true;
        state.updaterError = '';
        state.updaterResult = null;
        render();

        const fd = new FormData();
        fd.append('zipfile', file);
        fd.append('token', state.token);
        fd.append('preserveData', state.updaterOptions.preserveData ? '1' : '0');
        fd.append('preserveUploads', state.updaterOptions.preserveUploads ? '1' : '0');
        fd.append('preserveImages', state.updaterOptions.preserveImages ? '1' : '0');

        try {
          const res = await fetch('/api/update-zip.php', {
            method: 'POST',
            headers: { 'X-Admin-Auth': state.token },
            body: fd
          });
          const json = await res.json();
          if (!res.ok || !json.success) {
            throw new Error(json.error || 'ZIP update failed');
          }
          state.updaterResult = json;
          if (json.data) state.data = json.data;
          if (json.backups) {
            state.updaterInfo = Object.assign({}, state.updaterInfo || {}, { backups: json.backups });
          }
          showToast('ওয়েবসাইট সফলভাবে আপডেট ও অ্যাডাপ্ট হয়েছে!');
        } catch (err) {
          state.updaterError = err.message || 'Could not apply ZIP update.';
          showToast('Update error: ' + state.updaterError, true);
        } finally {
          state.updaterBusy = false;
          render();
        }
      });
    }

    document.querySelectorAll('[data-restore-backup]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const fname = btn.getAttribute('data-restore-backup');
        if (!confirm('Restore site data from ' + fname + '? A backup of your current data will be saved first.')) return;
        try {
          const res = await fetch('/api/update-zip.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Admin-Auth': state.token },
            body: JSON.stringify({ action: 'restore', backupFile: fname, _authToken: state.token })
          });
          const json = await res.json();
          if (!res.ok || !json.success) throw new Error(json.error || 'Restore failed');
          if (json.data) state.data = json.data;
          if (json.backups) state.updaterInfo = Object.assign({}, state.updaterInfo || {}, { backups: json.backups });
          showToast('ব্যাকআপ সফলভাবে রিস্টোর হয়েছে!');
          render();
        } catch (err) {
          showToast('Restore error: ' + err.message, true);
        }
      });
    });

            document.querySelectorAll('[data-jump-github-sync]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.activeTab = 'settings';
        render();
        setTimeout(() => {
          const el = document.getElementById('github-vercel-sync-card');
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 60);
      });
    });

    const ghSyncForm = document.getElementById('github-sync-form');
    if (ghSyncForm) {
      ghSyncForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(ghSyncForm);
        const repo = String(fd.get('ghRepo') || '').trim();
        const branch = String(fd.get('ghBranch') || 'main').trim() || 'main';
        const token = String(fd.get('ghToken') || '').trim();
        saveStoredGitHubCfg({ repo, branch, token });

        const btn = document.getElementById('save-gh-sync-btn');
        if (btn) { btn.disabled = true; btn.textContent = 'Syncing...'; }
        try {
          const res = await fetch('/api/cms.php', {
            method: 'POST',
            headers: buildAdminHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ _authToken: state.token, _action: 'test_github' })
          });
          const json = await res.json();
          if (!res.ok || !json.ok) {
            throw new Error(json.error || 'GitHub sync verification failed');
          }
          if (!state.data._persistence) state.data._persistence = {};
          state.data._persistence.githubConfigured = true;
          state.data._persistence.githubRepo = json.repo || repo;
          state.data._persistence.githubBranch = json.branch || branch;
          showToast(json.message || 'GitHub রিপোজিটরির সাথে স্থায়ীভাবে সিঙ্ক হয়েছে!');
          render();
        } catch (err) {
          showToast('GitHub Sync Error: ' + (err.message || 'Check Repo & Token'), true);
        } finally {
          if (btn) { btn.disabled = false; }
        }
      });
    }

    document.querySelectorAll('[data-jump-password]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.activeTab = 'settings';
        render();
        setTimeout(() => {
          const el = document.getElementById('change-credentials-form');
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 60);
      });
    });

    const resetLogoBtn = document.getElementById('reset-default-logo-btn');
    if (resetLogoBtn) {
      resetLogoBtn.addEventListener('click', () => {
        state.data.settings.logoUrl = '/images/site-logo.svg';
        window.__TTD_LOGO_URL = '/images/site-logo.svg';
        const inp = document.getElementById('inp-site-logo');
        if (inp) inp.value = '/images/site-logo.svg';
        const prev = document.getElementById('prev-site-logo');
        if (prev) prev.src = '/images/site-logo.svg';
        markDirty();
        showToast('ডিফল্ট চেম্বার লোগো সেট করা হয়েছে — Save Changes ক্লিক করুন।');
      });
    }

    document.querySelectorAll('[data-export-full-zip]').forEach(btn => {
      btn.addEventListener('click', () => downloadFullLiveSiteZip());
    });

    // Auto-extract clean GA4 ID & Meta Pixel ID if user pastes full <script> snippet
    document.querySelectorAll('[data-bind="analytics.ga4MeasurementId"]').forEach(inp => {
      inp.addEventListener('blur', () => {
        const m = String(inp.value || '').match(/G-[A-Z0-9]{4,}/i);
        if (m && inp.value.trim() !== m[0].toUpperCase()) {
          inp.value = m[0].toUpperCase();
          setByPath(state.data, 'analytics.ga4MeasurementId', inp.value);
          markDirty();
          showToast('GA4 Measurement ID স্বয়ংক্রিয়ভাবে এক্সট্র্যাক্ট হয়েছে: ' + inp.value);
        }
      });
    });
    document.querySelectorAll('[data-bind="analytics.metaPixelId"]').forEach(inp => {
      inp.addEventListener('blur', () => {
        const str = String(inp.value || '');
        const mInit = str.match(/fbq\s*\(\s*['"]init['"]\s*,\s*['"]([0-9]{8,22})['"]/i);
        const mId = mInit || str.match(/[?&]id=([0-9]{8,22})/i);
        if (mId && str.trim() !== mId[1]) {
          inp.value = mId[1];
          setByPath(state.data, 'analytics.metaPixelId', inp.value);
          markDirty();
          showToast('Meta Pixel ID স্বয়ংক্রিয়ভাবে এক্সট্র্যাক্ট হয়েছে: ' + inp.value);
        }
      });
    });

    const jumpSeoBtn = document.getElementById('jump-to-seo-tab-btn');
    if (jumpSeoBtn) jumpSeoBtn.addEventListener('click', () => {
      state.activeTab = 'seo-analytics';
      render();
      window.scrollTo(0, 0);
    });

    const logoutBtn = document.getElementById('logout-btn');
    if (logoutBtn) logoutBtn.addEventListener('click', async () => {
      const oldTok = state.token;
      state.token = '';
      sessionStorage.removeItem('ttd_admin_token');
      render();
      if (oldTok) {
        try {
          await fetch('/api/auth.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Admin-Auth': oldTok },
            body: JSON.stringify({ action: 'logout', _authToken: oldTok })
          });
        } catch (_) {}
      }
    });

    // GEO Expertise Topics textarea binding
    const geoTopicsEl = document.getElementById('geo-topics-textarea');
    if (geoTopicsEl) {
      geoTopicsEl.addEventListener('input', () => {
        if (!state.data.seo) state.data.seo = {};
        state.data.seo.geoExpertiseTopics = geoTopicsEl.value.split('\n').map(x => x.trim()).filter(Boolean);
        markDirty();
      });
    }

    // Secure Admin Username & Password Changer
    const credForm = document.getElementById('change-credentials-form');
    if (credForm) {
      credForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(credForm);
        const currentPassword = String(fd.get('currentPassword') || '');
        const newUsername = String(fd.get('newUsername') || '').trim();
        const newPassword = String(fd.get('newPassword') || '');
        const confirmPassword = String(fd.get('confirmPassword') || '');

        if (newPassword !== confirmPassword) {
          showToast('নতুন পাসওয়ার্ড ও কনফার্ম পাসওয়ার্ড মিলছে না!', true);
          return;
        }
        if (newPassword.length < 8) {
          showToast('নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।', true);
          return;
        }

        const btn = document.getElementById('save-creds-btn');
        if (btn) btn.disabled = true;

        try {
          const res = await fetch('/api/auth.php', {
            method: 'POST',
            headers: buildAdminHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({
              action: 'change_credentials',
              _authToken: state.token,
              currentPassword,
              newUsername,
              newPassword
            })
          });
          const json = await res.json();
          if (!res.ok || !json.success) {
            throw new Error(json.error || 'Credential update failed');
          }
          if (json.token) {
            state.token = json.token;
            sessionStorage.setItem('ttd_admin_token', json.token);
          }
          state.data.settings.adminUsername = json.username || newUsername;
          state.data.settings.mustChangeDefaultPassword = !!json.mustChangeDefaultPassword;
          credForm.reset();
          showToast(json.message || 'ইউজারনেম ও পাসওয়ার্ড আপডেট হয়েছে!');
          render();
        } catch (err) {
          showToast(err.message || 'Error updating credentials', true);
        } finally {
          if (btn) btn.disabled = false;
        }
      });
    }

    const saveBtn = document.getElementById('top-save-btn');
    if (saveBtn) saveBtn.addEventListener('click', () => persistChanges());

    // Generic input bindings
    document.querySelectorAll('[data-bind]').forEach(el => {
      const path = el.getAttribute('data-bind');
      const shouldRerender = el.getAttribute('data-rerender') === '1';
      el.addEventListener('input', () => { setByPath(state.data, path, el.value); markDirty(); });
      el.addEventListener('change', () => {
        setByPath(state.data, path, el.value);
        markDirty();
        if (shouldRerender) render();
      });
    });

    document.querySelectorAll('[data-bind-check]').forEach(el => {
      const path = el.getAttribute('data-bind-check');
      el.addEventListener('change', () => { setByPath(state.data, path, el.checked); markDirty(); });
    });

    // All image uploads with instant live preview
    document.querySelectorAll('[data-upload-target]').forEach(input => {
      input.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        const targetPath = input.getAttribute('data-upload-target');
        const inputId = input.getAttribute('data-upload-input');
        const previewId = input.getAttribute('data-upload-preview');
        uploadImage(file, (url) => {
          setByPath(state.data, targetPath, url);
          const textInput = document.getElementById(inputId);
          if (textInput) textInput.value = url;
          const previewImg = document.getElementById(previewId);
          if (previewImg) previewImg.src = url;
        });
      });
    });

    // Theme Picker
    document.querySelectorAll('[data-pick-theme]').forEach(btn => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-pick-theme');
        state.data.settings.accentTheme = key;
        if (window.applyLegalTheme) window.applyLegalTheme(key);
        markDirty();
        render();
        showToast('থিম প্রিভিউ চালু হয়েছে — সেভ করতে Save Changes ক্লিক করুন।');
      });
    });

    // Quick new post
    document.querySelectorAll('[data-quick-new-post]').forEach(btn => btn.addEventListener('click', startNewPost));

    // Blog Studio filters & search
    const pSearch = document.getElementById('admin-post-search');
    if (pSearch) {
      pSearch.addEventListener('input', (e) => {
        state.postSearch = e.target.value;
        const pos = e.target.selectionStart;
        render();
        const nextInp = document.getElementById('admin-post-search');
        if (nextInp) { nextInp.focus(); nextInp.setSelectionRange(pos, pos); }
      });
    }
    const pCatFilter = document.getElementById('admin-post-cat-filter');
    if (pCatFilter) pCatFilter.addEventListener('change', (e) => { state.postCatFilter = e.target.value; render(); });
    document.querySelectorAll('[data-post-status]').forEach(btn => {
      btn.addEventListener('click', () => { state.postStatusFilter = btn.getAttribute('data-post-status'); render(); });
    });

    const npBtn = document.getElementById('new-post-btn');
    if (npBtn) npBtn.addEventListener('click', startNewPost);
    const emptyNew = document.getElementById('empty-new-post');
    if (emptyNew) emptyNew.addEventListener('click', startNewPost);
    const cancelPost = document.getElementById('cancel-post-btn');
    if (cancelPost) cancelPost.addEventListener('click', () => { state.editingPost = null; render(); });

    // Blog Editor Write / Live Preview toggle
    document.querySelectorAll('[data-ed-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        syncCurrentPostInputs();
        state.postEditorMode = btn.getAttribute('data-ed-mode');
        render();
      });
    });

    // Blog Rich Formatting Toolbar
    document.querySelectorAll('[data-fmt]').forEach(btn => {
      btn.addEventListener('click', () => {
        const ta = document.getElementById('ep-content');
        if (!ta) return;
        const fmt = btn.getAttribute('data-fmt');
        const start = ta.selectionStart;
        const end = ta.selectionEnd;
        const sel = ta.value.slice(start, end);
        let insert = '';
        if (fmt === 'h2') insert = `\n\n## ${sel || 'Section Heading'}\n\n`;
        if (fmt === 'h3') insert = `\n\n### ${sel || 'Subheading'}\n\n`;
        if (fmt === 'bold') insert = `**${sel || 'Important Legal Term'}**`;
        if (fmt === 'bullet') insert = `\n\n- ${sel || 'Point one'}\n- Point two\n\n`;
        if (fmt === 'quote') insert = `\n\n> ${sel || 'Important legal note or statutory reference.'}\n\n`;
        if (fmt === 'hr') insert = `\n\n---\n\n`;
        ta.value = ta.value.slice(0, start) + insert + ta.value.slice(end);
        ta.focus();
        ta.setSelectionRange(start + insert.length, start + insert.length);
        syncCurrentPostInputs();
      });
    });

    const epTitle = document.getElementById('ep-title');
    const epSlug = document.getElementById('ep-slug');
    if (epTitle && epSlug) epTitle.addEventListener('input', () => { epSlug.value = slugify(epTitle.value); });

    const epContent = document.getElementById('ep-content');
    if (epContent) {
      epContent.addEventListener('input', () => {
        const wc = epContent.value.trim() ? epContent.value.trim().split(/\s+/).length : 0;
        const rt = Math.max(1, Math.ceil(wc / 180)) + ' min read';
        const stats = document.getElementById('ep-word-stats');
        if (stats) stats.textContent = `${wc} words • Est. ${rt}`;
        const rtInp = document.getElementById('ep-readtime');
        if (rtInp) rtInp.value = rt;
      });
    }

    const epImgFile = document.getElementById('ep-image-file');
    if (epImgFile) {
      epImgFile.addEventListener('change', (e) => {
        uploadImage(e.target.files && e.target.files[0], (url) => {
          const inp = document.getElementById('ep-image');
          if (inp) inp.value = url;
          const prev = document.getElementById('ep-img-preview');
          if (prev) prev.src = url;
          if (state.editingPost) state.editingPost.image = url;
        });
      });
    }

    const savePostBtn = document.getElementById('save-post-btn');
    if (savePostBtn) {
      savePostBtn.addEventListener('click', () => {
        syncCurrentPostInputs();
        const p = state.editingPost;
        const title = String(p.title || '').trim();
        if (!title) return showToast('পোস্টের টাইটেল লিখুন', true);
        const post = {
          id: p.id,
          title,
          slug: slugify(p.slug || title),
          categoryId: p.categoryId,
          author: String(p.author || '').trim(),
          date: p.date,
          readTime: String(p.readTime || '4 min read').trim(),
          image: String(p.image || '/images/tax-advisory-desk.jpg').trim(),
          excerpt: String(p.excerpt || '').trim(),
          content: p.content || '',
          published: p.published !== false
        };
        const exists = (state.data.posts || []).some(x => x.id === post.id);
        state.data.posts = exists
          ? state.data.posts.map(x => x.id === post.id ? post : x)
          : [post, ...(state.data.posts || [])];
        state.editingPost = null;
        persistChanges('ব্লগ পোস্ট সফলভাবে পাবলিশ হয়েছে!');
      });
    }

    document.querySelectorAll('[data-edit-post]').forEach(btn => {
      btn.addEventListener('click', () => {
        const found = (state.data.posts || []).find(p => p.id === btn.getAttribute('data-edit-post'));
        if (found) { state.activeTab = 'posts'; state.editingPost = Object.assign({}, found); state.postEditorMode = 'write'; render(); }
      });
    });
    document.querySelectorAll('[data-toggle-pub]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-toggle-pub');
        state.data.posts = (state.data.posts || []).map(p => p.id === id ? Object.assign({}, p, { published: p.published === false }) : p);
        persistChanges('Article status updated!');
      });
    });
    document.querySelectorAll('[data-dup-post]').forEach(btn => {
      btn.addEventListener('click', () => {
        const found = (state.data.posts || []).find(p => p.id === btn.getAttribute('data-dup-post'));
        if (!found) return;
        const copy = Object.assign({}, found, {
          id: 'post-' + Date.now(),
          title: found.title + ' (Copy)',
          slug: found.slug + '-copy-' + String(Date.now()).slice(-4),
          published: false
        });
        state.data.posts = [copy, ...(state.data.posts || [])];
        persistChanges('Article duplicated as Draft!');
      });
    });
    document.querySelectorAll('[data-del-post]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.data.posts = (state.data.posts || []).filter(p => p.id !== btn.getAttribute('data-del-post'));
        persistChanges('পোস্ট ডিলিট করা হয়েছে');
      });
    });

    // Categories
    const addCatBtn = document.getElementById('add-cat-btn');
    if (addCatBtn) {
      addCatBtn.addEventListener('click', () => {
        const name = document.getElementById('new-cat-name').value.trim();
        if (!name) return showToast('ক্যাটাগরির নাম লিখুন', true);
        const item = {
          id: 'cat-' + Date.now(), name, slug: slugify(name),
          icon: document.getElementById('new-cat-icon').value || 'Tag',
          type: document.getElementById('new-cat-type').value,
          color: '#C59646',
          description: document.getElementById('new-cat-desc').value.trim()
        };
        state.data.categories = [...(state.data.categories || []), item];
        persistChanges('নতুন ক্যাটাগরি যুক্ত হয়েছে!');
      });
    }
    document.querySelectorAll('[data-cat-name]').forEach(inp => {
      const idx = Number(inp.getAttribute('data-cat-name'));
      inp.addEventListener('input', () => {
        state.data.categories[idx].name = inp.value;
        state.data.categories[idx].slug = slugify(inp.value);
        markDirty();
      });
    });
    document.querySelectorAll('[data-del-cat]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.data.categories = (state.data.categories || []).filter(c => c.id !== btn.getAttribute('data-del-cat'));
        persistChanges('ক্যাটাগরি মুছে ফেলা হয়েছে');
      });
    });

    // Testimonials
    const addRev = document.getElementById('add-rev-btn');
    if (addRev) addRev.addEventListener('click', () => {
      state.data.testimonials = [...(state.data.testimonials || []), { id: 'rev-' + Date.now(), name: 'Client Name', role: 'Client Role', rating: 5, quote: 'Trusted legal support.' }];
      markDirty(); render();
    });
    document.querySelectorAll('[data-del-rev]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.data.testimonials = (state.data.testimonials || []).filter(r => r.id !== btn.getAttribute('data-del-rev'));
        markDirty(); render();
      });
    });

    // Video section bullet points
    const vidPtsEl = document.getElementById('video-sec-points');
    if (vidPtsEl) vidPtsEl.addEventListener('input', () => {
      if (!state.data.videoSection) state.data.videoSection = {};
      state.data.videoSection.points = vidPtsEl.value.split('\n').map(s => s.trim()).filter(Boolean);
      markDirty();
    });

    // About bio
    const bioEl = document.getElementById('about-bio-text');
    if (bioEl) bioEl.addEventListener('input', () => { state.data.aboutPage.bioParagraphs = bioEl.value.split(/\n\n+/); markDirty(); });

    // Services & FAQs
    const addSrv = document.getElementById('add-srv-btn');
    if (addSrv) addSrv.addEventListener('click', () => {
      state.data.services = [...(state.data.services || []), {
        id: 'srv-' + Date.now(), slug: 'new-service-' + Date.now(), icon: 'Scale',
        title: 'New Legal Service', shortDesc: 'Short summary...', fullDesc: 'Detailed description...',
        image: '/images/law-desk-gavel.jpg', features: ['Deliverable 1', 'Deliverable 2'], featured: true
      }];
      markDirty(); render();
    });
    document.querySelectorAll('[data-srv-title]').forEach(inp => {
      const idx = Number(inp.getAttribute('data-srv-title'));
      inp.addEventListener('input', () => {
        state.data.services[idx].title = inp.value;
        state.data.services[idx].slug = slugify(inp.value);
        markDirty();
      });
    });
    document.querySelectorAll('[data-srv-features]').forEach(ta => {
      const idx = Number(ta.getAttribute('data-srv-features'));
      ta.addEventListener('input', () => { state.data.services[idx].features = ta.value.split('\n'); markDirty(); });
    });
    document.querySelectorAll('[data-del-srv]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.data.services = (state.data.services || []).filter(s => s.id !== btn.getAttribute('data-del-srv'));
        markDirty(); render();
      });
    });

    const addFaq = document.getElementById('add-faq-btn');
    if (addFaq) addFaq.addEventListener('click', () => {
      state.data.faqs = [...(state.data.faqs || []), { id: 'faq-' + Date.now(), question: 'New Question?', answer: 'Detailed answer...' }];
      markDirty(); render();
    });
    document.querySelectorAll('[data-del-faq]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.data.faqs = (state.data.faqs || []).filter(f => f.id !== btn.getAttribute('data-del-faq'));
        markDirty(); render();
      });
    });

    // Cases
    const addCase = document.getElementById('add-case-btn');
    if (addCase) addCase.addEventListener('click', () => {
      state.data.cases = [{
        id: 'case-' + Date.now(), title: 'New Case Study',
        categoryId: (state.data.categories && state.data.categories[0]) ? state.data.categories[0].id : '',
        year: '2026', outcome: 'Favorable Outcome', clientType: 'Private Client',
        image: '/images/law-desk-gavel.jpg',
        summary: 'Summary...', strategy: 'Legal strategy...', result: 'Final result...'
      }, ...(state.data.cases || [])];
      markDirty(); render();
    });
    document.querySelectorAll('[data-del-case]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.data.cases = (state.data.cases || []).filter(c => c.id !== btn.getAttribute('data-del-case'));
        markDirty(); render();
      });
    });

    // Footer links
    const addFl = document.getElementById('add-fl-btn');
    if (addFl) addFl.addEventListener('click', () => {
      state.data.footer.quickLinks = [...(state.data.footer.quickLinks || []), { id: 'fl-' + Date.now(), label: 'New Link', href: '/' }];
      markDirty(); render();
    });
    document.querySelectorAll('[data-del-fl]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.data.footer.quickLinks = (state.data.footer.quickLinks || []).filter(x => x.id !== btn.getAttribute('data-del-fl'));
        markDirty(); render();
      });
    });
    const addPl = document.getElementById('add-pl-btn');
    if (addPl) addPl.addEventListener('click', () => {
      state.data.footer.practiceLinks = [...(state.data.footer.practiceLinks || []), { id: 'pl-' + Date.now(), label: 'New Practice Area', href: '/services' }];
      markDirty(); render();
    });
    document.querySelectorAll('[data-del-pl]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.data.footer.practiceLinks = (state.data.footer.practiceLinks || []).filter(x => x.id !== btn.getAttribute('data-del-pl'));
        markDirty(); render();
      });
    });

    // Inbox
    document.querySelectorAll('[data-inq-filter]').forEach(btn => {
      btn.addEventListener('click', () => { state.inboxFilter = btn.getAttribute('data-inq-filter'); render(); });
    });
    document.querySelectorAll('[data-read-inq]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-read-inq');
        state.data.inquiries = (state.data.inquiries || []).map(x => x.id === id ? Object.assign({}, x, { status: 'read' }) : x);
        persistChanges('Marked as read');
      });
    });
    document.querySelectorAll('[data-del-inq]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.data.inquiries = (state.data.inquiries || []).filter(x => x.id !== btn.getAttribute('data-del-inq'));
        persistChanges('Inquiry deleted');
      });
    });

    // Test Silent Auto-WhatsApp Delivery
    const testWaBtn = document.getElementById('test-wa-btn');
    if (testWaBtn) {
      testWaBtn.addEventListener('click', async () => {
        if (state.dirty) {
          await persistChanges('Settings saved — testing WhatsApp now...');
        }
        testWaBtn.disabled = true;
        testWaBtn.textContent = 'Sending Test...';
        try {
          const res = await fetch('/api/test-whatsapp.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Admin-Auth': state.token },
            body: JSON.stringify({ _authToken: state.token })
          });
          const json = await res.json();
          if (json.success) {
            showToast('সফল! আপনার WhatsApp-এ টেস্ট মেসেজ পাঠানো হয়েছে।');
          } else {
            showToast('WhatsApp Test: ' + (json.detail || json.error || 'Not configured yet'), true);
          }
        } catch (err) {
          showToast('Test failed: ' + err.message, true);
        } finally {
          testWaBtn.disabled = false;
          testWaBtn.innerHTML = `${icon('Send', 'w-3.5 h-3.5')} Send Test WhatsApp Message`;
        }
      });
    }

    // Backup Export / Import
    const expBtn = document.getElementById('export-json-btn');
    if (expBtn) expBtn.addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(state.data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tax-and-tech-legal-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });
    const impInp = document.getElementById('import-json-input');
    if (impInp) impInp.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          state.data = JSON.parse(ev.target.result);
          persistChanges('Backup restored successfully!');
        } catch (_) {
          showToast('Invalid JSON file', true);
        }
      };
      reader.readAsText(file);
    });
  }

  loadCMS();
})();
