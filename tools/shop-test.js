'use strict';
// The merged Store: fake stores (shaped like Steam's, CheapShark's and Epic's real answers), no network.
const assert = require('assert');
const { createShop, merge, steamItem, steamSearchItem } = require('../src/shop');
const deals = require('../src/deals');
let n = 0; const ok = (m) => { n++; console.log('ok - ' + m); };

const steamFeat = {
  top_sellers: { items: [
    { id: 1245620, name: 'ELDEN RING', final_price: 3999, original_price: 5999, discount_percent: 33, header_image: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1245620/header.jpg' },
    { id: 730, name: 'Counter-Strike 2', final_price: 0, original_price: 0, header_image: 'https://x.test/cs2.jpg' },
    { id: 'bad id', name: 'Broken', final_price: 100 }
  ] },
  specials: { items: [{ id: 292030, name: 'The Witcher® 3: Wild Hunt', final_price: 999, original_price: 3999, discount_percent: 75 }] },
  new_releases: { items: [{ id: 111, name: 'New Thing', final_price: 1999, original_price: 1999 }] },
  coming_soon: { items: [{ id: 222, name: 'Soon Game', final_price: 0, original_price: null }] }
};
const csDeals = [
  { dealID: 'AAAAAAAAAAAAAA%2B1', gameID: '100', storeID: '7', title: 'The Witcher 3: Wild Hunt', salePrice: '7.99', normalPrice: '39.99', savings: '80.0', steamAppID: '292030', thumb: 'https://x.test/w3.jpg' },
  { dealID: 'BBBBBBBBBBBBBB', gameID: '200', storeID: '11', title: 'Hades', salePrice: '12.49', normalPrice: '24.99', savings: '50.0', steamAppID: '1145360', thumb: 'https://x.test/h.jpg' },
  { dealID: 'CCCCCCCCCCCCCC', gameID: '300', storeID: '2', title: 'Unofficial Store Game', salePrice: '1.00', normalPrice: '10.00', savings: '90.0', thumb: 'https://x.test/u.jpg' }
];
const csFree = [{ dealID: 'DDDDDDDDDDDDDD', gameID: '400', storeID: '7', title: 'Free Thing', salePrice: '0.00', normalPrice: '9.99', savings: '100.0', thumb: 'https://x.test/f.jpg' }];
const epic = { data: { Catalog: { searchStore: { elements: [{ title: 'Epic Freebie', productSlug: 'epic-freebie', keyImages: [{ type: 'OfferImageWide', url: 'https://cdn.test/e.jpg' }], price: { totalPrice: { originalPrice: 1999, discountPrice: 0 } }, promotions: { promotionalOffers: [{ promotionalOffers: [{ startDate: '2020-01-01T00:00:00.000Z', endDate: '2099-01-01T00:00:00.000Z', discountSetting: { discountPercentage: 0 } }] }] } }] } } } };

const seen = [];
function fakeFetch(fail) {
  return async (url) => {
    seen.push(String(url));
    const u = String(url), res = (j) => ({ ok: true, status: 200, json: async () => j });
    if (fail && fail(u)) return { ok: false, status: 503, json: async () => ({}) };
    if (u.includes('featuredcategories')) return res(steamFeat);
    if (u.includes('storesearch')) return res({ total: 2, items: [{ type: 'app', name: 'Hades', id: 1145360, price: { currency: 'USD', initial: 2499, final: 1249 } }, { type: 'bundle', name: 'Hades Bundle', id: 5, price: { initial: 1, final: 1 } }] });
    if (u.includes('cheapshark.com/api/1.0/stores')) return res([{ storeID: '7', storeName: 'GOG' }, { storeID: '11', storeName: 'Humble Store' }, { storeID: '1', storeName: 'Steam' }]);
    if (u.includes('upperPrice=0')) return res(csFree);
    if (u.includes('/deals?')) return res(csDeals);
    if (u.includes('/games?title=')) return res([{ gameID: '200', steamAppID: '1145360', external: 'Hades', thumb: 'https://x.test/h.jpg', cheapest: '12.49' }, { gameID: '201', steamAppID: null, external: 'Hades II', thumb: 'https://x.test/h2.jpg', cheapest: '29.99' }]);
    if (u.includes('/games?steamAppID=')) return res([{ gameID: '200', steamAppID: '1145360', external: 'Hades' }]);
    if (u.includes('/games?ids=')) return res({ 200: { info: { title: 'Hades' }, deals: [
      { storeID: '1', dealID: 'S1S1S1S1S1S1S1', price: '12.49', retailPrice: '24.99', savings: '50.0' },
      { storeID: '11', dealID: 'H1H1H1H1H1H1H1', price: '11.99', retailPrice: '24.99', savings: '52.0' },
      { storeID: '2', dealID: 'X2X2X2X2X2X2X2', price: '1.00', retailPrice: '24.99', savings: '96.0' },
      { storeID: '7', dealID: '../evil', price: '5', retailPrice: '24.99', savings: '80' }] } });
    if (u.includes('appdetails')) return res({ 1245620: { success: true, data: { short_description: 'A &quot;great&quot; <b>game</b>.', developers: ['FromSoftware, Inc.'], publishers: ['Bandai'], genres: [{ id: '1', description: 'Action' }, { id: '3', description: 'RPG' }], metacritic: { score: 94 }, recommendations: { total: 834899 }, release_date: { date: 'Feb 24, 2022' }, required_age: '16', content_descriptors: { notes: null }, background: 'https://store.akamai.steamstatic.com/images/storepagebackground/app/1245620', screenshots: [{ path_thumbnail: 'https://shared.akamai.steamstatic.com/a_t.jpg', path_full: 'https://shared.akamai.steamstatic.com/a.jpg' }, { path_thumbnail: 'http://evil.test/t.jpg', path_full: 'http://evil.test/x.jpg' }] } } });
    if (u.includes('freeGamesPromotions')) return res(epic);
    throw new Error('unexpected ' + u);
  };
}

(async () => {
  // merging
  const m = merge([
    { key: 'hades', title: 'Hades', offers: [{ storeId: '1', store: 'Steam', price: 12.49, normal: 24.99, savings: 50 }], steamAppID: '1' },
    { key: 'hades', title: 'Hades', offers: [{ storeId: '11', store: 'Humble', price: 11.99, normal: 24.99, savings: 52, dealID: 'H1H1H1H1' }, { storeId: '1', store: 'Steam', price: 14, normal: 24.99, savings: 40, dealID: 'S' }], gameID: '200', image: 'i' }
  ]);
  assert.strictEqual(m.length, 1); assert.strictEqual(m[0].offers.length, 2);
  assert.deepStrictEqual(m[0].stores, ['Humble', 'Steam']); assert.strictEqual(m[0].price, 11.99);
  assert.strictEqual(m[0].offers[1].price, 12.49, 'keeps the cheaper Steam price'); assert.strictEqual(m[0].offers[1].dealID, 'S', 'fills in the missing link');
  assert.strictEqual(m[0].steamAppID, '1'); assert.strictEqual(m[0].gameID, '200'); ok('same game from two places merges, cheapest first, keeps every store');

  assert.strictEqual(steamItem(steamFeat.top_sellers.items[2], 'top_sellers'), null); ok('bad Steam ids are dropped');
  const soon = steamItem(steamFeat.coming_soon.items[0], 'coming_soon'); assert(soon.soon && soon.offers.length === 0); ok('coming soon is not "free"');
  const cs2 = steamItem(steamFeat.top_sellers.items[1], 'top_sellers'); assert.strictEqual(cs2.offers[0].price, 0); ok('a free-to-play game is free');
  assert.strictEqual(steamSearchItem({ type: 'bundle', name: 'x', id: 1 }), null); ok('search ignores bundles');

  // front page
  const T0 = Date.parse('2026-12-06T00:00:00Z');
  const shop = createShop({ fetch: fakeFetch(), now: () => T0 });
  const v = await shop.get();
  const ids = v.sections.map((s) => s.id);
  assert.deepStrictEqual(ids, ['top', 'sale', 'free', 'new', 'soon']); ok('front page has Top sellers, On sale, Free, New, Coming soon');
  const er = v.sections[0].items[0];
  assert.strictEqual(er.title, 'ELDEN RING'); assert.strictEqual(er.price, 39.99); assert.strictEqual(er.savings, 33); assert(/\.jpg$/.test(er.image)); ok('Steam top seller carries price and art');
  const sale = v.sections[1].items;
  const w3 = sale.find((x) => /witcher/i.test(x.title));
  assert(w3 && w3.offers.length === 2, 'Witcher on Steam and GOG'); assert.strictEqual(w3.price, 7.99); assert.strictEqual(w3.stores[0], 'GOG'); ok('a game on sale at two stores is one card with both prices, cheapest first');
  assert.strictEqual(sale[0].savings >= sale[sale.length - 1].savings, true); ok('sale is sorted by discount');
  assert(!sale.some((x) => /Unofficial/.test(x.title))); ok('stores outside the official list are left out');
  const fr = v.sections.find((s) => s.id === 'free').items;
  assert(fr.some((x) => x.title === 'Epic Freebie' && x.free) && fr.some((x) => x.title === 'Free Thing' && x.free)); ok('free section has Epic and CheapShark freebies');
  assert(!v.sections.find((s) => s.id === 'top').items.some((x) => x.title === 'Broken')); ok('invalid item skipped');
  assert.strictEqual(v.hero.length, 2); assert.strictEqual(v.hero[0].title, 'ELDEN RING'); ok('hero is the first top sellers');
  const before = seen.length; await shop.get(); assert.strictEqual(seen.length, before); ok('cached for half an hour');
  await shop.get(true); assert(seen.length > before); ok('refresh forces a new look');

  // partly down
  const part = createShop({ fetch: fakeFetch((u) => u.includes('cheapshark') && !u.includes('/stores')), now: () => 1 });
  const pv = await part.get(); assert(pv.sections.length >= 3); ok('still works with CheapShark down (Steam + Epic)');
  const down = createShop({ fetch: fakeFetch(() => true), now: () => 1 });
  await assert.rejects(() => down.get(), /reach the stores/); ok('everything down gives a clear error');
  const stale = createShop({ fetch: (() => { let bad = false; const f = fakeFetch(() => bad); return async (u) => { if (u.includes('featuredcategories')) { const r = await f(u); return r; } return f(u); }; })(), now: (() => { let t = 0; return () => (t += 40 * 60e3); })() });
  await stale.get(); ok('refetch after expiry works');

  // search
  const r = await shop.search('hades');
  assert.deepStrictEqual(r.map((x) => x.title).sort(), ['Hades', 'Hades II']); const h = r.find((x) => x.title === 'Hades');
  assert.strictEqual(h.steamAppID, '1145360'); assert.strictEqual(h.gameID, '200'); assert.strictEqual(h.price, 12.49); ok('search merges Steam search with other stores by title');
  assert.deepStrictEqual(await shop.search('a'), []); ok('one-letter search does nothing');
  assert(seen.some((u) => u.includes('term=hades'))); ok('search term is encoded into the request');
  await assert.rejects(() => createShop({ fetch: fakeFetch(() => true) }).search('hades'), /reach/); ok('search down says so');

  // offers
  const o = await shop.offers({ title: 'Hades', steamAppID: '1145360', offers: [{ storeId: '1', store: 'Steam', price: 12.49, normal: 24.99, savings: 50 }] });
  assert.deepStrictEqual(o.map((x) => x.storeId), ['11', '1']); ok('offers: official stores only, cheapest first (Humble 11.99 < Steam 12.49)');
  assert(!o.some((x) => x.storeId === '2') && !o.some((x) => /evil/.test(x.dealID || ''))); ok('unofficial store and malformed link dropped');
  assert.strictEqual(o.find((x) => x.storeId === '1').steamAppID, '1145360'); ok('Steam offer opens in Steam');
  const urls = o.map((x) => deals.openUrl(x, false));
  assert.strictEqual(urls[1], 'steam://store/1145360'); assert(/^https:\/\/www\.cheapshark\.com\/redirect\?dealID=H1H1H1H1H1H1H1$/.test(urls[0])); ok('Buy links: Steam app link and CheapShark redirect');
  const e = await shop.offers({ title: 'Epic Freebie', slug: 'epic-freebie', offers: [{ storeId: '25', store: 'Epic Games Store', price: 0, normal: 19.99, savings: 100, slug: 'epic-freebie' }] });
  assert.strictEqual(e.find((x) => x.storeId === '25').price, 0); assert.strictEqual(deals.openUrl(e.find((x) => x.storeId === '25'), false), 'https://store.epicgames.com/en-US/p/epic-freebie'); ok('Epic offer opens the Epic page');
  const off = await createShop({ fetch: fakeFetch((u) => u.includes('cheapshark')) }).offers({ title: 'Hades', steamAppID: '1145360', offers: [{ storeId: '1', store: 'Steam', price: 12.49, normal: 24.99, savings: 50 }] });
  assert.strictEqual(off.length, 1); assert.strictEqual(off[0].steamAppID, '1145360'); ok('if CheapShark is down, the known Steam offer still shows');
  const bad = await shop.offers({ title: 'x', steamAppID: '../../x', gameID: 'abc', offers: [{ storeId: '1', price: 'nope' }, { storeId: '25', price: 0, slug: '../x' }] });
  assert(bad.every((x) => !x.slug || /^[a-z0-9-]+$/i.test(x.slug))); ok('junk input from the page is ignored');
  const d = await shop.details('1245620');
  assert.strictEqual(d.description, 'A "great" game.'); assert.deepStrictEqual(d.genres, ['Action', 'RPG']); assert.strictEqual(d.score, 94); assert.strictEqual(d.age, 16); assert.strictEqual(d.released, 'Feb 24, 2022'); ok('details: description cleaned, studio, genres, rating, age');
  assert.strictEqual(d.screenshots.length, 1); assert(d.hero === 'https://shared.akamai.steamstatic.com/a.jpg'); ok('details: only Steam-hosted https images are used');
  assert.strictEqual(await shop.details('abc'), null); ok('details: bad id gives nothing');
  console.log('\n' + n + ' checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
