import fs from 'node:fs';
import { extractLinkMetadata } from '../metadataExtractor.ts';

interface SiteTestCase {
  name: string;
  category: string;
  urls: [string, string, string];
}

const SITES: SiteTestCase[] = [
  // E-Commerce (Global & India) — 28 sites
  {
    name: 'Amazon India',
    category: 'E-Commerce',
    urls: [
      'https://www.amazon.in/dp/B0CHX1W1XY',
      'https://www.amazon.in/Apple-AirPods-Pro-2nd-Generation/dp/B0BDHB9Y8H',
      'https://www.amazon.in/Sony-WH-1000XM5-Wireless-Cancelling-Headphones/dp/B09XS7JWHH',
    ],
  },
  {
    name: 'Amazon US',
    category: 'E-Commerce',
    urls: [
      'https://www.amazon.com/dp/B0CHWRXH8B',
      'https://www.amazon.com/Sony-WH-1000XM5-Canceling-Headphones-Hands-Free/dp/B09XS7JWHH',
      'https://www.amazon.com/Apple-2023-MacBook-Laptop-chip/dp/B0CM5JV268',
    ],
  },
  {
    name: 'Flipkart',
    category: 'E-Commerce',
    urls: [
      'https://www.flipkart.com/apple-iphone-15-black-128-gb/p/itm6ac6485515ae4',
      'https://www.flipkart.com/sony-wh-1000xm5-bluetooth-headset/p/itma9f3d9f5e6c3d',
      'https://www.flipkart.com/',
    ],
  },
  {
    name: 'Myntra',
    category: 'Fashion',
    urls: [
      'https://www.myntra.com/tshirts',
      'https://www.myntra.com/shoes',
      'https://www.myntra.com/',
    ],
  },
  {
    name: 'Ajio',
    category: 'Fashion',
    urls: [
      'https://www.ajio.com/',
      'https://www.ajio.com/men-sneakers/c/830207010',
      'https://www.ajio.com/women-kurtas/c/830303011',
    ],
  },
  {
    name: 'Meesho',
    category: 'E-Commerce',
    urls: [
      'https://www.meesho.com/',
      'https://www.meesho.com/men-tshirts/pl/3k9',
      'https://www.meesho.com/women-sarees/pl/3j3',
    ],
  },
  {
    name: 'Nykaa',
    category: 'Beauty',
    urls: [
      'https://www.nykaa.com/',
      'https://www.nykaa.com/skin/c/8377',
      'https://www.nykaa.com/makeup/c/12',
    ],
  },
  {
    name: 'Nykaa Fashion',
    category: 'Fashion',
    urls: [
      'https://www.nykaafashion.com/',
      'https://www.nykaafashion.com/women/c/6557',
      'https://www.nykaafashion.com/men/c/6823',
    ],
  },
  {
    name: 'Tata CLiQ',
    category: 'E-Commerce',
    urls: [
      'https://www.tatacliq.com/',
      'https://www.tatacliq.com/electronics/c-msh10',
      'https://www.tatacliq.com/mens-clothing/c-msh11',
    ],
  },
  {
    name: 'Snapdeal',
    category: 'E-Commerce',
    urls: [
      'https://www.snapdeal.com/',
      'https://www.snapdeal.com/products/mens-footwear',
      'https://www.snapdeal.com/products/electronics-headphones',
    ],
  },
  {
    name: 'Croma',
    category: 'Electronics',
    urls: [
      'https://www.croma.com/',
      'https://www.croma.com/phones-wearables/mobile-phones/c/10',
      'https://www.croma.com/computers-tablets/laptops/c/20',
    ],
  },
  {
    name: 'Reliance Digital',
    category: 'Electronics',
    urls: [
      'https://www.reliancedigital.in/',
      'https://www.reliancedigital.in/televisions/c/S101812',
      'https://www.reliancedigital.in/laptops/c/S101210',
    ],
  },
  {
    name: 'JioMart',
    category: 'Grocery',
    urls: [
      'https://www.jiomart.com/',
      'https://www.jiomart.com/c/groceries/2',
      'https://www.jiomart.com/c/electronics/4',
    ],
  },
  {
    name: 'BigBasket',
    category: 'Grocery',
    urls: [
      'https://www.bigbasket.com/',
      'https://www.bigbasket.com/cl/fruits-vegetables/',
      'https://www.bigbasket.com/cl/beverages/',
    ],
  },
  {
    name: 'FirstCry',
    category: 'Retail',
    urls: [
      'https://www.firstcry.com/',
      'https://www.firstcry.com/toys-and-gaming/5/0/0',
      'https://www.firstcry.com/diapering/1/0/0',
    ],
  },
  {
    name: 'Lenskart',
    category: 'Eyewear',
    urls: [
      'https://www.lenskart.com/',
      'https://www.lenskart.com/eyeglasses.html',
      'https://www.lenskart.com/sunglasses.html',
    ],
  },
  {
    name: 'Pepperfry',
    category: 'Furniture',
    urls: [
      'https://www.pepperfry.com/',
      'https://www.pepperfry.com/category/sofas.html',
      'https://www.pepperfry.com/category/study-tables.html',
    ],
  },
  {
    name: 'IKEA',
    category: 'Furniture',
    urls: [
      'https://www.ikea.com/us/en/',
      'https://www.ikea.com/us/en/cat/desks-computer-desks-20649/',
      'https://www.ikea.com/in/en/',
    ],
  },
  {
    name: 'Nike',
    category: 'Sportswear',
    urls: [
      'https://www.nike.com/',
      'https://www.nike.com/w/mens-shoes-nik1zy7ok',
      'https://www.nike.com/in/',
    ],
  },
  {
    name: 'Adidas',
    category: 'Sportswear',
    urls: [
      'https://www.adidas.com/us',
      'https://www.adidas.com/us/ultraboost',
      'https://www.adidas.co.in/',
    ],
  },
  {
    name: 'Apple',
    category: 'Tech',
    urls: [
      'https://www.apple.com/iphone/',
      'https://www.apple.com/macbook-air/',
      'https://www.apple.com/airpods-pro/',
    ],
  },
  {
    name: 'Samsung',
    category: 'Tech',
    urls: [
      'https://www.samsung.com/us/',
      'https://www.samsung.com/in/smartphones/',
      'https://www.samsung.com/us/smartphones/galaxy-s24-ultra/',
    ],
  },
  {
    name: 'Target',
    category: 'Retail',
    urls: [
      'https://www.target.com/',
      'https://www.target.com/c/electronics/-/N-5xtg6',
      'https://www.target.com/c/furniture/-/N-5xtnr',
    ],
  },
  {
    name: 'Walmart',
    category: 'Retail',
    urls: [
      'https://www.walmart.com/',
      'https://www.walmart.com/browse/electronics/3944',
      'https://www.walmart.com/browse/home/4044',
    ],
  },
  {
    name: 'Best Buy',
    category: 'Electronics',
    urls: [
      'https://www.bestbuy.com/',
      'https://www.bestbuy.com/site/electronics/laptop-computers/abcat0502000.c',
      'https://www.bestbuy.com/site/electronics/headphones/abcat0204000.c',
    ],
  },
  {
    name: 'eBay',
    category: 'Marketplace',
    urls: [
      'https://www.ebay.com/',
      'https://www.ebay.com/b/Laptops-Netbooks/175672/bn_1648276',
      'https://www.ebay.com/b/Cell-Phones-Smartphones/9355/bn_320094',
    ],
  },
  {
    name: 'Etsy',
    category: 'Marketplace',
    urls: [
      'https://www.etsy.com/',
      'https://www.etsy.com/c/home-and-living',
      'https://www.etsy.com/c/jewelry',
    ],
  },
  {
    name: 'Sephora',
    category: 'Beauty',
    urls: [
      'https://www.sephora.com/',
      'https://www.sephora.com/shop/skincare',
      'https://www.sephora.com/shop/makeup-cosmetics',
    ],
  },
  {
    name: 'boAt',
    category: 'Audio',
    urls: [
      'https://www.boat-lifestyle.com/',
      'https://www.boat-lifestyle.com/collections/true-wireless-earbuds',
      'https://www.boat-lifestyle.com/collections/smart-watches',
    ],
  },
  {
    name: 'Bewakoof',
    category: 'Fashion',
    urls: [
      'https://www.bewakoof.com/',
      'https://www.bewakoof.com/men-t-shirts',
      'https://www.bewakoof.com/women-t-shirts',
    ],
  },
  // Media, Audio & Video — 7 sites
  {
    name: 'YouTube',
    category: 'Video',
    urls: [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://www.youtube.com/watch?v=jNQXAC9IVRw',
      'https://youtu.be/aqz-KE-bpKQ',
    ],
  },
  {
    name: 'Vimeo',
    category: 'Video',
    urls: [
      'https://vimeo.com/76979871',
      'https://vimeo.com/1084537',
      'https://vimeo.com/22439234',
    ],
  },
  {
    name: 'Spotify',
    category: 'Audio',
    urls: [
      'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT',
      'https://open.spotify.com/album/1DFixLWuPkv3KT3TnV35m3',
      'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M',
    ],
  },
  {
    name: 'SoundCloud',
    category: 'Audio',
    urls: [
      'https://soundcloud.com/forss/flickermood',
      'https://soundcloud.com/nocopyrightsounds',
      'https://soundcloud.com/discover',
    ],
  },
  {
    name: 'TikTok',
    category: 'Video',
    urls: [
      'https://www.tiktok.com/@scout2015/video/6718335390845095173',
      'https://www.tiktok.com/@tiktok',
      'https://www.tiktok.com/explore',
    ],
  },
  {
    name: 'Steam',
    category: 'Gaming',
    urls: [
      'https://store.steampowered.com/app/620/Portal_2/',
      'https://store.steampowered.com/app/1245620/ELDEN_RING/',
      'https://store.steampowered.com/app/413150/Stardew_Valley/',
    ],
  },
  {
    name: 'IMDb',
    category: 'Entertainment',
    urls: [
      'https://www.imdb.com/title/tt0111161/',
      'https://www.imdb.com/title/tt0468569/',
      'https://www.imdb.com/title/tt1375666/',
    ],
  },
  // Dev, Knowledge & Editorial — 13 sites
  {
    name: 'GitHub',
    category: 'Dev',
    urls: [
      'https://github.com/facebook/react',
      'https://github.com/cheeriojs/cheerio',
      'https://github.com/jshemas/openGraphScraper',
    ],
  },
  {
    name: 'Wikipedia',
    category: 'Reference',
    urls: [
      'https://en.wikipedia.org/wiki/TypeScript',
      'https://en.wikipedia.org/wiki/Node.js',
      'https://en.wikipedia.org/wiki/Open_Graph_Protocol',
    ],
  },
  {
    name: 'Reddit',
    category: 'Community',
    urls: [
      'https://www.reddit.com/r/programming/',
      'https://www.reddit.com/r/webdev/',
      'https://www.reddit.com/r/reactjs/',
    ],
  },
  {
    name: 'Medium',
    category: 'Editorial',
    urls: [
      'https://medium.com/',
      'https://medium.com/tag/programming',
      'https://medium.com/tag/javascript',
    ],
  },
  {
    name: 'Stack Overflow',
    category: 'Dev',
    urls: [
      'https://stackoverflow.com/questions/11227809/why-is-processing-a-sorted-array-faster-than-processing-an-unsorted-array',
      'https://stackoverflow.com/questions/927358/how-do-i-undo-the-most-recent-local-commits-in-git',
      'https://stackoverflow.com/questions/1732348/regex-match-open-tags-except-xhtml-self-contained-tags',
    ],
  },
  {
    name: 'MDN Web Docs',
    category: 'Docs',
    urls: [
      'https://developer.mozilla.org/en-US/docs/Web/JavaScript',
      'https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API',
      'https://developer.mozilla.org/en-US/docs/Web/HTML/Element/meta',
    ],
  },
  {
    name: 'npm',
    category: 'Dev',
    urls: [
      'https://www.npmjs.com/package/cheerio',
      'https://www.npmjs.com/package/react',
      'https://www.npmjs.com/package/open-graph-scraper-lite',
    ],
  },
  {
    name: 'PyPI',
    category: 'Dev',
    urls: [
      'https://pypi.org/project/requests/',
      'https://pypi.org/project/beautifulsoup4/',
      'https://pypi.org/project/fastapi/',
    ],
  },
  {
    name: 'BBC',
    category: 'News',
    urls: [
      'https://www.bbc.com/news',
      'https://www.bbc.com/news/technology',
      'https://www.bbc.com/sport',
    ],
  },
  {
    name: 'The Verge',
    category: 'Tech News',
    urls: [
      'https://www.theverge.com/',
      'https://www.theverge.com/tech',
      'https://www.theverge.com/reviews',
    ],
  },
  {
    name: 'TechCrunch',
    category: 'Tech News',
    urls: [
      'https://techcrunch.com/',
      'https://techcrunch.com/category/artificial-intelligence/',
      'https://techcrunch.com/category/startups/',
    ],
  },
  {
    name: 'Airbnb',
    category: 'Travel',
    urls: [
      'https://www.airbnb.com/',
      'https://www.airbnb.com/s/Tokyo--Japan/homes',
      'https://www.airbnb.com/s/Paris--France/homes',
    ],
  },
  {
    name: 'Figma',
    category: 'Design',
    urls: [
      'https://www.figma.com/',
      'https://www.figma.com/community',
      'https://www.figma.com/figjam/',
    ],
  },
];

interface LinkCheckResult {
  url: string;
  durationMs: number;
  ok: boolean;
  previewSource: string;
  source: string;
  title: string;
  hasImage: boolean;
  imageCount: number;
  price: string;
  currency: string;
  method: string;
  httpStatus?: number;
  error?: string;
  reason?: string;
}

interface SiteReport {
  index: number;
  name: string;
  category: string;
  links: LinkCheckResult[];
  liveCount: number;
  oembedCount: number;
  withTitleCount: number;
  withImageCount: number;
  blockedCount: number;
  errorCount: number;
  status: 'PASS_LIVE' | 'PASS_FALLBACK' | 'PARTIAL' | 'FAIL';
  errors: string[];
}

async function runPool<T, R>(items: T[], concurrency: number, worker: (item: T, idx: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  async function next() {
    while (cursor < items.length) {
      const i = cursor++;
      results[i] = await worker(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => next()));
  return results;
}

async function main() {
  console.log(`Testing ${SITES.length} sites x 3 links = ${SITES.length * 3} URLs (100% API-free)...`);
  const startAll = Date.now();

  const tasks: { siteIdx: number; url: string }[] = [];
  SITES.forEach((site, siteIdx) => {
    site.urls.forEach((url) => tasks.push({ siteIdx, url }));
  });

  const flatResults = await runPool(tasks, 8, async (task): Promise<{ siteIdx: number; result: LinkCheckResult }> => {
    const t0 = Date.now();
    try {
      const meta = await extractLinkMetadata(task.url, undefined, {
        skipBingFallback: true,
        totalBudgetMs: 6_500,
        profileTimeoutMs: 3_000,
        maxProfiles: 2,
      });
      return {
        siteIdx: task.siteIdx,
        result: {
          url: task.url,
          durationMs: Date.now() - t0,
          ok: meta.ok,
          previewSource: meta.previewSource,
          source: meta.source,
          title: meta.title,
          hasImage: Boolean(meta.imageUrl),
          imageCount: meta.imageCandidates.length,
          price: meta.price,
          currency: meta.currency,
          method: meta.extractionMethod,
          httpStatus: meta.lastHttpStatus,
          error: meta.lastError,
          reason: meta.reason,
        },
      };
    } catch (err) {
      return {
        siteIdx: task.siteIdx,
        result: {
          url: task.url,
          durationMs: Date.now() - t0,
          ok: false,
          previewSource: 'error',
          source: '',
          title: '',
          hasImage: false,
          imageCount: 0,
          price: '',
          currency: '',
          method: 'exception',
          error: err instanceof Error ? err.message : String(err),
        },
      };
    }
  });

  const siteReports: SiteReport[] = SITES.map((site, idx) => {
    const links = flatResults.filter((f) => f.siteIdx === idx).map((f) => f.result);
    const liveCount = links.filter((l) => l.previewSource === 'live').length;
    const oembedCount = links.filter((l) => l.previewSource === 'oembed').length;
    const withTitleCount = links.filter((l) => Boolean(l.title.trim())).length;
    const withImageCount = links.filter((l) => l.hasImage).length;
    const blockedCount = links.filter((l) => l.previewSource === 'blocked').length;
    const errorCount = links.filter((l) => l.previewSource === 'error').length;
    const errors = links
      .filter((l) => l.previewSource === 'error' || l.previewSource === 'blocked' || !l.title.trim() || !l.hasImage)
      .map((l) => `${l.url} -> ${l.previewSource}${l.httpStatus ? ` (HTTP ${l.httpStatus})` : ''}${l.error ? ` [${l.error}]` : ''}${!l.title ? ' [no-title]' : ''}${!l.hasImage ? ' [no-img]' : ''}`);

    let status: SiteReport['status'] = 'FAIL';
    if (errorCount > 0) status = 'FAIL';
    else if (liveCount + oembedCount >= 2 && withTitleCount >= 2) status = 'PASS_LIVE';
    else if (liveCount + oembedCount >= 1) status = 'PARTIAL';
    else if (blockedCount > 0 && links.every((l) => l.source)) status = 'PASS_FALLBACK';

    return {
      index: idx + 1,
      name: site.name,
      category: site.category,
      links,
      liveCount,
      oembedCount,
      withTitleCount,
      withImageCount,
      blockedCount,
      errorCount,
      status,
      errors,
    };
  });

  const totalLive = flatResults.filter((f) => f.result.previewSource === 'live').length;
  const totalOembed = flatResults.filter((f) => f.result.previewSource === 'oembed').length;
  const totalTitle = flatResults.filter((f) => Boolean(f.result.title.trim())).length;
  const totalImg = flatResults.filter((f) => f.result.hasImage).length;
  const totalBlocked = flatResults.filter((f) => f.result.previewSource === 'blocked').length;
  const totalErr = flatResults.filter((f) => f.result.previewSource === 'error').length;

  const summary = {
    totalSites: SITES.length,
    totalUrls: tasks.length,
    elapsedSec: Number(((Date.now() - startAll) / 1000).toFixed(1)),
    totalLive,
    totalOembed,
    totalTitle,
    totalImg,
    totalBlocked,
    totalErr,
    sitesPassLive: siteReports.filter((s) => s.status === 'PASS_LIVE').length,
    sitesPartial: siteReports.filter((s) => s.status === 'PARTIAL').length,
    sitesPassFallback: siteReports.filter((s) => s.status === 'PASS_FALLBACK').length,
    sitesFail: siteReports.filter((s) => s.status === 'FAIL').length,
    reports: siteReports,
  };

  fs.writeFileSync('scripts/verify-50-sites-report.json', JSON.stringify(summary, null, 2));

  console.log('\n=== SUMMARY ===');
  console.log(JSON.stringify({ ...summary, reports: undefined }, null, 2));
  console.log('\n=== PER-SITE ===');
  for (const s of siteReports) {
    console.log(
      `${String(s.index).padStart(2, '0')}. ${s.name.padEnd(18)} | ${s.status.padEnd(13)} | live=${s.liveCount} oembed=${s.oembedCount} title=${s.withTitleCount}/3 img=${s.withImageCount}/3 blk=${s.blockedCount} err=${s.errorCount}`
    );
  }
  console.log('\n=== ERRORS / BLOCKS / GAPS ===');
  for (const s of siteReports) {
    if (s.errors.length > 0) {
      console.log(`[${s.name}]`);
      for (const e of s.errors) console.log(`  - ${e}`);
    }
  }
}

void main();
