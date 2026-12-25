# Tax & Tech Legal (v27) — Refined Chambers Editorial UI, GitHub + Vercel Ready

Full-featured bilingual (**English / বাংলা**) legal & income tax chambers web application led by **Advocate S. M. Mahmudul (Tamim)** with Chamber Partner **Advocate Ash-Hadul Islam Chowdhury** (`Suite no. 2, Floor- 2, Nakshi Homes, Segunbagicha, Dhaka`).

## What's New in v27 (Law & Tax UI, Backgrounds & Hover Polish)
- **Architectural Law & Tax Backgrounds**:
  - Added fluted neoclassical column pattern (`.bg-pattern-fluted`) for Hero, dark heritage, page banners, and Final CTA.
  - Added subtle legal stamp / guilloche diamond ruling (`.bg-pattern-guilloche`) on the Partner Showcase band.
  - Added fine tax-ledger grid ruling (`.bg-pattern-ledger`) across Video Briefing, Services, Cases, and Blog sections.
  - Upgraded **Why Choose (Chamber Standards)** on the Home Page to a deep **Oxford Chambers Navy** contrast band (`.bg-sec-why-dark`) with glass-brass `.pillar-dark-card` items for distinct light-dark vertical rhythm.
  - Added offset brass backing plate (`.video-frame-wrapper`) on Featured Video Briefing, engraved quote watermark (`.quote-card`) on Client Testimonials, and double-hairline `.chambers-rule` divider on the CTA band.
- **Hover & Interactive Bug Fixes**:
  - Fixed header navigation double-underline conflict by switching cleanly to a single animated brass `.is-active::after` underline.
  - Fixed card double top-bar conflict on Services cards via `.min-card.has-own-bar` and smooth `.card-top-stripe` hover expansion.
  - Made Home Page **Notable Legal Outcomes** cards clickable (`data-open-case`) with an animated left brass verdict stripe (`.case-dossier-card`) that opens the full Case Strategy modal.
  - Added smooth Mega Menu transitions + dimmed `#mega-backdrop`, rotating FAQ chevron (`.faq-chev`), scroll-elevated sticky header (`is-scrolled`), `.btn-ivory` & `.link-editorial` hover styles, brass `.legal-form` focus rings, and floating `#back-to-top-btn`.
- **Bengali Editorial Typography**: Added `Noto Serif Bengali` with clean `letter-spacing: 0` in Bengali mode (`html[lang="bn"]`) so Bangla legal headings render crisply without squeezed conjuncts.
- **All v26 Features Preserved**: Partner Showcase (after Hero), `/about#partner-profile`, `/partner` page, Segunbagicha chamber address, Tamim Bhai chambers untouched, Admin credentials (`smtamim` / `tamimbhai`), Footer credit (`R I Antor` — `https://antor.page.gd/`), GitHub + Vercel permanent sync, GA4, Meta Pixel, original logo & root favicons, and full-site `.zip` export/updater.

## Deployment
Extract and push all files to your GitHub repository (`main` branch) and deploy/update in Vercel (or push via Antigravity).
