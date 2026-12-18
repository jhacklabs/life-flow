# زندگی‌آرام — LifeFlow

A Persian-first, installable, offline-capable life-management Progressive Web
App (PWA): tasks with real recurrence scheduling, an Eisenhower matrix,
kanban board, a full Jalali (Persian) calendar, Pomodoro timer, study and
fitness tracking, a learning-topics hub, journaling, and gamification — in a
"liquid glass" galaxy-themed UI. It shares its feature set and data format
with the [Obsidian plugin version](https://github.com/jhacklabs/life-flow-obsidian),
so a backup exported from one restores into the other.

**▶ Try it live:** https://life-flow.jhack-content.workers.dev/

No backend or database is required to run it — it's a static site, and all
user data is stored locally in the browser (`localStorage`), per device.

**English** · [فارسی](#فارسی)

## Features

- **Task management** — Eisenhower matrix, kanban board, list view, and a
  timeline / time-blocking view.
- **Progressive (trend) tasks** — instead of done/not-done, set a numeric
  goal (e.g. "604 pages") and log progress day by day.
- **Real recurrence engine** — tasks repeat daily, weekly on specific
  weekdays, monthly or yearly on the Jalali calendar, or on even/odd Jalali
  days; completion resets exactly when the next occurrence begins, not on a
  fixed day count. (Monthly/yearly tasks saved by older web versions keep
  their Gregorian meaning until you flip them to شمسی in the edit form.)
- **Jalali calendar** — day planner with drag-to-move / drag-to-resize task
  blocks, plus week, month, and year views.
- **Pomodoro** — work/short/long-break timer with task assignment, session
  log, and a daily/weekly report broken down by task. Finishing a session
  on a progressive task asks how much progress you made.
- **Study, fitness, and learning tracking** with hand-drawn SVG charts
  (bar / line / weekly overview / daily progress arc). Learning topics have
  subsections (e.g. تثبیت، مرور، حفظ) backed by progressive tasks, a goal
  with an optional Jalali target date, and a shared recurrence routine.
- **Notes and journaling** — colorful checklist-style lists plus a browsable
  daily journal.
- **Gamification** — XP, levels, streaks, and unlockable badges.
- **Reminders** — browser notifications while the app is open in a tab, each
  type toggleable in Settings: task reminders, Pomodoro end, learning-goal
  deadlines (within 3 days), and a morning digest of today's tasks.
- **Bring-your-own-key AI weekly summary** — works with your own API key from
  Anthropic, OpenAI, xAI (Grok), or Kimi, configurable in Settings and stored
  only in your browser. Never commit a real API key to the repo.
- **Backup manager** — export/import your data as JSON, or keep multiple
  named snapshots in the browser.
- **Optional cloud sync** — pair devices with a short sync code backed by a
  Cloudflare Worker + D1 database (see below).
- **Installable PWA** — offline-ready service worker; works with no internet
  after the first load.
- **Settings** — dark/light theme and a language switcher (Persian, English,
  French, Arabic; core navigation is translated, deeper content is being
  extended).

## Tech stack

- **React 19**, pre-bundled locally as `react.bundle.js` — no CDN, no
  internet needed to load React itself.
- **Tailwind CSS**, precompiled and purged into `styles.css` — no runtime JIT.
- Hand-written **SVG charts** (no charting library).
- **Vazirmatn** Persian webfont from Google Fonts, with a system-font
  fallback so the UI still looks right offline.
- **Service worker** (`sw.js`) for offline caching and PWA installability.
- Optional sync API: **Cloudflare Workers + D1** (`index.js`,
  `wrangler.toml`, `package.json`).

## Quick start

Just want to use it? Open the [live site](https://life-flow.jhack-content.workers.dev/),
or run it yourself — no `npm install`, no build step:

```bash
git clone https://github.com/jhacklabs/life-flow.git
cd life-flow
python3 -m http.server 8080   # or: npx serve .
```

Then open `http://localhost:8080`. Serving locally is recommended over opening
`index.html` via `file://`, since some browsers restrict `localStorage` and
service workers on that protocol.

To install it as an app, open the served site in Chrome/Edge and use the
install prompt, or on iPhone use Safari → Share → **Add to Home Screen**.

## Project structure

```text
index.html        # The site: head, splash screen, and the pre-compiled app
app.jsx           # Readable JSX source of the whole app (development source)
react.bundle.js   # React + ReactDOM, bundled and minified locally
styles.css        # Precompiled, purged Tailwind CSS
manifest.json     # PWA manifest
sw.js             # Service worker: offline caching + install support
logo.png          # App logo (splash screen, desktop sidebar)
icon-192.png      # PWA icon, 192×192
icon-512.png      # PWA icon, 512×512
index.js          # Optional cloud-sync API (Cloudflare Worker + D1)
wrangler.toml     # Worker configuration
package.json      # Wrangler dev/deploy scripts for the sync worker
```

`index.html` is self-contained; `app.jsx` is only needed to read or modify the
source.

## Local development

You need a build step only if you edit `app.jsx`. Requirements: Node.js ≥ 18,
esbuild, and the Tailwind CSS CLI.

```bash
npm install -g esbuild tailwindcss@3

# Compile app.jsx → plain JS
esbuild app.jsx \
  --jsx=transform --jsx-factory=React.createElement --jsx-fragment=React.Fragment \
  --minify --outfile=compiled.js

# Replace the app script block in index.html with the contents of compiled.js
# (the <script> right after the react.bundle.js tag)

# If you changed className strings, rebuild the stylesheet
tailwindcss -i input.css -o styles.css --minify --content "./app.jsx,./index.html"
# where input.css contains: @tailwind base; @tailwind components; @tailwind utilities;

# Bump the cache version in sw.js so returning users get the new build
```

## Deploying

It's a static site: upload the folder's contents (keeping `index.html` at the
root) to any static host — GitHub Pages, Cloudflare Pages, Netlify, Vercel,
or similar. Asset paths are relative, so subpath hosting works, but verify
after deploying.

## Cloud sync (optional)

By default data never leaves the browser. The included Worker (`index.js`)
adds optional sync: the app generates a short sync code; push from one device,
enter the same code on another, and pull. There is no login — **the code
itself is the shared secret**, so treat it like a password. This is a
single-person pairing mechanism, not a multi-user auth system.

To deploy your own: create a Cloudflare D1 database, bind it to a Worker with
the binding name `DB`, deploy `index.js` (via the dashboard or
`npm run deploy` with Wrangler), then paste the Worker URL into the app's
backup manager. Note that `wrangler.toml` in this repo points at the author's
database; adjust it to your own setup before deploying.

## Data, backup & privacy

- All data lives in `localStorage` on each device; export a JSON backup from
  the backup manager before clearing browser data or switching devices.
- The AI summary calls only the provider you configure, with your own key,
  stored only in your browser. Direct browser calls depend on each provider's
  CORS policy; Anthropic supports this explicitly, others may need a small
  proxy if their policy changes.
- Reminders fire while the app is open; background push is not implemented.

An Obsidian-plugin version of LifeFlow lives in
[life-flow-obsidian](https://github.com/jhacklabs/life-flow-obsidian).

## Contributing

Issues and pull requests are welcome. If you change `app.jsx`, please rebuild
`index.html` and bump the service-worker cache version as described above.

## فارسی

**زندگی‌آرام (LifeFlow)** یک اپلیکیشن وب پیشرونده (PWA) فارسی‌زبان برای
مدیریت زندگی است: مدیریت تسک با تکرار واقعی (روزانه، هفتگی با روزهای
دلخواه، ماهانه و سالانه‌ی شمسی، روزهای زوج/فرد)، تسک روند‌دار با هدف عددی،
ماتریس آیزنهاور، بورد کانبان، تقویم کامل شمسی (روزانه با درگ‌اند‌دراپ،
هفتگی، ماهانه، سالانه)، پومودورو با گزارش، پیگیری مطالعه و ورزش، بخش
یادگیری با زیربخش و هدف شمسی، یادداشت روزانه و گیمیفیکیشن — کاملاً
آفلاین‌کار و قابل نصب روی موبایل و دسکتاپ. امکانات و قالب داده‌اش با نسخه‌ی
پلاگین اوبسیدین یکی است و بکاپ هرکدام در دیگری بازگردانی می‌شود.

- نسخه آنلاین: https://life-flow.jhack-content.workers.dev/
- همه داده‌ها فقط در حافظه محلی مرورگر (`localStorage`) ذخیره می‌شوند و
  سروری در کار نیست؛ همگام‌سازی ابری با Cloudflare اختیاری است.
- برای اجرا کافی است پوشه پروژه را با یک سرور ایستا سرو کنید
  (`python3 -m http.server 8080`) و `http://localhost:8080` را باز کنید؛
  نیازی به نصب یا بیلد نیست.
- خلاصه هفتگی هوش مصنوعی با کلید API خودتان کار می‌کند و کلید فقط در
  مرورگر شما ذخیره می‌شود.

## License

[GNU General Public License v2.0](LICENSE)
