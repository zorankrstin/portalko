/**
 * Utility to distinguish search/AI-search renderers, automated browsers, and
 * opted-out aggressive web scrapers.
 *
 * Googlebot and allowed search/AI-search agents must NEVER inherit opted-out
 * scraper restrictions or be starved of rendered content.
 */

const ALLOWED_SEARCH_OR_RENDER_BOT_SIGNATURES = [
  'googlebot',
  'google-inspectiontool',
  'googleother',
  'google-read-aloud',
  'storebot-google',
  'google-amphtml',
  'apis-google',
  'feedfetcher-google',
  'adsbot-google',
  'mediapartners-google',
  'bingbot',
  'msnbot',
  'duckduckbot',
  'applebot',
  'yandexbot',
  'yandex',
  'seznambot',
  'baiduspider',
  'slurp',
  'oai-searchbot',
  'chatgpt-user',
  'perplexitybot',
  'perplexity-user',
  'claude-searchbot',
  'claude-user',
  'mistralai-user',
  'facebookexternalhit',
  'facebot',
  'twitterbot',
  'linkedinbot',
  'whatsapp',
  'telegrambot',
  'discordbot',
  'slackbot',
  'pinterest',
  'redditbot',
  'lighthouse',
  'chrome-lighthouse',
  'headlesschrome',
];

const RESTRICTED_SCRAPER_BOT_SIGNATURES = [
  'gptbot',
  'ccbot',
  'anthropic-ai',
  'claude-web',
  'claudebot',
  'bytespider',
  'petalbot',
  'amazonbot',
  'semrush',
  'ahrefs',
  'mj12bot',
  'dotbot',
  'scrapy',
  'screaming frog',
  'megaindex',
  'blexbot',
  'seekport',
  'dataforseo',
  'zoominfobot',
];

const GENERIC_AUTOMATION_SIGNATURES = [
  'bot',
  'spider',
  'crawler',
  'crawling',
  'phantomjs',
  'selenium',
  'puppeteer',
  'playwright',
  'uptimerobot',
  'archive.org_bot',
];

/**
 * Returns true ONLY for intentionally opted-out AI training bots and aggressive
 * SEO/scraping harvesters. Never returns true for Googlebot or live search agents.
 */
export function isRestrictedScraperBot(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }

  try {
    const ua = (navigator.userAgent || '').toLowerCase();
    for (const allowed of ALLOWED_SEARCH_OR_RENDER_BOT_SIGNATURES) {
      if (ua.includes(allowed)) {
        return false;
      }
    }
    for (const blocked of RESTRICTED_SCRAPER_BOT_SIGNATURES) {
      if (ua.includes(blocked)) {
        return true;
      }
    }
  } catch {
    // Fall back safely
  }

  return false;
}

/**
 * Returns true for crawlers, headless renderers, and automated tools so GA4
 * analytics stay clean and Firestore listeners can avoid long-lived streams.
 */
export function isLikelyBot(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }

  try {
    if (navigator.webdriver) {
      return true;
    }

    const win = window as any;
    if (win._phantom || win.__nightmare || win.callPhantom || win.__selenium_unwrapped) {
      return true;
    }

    const ua = (navigator.userAgent || '').toLowerCase();
    for (const sig of ALLOWED_SEARCH_OR_RENDER_BOT_SIGNATURES) {
      if (ua.includes(sig)) {
        return true;
      }
    }
    for (const sig of RESTRICTED_SCRAPER_BOT_SIGNATURES) {
      if (ua.includes(sig)) {
        return true;
      }
    }
    for (const sig of GENERIC_AUTOMATION_SIGNATURES) {
      if (ua.includes(sig)) {
        return true;
      }
    }
  } catch {
    // Fall back to treating as normal user on errors
  }

  return false;
}
