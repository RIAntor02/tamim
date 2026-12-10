# Tax & Tech Legal (Vercel Edition)

Bilingual (English / Bengali) legal consultancy website and `/tech` CMS admin panel for **Advocate S. M. Mahmudul (Tamim)**, converted and configured for **Vercel** deployment.

## Features
- **Frontend SPA**: Bilingual (`EN` / `BN`) React + Tailwind site with routes `/`, `/about`, `/services`, `/cases`, `/blog`, `/blog/:slug`, and `/contact`.
- **Admin CMS (`/tech`)**: Manage pages, blog posts, categories, mega menu/footer, SEO/GEO/analytics, client inbox, and theme settings.
- **Vercel Serverless APIs (`/api/*`)**:
  - `/api/auth` — HMAC-signed stateless admin sessions, scrypt password hashing, brute-force rate limiting.
  - `/api/cms` — Public sanitized CMS read & authenticated CMS updates.
  - `/api/inquiries` — Client consultation/contact form submission with optional silent WhatsApp notification (CallMeBot, Meta Cloud API, UltraMsg, Webhook).
  - `/api/seo-endpoints` — Dynamic `/sitemap.xml`, `/robots.txt`, and `/llms.txt`.
  - `/api/upload` — Admin media upload (uses Vercel Blob when configured, or inline base64 for images up to 1.5MB).
  - `/api/test-whatsapp` — Admin WhatsApp delivery test.

## Deploying on Vercel
1. Go to [Vercel Dashboard](https://vercel.com/new) and import the GitHub repository `RIAntor02/tamim`.
2. Leave **Framework Preset** as **Other** (no build command or custom output directory needed).
3. Click **Deploy**.

### Default Admin Login
- **URL**: `/tech`
- **Username**: `admin`
- **Password**: `1234` *(Change immediately after first login or set `ADMIN_USERNAME` / `ADMIN_PASSWORD` in Vercel Environment Variables.)*

### Recommended Environment Variables (for Persistent CMS Edits & Media Uploads)
Because Vercel serverless functions have a read-only filesystem (writes without a database fall back to ephemeral `/tmp`), connect storage in your Vercel project **Settings → Environment Variables** (or **Storage / Marketplace**) for permanent edits:

- **Persistent CMS Data & Inbox (Upstash Redis / Vercel KV)**:
  - `KV_REST_API_URL` and `KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`)
- **Persistent Media Uploads (Vercel Blob)**:
  - `BLOB_READ_WRITE_TOKEN`
- **Admin Credentials & Session Secret (Optional)**:
  - `ADMIN_USERNAME`
  - `ADMIN_PASSWORD` (or `ADMIN_PASSWORD_HASH`)
  - `ADMIN_SESSION_SECRET`
- **Silent WhatsApp Notifications (Optional)**:
  - `WA_PROVIDER` (`callmebot`, `meta`, `ultramsg`, or `webhook`)
  - `WA_TARGET_NUMBER`
  - `WA_CALLMEBOT_KEY` / `WA_META_PHONE_ID` + `WA_META_TOKEN` / `WA_ULTRAMSG_INSTANCE` + `WA_ULTRAMSG_TOKEN` / `WA_WEBHOOK_URL`
