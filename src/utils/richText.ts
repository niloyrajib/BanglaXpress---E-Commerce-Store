const ALLOWED_TAGS = new Set([
  'P',
  'BR',
  'DIV',
  'SPAN',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'STRONG',
  'B',
  'EM',
  'I',
  'U',
  'S',
  'STRIKE',
  'DEL',
  'SUB',
  'SUP',
  'MARK',
  'UL',
  'OL',
  'LI',
  'A',
  'IMG',
  'BLOCKQUOTE',
  'HR',
  'PRE',
  'CODE',
  'TABLE',
  'THEAD',
  'TBODY',
  'TFOOT',
  'TR',
  'TH',
  'TD',
  'FONT'
]);

const STRIP_COMPLETELY_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'IFRAME',
  'OBJECT',
  'EMBED',
  'FORM',
  'INPUT',
  'TEXTAREA',
  'SELECT',
  'BUTTON',
  'SVG',
  'MATH',
  'LINK',
  'META',
  'BASE',
  'NOSCRIPT'
]);

const ALLOWED_STYLE_PROPS = new Set([
  'color',
  'background-color',
  'font-size',
  'font-family',
  'font-weight',
  'font-style',
  'text-decoration',
  'text-align',
  'line-height',
  'margin-left',
  'padding-left',
  'width',
  'max-width',
  'height',
  'border',
  'border-left',
  'border-radius',
  'border-collapse',
  'display',
  'padding'
]);

const LEGACY_FONT_SIZES: Record<string, string> = {
  '1': '11px',
  '2': '13px',
  '3': '14px',
  '4': '16px',
  '5': '20px',
  '6': '24px',
  '7': '32px'
};

function sanitizeStyleString(rawStyle: string): string {
  if (!rawStyle) return '';
  const safeParts: string[] = [];

  for (const decl of rawStyle.split(';')) {
    const colonIdx = decl.indexOf(':');
    if (colonIdx === -1) continue;
    const prop = decl.slice(0, colonIdx).trim().toLowerCase();
    const val = decl.slice(colonIdx + 1).trim();

    if (!ALLOWED_STYLE_PROPS.has(prop) || !val) continue;
    const lowerVal = val.toLowerCase();
    if (
      lowerVal.includes('javascript:') ||
      lowerVal.includes('expression(') ||
      lowerVal.includes('url(') ||
      lowerVal.includes('-moz-binding')
    ) {
      continue;
    }
    safeParts.push(`${prop}: ${val}`);
  }

  return safeParts.join('; ');
}

function isSafeHref(href: string): boolean {
  const trimmed = href.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') || trimmed.startsWith('#')) return true;
  try {
    const parsed = new URL(trimmed, 'https://banglaxpress.store');
    return ['http:', 'https:', 'mailto:', 'tel:'].includes(parsed.protocol);
  } catch {
    return false;
  }
}

function isSafeImageSrc(src: string): boolean {
  const trimmed = src.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return true;
  if (/^data:image\/(png|jpeg|jpg|gif|webp|avif);base64,/i.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed, 'https://banglaxpress.store');
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function sanitizeNodeTree(parent: Element, doc: Document): void {
  const children = Array.from(parent.childNodes);

  for (const node of children) {
    if (node.nodeType === Node.COMMENT_NODE) {
      parent.removeChild(node);
      continue;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) {
      continue;
    }

    let el = node as Element;
    const tag = el.tagName.toUpperCase();

    if (STRIP_COMPLETELY_TAGS.has(tag)) {
      parent.removeChild(el);
      continue;
    }

    if (!ALLOWED_TAGS.has(tag)) {
      // Unwrap unknown tags but keep their sanitized text/inner content
      sanitizeNodeTree(el, doc);
      const frag = doc.createDocumentFragment();
      while (el.firstChild) {
        frag.appendChild(el.firstChild);
      }
      parent.replaceChild(frag, el);
      continue;
    }

    // Normalize legacy <font> tags to clean <span> with inline CSS
    if (tag === 'FONT') {
      const span = doc.createElement('span');
      const styleParts: string[] = [];
      const existingStyle = el.getAttribute('style');
      if (existingStyle) styleParts.push(existingStyle);
      const color = el.getAttribute('color');
      if (color) styleParts.push(`color: ${color}`);
      const face = el.getAttribute('face');
      if (face) styleParts.push(`font-family: ${face}`);
      const size = el.getAttribute('size');
      if (size && LEGACY_FONT_SIZES[size]) styleParts.push(`font-size: ${LEGACY_FONT_SIZES[size]}`);
      if (styleParts.length > 0) {
        span.setAttribute('style', styleParts.join('; '));
      }
      while (el.firstChild) {
        span.appendChild(el.firstChild);
      }
      parent.replaceChild(span, el);
      el = span;
    }

    // Filter attributes strictly
    const attrs = Array.from(el.attributes);
    for (const attr of attrs) {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on')) {
        el.removeAttribute(attr.name);
        continue;
      }

      if (name === 'style') {
        const cleanStyle = sanitizeStyleString(attr.value);
        if (cleanStyle) {
          el.setAttribute('style', cleanStyle);
        } else {
          el.removeAttribute('style');
        }
        continue;
      }

      const currentTag = el.tagName.toUpperCase();
      if (currentTag === 'A') {
        if (name === 'href') {
          if (!isSafeHref(attr.value)) {
            el.removeAttribute('href');
          }
          continue;
        }
        if (name === 'target') {
          if (attr.value === '_blank') {
            el.setAttribute('rel', 'noopener noreferrer');
          } else {
            el.removeAttribute('target');
          }
          continue;
        }
        if (name === 'rel' || name === 'title') continue;
      }

      if (currentTag === 'IMG') {
        if (name === 'src') {
          if (!isSafeImageSrc(attr.value)) {
            parent.removeChild(el);
            break;
          }
          continue;
        }
        if (name === 'alt' || name === 'title' || name === 'width' || name === 'height') {
          continue;
        }
      }

      if (
        (currentTag === 'TD' || currentTag === 'TH') &&
        (name === 'colspan' || name === 'rowspan')
      ) {
        continue;
      }

      if (
        currentTag === 'SPAN' &&
        name === 'data-bx-style' &&
        ['p', 'h1', 'h2', 'h3', 'h4', 'blockquote'].includes(attr.value.toLowerCase())
      ) {
        continue;
      }

      if (name === 'align') {
        const alignVal = attr.value.toLowerCase();
        if (['left', 'center', 'right', 'justify'].includes(alignVal)) {
          const prev = el.getAttribute('style') || '';
          const merged = prev ? `${prev}; text-align: ${alignVal}` : `text-align: ${alignVal}`;
          el.setAttribute('style', sanitizeStyleString(merged));
        }
        el.removeAttribute('align');
        continue;
      }

      el.removeAttribute(attr.name);
    }

    if (el.parentNode) {
      sanitizeNodeTree(el, doc);
    }
  }
}

export function sanitizeRichHtml(html: string): string {
  if (!html) return '';
  if (typeof DOMParser === 'undefined') {
    return html.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '');
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  sanitizeNodeTree(doc.body, doc);
  return doc.body.innerHTML;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatInlineMarkdownAndTags(line: string): string {
  // Temporarily protect existing safe <u>...</u> and <b>...</b> if typed manually
  let result = escapeHtml(line);
  result = result.replace(/&lt;u&gt;([\s\S]*?)&lt;\/u&gt;/gi, '<u>$1</u>');
  result = result.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  result = result.replace(/(^|[^*])\*([^*]+?)\*/g, '$1<em>$2</em>');
  result = result.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]+)\)/g,
    '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>'
  );
  return result;
}

export function hasRichHtmlTags(value: string): boolean {
  return /<(p|div|h[1-6]|ul|ol|li|strong|b|em|i|u|s|strike|del|sub|sup|mark|span|a|img|table|blockquote|hr|br|font)\b/i.test(
    value
  );
}

/**
 * Converts legacy plain-text / markdown descriptions cleanly into rich HTML
 * when opening in the WYSIWYG editor or rendering on the storefront.
 */
export function normalizeDescriptionToHtml(raw: string): string {
  if (!raw || !raw.trim()) return '';

  if (hasRichHtmlTags(raw)) {
    return sanitizeRichHtml(raw);
  }

  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const htmlChunks: string[] = [];
  let inUl = false;
  let inOl = false;

  const closeLists = () => {
    if (inUl) {
      htmlChunks.push('</ul>');
      inUl = false;
    }
    if (inOl) {
      htmlChunks.push('</ol>');
      inOl = false;
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      closeLists();
      continue;
    }

    const bulletMatch = trimmed.match(/^(?:•|-|\*)\s+(.+)$/);
    if (bulletMatch) {
      if (inOl) {
        htmlChunks.push('</ol>');
        inOl = false;
      }
      if (!inUl) {
        htmlChunks.push('<ul>');
        inUl = true;
      }
      htmlChunks.push(`<li>${formatInlineMarkdownAndTags(bulletMatch[1])}</li>`);
      continue;
    }

    const numberedMatch = trimmed.match(/^\d+\.\s+(.+)$/);
    if (numberedMatch) {
      if (inUl) {
        htmlChunks.push('</ul>');
        inUl = false;
      }
      if (!inOl) {
        htmlChunks.push('<ol>');
        inOl = true;
      }
      htmlChunks.push(`<li>${formatInlineMarkdownAndTags(numberedMatch[1])}</li>`);
      continue;
    }

    closeLists();
    htmlChunks.push(`<p>${formatInlineMarkdownAndTags(rawLine)}</p>`);
  }

  closeLists();
  return sanitizeRichHtml(htmlChunks.join(''));
}

/**
 * Strips HTML tags and entities cleanly for plain-text snippets, SEO previews, and cards.
 */
export function stripHtmlToText(input: string): string {
  if (!input) return '';

  const withSpacing = input
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr|blockquote)>/gi, ' ');

  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(withSpacing, 'text/html');
    const text = doc.body.textContent || '';
    return text.replace(/\s+/g, ' ').trim();
  }

  return withSpacing.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}
