import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanPageTitle,
  cleanSlugTitleFromUrl,
  decodeHtmlEntities,
  extractFirstUrlFromInput,
  inferStoreInfo,
  isBlockedPage,
  isPrivateIp,
  parseFetchedHtmlMetadata,
  resolveValidatedTarget,
} from '../metadataExtractor.ts';

test('decodeHtmlEntities decodes named, numeric, and hex entities', () => {
  assert.equal(decodeHtmlEntities('Men&rsquo;s Shoes &amp; Gear &#x27;2026&#x27;'), "Men’s Shoes & Gear '2026'");
});

test('cleanPageTitle strips store suffixes and decodes entities', () => {
  assert.equal(cleanPageTitle('Sony WH-1000XM5 - Amazon.in', 'Amazon India'), 'Sony WH-1000XM5');
  assert.equal(cleanPageTitle('GitHub - facebook/react: UI library', 'GitHub'), 'facebook/react: UI library');
  assert.equal(cleanPageTitle('TypeScript &amp; JS - Wikipedia', 'Wikipedia'), 'TypeScript & JS');
  assert.equal(cleanPageTitle('Nike Air Max - Buy Online at Flipkart.com', 'Flipkart'), 'Nike Air Max');
});

test('isBlockedPage detects Walmart Robot or human? and common bot walls', () => {
  assert.equal(isBlockedPage('Robot or human?', '<html></html>'), true);
  assert.equal(isBlockedPage('Robot Check', '<html></html>'), true);
  assert.equal(isBlockedPage('Just a moment...', '<html></html>'), true);
  assert.equal(isBlockedPage('Access Denied', '<html></html>'), true);
  assert.equal(isBlockedPage('Normal Page', '<html><div id="px-captcha"></div></html>'), true);
  assert.equal(isBlockedPage('Sony WH-1000XM5 Headphones', '<html><body>Product details</body></html>'), false);
});

test('cleanSlugTitleFromUrl extracts readable titles including 3-letter words', () => {
  assert.equal(cleanSlugTitleFromUrl(new URL('https://www.nykaafashion.com/men/c/6823')), 'Men');
  assert.equal(
    cleanSlugTitleFromUrl(new URL('https://www.flipkart.com/apple-iphone-15-black-128-gb/p/itm6ac6485515ae4')),
    'Apple Iphone 15 Black 128 GB'
  );
  assert.equal(cleanSlugTitleFromUrl(new URL('https://www.amazon.in/dp/B0CHX1W1XY')), '');
});

test('inferStoreInfo identifies global and Indian stores', () => {
  assert.deepEqual(inferStoreInfo(new URL('https://www.amazon.in/dp/B0CHX1W1XY')), {
    source: 'Amazon India',
    currency: 'INR',
  });
  assert.deepEqual(inferStoreInfo(new URL('https://www.npmjs.com/package/cheerio')), {
    source: 'npm',
    currency: '',
  });
  assert.deepEqual(inferStoreInfo(new URL('https://www.walmart.com/')), {
    source: 'Walmart',
    currency: 'USD',
  });
});

test('parseFetchedHtmlMetadata parses OpenGraph + JSON-LD @graph via open-graph-scraper-lite and cheerio', async () => {
  const html = `
    <html>
      <head>
        <title>Test Chair - Example Store</title>
        <meta property="og:title" content="Ergonomic &amp; Mesh Chair" />
        <meta property="og:description" content="Breathable studio chair." />
        <meta property="og:image" content="https://cdn.example.com/chair-hero.jpg" />
        <script type="application/ld+json">
          {
            "@context": "https://schema.org",
            "@graph": [
              {
                "@type": "Product",
                "name": "Ergonomic Mesh Chair",
                "image": ["https://cdn.example.com/chair-alt.jpg"],
                "offers": { "@type": "Offer", "price": "14999", "priceCurrency": "INR" }
              }
            ]
          }
        </script>
      </head>
      <body><h1>Chair</h1></body>
    </html>
  `;
  const parsed = await parseFetchedHtmlMetadata(html, 'https://shop.example.com/product/chair', {
    source: 'shop.example.com',
    currency: 'INR',
  });
  assert.ok(parsed);
  assert.equal(parsed.cleanedTitle, 'Ergonomic & Mesh Chair');
  assert.equal(parsed.cleanPrice, '14999');
  assert.equal(parsed.cleanCurrency, 'INR');
  assert.ok(parsed.imageCandidates.includes('https://cdn.example.com/chair-hero.jpg'));
  assert.ok(parsed.methodParts.includes('open-graph-scraper-lite'));
  assert.ok(parsed.methodParts.includes('JSON-LD'));
});

test('parseFetchedHtmlMetadata suppresses bogus body prices on non-commerce hosts and zero/homepage prices', async () => {
  const nonCommerceHtml = `
    <html>
      <head><title>Article - BBC</title></head>
      <body><p>The company raised $500 million last quarter.</p></body>
    </html>
  `;
  const bbc = await parseFetchedHtmlMetadata(nonCommerceHtml, 'https://www.bbc.com/news/tech-123', {
    source: 'BBC',
    currency: '',
  });
  assert.ok(bbc);
  assert.equal(bbc.cleanPrice, '');

  const homepagePromoHtml = `
    <html>
      <head><title>Walmart</title></head>
      <body><p>Save up to $0.00 shipping and $25 off today!</p></body>
    </html>
  `;
  const home = await parseFetchedHtmlMetadata(homepagePromoHtml, 'https://www.walmart.com/', {
    source: 'Walmart',
    currency: 'USD',
  });
  assert.ok(home);
  assert.equal(home.cleanPrice, '');

  const zeroLdHtml = `
    <html>
      <head>
        <title>Nykaa Fashion</title>
        <script type="application/ld+json">
          {"@type":"Product","name":"Store","offers":{"price":"0","priceCurrency":"INR"}}
        </script>
      </head>
      <body></body>
    </html>
  `;
  const zero = await parseFetchedHtmlMetadata(zeroLdHtml, 'https://www.nykaafashion.com/product/abc', {
    source: 'Nykaa Fashion',
    currency: 'INR',
  });
  assert.ok(zero);
  assert.equal(zero.cleanPrice, '');
});

test('SSRF guards block private IPs, localhost, metadata IPs, and non-http schemes', async () => {
  assert.equal(isPrivateIp('127.0.0.1'), true);
  assert.equal(isPrivateIp('169.254.169.254'), true);
  assert.equal(isPrivateIp('10.0.0.5'), true);
  assert.equal(isPrivateIp('192.168.1.10'), true);
  assert.equal(isPrivateIp('::1'), true);
  assert.equal(isPrivateIp('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateIp('93.184.216.34'), false);

  await assert.rejects(() => resolveValidatedTarget('http://localhost:3000/api/health'));
  await assert.rejects(() => resolveValidatedTarget('http://127.0.0.1/admin'));
  await assert.rejects(() => resolveValidatedTarget('http://169.254.169.254/latest/meta-data/'));
  await assert.rejects(() => resolveValidatedTarget('file:///etc/passwd'));
  await assert.rejects(() => resolveValidatedTarget('https://user:pass@example.com/'));
});

test('extractFirstUrlFromInput extracts clean URLs from pasted text and bare domains', () => {
  assert.equal(
    extractFirstUrlFromInput('Check this out: https://www.amazon.in/dp/B0CHX1W1XY!'),
    'https://www.amazon.in/dp/B0CHX1W1XY'
  );
  assert.equal(extractFirstUrlFromInput('flipkart.com/apple-iphone-15/p/itm123'), 'https://flipkart.com/apple-iphone-15/p/itm123');
});
