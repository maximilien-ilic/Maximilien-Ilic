#!/usr/bin/env node
// Génère les cartes SVG « action boursière » d'un profil GitHub.
// Usage : GH_LOGIN=pseudo GH_TOKEN=xxx node scripts/generate.mjs
// Pourquoi du SVG ? GitHub supprime tout CSS/JS d'un README : seules les images passent.
// Un SVG est une image, mais on peut y dessiner (et même animer) ce qu'on veut.
import { writeFile, readFile, mkdir } from 'node:fs/promises';

const LOGIN = process.env.GH_LOGIN || process.argv[2];
const TOKEN = process.env.GH_TOKEN;
// ── Contenu éditable des cartes statiques ─────────────────────────────────
// Bio de la carte profil (prioritaire sur la bio GitHub ; mettre '' pour reprendre celle de GitHub)
const BIO = 'B3 student at IIM Digital School · Full Stack & DevSecOps. Open to apprenticeship from September 2026.';

const WHOAMI = [
  ['OS', 'Arch Linux x86_64 (btw)'], ['DE', 'KDE Plasma 6'],
  ['ROLE', 'Full Stack Developer'], ['SCHOOL', 'IIM Digital School · B3 (2024 → 2027)'],
  ['FOCUS', 'Backend · Cybersecurity · DevSecOps'], ['STATUS', 'Open to apprenticeship · Sept 2026'],
];
const WHOAMI_WIDE = [
  ['MISSION', 'Building secure apps and automating everything else'],
  ['FUN FACT', 'My CI/CD pipeline reviews my code security before I do'],
];

const CURRENTLY = [
  ['BUILDING', 'a full stack digital health platform (React · NestJS · Prisma · Stripe Connect)'],
  ['SECURING', 'every PR with an automated audit pipeline (n8n + Claude API)'],
  ['BREAKING', 'XSS, CSRF and SQL injection... in controlled environments only'],
  ['LEARNING', "always. That's the whole point."],
];

const STACK = [
  ['LANGUAGES', [['TypeScript', '#3178C6'], ['JavaScript', '#F7DF1E'], ['Python', '#3670A0'], ['PHP', '#777BB4'], ['SQL', '#4479A1'], ['HTML5', '#E34F26']]],
  ['FRAMEWORKS', [['NestJS', '#E0234E'], ['Next.js', '#F0F6FC'], ['React', '#61DAFB'], ['FastAPI', '#009688'], ['Vue.js', '#4FC08D'], ['Symfony', '#F0F6FC'], ['Node.js', '#6DA55F']]],
  ['DATA', [['PostgreSQL', '#336791'], ['Prisma', '#5A67D8'], ['MySQL', '#4479A1'], ['Supabase', '#3ECF8E']]],
  ['CLOUD & DEVOPS', [['AWS', '#FF9900'], ['Docker', '#2496ED'], ['Arch Linux', '#1793D1'], ['Nginx', '#009639'], ['n8n', '#EA4B71'], ['GitHub Actions', '#2088FF']]],
  ['SECURITY', [['JWT RS256', '#D63AFF'], ['Stripe Connect', '#635BFF'], ['RGPD', '#2F6BFF'], ['Claude API', '#D97757']]],
  ['TOOLS', [['Git', '#F05033'], ['GitHub', '#F0F6FC'], ['Figma', '#F24E1E'], ['WordPress', '#21759B']]],
];
const OUT = 'assets';
const README = 'README.md';

// ── Palette ───────────────────────────────────────────────────────────────
// accent = identité visuelle ; up/down = codes couleur de la bourse (graphique uniquement)
const C = {
  accent: '#BE1E4C', // contours, titres de section, statut « active », heatmap
  up: '#3FB950',     // bougie haussière
  down: '#F85149',   // bougie baissière
  quiet: '#6E7681',  // dépôt inactif
  bg: '#0D1117', border: '#262C36', grid: '#1C222B', strip: '#111722',
  text: '#F0F6FC', soft: '#C9D1D9', muted: '#8B949E', bar: '#3A404A', empty: '#161B22',
};

const STYLE = `<style>
.sans{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif}
.mono{font-family:ui-monospace,SFMono-Regular,'SF Mono',Menlo,Consolas,monospace}
</style>`;

// ── Helpers ───────────────────────────────────────────────────────────────
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);
const k = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, '')}K` : String(n));
const sum = (a) => a.reduce((x, y) => x + y, 0);

const svg = (w, h, body, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${STYLE}${extra}
<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="12" fill="${C.bg}" stroke="${C.border}"/>
${body}</svg>`;

const header = (title, w, right = '') => `<text x="32" y="40" class="mono" font-size="11" font-weight="700" letter-spacing="2" fill="${C.accent}">▲ ${esc(title)}</text>${right}
<line x1="0" y1="62" x2="${w}" y2="62" stroke="${C.border}"/>`;

// Point qui « pulse » (animation CSS) : indicateur LIVE / statut ouvert
const PULSE = `<style>@keyframes pulse{0%,100%{opacity:1}50%{opacity:.25}}.pulse{animation:pulse 1.6s ease-in-out infinite}</style>`;
const live = (x, y, label) => `<circle class="pulse" cx="${x}" cy="${y}" r="4" fill="${C.accent}"/>`
  + `<text x="${x + 10}" y="${y + 4}" class="mono" font-size="11" font-weight="700" letter-spacing="2" fill="${C.accent}">${esc(label)}</text>`;

const ABBR = { TypeScript: 'TS', JavaScript: 'JS', Python: 'PY', HTML: 'H5', CSS: 'CS', SCSS: 'SC', Vue: 'V', Shell: 'SH', Go: 'GO', Rust: 'RS', Java: 'JV', 'C++': 'C+', 'C#': 'C#', PHP: 'PH', Markdown: 'MD', Dockerfile: 'DK', HCL: 'TF', Svelte: 'SV', Kotlin: 'KT', Dart: 'DT', Ruby: 'RB', Lua: 'LU', C: 'C' };
const lum = (hex) => { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };

// Petite icône carrée façon « logo de langage » (couleur officielle GitHub)
const langIcon = (x, y, lang, s = 18) => {
  if (!lang) return '';
  const color = lang.color || C.muted;
  const ab = ABBR[lang.name] || lang.name.slice(0, 2).toUpperCase();
  return `<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="3" fill="${color}"/>`
    + `<text x="${x + s / 2}" y="${y + s * 0.68}" text-anchor="middle" class="mono" font-size="${s * 0.45}" font-weight="700" fill="${lum(color) > 0.6 ? '#1F2328' : '#FFFFFF'}">${esc(ab)}</text>`;
};

// L'avatar est intégré en base64 : un SVG affiché comme <img> ne peut pas charger d'image externe.
const avatar = (cx, cy, r, d, stroke) => {
  const id = `av${r}`;
  const inner = d.avatar
    ? `<clipPath id="${id}"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath><image href="${d.avatar}" x="${cx - r}" y="${cy - r}" width="${2 * r}" height="${2 * r}" clip-path="url(#${id})" preserveAspectRatio="xMidYMid slice"/>`
    : `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${C.empty}"/><text x="${cx}" y="${cy + r * 0.35}" text-anchor="middle" class="sans" font-weight="700" font-size="${r}" fill="${C.text}">${esc(d.login[0].toUpperCase())}</text>`;
  return inner + `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${C.accent}" stroke-width="${stroke}"/>`;
};

const wrap = (text, max) => {
  const lines = [''];
  for (const w of text.split(/\s+/).filter(Boolean)) {
    const cur = lines[lines.length - 1];
    if ((cur + ' ' + w).trim().length > max && cur) lines.push(w);
    else lines[lines.length - 1] = (cur + ' ' + w).trim();
  }
  return lines.filter(Boolean);
};

// ── Données GitHub (une seule requête GraphQL) ────────────────────────────
const QUERY = `query($login:String!,$from:DateTime!,$to:DateTime!){
  user(login:$login){
    login name bio location company avatarUrl(size:200)
    followers{totalCount}
    repositories(ownerAffiliations:OWNER,privacy:PUBLIC){totalCount}
    top:repositories(first:30,ownerAffiliations:OWNER,isFork:false,privacy:PUBLIC,orderBy:{field:PUSHED_AT,direction:DESC}){
      nodes{ name url stargazerCount pushedAt primaryLanguage{name color}
        defaultBranchRef{target{... on Commit{history{totalCount}}}} }
    }
    all:repositories(first:100,ownerAffiliations:OWNER,isFork:false,privacy:PUBLIC){
      nodes{ languages(first:10,orderBy:{field:SIZE,direction:DESC}){edges{size node{name color}}} }
    }
    contributionsCollection(from:$from,to:$to){
      contributionCalendar{weeks{contributionDays{date contributionCount}}}
    }
  }
}`;

async function load() {
  if (process.env.MOCK_FILE) return JSON.parse(await readFile(process.env.MOCK_FILE, 'utf8'));
  if (!LOGIN || !TOKEN) throw new Error('GH_LOGIN et GH_TOKEN sont requis');
  const to = new Date();
  const from = new Date(to - 365 * 864e5);
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${TOKEN}`, 'Content-Type': 'application/json', 'User-Agent': 'stock-readme' },
    body: JSON.stringify({ query: QUERY, variables: { login: LOGIN, from: from.toISOString(), to: to.toISOString() } }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(JSON.stringify(json.errors || json));
  const user = json.data.user;
  try {
    const r = await fetch(user.avatarUrl);
    user.avatar = `data:${r.headers.get('content-type') || 'image/png'};base64,${Buffer.from(await r.arrayBuffer()).toString('base64')}`;
  } catch { user.avatar = null; }
  return user;
}

// ── Transformation : contributions → « cours de bourse » ──────────────────
function model(u) {
  const weeks = u.contributionsCollection.contributionCalendar.weeks;
  const days = weeks.flatMap((w) => w.contributionDays);
  const counts = days.map((d) => d.contributionCount);
  const n = counts.length;

  // Prix du jour i = contributions sur les 30 jours glissants qui finissent en i
  const price = (i) => sum(counts.slice(Math.max(0, i - 29), i + 1));

  // Bougie : ouverture = prix de la veille, clôture = prix du jour.
  // Dans la journée, le prix gagne les contributions du jour et perd celles d'il y a 30 jours :
  // la mèche haute = « tout ajouté », la mèche basse = « tout retiré ».
  const candles = [];
  for (let i = n - 30; i < n; i++) {
    const open = price(i - 1);
    candles.push({ open, close: price(i), high: open + counts[i], low: open - (counts[i - 30] ?? 0) });
  }

  const now = price(n - 1);
  const before = price(n - 29); // il y a 4 semaines
  const change = before ? ((now - before) / before) * 100 : 0;

  const last26 = weeks.slice(-26).map((w) => w.contributionDays);

  let streak = 0;
  for (let i = counts[n - 1] ? n - 1 : n - 2; i >= 0 && counts[i] > 0; i--) streak++;
  let best = 0, run = 0;
  for (const c of counts) { run = c ? run + 1 : 0; best = Math.max(best, run); }

  const lastDate = days[n - 1].date;
  const yearTotal = sum(days.filter((d) => d.date.startsWith(lastDate.slice(0, 4))).map((d) => d.contributionCount));

  const bytes = {};
  for (const r of u.all.nodes) for (const e of r.languages.edges) {
    (bytes[e.node.name] ??= { name: e.node.name, color: e.node.color, size: 0 }).size += e.size;
  }
  const total = sum(Object.values(bytes).map((l) => l.size)) || 1;
  const sectors = Object.values(bytes).sort((a, b) => b.size - a.size).slice(0, 5).map((l) => ({ ...l, pct: (l.size / total) * 100 }));

  const cutoff = new Date(lastDate) - 30 * 864e5;
  // Tri : étoiles d'abord, puis activité la plus récente (utile tant que les étoiles sont rares)
  const repos = u.top.nodes.filter((r) => r.name.toLowerCase() !== u.login.toLowerCase()).sort((a, b) => b.stargazerCount - a.stargazerCount || new Date(b.pushedAt) - new Date(a.pushedAt)).slice(0, 8).map((r) => ({
    name: r.name, url: r.url, stars: r.stargazerCount, lang: r.primaryLanguage,
    commits: r.defaultBranchRef?.target?.history?.totalCount ?? 0,
    active: new Date(r.pushedAt) > cutoff,
    symbol: r.name.replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 5),
  }));

  return {
    login: u.login, name: u.name, bio: BIO || u.bio, location: u.location, company: u.company, avatar: u.avatar,
    followers: u.followers.totalCount, repoCount: u.repositories.totalCount,
    price: now, change, candles, weekly: last26.map((w) => sum(w.map((d) => d.contributionCount))),
    heat: last26, streak, best, yearTotal, sectors, repos, updated: lastDate,
  };
}

// ── Carte 1 : graphique en chandeliers + volume + bandeau défilant ────────
function tickerCard(d) {
  const W = 840, H = 470, P = 28;
  const up = d.change >= 0;
  const title = `$${d.login.toUpperCase()}`;
  const badgeText = `SECTOR · ${(d.sectors[0]?.name || 'CODE').toUpperCase()}`;
  // Un SVG ne sait pas mesurer du texte : on estime la largeur caractère par caractère (26px gras)
  const textW = [...title].reduce((w, ch) => w + (/[-.$Il1|]/.test(ch) ? 9 : /[MW]/.test(ch) ? 23 : 18), 0);
  const badgeX = 84 + textW + 14;
  const badgeW = 34 + badgeText.length * 7;

  let b = avatar(52, 52, 24, d, 3)
    + `<text x="84" y="58" class="sans" font-size="26" font-weight="800" fill="${C.text}">${esc(title)}</text>`
    + `<rect x="${badgeX}" y="38" width="${badgeW}" height="24" rx="12" fill="${C.accent}" fill-opacity="0.12" stroke="${C.accent}" stroke-opacity="0.5"/>`
    + langIcon(badgeX + 8, 43, d.sectors[0], 14)
    + `<text x="${badgeX + 28}" y="54" class="mono" font-size="10" font-weight="700" letter-spacing="1" fill="${C.accent}">${esc(badgeText)}</text>`
    + `<text x="84" y="80" class="sans" font-size="12" fill="${C.muted}">${esc(d.name || d.login)} · GitHub · price = contributions in the last 30 days</text>`
    + `<text x="${W - P}" y="58" text-anchor="end" class="sans" font-size="30" font-weight="800" fill="${C.text}">$${d.price.toFixed(2)}</text>`
    + `<text x="${W - P}" y="80" text-anchor="end" class="mono" font-size="12" fill="${up ? C.up : C.down}">${up ? '▲' : '▼'} ${Math.abs(d.change).toFixed(1)}% · 4 weeks</text>`;

  // Chandeliers
  const x0 = P, cw = W - 2 * P, y0 = 100, ch = 196;
  const hi = Math.max(...d.candles.map((c) => c.high));
  const lo = Math.min(...d.candles.map((c) => c.low));
  const pad = (hi - lo) * 0.08 || 1;
  const y = (v) => y0 + ch - ((v - (lo - pad)) / (hi - lo + 2 * pad)) * ch;
  for (let i = 0; i <= 4; i++) b += `<line x1="${x0}" x2="${x0 + cw}" y1="${y0 + (i * ch) / 4}" y2="${y0 + (i * ch) / 4}" stroke="${C.grid}"/>`;
  const slot = cw / d.candles.length, bw = slot * 0.6;
  d.candles.forEach((c, i) => {
    const x = x0 + slot * i + slot / 2;
    const color = c.close >= c.open ? C.up : C.down;
    const top = y(Math.max(c.open, c.close)), bot = y(Math.min(c.open, c.close));
    const h = Math.max(bot - top, 2);
    b += `<line x1="${x}" x2="${x}" y1="${y(c.high)}" y2="${y(c.low)}" stroke="${color}" stroke-width="1.5"/>`
      + `<rect x="${x - bw / 2}" y="${(top + bot) / 2 - h / 2}" width="${bw}" height="${h}" rx="1.5" fill="${color}"/>`;
  });

  // Volume hebdo
  const vy = 312, vh = 64, vmax = Math.max(...d.weekly, 1), vs = cw / d.weekly.length;
  d.weekly.forEach((v, i) => {
    const h = Math.max((v / vmax) * vh, 2);
    b += `<rect x="${x0 + vs * i + vs * 0.2}" y="${vy + vh - h}" width="${vs * 0.6}" height="${h}" fill="${C.bar}"/>`;
  });
  b += `<line x1="${x0}" x2="${x0 + cw}" y1="${vy + vh}" y2="${vy + vh}" stroke="${C.grid}"/>`
    + `<text x="${x0}" y="${vy + vh + 18}" class="mono" font-size="10" fill="${C.muted}">volume = contributions per week · last 26 weeks</text>`
    + `<text x="${x0 + cw}" y="${vy + vh + 18}" text-anchor="end" class="mono" font-size="10" fill="${C.muted}">updated ${d.updated}</text>`;

  // Bandeau défilant (animation CSS : elle fonctionne dans un SVG affiché en <img>)
  const sy = 436;
  let seq = '', off = 0;
  for (const r of d.repos) {
    const label = `${r.name.toUpperCase()} ★${k(r.stars)}`;
    const tw = label.length * 7.3;
    seq += langIcon(off, sy - 8, r.lang, 16)
      + `<text x="${off + 24}" y="${sy + 4}" class="mono" font-size="12" font-weight="700" fill="${C.text}">${esc(label)}</text>`
      + `<text x="${off + 32 + tw}" y="${sy + 4}" class="mono" font-size="11" fill="${r.active ? C.up : C.quiet}">${r.active ? '▲' : '■'}</text>`;
    off += 24 + tw + 8 + 12 + 36;
  }
  const L = off || W;
  let strip = '';
  for (let c = 0; c < Math.ceil(cw / L) + 1; c++) strip += `<g transform="translate(${c * L} 0)">${seq}</g>`;
  const anim = `<style>@keyframes scroll{from{transform:translateX(0)}to{transform:translateX(-${L}px)}}.marquee{animation:scroll ${(L / 40).toFixed(1)}s linear infinite}</style>
<clipPath id="strip"><rect x="${P}" y="${sy - 18}" width="${cw}" height="36"/></clipPath>`;
  b += `<rect x="${P}" y="${sy - 18}" width="${cw}" height="36" fill="${C.strip}"/>`
    + `<g clip-path="url(#strip)"><g transform="translate(${P + 10} 0)"><g class="marquee">${strip}</g></g></g>`;

  return svg(W, H, b, anim);
}

// ── Carte 2 : profil ──────────────────────────────────────────────────────
function profileCard(d) {
  const W = 840;
  const lines = wrap(d.bio || '', 52).slice(0, 3);
  const metaY = 152 + lines.length * 24;
  const H = Math.max(metaY + 34, 250);
  const meta = [d.location, d.company, `${d.followers.toLocaleString('en-US')} followers`, `${d.repoCount} repositories`].filter(Boolean).join(' · ');
  const b = header('COMPANY PROFILE', W)
    + `<text x="32" y="112" class="sans" font-size="30" font-weight="800" fill="${C.text}">${esc(d.name || d.login)}</text>`
    + lines.map((l, i) => `<text x="32" y="${148 + i * 24}" class="sans" font-size="17" fill="${C.soft}">${esc(l)}</text>`).join('')
    + `<text x="32" y="${metaY}" class="mono" font-size="12" fill="${C.muted}">${esc(meta)}</text>`
    + avatar(W - 110, 62 + (H - 62) / 2, 66, d, 5);
  return svg(W, H, b);
}

// ── Carte 3 : holdings (dépôts les plus étoilés) ──────────────────────────
function holdingsCard(d) {
  const W = 840, rows = d.repos.slice(0, 6), RH = 46, top = 72;
  const H = top + Math.max(rows.length, 1) * RH + 14;
  let b = header('HOLDINGS', W);
  if (!rows.length) b += `<text x="32" y="${top + 28}" class="mono" font-size="12" fill="${C.muted}">no public repositories yet</text>`;
  rows.forEach((r, i) => {
    const yc = top + i * RH + RH / 2;
    const name = r.name.length > 30 ? r.name.slice(0, 29) + '…' : r.name;
    if (i) b += `<line x1="32" x2="${W - 32}" y1="${top + i * RH}" y2="${top + i * RH}" stroke="${C.border}"/>`;
    b += `<text x="32" y="${yc + 5}" class="mono" font-size="14" font-weight="700" fill="${C.text}">${esc(r.symbol)}</text>`
      + langIcon(130, yc - 9, r.lang)
      + `<text x="158" y="${yc + 5}" class="sans" font-size="15" fill="${C.soft}">${esc(name)}</text>`
      + `<text x="560" y="${yc + 5}" text-anchor="end" class="mono" font-size="12" fill="${C.muted}">vol ${k(r.commits)}</text>`
      + `<text x="680" y="${yc + 5}" text-anchor="end" class="sans" font-size="15" font-weight="700" fill="${C.text}">★ ${k(r.stars)}</text>`
      + `<text x="${W - 32}" y="${yc + 5}" text-anchor="end" class="mono" font-size="12" font-weight="700" fill="${r.active ? C.accent : C.quiet}">${r.active ? '▲ active' : '▼ quiet'}</text>`;
  });
  return svg(W, H, b);
}

// ── Carte 4 : répartition des langages ────────────────────────────────────
function sectorsCard(d) {
  const W = 840, top = 98, RH = 38, rows = d.sectors;
  const H = top + Math.max(rows.length - 1, 0) * RH + 36;
  const max = rows[0]?.pct || 1;
  let b = header('SECTOR ALLOCATION', W);
  rows.forEach((l, i) => {
    const yc = top + i * RH;
    b += langIcon(32, yc - 11, l, 22)
      + `<text x="66" y="${yc + 5}" class="sans" font-size="15" font-weight="700" fill="${C.text}">${esc(l.name)}</text>`
      + `<rect x="230" y="${yc - 6}" width="510" height="12" rx="6" fill="${C.bar}"/>`
      + `<rect x="230" y="${yc - 6}" width="${Math.max((510 * l.pct) / max, 12)}" height="12" rx="6" fill="${l.color || C.accent}"/>`
      + `<text x="${W - 32}" y="${yc + 5}" text-anchor="end" class="mono" font-size="12" fill="${C.muted}">${Math.round(l.pct)}%</text>`;
  });
  return svg(W, H, b);
}

// ── Carte 5 : heatmap 26 semaines + séries ────────────────────────────────
function volumeCard(d) {
  const W = 840, H = 258, x0 = 32, y0 = 88, cell = 14, gap = 3;
  const max = Math.max(...d.heat.flat().map((x) => x.contributionCount), 1);
  const OPAC = [0, 0.3, 0.5, 0.75, 1];
  let b = header('VOLUME · 26 WEEKS', W);
  d.heat.forEach((week, wi) => week.forEach((day) => {
    const row = new Date(day.date + 'T00:00:00Z').getUTCDay();
    const lvl = day.contributionCount ? Math.ceil((day.contributionCount / max) * 4) : 0;
    const x = x0 + wi * (cell + gap), y = y0 + row * (cell + gap);
    b += lvl
      ? `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2" fill="${C.accent}" fill-opacity="${OPAC[lvl]}"/>`
      : `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2" fill="${C.empty}"/>`;
  }));
  const stat = (label, value, y) => `<text x="520" y="${y}" class="mono" font-size="11" letter-spacing="1" fill="${C.muted}">${label}</text>`
    + `<text x="520" y="${y + 26}" class="sans" font-size="22" font-weight="800" fill="${C.text}">${value}</text>`;
  b += stat('UP DAYS IN A ROW', `${d.streak} days`, 98) + stat('BEST RUN', `${d.best} days`, 152) + stat('VOLUME THIS YEAR', d.yearTotal.toLocaleString('en-US'), 206);
  return svg(W, H, b);
}

// ── Carte 6 : whoami → « fondamentaux » de l'action ───────────────────────
function whoamiCard() {
  const W = 840, top = 90, RH = 58;
  const rows = Math.ceil(WHOAMI.length / 2);
  const wideY = top + rows * RH + 6;
  const H = wideY + WHOAMI_WIDE.length * RH + 6;
  let b = header('FUNDAMENTALS · $ WHOAMI', W);
  const cell = (x, y, label, value, accent) => `<text x="${x}" y="${y}" class="mono" font-size="11" letter-spacing="1" fill="${C.muted}">${esc(label)}</text>`
    + (accent ? live(x + 4, y + 20, '') : '')
    + `<text x="${x + (accent ? 16 : 0)}" y="${y + 25}" class="sans" font-size="16" font-weight="700" fill="${accent ? C.accent : C.text}">${esc(value)}</text>`;
  WHOAMI.forEach(([l, v], i) => { b += cell(32 + (i % 2) * 404, top + Math.floor(i / 2) * RH, l, v, l === 'STATUS'); });
  b += `<line x1="32" x2="${W - 32}" y1="${wideY - 16}" y2="${wideY - 16}" stroke="${C.border}"/>`;
  WHOAMI_WIDE.forEach(([l, v], i) => { b += cell(32, wideY + 8 + i * RH, l, v, false); });
  return svg(W, H, b, PULSE);
}

// ── Carte 7 : currently → fil d'actualité ─────────────────────────────────
function currentlyCard() {
  const W = 840, RH = 48, top = 70;
  const H = top + CURRENTLY.length * RH + 14;
  let b = header('MARKET NEWS · CURRENTLY', W, live(W - 80, 36, 'LIVE'));
  CURRENTLY.forEach(([tag, text], i) => {
    const yc = top + i * RH + RH / 2;
    if (i) b += `<line x1="32" x2="${W - 32}" y1="${top + i * RH}" y2="${top + i * RH}" stroke="${C.border}"/>`;
    b += `<rect x="32" y="${yc - 12}" width="104" height="24" rx="12" fill="${C.accent}" fill-opacity="0.12" stroke="${C.accent}" stroke-opacity="0.5"/>`
      + `<text x="84" y="${yc + 4}" text-anchor="middle" class="mono" font-size="10" font-weight="700" letter-spacing="1" fill="${C.accent}">${esc(tag)}</text>`
      + `<text x="156" y="${yc + 5}" class="sans" font-size="15" fill="${C.soft}">${esc(text)}</text>`;
  });
  return svg(W, H, b, PULSE);
}

// ── Carte 8 : stack technique → classes d'actifs ──────────────────────────
function stackCard() {
  const W = 840, x0 = 210, xMax = W - 32, CH = 28, GAP = 8;
  let y = 84, b = '';
  STACK.forEach(([cat, items], ci) => {
    if (ci) b += `<line x1="32" x2="${W - 32}" y1="${y - 10}" y2="${y - 10}" stroke="${C.border}"/>`;
    b += `<text x="32" y="${y + 18}" class="mono" font-size="11" font-weight="700" letter-spacing="1" fill="${C.muted}">${esc(cat)}</text>`;
    let x = x0;
    for (const [name, color] of items) {
      const w = 32 + name.length * 7; // largeur estimée (13px)
      if (x + w > xMax) { x = x0; y += CH + GAP; }
      b += `<rect x="${x}" y="${y}" width="${w}" height="${CH}" rx="6" fill="${C.empty}" stroke="${C.border}"/>`
        + `<circle cx="${x + 14}" cy="${y + CH / 2}" r="4.5" fill="${color}"/>`
        + `<text x="${x + 26}" y="${y + 18.5}" class="sans" font-size="13" font-weight="600" fill="${C.text}">${esc(name)}</text>`;
      x += w + GAP;
    }
    y += CH + 20;
  });
  return svg(W, y + 4, header('TECH STACK · ASSET CLASSES', W) + b);
}

// ── Liens cliquables sous les holdings (une image SVG n'est pas cliquable) ─
async function updateReadme(d) {
  let md;
  try { md = await readFile(README, 'utf8'); } catch { return; }
  const links = d.repos.slice(0, 6).map((r) => `<a href="${r.url}">${esc(r.name)}</a>`).join(' · ');
  md = md.replace(/(<!-- HOLDINGS:START -->)[\s\S]*?(<!-- HOLDINGS:END -->)/, (_, a, z) => `${a}\n${links}\n${z}`);
  await writeFile(README, md);
}

// ── Main ──────────────────────────────────────────────────────────────────
const d = model(await load());
await mkdir(OUT, { recursive: true });
await Promise.all([
  writeFile(`${OUT}/ticker.svg`, tickerCard(d)),
  writeFile(`${OUT}/profile.svg`, profileCard(d)),
  writeFile(`${OUT}/holdings.svg`, holdingsCard(d)),
  writeFile(`${OUT}/sectors.svg`, sectorsCard(d)),
  writeFile(`${OUT}/volume.svg`, volumeCard(d)),
  writeFile(`${OUT}/whoami.svg`, whoamiCard()),
  writeFile(`${OUT}/currently.svg`, currentlyCard()),
  writeFile(`${OUT}/stack.svg`, stackCard()),
]);
await updateReadme(d);
console.log(`✔ cartes générées pour ${d.login} — prix $${d.price}, ${d.change.toFixed(1)}% sur 4 semaines`);
