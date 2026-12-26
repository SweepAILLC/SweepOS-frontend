/** Shared types and helpers for platform docs / SOPs / AI skills. */

export type ResourceCategory = 'AI Skill' | 'SOP' | 'Template' | 'Guide';
/** Category slug — defined by the owner-managed category list. */
export type SopCategory = string;

export interface Resource {
  id: string;
  title: string;
  description: string;
  category: ResourceCategory;
  fileName?: string;
  mcpRequired?: string[];
  prerequisites?: string[];
  outputSummary?: string;
  poweredBy?: string | null;
  /** Primary / first embed URL (back-compat). Prefer `videoUrls`. */
  videoUrl?: string | null;
  /** All embed URLs for this SOP (YouTube, Loom, Figma, Fathom, …). */
  videoUrls?: string[];
  sopCategory?: SopCategory | null;
  isCustom?: boolean;
  isBuiltin?: boolean;
  updatedAt?: string | null;
  sortOrder?: number | null;
  /** Redacted stand-in: this SOP's category is locked for the org. */
  locked?: boolean;
}

/** Owner-managed SOP category (served by GET /resources/sop-categories). */
export interface SopCategoryDef {
  slug: string;
  label: string;
  color: SopColorKey;
  sort_order?: number;
  /** True when the system owner locked this category for the current org. */
  locked?: boolean;
}

export type SopColorKey =
  | 'amber'
  | 'pink'
  | 'emerald'
  | 'sky'
  | 'orange'
  | 'violet'
  | 'rose'
  | 'teal'
  | 'indigo'
  | 'slate';

export interface SopColorStyle {
  badge: string;
  pillActive: string;
  heading: string;
  dot: string;
}

// Full class names are written out so Tailwind's JIT can see them.
export const SOP_COLOR_STYLES: Record<SopColorKey, SopColorStyle> = {
  amber: {
    badge: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25',
    pillActive: 'bg-amber-600 text-white shadow-md',
    heading: 'text-amber-600 dark:text-amber-400',
    dot: 'bg-amber-500',
  },
  pink: {
    badge: 'bg-pink-500/15 text-pink-700 dark:text-pink-300 border-pink-500/25',
    pillActive: 'bg-pink-600 text-white shadow-md',
    heading: 'text-pink-700 dark:text-pink-300',
    dot: 'bg-pink-500',
  },
  emerald: {
    badge: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
    pillActive: 'bg-emerald-600 text-white shadow-md',
    heading: 'text-emerald-600 dark:text-emerald-400',
    dot: 'bg-emerald-500',
  },
  sky: {
    badge: 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/25',
    pillActive: 'bg-sky-600 text-white shadow-md',
    heading: 'text-sky-600 dark:text-sky-400',
    dot: 'bg-sky-500',
  },
  orange: {
    badge: 'bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/25',
    pillActive: 'bg-orange-600 text-white shadow-md',
    heading: 'text-orange-600 dark:text-orange-400',
    dot: 'bg-orange-500',
  },
  violet: {
    badge: 'bg-primary-500/10 text-primary-600 dark:text-primary-400 border-primary-500/25',
    pillActive: 'bg-primary-600 text-white shadow-md',
    heading: 'text-primary-600 dark:text-primary-400',
    dot: 'bg-primary-500',
  },
  rose: {
    badge: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25',
    pillActive: 'bg-rose-600 text-white shadow-md',
    heading: 'text-rose-600 dark:text-rose-400',
    dot: 'bg-rose-500',
  },
  teal: {
    badge: 'bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/25',
    pillActive: 'bg-teal-600 text-white shadow-md',
    heading: 'text-teal-600 dark:text-teal-400',
    dot: 'bg-teal-500',
  },
  indigo: {
    badge: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/25',
    pillActive: 'bg-indigo-600 text-white shadow-md',
    heading: 'text-indigo-600 dark:text-indigo-400',
    dot: 'bg-indigo-500',
  },
  slate: {
    badge: 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/25',
    pillActive: 'bg-slate-600 text-white shadow-md',
    heading: 'text-slate-600 dark:text-slate-400',
    dot: 'bg-slate-500',
  },
};

export const SOP_COLOR_KEYS = Object.keys(SOP_COLOR_STYLES) as SopColorKey[];

export function sopColorStyle(color: string | null | undefined): SopColorStyle {
  return SOP_COLOR_STYLES[(color as SopColorKey) || 'sky'] ?? SOP_COLOR_STYLES.sky;
}

/** Shown only until (or if) the category list fails to load. */
export const DEFAULT_SOP_CATEGORIES: SopCategoryDef[] = [
  { slug: 'foundations', label: 'Foundations', color: 'amber' },
  { slug: 'marketing', label: 'Marketing', color: 'pink' },
  { slug: 'sales', label: 'Sales', color: 'emerald' },
  { slug: 'fulfillment', label: 'Fulfillment', color: 'orange' },
  { slug: 'operations', label: 'Operations', color: 'sky' },
];

export const CATEGORY_STYLES: Record<ResourceCategory, { badge: string; bg: string }> = {
  'AI Skill': {
    badge: 'bg-primary-500/15 text-primary-700 dark:text-primary-400 border border-primary-500/25',
    bg: 'from-primary-600/10 to-primary-900/5',
  },
  SOP: {
    badge: 'bg-blue-500/15 text-blue-400 border border-blue-500/25',
    bg: 'from-blue-600/10 to-blue-900/5',
  },
  Template: {
    badge: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/25',
    bg: 'from-emerald-600/10 to-emerald-900/5',
  },
  Guide: {
    badge: 'bg-amber-500/15 text-amber-400 border border-amber-500/25',
    bg: 'from-amber-600/10 to-amber-900/5',
  },
};

export const AI_SKILL_RESOURCES: Resource[] = [
  {
    id: 'sweep',
    title: '/sweep',
    description:
      'One Claude skill: type /sweep + a prompt. Routes SweepOS MCP for Marketing Intel, Instagram performance, SOP library / org docs (strategic consulting KB), Terminal, KPIs, sales diagnostics, and client email — no TokScript.',
    category: 'AI Skill',
    fileName: 'sweep.md',
    mcpRequired: ['SweepOS (https://api.sweepai.site/mcp)', 'Fathom MCP (optional)'],
    outputSummary:
      'Intent-routed answer: data-backed pattern reports plus strategic SOP guidance, ideas/audits, sales diagnostics, business/KPI briefs, or email drafts — with tool citations.',
  },
];

export type OrgLibraryKind = 'text' | 'markdown' | 'image' | 'video_url' | 'url';
export const ORG_LIBRARY_TAGS = [
  'testimonials',
  'case_studies',
  'value',
  'SOP',
  'ai',
  'other',
] as const;
export type OrgLibraryTag = (typeof ORG_LIBRARY_TAGS)[number];

export function docMetaToResource(row: {
  resource_id: string;
  category: string;
  sop_category: string | null;
  title: string;
  description: string;
  powered_by: string | null;
  video_url: string | null;
  video_urls?: string[] | null;
  is_custom: boolean;
  is_builtin: boolean;
  updated_at: string | null;
  sort_order?: number | null;
  locked?: boolean;
}): Resource {
  return {
    id: row.resource_id,
    title: row.title,
    description: row.description,
    category: (row.category as ResourceCategory) || 'SOP',
    sopCategory: (row.sop_category as SopCategory | null) || null,
    poweredBy: row.powered_by,
    videoUrl: row.video_url ?? (row.video_urls && row.video_urls[0]) ?? null,
    videoUrls:
      Array.isArray(row.video_urls) && row.video_urls.length > 0
        ? row.video_urls.filter(Boolean)
        : row.video_url
          ? [row.video_url]
          : [],
    isCustom: row.is_custom,
    isBuiltin: row.is_builtin,
    updatedAt: row.updated_at,
    sortOrder: row.sort_order ?? null,
    locked: row.locked === true,
  };
}

export function mergeDocsWithAiSkills(docs: Resource[]): Resource[] {
  const merged: Resource[] = [];
  const fromDb = new Map(docs.map((d) => [d.id, d]));
  for (const skill of AI_SKILL_RESOURCES) {
    merged.push(fromDb.get(skill.id) ?? skill);
  }
  for (const doc of docs) {
    if (!AI_SKILL_RESOURCES.some((s) => s.id === doc.id)) merged.push(doc);
  }
  return merged;
}

export function isSopResource(r: Resource): boolean {
  return r.category === 'SOP';
}

export function isToolResource(r: Resource): boolean {
  return r.category !== 'SOP';
}

function isGfmTableRow(line: string): boolean {
  const t = line.trim();
  return t.includes('|') && t.split('|').filter((c) => c.trim() !== '').length >= 2;
}

function isGfmTableSeparator(line: string): boolean {
  const t = line.trim();
  if (!t.includes('|') || !t.includes('-')) return false;
  const cells = splitGfmTableCells(t);
  return cells.length >= 2 && cells.every((c) => /^:?-{1,}:?$/.test(c.replace(/\s/g, '')));
}

function splitGfmTableCells(line: string): string[] {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|')) s = s.slice(0, -1);
  return s.split('|').map((c) => c.trim());
}

function renderGfmTables(src: string): string {
  const lines = src.split('\n');
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    if (
      isGfmTableRow(lines[i]) &&
      i + 1 < lines.length &&
      isGfmTableSeparator(lines[i + 1])
    ) {
      const header = splitGfmTableCells(lines[i]);
      i += 2;
      const body: string[][] = [];
      while (i < lines.length && isGfmTableRow(lines[i]) && !isGfmTableSeparator(lines[i])) {
        body.push(splitGfmTableCells(lines[i]));
        i++;
      }
      const th = header.map((c) => `<th class="md-th">${c}</th>`).join('');
      const trs = body
        .map((row) => {
          const cells = header.map((_, idx) => row[idx] ?? '');
          return `<tr>${cells.map((c) => `<td class="md-td">${c}</td>`).join('')}</tr>`;
        })
        .join('');
      out.push(
        `</p><div class="md-table-wrap"><table class="md-table"><thead><tr>${th}</tr></thead><tbody>${trs}</tbody></table></div><p class="md-p">`
      );
      continue;
    }
    out.push(lines[i]);
    i++;
  }
  return out.join('\n');
}

/**
 * Link target for a markdown link, or null to render the label as plain text.
 * Only http(s), mailto and in-app paths; quotes are escaped so the URL cannot leave the
 * href attribute (the markdown has already been HTML-escaped, so & < > are entities).
 */
function safeLinkHref(raw: string): string | null {
  const href = raw.trim().replace(/&amp;/g, '&');
  const ok = /^(https?:\/\/|mailto:)/i.test(href) || (href.startsWith('/') && !href.startsWith('//')) || href.startsWith('#');
  if (!ok) return null;
  return href.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function renderMarkdown(md: string): string {
  let html = md.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  html = html.replace(/```([^\n]*)\n([\s\S]*?)```/g, (_m, _lang, code) => {
    return `<pre class="md-code-block"><code>${code.trimEnd()}</code></pre>`;
  });

  html = html.replace(/`([^`\n]+)`/g, '<code class="md-inline-code">$1</code>');
  html = html.replace(/^#### (.+)$/gm, '<h4 class="md-h4">$1</h4>');
  html = html.replace(/^### (.+)$/gm, '<h3 class="md-h3">$1</h3>');
  html = html.replace(/^## (.+)$/gm, '<h2 class="md-h2">$1</h2>');
  html = html.replace(/^# (.+)$/gm, '<h1 class="md-h1">$1</h1>');
  html = html.replace(/^---$/gm, '<hr class="md-hr" />');
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  html = html.replace(/^- (.+)$/gm, '<li class="md-li">$1</li>');
  html = html.replace(/^\d+\.\s(.+)$/gm, '<li class="md-li md-ol">$1</li>');
  html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label: string, href: string) => {
    const safe = safeLinkHref(href);
    return safe
      ? `<a href="${safe}" target="_blank" rel="noopener noreferrer" class="md-link">${label}</a>`
      : label;
  });
  html = renderGfmTables(html);
  html = html.replace(/\n\n/g, '</p><p class="md-p">');
  html = html.replace(/(?<!<\/pre>)\n(?!<)/g, '<br/>');

  return `<p class="md-p">${html}</p>`;
}

export function toVideoEmbedUrl(raw: string): string | null {
  return toMediaEmbedUrl(raw);
}

export type MediaEmbedKind = 'video' | 'figma' | 'loom' | 'fathom';

/** Normalize one-or-many embed URL fields into a clean list. */
export function parseEmbedUrls(
  videoUrl?: string | null,
  videoUrls?: string[] | null
): string[] {
  const out: string[] = [];
  const push = (raw: string) => {
    const t = raw.trim();
    if (!t) return;
    if (!out.includes(t)) out.push(t);
  };
  if (Array.isArray(videoUrls)) {
    for (const u of videoUrls) if (typeof u === 'string') push(u);
  }
  if (typeof videoUrl === 'string' && videoUrl.trim()) {
    const s = videoUrl.trim();
    if (s.startsWith('[')) {
      try {
        const parsed = JSON.parse(s) as unknown;
        if (Array.isArray(parsed)) {
          for (const u of parsed) if (typeof u === 'string') push(u);
          return out;
        }
      } catch {
        /* fall through */
      }
    }
    if (s.includes('\n')) {
      for (const line of s.split('\n')) push(line);
      return out;
    }
    push(s);
  }
  return out;
}

/** Embed URLs for a resource (multi-URL aware). */
export function resourceEmbedUrls(resource: {
  videoUrl?: string | null;
  videoUrls?: string[] | null;
}): string[] {
  return parseEmbedUrls(resource.videoUrl, resource.videoUrls);
}

/** Convert a share / watch / board URL into an iframe-ready embed URL. */
export function toMediaEmbedUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;

    const host = url.hostname.toLowerCase().replace(/^www\./, '');

    // --- Figma / FigJam (Embed Kit 2.0) ---
    if (host === 'figma.com' || host === 'embed.figma.com') {
      return toFigmaEmbedUrl(url);
    }

    // --- Fathom ---
    if (host === 'fathom.video' || host.endsWith('.fathom.video')) {
      return toFathomEmbedUrl(url);
    }

    // --- Video hosts ---
    if (host === 'youtu.be') {
      const id = url.pathname.split('/').filter(Boolean)[0];
      return id ? `https://www.youtube.com/embed/${encodeURIComponent(id)}` : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com') {
      const id =
        url.searchParams.get('v') ||
        (url.pathname.startsWith('/shorts/') ? url.pathname.split('/')[2] : null);
      return id ? `https://www.youtube.com/embed/${encodeURIComponent(id)}` : raw;
    }
    if (host === 'vimeo.com') {
      const id = url.pathname.split('/').filter(Boolean)[0];
      return id ? `https://player.vimeo.com/video/${encodeURIComponent(id)}` : raw;
    }
    if (host === 'loom.com') {
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts[0] === 'share' && parts[1]) {
        return `https://www.loom.com/embed/${encodeURIComponent(parts[1])}`;
      }
      if (parts[0] === 'embed' && parts[1]) {
        return `https://www.loom.com/embed/${encodeURIComponent(parts[1])}`;
      }
      return raw.replace('/share/', '/embed/');
    }
    return raw;
  } catch {
    return null;
  }
}

export function getMediaEmbedKind(raw: string | null | undefined): MediaEmbedKind | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'figma.com' || host === 'embed.figma.com') return 'figma';
    if (host === 'loom.com') return 'loom';
    if (host === 'fathom.video' || host.endsWith('.fathom.video')) return 'fathom';
    if (
      host === 'youtu.be' ||
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'vimeo.com' ||
      host === 'player.vimeo.com'
    ) {
      return 'video';
    }
    // Other https URLs still embed as generic media (treated like video for layout).
    return toMediaEmbedUrl(raw) ? 'video' : null;
  } catch {
    return null;
  }
}

function toFathomEmbedUrl(url: URL): string | null {
  const parts = url.pathname.split('/').filter(Boolean);
  // https://fathom.video/share/XXXX or /embed/XXXX or /calls/XXXX
  if (parts[0] === 'embed' && parts[1]) {
    return `https://fathom.video/embed/${encodeURIComponent(parts[1])}`;
  }
  if ((parts[0] === 'share' || parts[0] === 'calls') && parts[1]) {
    return `https://fathom.video/embed/${encodeURIComponent(parts[1])}`;
  }
  // Already an embed-style path with a single id segment
  if (parts.length === 1 && parts[0]) {
    return `https://fathom.video/embed/${encodeURIComponent(parts[0])}`;
  }
  return url.toString();
}

function toFigmaEmbedUrl(url: URL): string | null {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');

  // Legacy Embed Kit 1.0: https://www.figma.com/embed?url=...
  if (host === 'figma.com' && url.pathname.replace(/\/$/, '') === '/embed') {
    const nested = url.searchParams.get('url');
    if (!nested) return null;
    try {
      return toFigmaEmbedUrl(new URL(nested));
    } catch {
      return null;
    }
  }

  // Already an embed.figma.com URL — ensure embed-host is present.
  if (host === 'embed.figma.com') {
    const out = new URL(url.toString());
    if (!out.searchParams.get('embed-host')) {
      out.searchParams.set('embed-host', 'sweep');
    }
    return out.toString();
  }

  // Modern share URLs: /board|/design|/proto|/slides|/deck|/file/:key/...
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length < 2) return null;

  let kind = parts[0];
  if (kind === 'file') kind = 'design'; // legacy design files
  const allowed = new Set(['board', 'design', 'proto', 'slides', 'deck']);
  if (!allowed.has(kind)) return null;

  const fileKey = parts[1];
  if (!fileKey) return null;
  const fileName = parts[2] ? `/${parts[2]}` : '';

  const out = new URL(`https://embed.figma.com/${kind}/${fileKey}${fileName}`);
  url.searchParams.forEach((value, key) => {
    if (key === 'embed-host' || key === 'embed_host') return;
    out.searchParams.set(key, value);
  });
  out.searchParams.set('embed-host', 'sweep');
  return out.toString();
}

/** Best-effort public thumbnail URL for YouTube / Vimeo. Loom is resolved via the API. */
export function toVideoThumbnailUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;

    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'youtu.be') {
      const id = url.pathname.split('/').filter(Boolean)[0];
      return id ? `https://img.youtube.com/vi/${encodeURIComponent(id)}/hqdefault.jpg` : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com') {
      const id =
        url.searchParams.get('v') ||
        (url.pathname.startsWith('/shorts/') ? url.pathname.split('/')[2] : null) ||
        (url.pathname.startsWith('/embed/') ? url.pathname.split('/')[2] : null);
      return id ? `https://img.youtube.com/vi/${encodeURIComponent(id)}/hqdefault.jpg` : null;
    }
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const parts = url.pathname.split('/').filter(Boolean);
      const id = host === 'player.vimeo.com' && parts[0] === 'video' ? parts[1] : parts[0];
      return id && /^\d+$/.test(id) ? `https://vumbnail.com/${encodeURIComponent(id)}.jpg` : null;
    }
    // Loom thumbnails are resolved server-side (POST /resources/video-thumbnails).
    if (host === 'fathom.video' || host.endsWith('.fathom.video')) {
      // Fathom does not expose a stable public thumbnail CDN; callers should use the badge.
      return null;
    }
    return null;
  } catch {
    return null;
  }
}

export async function copyToClipboard(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand('copy');
  textarea.remove();
}

/** Global CSS for markdown rendered into .resource-md-content */
export const RESOURCE_MD_STYLES = `
  .resource-md-content {
    color: #000000;
  }
  .dark .resource-md-content {
    color: #ffffff;
  }
  .resource-md-content .md-h1,
  .resource-md-content .md-h2,
  .resource-md-content .md-h3,
  .resource-md-content .md-h4,
  .resource-md-content .md-p,
  .resource-md-content .md-li,
  .resource-md-content strong,
  .resource-md-content em {
    color: inherit;
  }
  .resource-md-content .md-h1 { font-size: 1.5rem; font-weight: 700; margin: 1.25rem 0 0.5rem; }
  .resource-md-content .md-h2 { font-size: 1.25rem; font-weight: 700; margin: 1.25rem 0 0.5rem; }
  .resource-md-content .md-h3 { font-size: 1.1rem; font-weight: 600; margin: 1rem 0 0.4rem; }
  .resource-md-content .md-h4 { font-size: 1rem; font-weight: 600; margin: 0.75rem 0 0.3rem; }
  .resource-md-content .md-hr {
    border: none;
    border-top: 1px solid rgba(0,0,0,0.12);
    margin: 1.25rem 0;
  }
  .dark .resource-md-content .md-hr {
    border-top-color: rgba(255,255,255,0.14);
  }
  .resource-md-content .md-p { margin: 0.5rem 0; }
  .resource-md-content .md-li { display: list-item; margin-left: 1.25rem; margin-bottom: 0.25rem; list-style-type: disc; }
  .resource-md-content .md-li.md-ol { list-style-type: decimal; }
  .resource-md-content .md-code-block {
    display: block;
    background: rgba(0,0,0,0.06);
    border: 1px solid rgba(0,0,0,0.1);
    border-radius: 0.5rem;
    padding: 1rem;
    margin: 0.75rem 0;
    overflow-x: auto;
    font-size: 0.8rem;
    line-height: 1.6;
    white-space: pre-wrap;
    word-break: break-word;
    color: inherit;
  }
  .dark .resource-md-content .md-code-block {
    background: rgba(0,0,0,0.35);
    border-color: rgba(255,255,255,0.08);
  }
  .resource-md-content .md-inline-code {
    background: rgba(0,0,0,0.06);
    border: 1px solid rgba(0,0,0,0.1);
    border-radius: 0.25rem;
    padding: 0.1rem 0.35rem;
    font-size: 0.85em;
    color: inherit;
  }
  .dark .resource-md-content .md-inline-code {
    background: rgba(168,102,255,0.12);
    border-color: rgba(168,102,255,0.2);
  }
  .resource-md-content .md-link { color: #7630d0; text-decoration: underline; text-underline-offset: 2px; }
  .resource-md-content .md-link:hover { color: #5f25a6; }
  .dark .resource-md-content .md-link { color: #d4b3ff; }
  .dark .resource-md-content .md-link:hover { color: #e6d3ff; }
  .resource-md-content .md-table-wrap {
    overflow-x: auto;
    margin: 0.85rem 0;
  }
  .resource-md-content .md-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.9em;
  }
  .resource-md-content .md-th,
  .resource-md-content .md-td {
    border: 1px solid rgba(0,0,0,0.14);
    padding: 0.4rem 0.6rem;
    text-align: left;
    vertical-align: top;
  }
  .resource-md-content .md-th {
    font-weight: 600;
    background: rgba(0,0,0,0.04);
  }
  .dark .resource-md-content .md-th,
  .dark .resource-md-content .md-td {
    border-color: rgba(255,255,255,0.14);
  }
  .dark .resource-md-content .md-th {
    background: rgba(255,255,255,0.06);
  }
`;
