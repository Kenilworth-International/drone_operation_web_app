/** Visual footer layout → email-safe HTML (mirrors backend generator). */

export function newId(prefix = 'id') {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function emptyLayout() {
  return {
    version: 1,
    card: { background: '#f8fafc', border: '#e2e8f0', maxWidth: 560, padding: 16 },
    rows: [
      {
        id: newId('row'),
        blocks: [
          {
            id: newId('blk'),
            type: 'image',
            src: '',
            width: 48,
            height: 48,
            alt: 'Logo',
            href: '',
          },
          {
            id: newId('blk'),
            type: 'text',
            title: 'Company name',
            titleSize: 15,
            titleColor: '#0b2a4a',
            titleBold: true,
            subtitle: '',
            subtitleSize: 10,
            subtitleColor: '#64748b',
            body: '',
            bodySize: 12,
            bodyColor: '#334155',
            borderLeft: true,
            borderLeftColor: '#0b2a4a',
            links: [],
          },
        ],
      },
    ],
  };
}

/** Fallback when DB layout_json is empty for the seeded Kenilworth footer. */
export function kenilworthDefaultLayout() {
  return {
    version: 1,
    card: { background: '#f8fafc', border: '#e2e8f0', maxWidth: 560, padding: 16 },
    rows: [
      {
        id: newId('row'),
        blocks: [
          {
            id: newId('blk'),
            type: 'image',
            src: 'https://cdn.brandfetch.io/kenilworthinternational.com/w/96/h/96',
            width: 48,
            height: 48,
            alt: 'Kenilworth',
            href: 'https://kenilworthinternational.com',
          },
          {
            id: newId('blk'),
            type: 'text',
            title: 'KENILWORTH INTERNATIONAL',
            titleSize: 15,
            titleColor: '#0b2a4a',
            titleBold: true,
            subtitle: 'Your purpose driven digital transform partner in success!',
            subtitleSize: 10,
            subtitleColor: '#64748b',
            body: '',
            bodySize: 12,
            bodyColor: '#334155',
            borderLeft: true,
            borderLeftColor: '#0b2a4a',
            links: [],
          },
        ],
      },
      {
        id: newId('row'),
        blocks: [{ id: newId('blk'), type: 'divider', color: '#e2e8f0' }],
      },
      {
        id: newId('row'),
        blocks: [
          {
            id: newId('blk'),
            type: 'text',
            title: '',
            subtitle: '',
            body:
              'kenilworthinternational.com · reachus@kenilworthinternational.com\nGeneral +94 112 824248 · Solutions & Escalations +94 716 172737\nKenilworth International, 7B, D.W. Rupasinghe Mw, Nugegoda, Sri Lanka.',
            bodySize: 12,
            bodyColor: '#334155',
            links: [
              {
                label: 'kenilworthinternational.com',
                href: 'https://kenilworthinternational.com',
              },
              {
                label: 'reachus@kenilworthinternational.com',
                href: 'mailto:reachus@kenilworthinternational.com',
              },
              { label: '+94 112 824248', href: 'tel:+94112824248' },
              { label: '+94 716 172737', href: 'tel:+94716172737' },
            ],
          },
        ],
      },
      {
        id: newId('row'),
        blocks: [{ id: newId('blk'), type: 'divider', color: '#e2e8f0' }],
      },
      {
        id: newId('row'),
        blocks: [
          {
            id: newId('blk'),
            type: 'social',
            label: 'Social',
            items: [
              {
                label: 'YT',
                href: 'https://www.youtube.com/channel/UCHkIm0jwYlkWX3hqofEgU6Q',
                bg: '#ff0000',
              },
              {
                label: 'YT',
                href: 'https://www.youtube.com/@KenilworthInternational',
                bg: '#ff0000',
              },
              { label: 'X', href: 'https://twitter.com/kenilworth_int', bg: '#111111' },
              {
                label: 'TT',
                href: 'https://www.tiktok.com/@kenilworthinternational',
                bg: '#111111',
              },
              {
                label: 'IG',
                href: 'https://instagram.com/kenilworth_international',
                bg: '#e1306c',
              },
              {
                label: 'f',
                href: 'https://facebook.com/KenilworthInternationalLanka',
                bg: '#1877f2',
              },
              {
                label: 'in',
                href: 'https://linkedin.com/company/kenilworth-international',
                bg: '#0a66c2',
              },
            ],
          },
        ],
      },
    ],
  };
}

function isBlankStarterLayout(layout) {
  if (!layout || !Array.isArray(layout.rows) || !layout.rows.length) return true;
  const blocks = layout.rows.flatMap((r) => r.blocks || []);
  const text = blocks.find((b) => b.type === 'text');
  const image = blocks.find((b) => b.type === 'image');
  const title = String(text?.title || '').trim();
  const src = String(image?.src || '').trim();
  // emptyLayout() defaults only — never overwrite a real saved design
  if (title === 'Company name' && !src && layout.rows.length === 1) return true;
  return false;
}

/**
 * Prefer DB layout_json when present. Only seed Kenilworth / empty when missing or blank starter.
 * (Previously replaced custom uploaded logos because they were not on kenilworthinternational.com.)
 */
export function resolveFooterLayout(footer) {
  const code = String(footer?.code || '');
  const layout = footer?.layoutJson;

  if (layout && Array.isArray(layout.rows) && layout.rows.length && !isBlankStarterLayout(layout)) {
    return layout;
  }

  if (code === 'kenilworth_default') {
    return kenilworthDefaultLayout();
  }

  return emptyLayout();
}

function isLocalBrowserHost() {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1';
}

/**
 * API origin that actually serves /uploads.
 * Live frontend host does NOT proxy /uploads — must use the Node API host.
 * Local CRA uses REACT_APP_NODE_API_PROXY or same-origin setupProxy.
 */
function uploadsApiOrigin() {
  const fromEnv = String(process.env.REACT_APP_NODE_API_PROXY || '').replace(/\/$/, '');
  if (/^https?:\/\//i.test(fromEnv)) return fromEnv;

  // Avoid importing RTK/store here — mirror nodeBackendUrl.js host rules.
  if (typeof window !== 'undefined') {
    const hostname = window.location.hostname;
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return ''; // CRA setupProxy /uploads → API
    }
    const env = process.env.REACT_APP_ENV;
    if (env === 'production') return 'https://dsms-web-api.kenilworthinternational.com';
    if (env === 'development' || hostname.includes('dev')) {
      return 'https://dsms-web-api-dev.kenilworthinternational.com';
    }
    if (hostname.includes('test')) return 'https://dsms-api-test.kenilworth.international.com';
    return 'https://dsms-web-api.kenilworthinternational.com';
  }

  if (process.env.REACT_APP_ENV === 'production') {
    return 'https://dsms-web-api.kenilworthinternational.com';
  }
  return 'https://dsms-web-api-dev.kenilworthinternational.com';
}

/**
 * Resolve media for on-screen preview / generated HTML.
 * Relative /uploads must become absolute API URLs on live (no frontend proxy).
 */
export function resolveMediaUrl(src) {
  const value = String(src || '').trim();
  if (!value) return '';
  if (value.startsWith('data:') || value.startsWith('blob:')) return value;

  if (/^https?:\/\//i.test(value)) {
    try {
      const u = new URL(value);
      if (u.pathname.startsWith('/uploads/') && isLocalBrowserHost()) {
        const origin = uploadsApiOrigin();
        return origin ? `${origin}${u.pathname}${u.search || ''}` : `${u.pathname}${u.search || ''}`;
      }
    } catch (_e) {
      /* keep original */
    }
    return value;
  }

  if (value.startsWith('/uploads/') || value.startsWith('/documents/')) {
    const origin = uploadsApiOrigin();
    if (origin) return `${origin}${value}`;
  }
  return value;
}

/** Ensure /uploads paths in HTML point at the API host (needed on live frontend). */
export function rewriteUploadsHtmlForPreview(html) {
  const raw = String(html || '');
  if (!raw) return raw;
  const origin = uploadsApiOrigin();
  if (!origin) {
    // Localhost without explicit proxy: keep same-origin /uploads for CRA setupProxy.
    if (!isLocalBrowserHost()) return raw;
    return raw.replace(/https?:\/\/[^"'\s>]+(\/uploads\/[^"'\s>]*)/gi, '$1');
  }
  return raw
    .replace(/(src|href)=(["'])(\/uploads\/[^"']+)\2/gi, `$1=$2${origin}$3$2`)
    .replace(/(src|href)=(["'])(\/documents\/[^"']+)\2/gi, `$1=$2${origin}$3$2`);
}

export function emptyBlock(type = 'text') {
  if (type === 'image') {
    return {
      id: newId('blk'),
      type: 'image',
      src: '',
      width: 48,
      height: 48,
      alt: 'Image',
      href: '',
    };
  }
  if (type === 'divider') {
    return { id: newId('blk'), type: 'divider', color: '#e2e8f0' };
  }
  if (type === 'social') {
    return {
      id: newId('blk'),
      type: 'social',
      label: 'Social',
      items: [{ label: 'in', href: '', bg: '#0a66c2' }],
    };
  }
  return {
    id: newId('blk'),
    type: 'text',
    title: '',
    titleSize: 15,
    titleColor: '#0b2a4a',
    titleBold: true,
    subtitle: '',
    subtitleSize: 10,
    subtitleColor: '#64748b',
    body: '',
    bodySize: 12,
    bodyColor: '#334155',
    borderLeft: false,
    borderLeftColor: '#0b2a4a',
    links: [],
  };
}

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function applyTextLinks(text, links = []) {
  let out = escapeHtml(text).replace(/\r\n|\r|\n/g, '<br/>');
  const sorted = [...(links || [])]
    .filter((l) => l && l.label && l.href)
    .sort((a, b) => String(b.label).length - String(a.label).length);
  // Tokenize first so shorter labels (e.g. domain) cannot nest inside longer ones (email).
  const placeholders = [];
  for (const link of sorted) {
    const label = escapeHtml(link.label);
    if (!label || !out.includes(label)) continue;
    const href = escapeHtml(link.href);
    const token = `\u0000LINK${placeholders.length}\u0000`;
    out = out.split(label).join(token);
    placeholders.push(
      `<a href="${href}" style="color:#2563eb;text-decoration:none;">${label}</a>`
    );
  }
  placeholders.forEach((html, i) => {
    out = out.split(`\u0000LINK${i}\u0000`).join(html);
  });
  return out;
}

function renderImageBlock(block) {
  const src = resolveMediaUrl(block.src);
  if (!src) return '<div style="color:#94a3b8;font-size:12px;">No image</div>';
  const w = Math.max(8, Number(block.width) || 48);
  const h = Math.max(8, Number(block.height) || w);
  const alt = escapeHtml(block.alt || '');
  const img = `<img src="${escapeHtml(src)}" width="${w}" height="${h}" alt="${alt}" style="display:block;border:0;border-radius:8px;max-width:100%;height:auto;" />`;
  if (block.href) {
    return `<a href="${escapeHtml(block.href)}" style="text-decoration:none;">${img}</a>`;
  }
  return img;
}

function renderTextBlock(block) {
  const parts = [];
  if (block.title) {
    const size = Number(block.titleSize) || 15;
    const color = escapeHtml(block.titleColor || '#0b2a4a');
    const weight = block.titleBold === false ? '400' : '700';
    parts.push(
      `<div style="font-family:Georgia,Times,serif;font-size:${size}px;font-weight:${weight};letter-spacing:0.04em;color:${color};line-height:1.25;">${escapeHtml(block.title)}</div>`
    );
  }
  if (block.subtitle) {
    const size = Number(block.subtitleSize) || 10;
    const color = escapeHtml(block.subtitleColor || '#64748b');
    parts.push(
      `<div style="margin-top:5px;font-family:Arial,Helvetica,sans-serif;font-size:${size}px;letter-spacing:0.03em;color:${color};text-transform:uppercase;line-height:1.35;">${escapeHtml(block.subtitle)}</div>`
    );
  }
  if (block.body) {
    const size = Number(block.bodySize) || 12;
    const color = escapeHtml(block.bodyColor || '#334155');
    const html = applyTextLinks(block.body, block.links);
    parts.push(
      `<div style="margin-top:${block.title || block.subtitle ? 8 : 0}px;font-family:Arial,Helvetica,sans-serif;font-size:${size}px;line-height:1.7;color:${color};">${html}</div>`
    );
  }
  if (!parts.length) return '<div style="color:#94a3b8;font-size:12px;">Empty text</div>';
  const borderLeft = block.borderLeft
    ? `border-left:2px solid ${escapeHtml(block.borderLeftColor || '#0b2a4a')};padding-left:14px;`
    : '';
  return `<div style="${borderLeft}">${parts.join('')}</div>`;
}

function renderDividerBlock(block) {
  const color = escapeHtml(block.color || '#e2e8f0');
  return `<div style="height:1px;background:${color};margin:4px 0;"></div>`;
}

function renderSocialBlock(block) {
  const items = Array.isArray(block.items) ? block.items : [];
  if (!items.length) return '';
  const label = block.label
    ? `<td style="padding:0 10px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:11px;font-weight:700;color:#0f172a;vertical-align:middle;">${escapeHtml(block.label)}</td>`
    : '';
  const buttons = items
    .map((item) => {
      const bg = escapeHtml(item.bg || '#334155');
      const href = escapeHtml(item.href || '#');
      const text = escapeHtml(item.label || '');
      const iconSrc = resolveMediaUrl(item.iconSrc || item.icon_src || '');
      const size = Math.max(16, Math.min(48, Number(item.iconSize || item.icon_size) || 26));
      const inner = iconSrc
        ? `<img src="${escapeHtml(iconSrc)}" width="${size}" height="${size}" alt="${text || 'social'}" style="display:block;border:0;width:${size}px;height:${size}px;max-width:${size}px;max-height:${size}px;object-fit:contain;" />`
        : text;
      const pad = iconSrc
        ? 'padding:0;'
        : `line-height:${size}px;color:#ffffff;font-size:10px;font-family:Arial,sans-serif;font-weight:700;`;
      return `<td style="padding:0 5px 0 0;vertical-align:middle;"><a href="${href}" style="display:inline-block;width:${size}px;height:${size}px;min-width:${size}px;text-align:center;border-radius:5px;background:${bg};text-decoration:none;overflow:hidden;${pad}">${inner}</a></td>`;
    })
    .join('');
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;"><tr>${label}${buttons}</tr></table>`;
}

function renderBlock(block) {
  if (!block?.type) return '';
  if (block.type === 'image') return renderImageBlock(block);
  if (block.type === 'text') return renderTextBlock(block);
  if (block.type === 'divider') return renderDividerBlock(block);
  if (block.type === 'social') return renderSocialBlock(block);
  return '';
}

export function generateFooterHtml(layout) {
  const card = layout?.card || {};
  const rows = Array.isArray(layout?.rows) ? layout.rows : [];
  const bg = escapeHtml(card.background || '#f8fafc');
  const border = escapeHtml(card.border || '#e2e8f0');
  const maxWidth = Math.max(280, Number(card.maxWidth) || 560);
  const pad = Math.max(8, Number(card.padding) || 16);

  const rowHtml = rows
    .map((row, idx) => {
      const blocks = Array.isArray(row?.blocks) ? row.blocks : [];
      if (!blocks.length) return '';
      if (blocks.length === 1 && blocks[0].type === 'divider') {
        return `<tr><td style="padding:${idx === 0 ? 0 : 10}px 0 ${idx === rows.length - 1 ? 0 : 10}px;">${renderDividerBlock(blocks[0])}</td></tr>`;
      }
      const cells = blocks
        .map((block, bIdx) => {
          const html = renderBlock(block);
          if (!html) return '';
          const padRight = bIdx < blocks.length - 1 ? 'padding-right:14px;' : '';
          const width =
            block.type === 'image'
              ? `width:${Math.max(8, Number(block.width) || 48) + 14}px;`
              : '';
          return `<td style="vertical-align:middle;${width}${padRight}">${html}</td>`;
        })
        .filter(Boolean)
        .join('');
      if (!cells) return '';
      return `<tr><td style="padding:${idx === 0 ? 0 : 8}px 0 ${idx === rows.length - 1 ? 0 : 8}px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;width:100%;"><tr>${cells}</tr></table></td></tr>`;
    })
    .filter(Boolean)
    .join('');

  if (!rowHtml) return '';

  return (
    `<div style="margin:0;padding:0;font-family:Arial,Helvetica,sans-serif;">` +
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;max-width:${maxWidth}px;background:${bg};border:1px solid ${border};border-radius:10px;">` +
    `<tr><td style="padding:${pad}px;">` +
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;width:100%;">${rowHtml}</table>` +
    `</td></tr></table></div>`
  );
}

/** Prefer layout_json → HTML so social iconSrc/logo edits show in structure preview. */
export function footerHtmlForPreview(footer) {
  if (!footer) return '';
  const layout = resolveFooterLayout(footer);
  if (layout && Array.isArray(layout.rows) && layout.rows.length) {
    return rewriteUploadsHtmlForPreview(generateFooterHtml(layout));
  }
  return rewriteUploadsHtmlForPreview(footer.bodyHtml || '');
}
