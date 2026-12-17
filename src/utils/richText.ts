import DOMPurify from 'dompurify';

const ALLOWED_RICH_TAGS = [
  'p',
  'br',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'span',
  'h1',
  'h2',
  'h3',
  'ul',
  'ol',
  'li',
  'blockquote',
];

const HTML_TAG_DETECT_RE =
  /<\/?(?:p|br|strong|b|em|i|u|s|span|h1|h2|h3|ul|ol|li|blockquote|div)\b[^>]*>/i;

const DANGEROUS_CSS_RE =
  /(?:javascript:|vbscript:|data:|expression\s*\(|url\s*\(|@import|behavior\s*:|[<>\\])/i;

const SAFE_COLOR_VALUE_RE =
  /^(?:#(?:[0-9a-f]{3}|[0-9a-f]{6})|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)|hsla?\(\s*\d{1,3}\s*,\s*\d{1,3}%\s*,\s*\d{1,3}%(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)|[a-z]{3,24})$/i;

const SAFE_FONT_FAMILY_RE = /^[a-z0-9\s,'"-]{1,120}$/i;
const SAFE_FONT_SIZE_RE = /^(?:[89]|[1-6]\d|7[0-2])px$|^(?:0?\.[7-9]|[1-3](?:\.\d{1,2})?|4(?:\.0)?)(?:rem|em)$/i;
const SAFE_TEXT_ALIGN_SET = new Set(['left', 'center', 'right', 'justify', 'start', 'end']);

/**
 * Determina si una cadena contiene etiquetas HTML de texto enriquecido.
 */
export function isLikelyHtml(input?: string | null): boolean {
  if (!input) return false;
  return HTML_TAG_DETECT_RE.test(input);
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Convierte texto plano legado (respetando párrafos y saltos de línea) a HTML seguro.
 */
export function plainTextToHtml(input: string): string {
  const normalized = input.replace(/\r\n?/g, '\n').trim();
  if (!normalized) return '';
  const paragraphs = normalized.split(/\n{2,}/);
  return paragraphs
    .map((para) => `<p>${escapeHtml(para).replace(/\n/g, '<br />')}</p>`)
    .join('');
}

/**
 * Filtra un atributo `style` permitiendo exclusivamente `color`, `font-family`,
 * `font-size` y `text-align` con valores estrictamente validados contra XSS/CSS injection.
 */
export function sanitizeStyleAttribute(rawStyle: string): string {
  if (!rawStyle || DANGEROUS_CSS_RE.test(rawStyle)) {
    return '';
  }

  const safeDeclarations: string[] = [];
  const declarations = rawStyle.split(';');

  for (const decl of declarations) {
    const colonIdx = decl.indexOf(':');
    if (colonIdx === -1) continue;

    const prop = decl.slice(0, colonIdx).trim().toLowerCase();
    const val = decl.slice(colonIdx + 1).trim();
    if (!prop || !val || DANGEROUS_CSS_RE.test(val)) continue;

    if (prop === 'color' && SAFE_COLOR_VALUE_RE.test(val)) {
      safeDeclarations.push(`color: ${val}`);
    } else if (prop === 'font-family' && SAFE_FONT_FAMILY_RE.test(val)) {
      safeDeclarations.push(`font-family: ${val}`);
    } else if (prop === 'font-size' && SAFE_FONT_SIZE_RE.test(val)) {
      safeDeclarations.push(`font-size: ${val}`);
    } else if (prop === 'text-align' && SAFE_TEXT_ALIGN_SET.has(val.toLowerCase())) {
      safeDeclarations.push(`text-align: ${val.toLowerCase()}`);
    }
  }

  return safeDeclarations.join('; ');
}

let purifyHookRegistered = false;

function ensurePurifyHook(): void {
  if (purifyHookRegistered) return;
  purifyHookRegistered = true;

  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (!node || typeof node.getAttribute !== 'function') return;

    // Eliminar cualquier atributo on* por defensa en profundidad
    const attrs = Array.from(node.attributes || []);
    for (const attr of attrs) {
      if (attr.name.toLowerCase().startsWith('on')) {
        node.removeAttribute(attr.name);
      }
    }

    if (node.hasAttribute('style')) {
      const rawStyle = node.getAttribute('style') || '';
      const cleanStyle = sanitizeStyleAttribute(rawStyle);
      if (cleanStyle) {
        node.setAttribute('style', cleanStyle);
      } else {
        node.removeAttribute('style');
      }
    }
  });
}

/**
 * Sanitiza HTML enriquecido contra XSS permitiendo solo etiquetas seguras de formato
 * y estilos (`color`, `font-family`, `font-size`, `text-align`).
 * Si recibe texto plano legado sin HTML, escapa caracteres especiales y convierte `\n` en `<br />`.
 */
export function sanitizeRichHtml(input?: string | null): string {
  if (!input || !input.trim()) return '';

  const source = isLikelyHtml(input) ? input : plainTextToHtml(input);
  ensurePurifyHook();

  return DOMPurify.sanitize(source, {
    ALLOWED_TAGS: ALLOWED_RICH_TAGS,
    ALLOWED_ATTR: ['style'],
    ALLOW_DATA_ATTR: false,
    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'svg', 'math'],
  });
}

/**
 * Prepara contenido inicial para el editor TipTap, preservando saltos de línea
 * de textos planos legados sin perder formato.
 */
export function toEditorInitialHtml(input?: string | null): string {
  if (!input || !input.trim()) return '';
  return sanitizeRichHtml(input);
}

/**
 * Extrae texto plano limpio sin etiquetas HTML para tarjetas, buscadores y exportaciones.
 */
export function stripHtmlToPlainText(input?: string | null): string {
  if (!input) return '';
  if (!isLikelyHtml(input)) {
    return input.replace(/\s+/g, ' ').trim();
  }

  const withBreaks = input
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(?:p|div|li|h[1-6]|blockquote)>/gi, ' ');

  const stripped = DOMPurify.sanitize(withBreaks, {
    ALLOWED_TAGS: [],
    ALLOWED_ATTR: [],
  });

  return stripped
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}
