# Tax & Tech Legal — Chambers Website & Serverless CMS (GitHub + Vercel Ready)

Full-featured bilingual (**English / বাংলা**) legal & income tax chambers web application for **Advocate S. M. Mahmudul (Tamim)**, engineered for seamless GitHub + Vercel deployment as well as traditional PHP hosting.

## Key Features
- **Full-Screen Hero & Balanced Editorial Sections**: Responsive `100vh` Hero section with proportional chamber sections, smart 20%-reveal video autoplay on desktop, and mobile-optimized inline video playback.
- **Permanent GitHub + Vercel Sync**: All edits made in `/tech` (pages, blog posts, services, logo, GA4 tag, Meta Pixel, SEO/GEO settings, and admin credentials) can sync directly to `data/site-data.json` and `uploads/` in your GitHub repository so changes persist across Vercel cold starts and redeployments.
- **One-Click Full Live Site ZIP Export & Safe ZIP Updater**: Export the entire live website (including all edits and uploaded media) as a portable `.zip` archive anytime.
- **Technical SEO, Bilingual `hreflang`, GEO (`/llms.txt`) & Analytics**: Dynamic `/sitemap.xml`, `/robots.txt`, `/llms.txt`, JSON-LD `@graph` schema, GA4, Meta Pixel, GTM, and Search Console verification.

## GitHub + Vercel Deployment & Permanent Storage Setup
1. Extract and push all files to your GitHub repository (`main` branch) and import the repository in Vercel.
2. Open `https://your-domain.vercel.app/tech` and log in (`smtamim` / `tamimbhai`).
3. To make all `/tech` edits persist permanently in GitHub automatically, add these Environment Variables in **Vercel Project Settings -> Environment Variables** (or configure them in `/tech` -> **Theme & Settings**):
   - `GITHUB_TOKEN`: GitHub Personal Access Token with **Contents: Read and write** permission
   - `GITHUB_REPO`: `your-username/your-repo-name`
   - `GITHUB_BRANCH`: `main`
