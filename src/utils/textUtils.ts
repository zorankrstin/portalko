import DOMPurify from 'dompurify';

/**
 * Extracts a clean, plain text preview/snippet from HTML or encoded HTML
 * for use in feed cards and summaries with line-clamp, ensuring NO HTML tags
 * or escaped code entities (&lt;p&gt;, <p>, <br>, etc.) are shown to the user.
 */
export function getPlainTextSnippet(htmlOrText?: string): string {
  if (!htmlOrText || typeof htmlOrText !== 'string') return '';
  const addBlockSpacing = (input: string) =>
    input
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<\/(p|div|h[1-6]|li|tr|td|th|blockquote|section|article)>/gi, ' </$1>');

  const decodeEntitiesFallback = (input: string) =>
    input
      .replace(/&nbsp;|&#160;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&#x([0-9a-f]+);/gi, (m, hex) => {
        const cp = parseInt(hex, 16);
        return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
      })
      .replace(/&#(\d+);/g, (m, dec) => {
        const cp = parseInt(dec, 10);
        return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
      });

  try {
    let text = htmlOrText;
    if (typeof DOMParser !== 'undefined') {
      const parser = new DOMParser();
      for (let pass = 0; pass < 3; pass++) {
        const doc = parser.parseFromString(addBlockSpacing(text), 'text/html');
        doc.querySelectorAll('script, style').forEach((el) => el.remove());
        text = doc.body?.textContent || '';
        if (!/<\/?[a-z][^>]*>/i.test(text) && !/&lt;\/?[a-z]/i.test(text)) {
          break;
        }
      }
    } else {
      for (let pass = 0; pass < 3; pass++) {
        text = decodeEntitiesFallback(addBlockSpacing(text).replace(/<[^>]+>/g, ' '));
        if (!/<\/?[a-z][^>]*>/i.test(text) && !/&lt;\/?[a-z]/i.test(text)) {
          break;
        }
      }
    }
    return text
      .replace(/<[^>]+>/g, ' ')
      .replace(/<\/?[a-z][^>]*$/i, ' ')
      .replace(/\u00a0/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  } catch {
    return decodeEntitiesFallback(addBlockSpacing(htmlOrText))
      .replace(/<[^>]+>/g, ' ')
      .replace(/<\/?[a-z][^>]*$/i, ' ')
      .replace(/\u00a0/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
}

/**
 * Returns safely sanitized HTML for rich text rendering,
 * correctly decoding any previously escaped entities (e.g. &lt;p&gt;)
 * before DOMPurify sanitization.
 */
export function getCleanHtml(html?: string): string {
  if (!html || typeof html !== 'string') return '';
  let content = html;
  const hasRealHtmlTags = /<\/?[a-z][a-z0-9]*(?:\s[^>]*)?>/i.test(content);
  if (!hasRealHtmlTags && content.includes('&lt;') && content.includes('&gt;')) {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(content, 'text/html');
      content = doc.body.textContent || content;
    } catch {
      // fallback
    }
  }

  // Auto-correct any vertical video/embeds (YouTube Shorts, Instagram Reels, TikTok, portrait iframes)
  // that were previously mistakenly saved with horizontal aspect-video or embed-horizontal-container classes
  content = content.replace(
    /<div[^>]*class=["'][^"']*(?:aspect-video|embed-horizontal-container)[^"']*["'][^>]*>(\s*<iframe[^>]+(?:shorts|reel|reels|tiktok\.com|instagram\.com|data-vertical=["']true["'])[^>]*><\/iframe>\s*)<\/div>/gi,
    '<div class="embed-vertical-container my-4 w-full flex justify-center"><div class="w-full max-w-[360px] aspect-[9/16] min-h-[580px] max-h-[740px] rounded-2xl overflow-hidden border border-surface-container shadow-md bg-black relative flex justify-center" style="aspect-ratio: 9/16; min-height: 580px;">$1</div></div>'
  );

  content = content.replace(
    /(<iframe[^>]+(?:shorts|reel|reels|tiktok\.com|instagram\.com|data-vertical=["']true["'])[^>]+class=["'][^"']*)aspect-video([^"']*["'][^>]*>)/gi,
    '$1w-full h-full border-0$2'
  );

  return DOMPurify.sanitize(content, {
    ADD_TAGS: ['iframe', 'blockquote', 'button', 'u', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'colgroup', 'col'],
    ADD_ATTR: [
      'allow', 
      'allowfullscreen', 
      'allowtransparency',
      'frameborder', 
      'scrolling', 
      'src', 
      'width', 
      'height', 
      'style', 
      'class', 
      'target', 
      'rel', 
      'title',
      'type',
      'colspan',
      'rowspan',
      'colwidth',
      'data-vertical',
      'data-orientation',
      'data-video-embed',
      'data-platform',
      'data-original-url',
      'data-copy-embed-url',
      'data-aspect',
      'data-dnt',
      'loading',
      'referrerpolicy',
      'data-instgrm-permalink', 
      'data-instgrm-version'
    ]
  });
}

/**
 * Formats views count with correct Slovenian pluralization and thousands separator.
 * e.g. 1 -> "1 ogled", 2 -> "2 ogleda", 3 -> "3 ogledi", 4 -> "4 ogledi", 5 -> "5 ogledov", 1240 -> "1.240 ogledov"
 */
export function formatViewsCount(count: number): string {
  const rounded = Math.max(0, Math.floor(count));
  const mod100 = rounded % 100;
  
  if (mod100 === 1) {
    return `${rounded.toLocaleString('sl-SI')} ogled`;
  }
  if (mod100 === 2) {
    return `${rounded.toLocaleString('sl-SI')} ogleda`;
  }
  if (mod100 === 3 || mod100 === 4) {
    return `${rounded.toLocaleString('sl-SI')} ogledi`;
  }
  return `${rounded.toLocaleString('sl-SI')} ogledov`;
}
