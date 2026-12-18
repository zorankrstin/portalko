/**
 * Static Sitemap and robots.txt Generation Script
 * Runs at build time or on demand to crawl Firestore and generate /public/sitemap.xml and /public/robots.txt
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getFirestore, collection, getDocs } from 'firebase/firestore';
import { SITE_URL } from '../src/utils/sitemapGenerator';
import {
  buildDynamicSitemapFromFirestore,
  CrawledFirestoreDoc,
  SitemapCollectionName,
} from '../src/services/sitemapCrawlerService';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const publicDir = path.join(rootDir, 'public');

async function buildStaticSitemap() {
  console.log('Crawling Firestore and generating sitemap entries...');

  let db: any = null;
  try {
    const configPath = path.join(rootDir, 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      const app = getApps().length > 0 ? getApp() : initializeApp(cfg);
      db = getFirestore(app, cfg.firestoreDatabaseId);
    }
  } catch (err: any) {
    console.warn('Could not initialize Firebase for static sitemap generation:', err?.message || err);
  }

  const fetchCollectionDocs = async (colName: SitemapCollectionName): Promise<CrawledFirestoreDoc[]> => {
    if (!db) return [];
    try {
      const snap = await getDocs(collection(db, colName));
      return snap.docs.map((d) => ({ id: d.id, data: d.data() }));
    } catch (err: any) {
      console.warn(`Could not fetch ${colName} for sitemap:`, err?.message || err);
      return [];
    }
  };

  const snapshot = await buildDynamicSitemapFromFirestore({
    fetchCollectionDocs,
    persistSitemapXml: (xml, stats) => {
      if (!fs.existsSync(publicDir)) {
        fs.mkdirSync(publicDir, { recursive: true });
      }
      const sitemapPath = path.join(publicDir, 'sitemap.xml');
      fs.writeFileSync(sitemapPath, xml, 'utf8');
      console.log(
        `Successfully generated ${sitemapPath} with ${stats.totalUrls} URLs ` +
          `(posts=${stats.postsCount}, ads=${stats.adsCount}, events=${stats.eventsCount}, ` +
          `directory=${stats.directoryCount}, tags=${stats.tagsCount}).`
      );
    },
  });

  if (!fs.existsSync(publicDir)) {
    fs.mkdirSync(publicDir, { recursive: true });
  }

  // Generate robots.txt
  const robotsTxt = `# ==============================================================================
# Portalko.net Robots Configuration
# https://www.robotstxt.org/robotstxt.html
# ==============================================================================

# Intentional AI training & aggressive scraper opt-outs
User-agent: GPTBot
Disallow: /

User-agent: CCBot
Disallow: /

User-agent: anthropic-ai
Disallow: /

User-agent: Claude-Web
Disallow: /

User-agent: ClaudeBot
Disallow: /

User-agent: Bytespider
Disallow: /

User-agent: PetalBot
Disallow: /

User-agent: Scrapy
Disallow: /

User-agent: SemrushBot
Disallow: /

User-agent: AhrefsBot
Disallow: /

User-agent: MJ12bot
Disallow: /

User-agent: DotBot
Disallow: /

User-agent: Amazonbot
Disallow: /

# Dedicated Google Search crawlers (independent from other named bots)
User-agent: Googlebot
User-agent: Googlebot-Image
User-agent: Googlebot-News
User-agent: Googlebot-Video
User-agent: GoogleOther
User-agent: Storebot-Google
User-agent: Google-InspectionTool
User-agent: APIs-Google
User-agent: Feedfetcher-Google
User-agent: Google-Read-Aloud
Allow: /
Disallow: /api/
Disallow: /admin
Disallow: /nadzorna-plosca
Disallow: /profil
Disallow: /profile
Disallow: /shranjeno
Disallow: /zaznamki
Disallow: /saved
Disallow: /verify-email
Disallow: /potrdi-racun
Disallow: /potrditev-racuna
Disallow: /confirm-email
Disallow: /reset-password
Disallow: /ponastavi-geslo
Disallow: /.env*
Disallow: /wp-admin*
Disallow: /wp-login*
Disallow: /*.php
Disallow: /*.sql
Disallow: /*.bak
Disallow: /*.config
Disallow: /*.ini
Disallow: /*?*spa_route=

# Explicitly allow other major search engines and live AI search/retrieval agents
# while protecting private, admin, authenticated, and API paths
User-agent: Bingbot
User-agent: msnbot
User-agent: DuckDuckBot
User-agent: Applebot
User-agent: YandexBot
User-agent: SeznamBot
User-agent: Baiduspider
User-agent: Slurp
User-agent: OAI-SearchBot
User-agent: ChatGPT-User
User-agent: PerplexityBot
User-agent: Perplexity-User
User-agent: Claude-SearchBot
User-agent: Claude-User
User-agent: MistralAI-User
Allow: /
Disallow: /api/
Disallow: /admin
Disallow: /nadzorna-plosca
Disallow: /profil
Disallow: /profile
Disallow: /shranjeno
Disallow: /zaznamki
Disallow: /saved
Disallow: /verify-email
Disallow: /potrdi-racun
Disallow: /potrditev-racuna
Disallow: /confirm-email
Disallow: /reset-password
Disallow: /ponastavi-geslo
Disallow: /.env*
Disallow: /wp-admin*
Disallow: /wp-login*
Disallow: /*.php
Disallow: /*.sql
Disallow: /*.bak
Disallow: /*.config
Disallow: /*.ini
Disallow: /*?*spa_route=

# General rules for all other crawlers
User-agent: *
Allow: /
Disallow: /api/
Disallow: /admin
Disallow: /nadzorna-plosca
Disallow: /profil
Disallow: /profile
Disallow: /shranjeno
Disallow: /zaznamki
Disallow: /saved
Disallow: /verify-email
Disallow: /potrdi-racun
Disallow: /potrditev-racuna
Disallow: /confirm-email
Disallow: /reset-password
Disallow: /ponastavi-geslo
Disallow: /.env*
Disallow: /wp-admin*
Disallow: /wp-login*
Disallow: /*.php
Disallow: /*.sql
Disallow: /*.bak
Disallow: /*.config
Disallow: /*.ini
Disallow: /*?*spa_route=

# Sitemaps
Sitemap: ${SITE_URL}/sitemap.xml
`;
  const robotsPath = path.join(publicDir, 'robots.txt');
  fs.writeFileSync(robotsPath, robotsTxt, 'utf8');
  console.log(`Successfully generated ${robotsPath} (sitemap hash: ${snapshot.etag}).`);
}

buildStaticSitemap().then(() => {
  process.exit(0);
}).catch(err => {
  console.error('Fatal sitemap generation error:', err);
  process.exit(1);
});
