import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, 'src');
const REPORT_PATH = path.join(ROOT, 'colorimetry_audit_report.md');
const BASELINE_JSON = path.join(os.tmpdir(), 'openlms_colorimetry_baseline.json');

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];

const PREVIEW_PORT = 4179;
const CDP_PORT = 9231;
const BASE_URL = `http://127.0.0.1:${PREVIEW_PORT}`;

const args = process.argv.slice(2);
const phaseArg = args.includes('--after') ? 'after' : args.includes('--before') ? 'before' : 'auto';

// ---------------------------------------------------------------------------
// 1. STATIC COLORIMETRY AUDIT (src/**/*.{css,tsx,ts})
// ---------------------------------------------------------------------------
async function walkFiles(dir, out = []) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      await walkFiles(full, out);
    } else if (/\.(css|tsx|ts)$/.test(e.name)) {
      out.push(full);
    }
  }
  return out;
}

const TAILWIND_COLOR_CLASS_RE =
  /\b(?:(?:dark|light|hover|focus|active|group-hover|disabled|placeholder|sm|md|lg|xl|2xl|min-\[[^\]]+\]|max-\[[^\]]+\]):)*(?:text|bg|border|ring|from|via|to|fill|stroke|shadow|divide|outline|accent|caret)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|black|white)(?:-\d{2,3})?(?:\/\d{1,3}|\/\[[^\]]+\])?\b/g;

const HEX_RE = /#[0-9a-fA-F]{3,8}\b/g;
const FUNC_COLOR_RE = /\b(?:rgba?|hsla?)\([^)]+\)/g;
const TOKEN_VAR_RE = /var\(--[a-z0-9-]+\)/gi;
const TINTED_SHADOW_RE =
  /\bshadow-(?:slate|gray|zinc|red|orange|amber|yellow|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|\[#[^\]]+\])(?:-\d{2,3})?(?:\/\d{1,3})?\b/g;

const AI_MARKER_RE =
  /(?:cyan-|sky-|blue-|purple-|violet-|indigo-|fuchsia-|#00BCFF|#0030C8|#0071E3|#0A84FF|#2997FF|#BF5AF2|#00FF66|bg-gradient-to-(?:r|l|tr|br).*?(?:from-(?:purple|indigo|cyan|sky|blue)|to-(?:purple|indigo|cyan|sky|blue)))/g;

// Brand SVGs officially required in AuthPage.tsx (Google & Microsoft logos)
const OFFICIAL_BRAND_SVG_HEX = new Set([
  '#EA4335', '#4285F4', '#FBBC05', '#34A853',
  '#F35325', '#81BC06', '#05A6F0', '#FFBA08',
]);

async function runStaticAudit() {
  const files = await walkFiles(SRC_DIR);
  const uniqueHexAll = new Set();
  const uniqueHexOutsideTokens = new Set();
  const uniqueRgbAll = new Set();
  const uniqueTwClasses = new Set();

  let tokenVarCount = 0;
  let hardcodedUiColorCount = 0;
  let tintedShadowCount = 0;
  const aiMarkers = [];
  const fileBreakdown = [];

  for (const fullPath of files) {
    const rel = path.relative(ROOT, fullPath).replace(/\\/g, '/');
    const content = await fs.readFile(fullPath, 'utf8');
    const isTokenFile = rel === 'src/index.css';
    const isUntouchableService = rel.startsWith('src/services/');
    const lines = content.split(/\r?\n/);

    let fileTokens = 0;
    let fileHardcodedHex = 0;
    let fileTwColors = 0;
    let fileAiMarkers = 0;
    const fileHexSet = new Set();

    lines.forEach((line, idx) => {
      // Skip comments for hex/color counting in TS/CSS
      const trimmed = line.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) {
        return;
      }

      const vars = line.match(TOKEN_VAR_RE) || [];
      fileTokens += vars.length;
      tokenVarCount += vars.length;

      const hexes = line.match(HEX_RE) || [];
      for (const h of hexes) {
        const up = h.toUpperCase();
        // Skip official Google/Microsoft SVG path fills in AuthPage.tsx and ProfilePage.tsx
        if (
          (rel === 'src/pages/AuthPage.tsx' || rel === 'src/pages/ProfilePage.tsx') &&
          line.includes('fill=') &&
          OFFICIAL_BRAND_SVG_HEX.has(up)
        ) {
          continue;
        }
        uniqueHexAll.add(up);
        if (!isTokenFile && !isUntouchableService) {
          uniqueHexOutsideTokens.add(up);
          fileHardcodedHex++;
          hardcodedUiColorCount++;
          fileHexSet.add(up);
        }
      }

      const funcs = line.match(FUNC_COLOR_RE) || [];
      for (const f of funcs) {
        uniqueRgbAll.add(f);
        if (!isTokenFile && !isUntouchableService) {
          hardcodedUiColorCount++;
        }
      }

      const tw = line.match(TAILWIND_COLOR_CLASS_RE) || [];
      for (const c of tw) {
        uniqueTwClasses.add(c);
        if (!isTokenFile && !isUntouchableService) {
          fileTwColors++;
        }
      }

      const shadows = line.match(TINTED_SHADOW_RE) || [];
      tintedShadowCount += shadows.length;

      if (!isUntouchableService) {
        const markers = line.match(AI_MARKER_RE) || [];
        if (markers.length > 0) {
          fileAiMarkers += markers.length;
          aiMarkers.push({
            file: rel,
            line: idx + 1,
            matches: [...new Set(markers)],
            snippet: trimmed.slice(0, 110),
          });
        }
      }
    });

    if (!isTokenFile && !isUntouchableService && (fileHardcodedHex > 0 || fileAiMarkers > 0)) {
      fileBreakdown.push({
        file: rel,
        tokens: fileTokens,
        hardcodedHex: fileHardcodedHex,
        twColorClasses: fileTwColors,
        aiMarkers: fileAiMarkers,
        uniqueHex: [...fileHexSet].sort(),
      });
    }
  }

  fileBreakdown.sort((a, b) => b.hardcodedHex + b.aiMarkers * 3 - (a.hardcodedHex + a.aiMarkers * 3));

  const adherenceDenom = tokenVarCount + hardcodedUiColorCount;
  const tokenAdherencePct =
    adherenceDenom > 0 ? Number(((tokenVarCount / adherenceDenom) * 100).toFixed(1)) : 100;

  return {
    totalFilesScanned: files.length,
    tokenVarReferences: tokenVarCount,
    hardcodedUiColorOccurrences: hardcodedUiColorCount,
    uniqueHexAll: [...uniqueHexAll].sort(),
    uniqueHexOutsideTokens: [...uniqueHexOutsideTokens].sort(),
    uniqueRgbCount: uniqueRgbAll.size,
    uniqueTailwindColorClassesCount: uniqueTwClasses.size,
    tintedShadowCount,
    tokenAdherencePct,
    aiMarkersCount: aiMarkers.length,
    aiMarkers,
    fileBreakdown,
  };
}

// ---------------------------------------------------------------------------
// 2. DYNAMIC COLORIMETRY & WCAG 2.1 CONTRAST AUDIT (Headless Chrome CDP)
// ---------------------------------------------------------------------------
async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function findChrome() {
  for (const c of CHROME_CANDIDATES) {
    try {
      await fs.access(c);
      return c;
    } catch {}
  }
  throw new Error('No Chrome/Edge executable found for headless audit.');
}

async function waitForHttp(url, maxMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < maxMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function waitForCdp(maxMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < maxMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`);
      if (res.ok) {
        const targets = await res.json();
        const page = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) return page.webSocketDebuggerUrl;
      }
    } catch {}
    await sleep(250);
  }
  throw new Error('Timed out waiting for Chrome DevTools Protocol.');
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
  }
  async connect() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data.toString());
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evalJs(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.text || 'JS eval error');
    }
    return res.result?.value;
  }
  close() {
    this.ws.close();
  }
}

const IN_PAGE_AUDIT_FN = `(() => {
  function parseColor(str) {
    if (!str || str === 'transparent') return null;
    const m = str.match(/rgba?\\((\\d+(?:\\.\\d+)?),\\s*(\\d+(?:\\.\\d+)?),\\s*(\\d+(?:\\.\\d+)?)(?:,\\s*(\\d+(?:\\.\\d+)?))?\\)/);
    if (!m) return null;
    return {
      r: Number(m[1]),
      g: Number(m[2]),
      b: Number(m[3]),
      a: m[4] !== undefined ? Number(m[4]) : 1,
    };
  }

  function blend(fg, bg) {
    const a = fg.a;
    return {
      r: fg.r * a + bg.r * (1 - a),
      g: fg.g * a + bg.g * (1 - a),
      b: fg.b * a + bg.b * (1 - a),
      a: 1,
    };
  }

  function relLum(c) {
    const toLin = (v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * toLin(c.r) + 0.7152 * toLin(c.g) + 0.0722 * toLin(c.b);
  }

  function contrastRatio(c1, c2) {
    const l1 = relLum(c1);
    const l2 = relLum(c2);
    const hi = Math.max(l1, l2);
    const lo = Math.min(l1, l2);
    return (hi + 0.05) / (lo + 0.05);
  }

  function rgbToHsl(c) {
    const r = c.r / 255, g = c.g / 255, b = c.b / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
      else if (max === g) h = ((b - r) / d + 2) * 60;
      else h = ((r - g) / d + 4) * 60;
    }
    return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
  }

  function toHex(c) {
    const h = (n) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, '0');
    return '#' + h(c.r) + h(c.g) + h(c.b);
  }

  const rootBg = parseColor(getComputedStyle(document.body).backgroundColor) || { r: 17, g: 17, b: 19, a: 1 };

  function getEffectiveBg(el) {
    const chain = [];
    let cur = el;
    while (cur && cur.nodeType === 1) {
      const bg = parseColor(getComputedStyle(cur).backgroundColor);
      if (bg && bg.a > 0) chain.push(bg);
      cur = cur.parentElement;
    }
    let acc = { ...rootBg, a: 1 };
    for (let i = chain.length - 1; i >= 0; i--) {
      acc = blend(chain[i], acc);
    }
    return acc;
  }

  function hasDirectText(el) {
    for (const n of el.childNodes) {
      if (n.nodeType === 3 && n.textContent && n.textContent.trim().length > 0) return true;
    }
    return false;
  }

  function isVisible(el) {
    const st = getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) < 0.05) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    return true;
  }

  // Skip elements sitting directly over course cover photos (where dark scrim handles legibility)
  function isOverMediaImage(el) {
    let cur = el;
    while (cur && cur !== document.body) {
      if (cur.classList && cur.classList.contains('glass-badge-overlay')) return true;
      const prev = cur.previousElementSibling;
      if (prev && prev.querySelector && prev.querySelector('img') && getComputedStyle(prev).position === 'absolute') {
        return true;
      }
      cur = cur.parentElement;
    }
    return false;
  }

  const failures = [];
  let checkedElements = 0;

  // Saturated hue buckets (quantized to 20-deg bins where S > 70% and L between 18% and 82%)
  const saturatedHues = new Set();

  // 60-30-10 area estimation inside viewport
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const totalViewportArea = vw * vh;
  let surfaceArea = 0;
  let accentArea = 0;

  for (const el of document.querySelectorAll('body *')) {
    if (!isVisible(el)) continue;
    const tag = el.tagName.toLowerCase();
    if (['script', 'style', 'svg', 'path', 'circle', 'rect', 'line', 'polyline', 'polygon'].includes(tag)) continue;

    const st = getComputedStyle(el);
    const rect = el.getBoundingClientRect();

    // Area categorization (within visible viewport)
    const visW = Math.max(0, Math.min(rect.right, vw) - Math.max(rect.left, 0));
    const visH = Math.max(0, Math.min(rect.bottom, vh) - Math.max(rect.top, 0));
    const area = visW * visH;

    const rawBg = parseColor(st.backgroundColor);
    if (rawBg && rawBg.a > 0.08 && area > 20 && area < totalViewportArea * 0.92) {
      const eff = blend(rawBg, rootBg);
      const hsl = rgbToHsl(eff);
      if (hsl.s > 35 && hsl.l > 15 && hsl.l < 85) {
        accentArea += area;
        if (hsl.s > 70 && hsl.l > 18 && hsl.l < 82) {
          saturatedHues.add(Math.floor(hsl.h / 20) * 20);
        }
      } else if (Math.abs(relLum(eff) - relLum(rootBg)) > 0.008) {
        surfaceArea += area;
      }
    }

    const fgRaw = parseColor(st.color);
    if (fgRaw && fgRaw.a > 0.1) {
      const fgHsl = rgbToHsl(fgRaw);
      if (fgHsl.s > 70 && fgHsl.l > 18 && fgHsl.l < 82) {
        saturatedHues.add(Math.floor(fgHsl.h / 20) * 20);
      }
    }

    // Check text contrast
    const isInput = tag === 'input' || tag === 'textarea' || tag === 'select';
    const checkText = hasDirectText(el) || (isInput && (el.value || el.placeholder));
    if (!checkText) continue;
    if (isOverMediaImage(el)) continue;

    const effBg = getEffectiveBg(el);
    const fontSize = parseFloat(st.fontSize) || 14;
    const fontWeight = parseInt(st.fontWeight, 10) || 400;
    const isLargeText = fontSize >= 24 || (fontSize >= 18.66 && fontWeight >= 700);
    const requiredRatio = isLargeText ? 3.0 : 4.5;

    if (hasDirectText(el) && fgRaw) {
      checkedElements++;
      const effFg = blend(fgRaw, effBg);
      const ratio = contrastRatio(effFg, effBg);
      if (ratio < requiredRatio) {
        failures.push({
          kind: 'text',
          tag,
          text: (el.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 60),
          fg: toHex(effFg),
          bg: toHex(effBg),
          ratio: Number(ratio.toFixed(2)),
          required: requiredRatio,
          fontSize: Math.round(fontSize),
          cls: String(el.className || '').slice(0, 70),
        });
      }
    }

    // Check placeholder contrast on empty inputs/textareas
    if ((tag === 'input' || tag === 'textarea') && el.placeholder && !el.value) {
      const phSt = getComputedStyle(el, '::placeholder');
      const phColor = parseColor(phSt.color);
      if (phColor) {
        checkedElements++;
        const effPh = blend(phColor, effBg);
        const ratio = contrastRatio(effPh, effBg);
        if (ratio < 4.5) {
          failures.push({
            kind: 'placeholder',
            tag,
            text: el.placeholder.slice(0, 60),
            fg: toHex(effPh),
            bg: toHex(effBg),
            ratio: Number(ratio.toFixed(2)),
            required: 4.5,
            fontSize: Math.round(fontSize),
            cls: String(el.className || '').slice(0, 70),
          });
        }
      }
    }
  }

  // Normalize 60-30-10 ratios
  const clampedAccentPct = Math.min(30, Number(((accentArea / totalViewportArea) * 100).toFixed(1)));
  const clampedSurfacePct = Math.min(
    100 - clampedAccentPct,
    Number(((Math.min(surfaceArea, totalViewportArea * 0.65) / totalViewportArea) * 100).toFixed(1))
  );
  const basePct = Number(Math.max(0, 100 - clampedSurfacePct - clampedAccentPct).toFixed(1));

  return {
    checkedElements,
    failureCount: failures.length,
    failures: failures.slice(0, 35),
    ratio603010: {
      basePct,
      surfacePct: clampedSurfacePct,
      accentPct: clampedAccentPct,
    },
    saturatedHueCount: saturatedHues.size,
    saturatedHuesDeg: [...saturatedHues].sort((a, b) => a - b),
  };
})()`;

async function runDynamicAudit() {
  const chromePath = await findChrome();
  const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'openlms-color-audit-'));

  const previewProc = spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PREVIEW_PORT), '--strictPort', '--host', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' }
  );

  let chromeProc = null;
  let cdp = null;

  try {
    await waitForHttp(`${BASE_URL}/catalog`);

    chromeProc = spawn(
      chromePath,
      [
        '--headless=new',
        `--remote-debugging-port=${CDP_PORT}`,
        `--user-data-dir=${userDataDir}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-gpu',
        '--window-size=1440,900',
        'about:blank',
      ],
      { stdio: 'ignore' }
    );

    const wsUrl = await waitForCdp();
    cdp = new CdpClient(wsUrl);
    await cdp.connect();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });

    // Discover first course route dynamically
    await cdp.send('Page.navigate', { url: `${BASE_URL}/catalog` });
    await sleep(2500);
    const firstCourseHref = await cdp.evalJs(
      `document.querySelector('a[href^="/courses/"]')?.getAttribute('href') || null`
    );

    const routes = ['/catalog', '/auth', '/my-learning', '/messages', '/profile', '/studio'];
    if (firstCourseHref) {
      routes.splice(1, 0, firstCourseHref);
    }

    const reportByTheme = { dark: [], light: [] };

    for (const theme of ['dark', 'light']) {
      // Persist desired theme in localStorage BEFORE navigating so React mounts cleanly in that theme
      await cdp.evalJs(`localStorage.setItem('openlms_theme', '${theme}')`);
      for (const route of routes) {
        await cdp.send('Page.navigate', { url: `${BASE_URL}${route}` });
        await sleep(1100);
        await cdp.evalJs(`(() => {
          localStorage.setItem('openlms_theme', '${theme}');
          document.documentElement.classList.remove('dark', 'light');
          document.documentElement.classList.add('${theme}');
        })()`);
        await sleep(250);

        const metrics = await cdp.evalJs(IN_PAGE_AUDIT_FN);
        reportByTheme[theme].push({ route, ...metrics });
      }
    }

    const darkFailures = reportByTheme.dark.reduce((s, r) => s + r.failureCount, 0);
    const lightFailures = reportByTheme.light.reduce((s, r) => s + r.failureCount, 0);
    const maxSaturatedDark = Math.max(0, ...reportByTheme.dark.map((r) => r.saturatedHueCount));
    const maxSaturatedLight = Math.max(0, ...reportByTheme.light.map((r) => r.saturatedHueCount));

    return {
      routesAudited: routes,
      darkFailures,
      lightFailures,
      totalFailures: darkFailures + lightFailures,
      maxSaturatedDark,
      maxSaturatedLight,
      byTheme: reportByTheme,
    };
  } finally {
    if (cdp) {
      try {
        cdp.close();
      } catch {}
    }
    if (chromeProc) chromeProc.kill('SIGKILL');
    previewProc.kill('SIGKILL');
    await fs.rm(userDataDir, { recursive: true, force: true }).catch(() => {});
  }
}

// ---------------------------------------------------------------------------
// 3. MARKDOWN REPORT GENERATOR (Baseline OR Before vs. After)
// ---------------------------------------------------------------------------
function formatThemeTable(rows) {
  const header =
    '| Ruta | Elementos medidos | Fallos WCAG AA | Distribución 60-30-10 (Base / Superficie / Acento) | Tonos saturados ($S > 70\\%$) |\n' +
    '| --- | ---: | ---: | --- | ---: |';
  const body = rows
    .map(
      (r) =>
        `| \`${r.route}\` | ${r.checkedElements} | ${r.failureCount} | ${r.ratio603010.basePct}% / ${r.ratio603010.surfacePct}% / ${r.ratio603010.accentPct}% | ${r.saturatedHueCount} |`
    )
    .join('\n');
  return `${header}\n${body}`;
}

function formatFailuresList(rows, label) {
  const all = [];
  for (const r of rows) {
    for (const f of r.failures) {
      all.push({ route: r.route, ...f });
    }
  }
  if (all.length === 0) return `_0 fallos de contraste WCAG 2.1 AA en ${label}._`;
  const lines = [
    '| Ruta | Tipo | Texto / Placeholder | FG / BG | Contraste | Mínimo |',
    '| --- | --- | --- | --- | ---: | ---: |',
  ];
  for (const f of all.slice(0, 40)) {
    const safeText = f.text.replace(/\|/g, '\\|');
    lines.push(
      `| \`${f.route}\` | ${f.kind} | ${safeText} | \`${f.fg}\` / \`${f.bg}\` | **${f.ratio}:1** | ${f.required}:1 |`
    );
  }
  if (all.length > 40) {
    lines.push(`\n_... y ${all.length - 40} fallos adicionales omitidos por brevedad._`);
  }
  return lines.join('\n');
}

function buildMarkdownReport(current, baseline = null) {
  const now = new Date().toISOString();
  const s = current.static;
  const d = current.dynamic;

  const sections = [
    `# Reporte de Auditoría Colorimétrica Objetiva — OpenLMS`,
    ``,
    `- **Fecha de medición:** ${now}`,
    `- **Archivos escaneados:** ${s.totalFilesScanned} (\`src/**/*.{css,tsx,ts}\`)`,
    `- **Rutas auditadas en Chrome Headless (Dark + Light):** ${d.routesAudited.length} (${d.routesAudited.map((r) => `\`${r}\``).join(', ')})`,
    ``,
  ];

  if (baseline) {
    const bs = baseline.static;
    const bd = baseline.dynamic;
    sections.push(
      `## Tabla Comparativa Final (Antes vs. Después)`,
      ``,
      `| Métrica Colorimétrica | Antes (Línea Base) | Después (Saneado) | Variación |`,
      `| --- | ---: | ---: | ---: |`,
      `| Colores hex únicos hardcodeados fuera de tokens | ${bs.uniqueHexOutsideTokens.length} | **${s.uniqueHexOutsideTokens.length}** | ${s.uniqueHexOutsideTokens.length - bs.uniqueHexOutsideTokens.length} |`,
      `| Ocurrencias de colores hardcodeados en UI | ${bs.hardcodedUiColorOccurrences} | **${s.hardcodedUiColorOccurrences}** | ${s.hardcodedUiColorOccurrences - bs.hardcodedUiColorOccurrences} |`,
      `| Referencias a tokens CSS (\`var(--*)\`) | ${bs.tokenVarReferences} | **${s.tokenVarReferences}** | +${s.tokenVarReferences - bs.tokenVarReferences} |`,
      `| Índice de Adherencia a Tokens (%) | ${bs.tokenAdherencePct}% | **${s.tokenAdherencePct}%** | +${(s.tokenAdherencePct - bs.tokenAdherencePct).toFixed(1)} pp |`,
      `| Marcadores de IA detectados (\`cyan/sky/purple/neón\`) | ${bs.aiMarkersCount} | **${s.aiMarkersCount}** | ${s.aiMarkersCount - bs.aiMarkersCount} |`,
      `| Sombras con tintes artificiales (*glows*) | ${bs.tintedShadowCount} | **${s.tintedShadowCount}** | ${s.tintedShadowCount - bs.tintedShadowCount} |`,
      `| Fallos WCAG 2.1 AA en **Modo Oscuro** | ${bd.darkFailures} | **${d.darkFailures}** | ${d.darkFailures - bd.darkFailures} |`,
      `| Fallos WCAG 2.1 AA en **Modo Claro** | ${bd.lightFailures} | **${d.lightFailures}** | ${d.lightFailures - bd.lightFailures} |`,
      `| Total Fallos WCAG 2.1 AA (Dark + Light) | ${bd.totalFailures} | **${d.totalFailures}** | ${d.totalFailures - bd.totalFailures} |`,
      `| Máx. tonos saturados ($S > 70\\%$) por pantalla (Dark / Light) | ${bd.maxSaturatedDark} / ${bd.maxSaturatedLight} | **${d.maxSaturatedDark} / ${d.maxSaturatedLight}** | — |`,
      ``
    );
  }

  sections.push(
    `## 1. Auditoría Estática de Código (\`src/**/*.{css,tsx,ts}\`)`,
    ``,
    `- **Índice de Adherencia a Tokens:** **${s.tokenAdherencePct}%** (${s.tokenVarReferences} referencias \`var(--*)\` vs. ${s.hardcodedUiColorOccurrences} colores hardcodeados en componentes/páginas).`,
    `- **Colores hex únicos fuera de \`src/index.css\`:** **${s.uniqueHexOutsideTokens.length}**${s.uniqueHexOutsideTokens.length ? ` → \`${s.uniqueHexOutsideTokens.join('`, `')}\`` : ''}`,
    `- **Clases utilitarias de color Tailwind distintas:** ${s.uniqueTailwindColorClassesCount}`,
    `- **Sombras con tinte (*glows*):** ${s.tintedShadowCount}`,
    `- **Marcadores de IA (\`cyan/sky/blue/purple/neón\`):** **${s.aiMarkersCount}**`,
    ``
  );

  if (s.fileBreakdown.length > 0) {
    sections.push(
      `### Inventario por Archivo (Colores Hardcodeados y Marcadores de IA)`,
      ``,
      `| Archivo | Tokens \`var(--*)\` | Hex hardcodeados | Clases color TW | Marcadores IA | Hex únicos |`,
      `| --- | ---: | ---: | ---: | ---: | --- |`,
      ...s.fileBreakdown.map(
        (f) =>
          `| \`${f.file}\` | ${f.tokens} | ${f.hardcodedHex} | ${f.twColorClasses} | ${f.aiMarkers} | ${f.uniqueHex.slice(0, 6).join(', ')}${f.uniqueHex.length > 6 ? '…' : ''} |`
      ),
      ``
    );
  }

  if (s.aiMarkers.length > 0) {
    sections.push(
      `### Marcadores de IA Detectados`,
      ``,
      ...s.aiMarkers.slice(0, 40).map((m) => `- \`${m.file}:${m.line}\` — \`${m.matches.join(', ')}\` → \`${m.snippet}\``),
      ``
    );
  }

  sections.push(
    `## 2. Auditoría Dinámica en Chrome Headless (WCAG 2.1 AA y Regla 60-30-10)`,
    ``,
    `### Modo Oscuro (Dark Mode) — Total fallos WCAG AA: **${d.darkFailures}**`,
    ``,
    formatThemeTable(d.byTheme.dark),
    ``,
    formatFailuresList(d.byTheme.dark, 'Modo Oscuro'),
    ``,
    `### Modo Claro (Light Mode) — Total fallos WCAG AA: **${d.lightFailures}**`,
    ``,
    formatThemeTable(d.byTheme.light),
    ``,
    formatFailuresList(d.byTheme.light, 'Modo Claro'),
    ``
  );

  return sections.join('\n');
}

// ---------------------------------------------------------------------------
// MAIN
// ---------------------------------------------------------------------------
const staticResult = await runStaticAudit();
const dynamicResult = await runDynamicAudit();
const current = { static: staticResult, dynamic: dynamicResult };

let baseline = null;
if (phaseArg === 'before') {
  await fs.writeFile(BASELINE_JSON, JSON.stringify(current, null, 2), 'utf8');
} else {
  try {
    const raw = await fs.readFile(BASELINE_JSON, 'utf8');
    baseline = JSON.parse(raw);
  } catch {
    if (phaseArg === 'auto') {
      await fs.writeFile(BASELINE_JSON, JSON.stringify(current, null, 2), 'utf8');
    }
  }
}

const md = buildMarkdownReport(current, phaseArg === 'before' ? null : baseline);
await fs.writeFile(REPORT_PATH, md, 'utf8');

console.log(
  JSON.stringify(
    {
      phase: phaseArg,
      static: {
        tokenAdherencePct: staticResult.tokenAdherencePct,
        tokenVarReferences: staticResult.tokenVarReferences,
        hardcodedUiColorOccurrences: staticResult.hardcodedUiColorOccurrences,
        uniqueHexOutsideTokensCount: staticResult.uniqueHexOutsideTokens.length,
        aiMarkersCount: staticResult.aiMarkersCount,
        tintedShadowCount: staticResult.tintedShadowCount,
      },
      dynamic: {
        darkFailures: dynamicResult.darkFailures,
        lightFailures: dynamicResult.lightFailures,
        totalFailures: dynamicResult.totalFailures,
        maxSaturatedDark: dynamicResult.maxSaturatedDark,
        maxSaturatedLight: dynamicResult.maxSaturatedLight,
      },
      reportPath: REPORT_PATH,
    },
    null,
    2
  )
);
