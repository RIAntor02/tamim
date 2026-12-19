# Tax & Tech Legal (v25) — GitHub + Vercel Ready with Advocate Partner Full CMS

Full-featured bilingual (**English / বাংলা**) legal & income tax chambers web application led by **Advocate S. M. Mahmudul (Tamim)** with Chamber Partner **Advocate Ash-Hadul Islam Chowdhury**, ready for GitHub + Vercel and traditional PHP hosting.

## What's New in v25
- **Advocate Prefix Everywhere**: Consistently displays **Advocate Ash-Hadul Islam Chowdhury** (EN) and **অ্যাডভোকেট আশ-হাদুল ইসলাম চৌধুরী** (বাংলা) across the Landing Page (`/#partner-showcase`), About Page (`/about#partner-profile`), Dedicated Partner Page (`/partner`), SEO meta titles, JSON-LD `Person` schema, `/sitemap.xml`, and `/llms.txt`.
- **100% Admin-Editable Partner Advocate (`/tech` → Pages & Sections → Partner Page — 5 Sections)**:
  - **SEC 01**: Site-wide toggle, Advocate Name, Role Badge, Eyebrow, Designation, Court, Phone, Email, LinkedIn, Full & Short Chamber Address, Short Education, Current Position, optional Consultation Fee Note, **Portrait Photo**, and **`/partner` Banner Background** uploader.
  - **SEC 02**: Landing Heading, Subtitle, Professional Summary, Career Objective, Special Qualification, custom section eyebrows (`experienceEyebrow`, `skillsEyebrow`, `educationEyebrow`), and **Add / Edit / Remove Practice Pillar Cards**.
  - **SEC 03**: **Add / Edit / Remove Work Experience Timeline** entries (`role`, `org`, `period`, `current`).
  - **SEC 04**: **Add / Edit / Remove Academic Qualifications**, Core Skills (1 per line), Languages, IT Skills & Interests.
  - **SEC 05**: **Bengali Translation Override (`partner.bn.*`)** — main field edits automatically appear in Bengali mode too unless overridden with custom Bangla text.
- **All Page Images Tab Updated**: Partner Portrait Photo and Partner Page Banner Background are now also editable in `/tech` → **All Page Images**.
- **Smart Bilingual Sync Fix (`assets/i18n.js`)**: Editing any Partner field (or adding/removing experience, education, or pillar items) in `/tech` is reflected in both English and Bengali modes instead of being overwritten by static defaults.

## Deployment & Credentials
1. Extract and push all files to your GitHub repository (`main` branch) and import/update in Vercel (or open in Antigravity and push directly to GitHub).
2. Admin Panel: `/tech` (`smtamim` / `tamimbhai`).
3. Footer Credit: `R I Antor` (`https://antor.page.gd/`).
