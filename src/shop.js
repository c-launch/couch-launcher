'use strict';
// The Store: one place to look through what's for sale at Steam, Epic, GOG, Humble and the other
// official stores, merged by game. Nothing is sold here: "Buy" opens the real store's own page
// (Steam in Steam, Epic in the Epic launcher or its site, the rest through CheapShark's link to
// the store) and you pay there.
//  - Steam: its public store lists (top sellers, new releases, sales, coming soon) and its search,
//    which covers Steam's whole catalog.
//  - Epic: its weekly free games. Epic has no public list of its whole catalog.
//  - CheapShark (cheapshark.com): prices for the same game at the other official stores.
// Prices are in US dollars.

const deals = require('./deals');
const { normTitle, csDeal, STORE_IDS, STORE_NAMES } = deals;

const STEAM = 'https://store.steampowered.com/api';
const CS = 'https://www.cheapshark.com/api/1.0';
const SLUG = /^[a-z0-9][a-z0-9-]{0,120}$/i;
const APP_ID = /^\d{1,10}$/, GAME_ID = /^\d{1,10}$/;
const EVERY = 30 * 60 * 1000;

const httpsUrl = (u) => (/^https:\/\/[^\s"<>]+$/i.test(String(u || '').trim()) ? String(u).trim() : null);
const cents = (v) => { const n = Number(v); return v != null && Number.isFinite(n) && n >= 0 ? Math.round(n) / 100 : null; };
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
const steamImg = (id) => 'https://cdn.cloudflare.steamstatic.com/steam/apps/' + id + '/header.jpg';
const steamTile = (id) => 'https://cdn.cloudflare.steamstatic.com/steam/apps/' + id + '/library_600x900.jpg';
const pct = (price, normal) => (normal > price && normal > 0 ? Math.round((1 - price / normal) * 100) : 0);

// ---------- one game from each source ----------
// Steam's lists: prices are in cents. "Coming soon" shows final_price 0, which is not "free".
function steamItem(x, section) {
  if (!x || !x.name || !APP_ID.test(String(x.id))) return null;
  const id = String(x.id), soon = section === 'coming_soon';
  const price = soon ? null : cents(x.final_price);
  const was = soon ? null : cents(x.original_price);
  const normal = price == null ? null : Math.max(was == null ? price : was, price);
  return {
    key: normTitle(x.name), title: String(x.name).slice(0, 120), steamAppID: id, soon,
    image: httpsUrl(x.header_image) || steamImg(id), tile: steamTile(id),
    offers: price == null ? [] : [{ storeId: '1', store: 'Steam', price, normal, savings: pct(price, normal), steamAppID: id }]
  };
}
// Steam's search answer (prices in cents, under price.initial / price.final).
function steamSearchItem(x) {
  if (!x || !x.name || !APP_ID.test(String(x.id)) || (x.type && x.type !== 'app')) return null;
  const id = String(x.id), p = x.price || {};
  const price = cents(p.final), normal = cents(p.initial);
  return {
    key: normTitle(x.name), title: String(x.name).slice(0, 120), steamAppID: id, soon: false, image: steamImg(id), tile: steamTile(id),
    offers: price == null ? [] : [{ storeId: '1', store: 'Steam', price, normal: Math.max(normal == null ? price : normal, price), savings: pct(price, normal), steamAppID: id }]
  };
}
function csItem(d, stores) {
  const x = csDeal(d, stores);
  if (!x) return null;
  return {
    key: normTitle(x.title), title: x.title, gameID: x.gameID, steamAppID: x.steamAppID, soon: false, image: x.image, tile: x.steamAppID ? steamTile(x.steamAppID) : null,
    offers: [{ storeId: x.storeId, store: x.store, price: x.price, normal: x.normal, savings: x.savings, dealID: x.dealID, steamAppID: x.storeId === '1' ? x.steamAppID : undefined }]
  };
}
function epicItem(e) {
  return {
    key: normTitle(e.title), title: e.title, slug: e.slug, soon: !!e.upcoming, image: e.image, tile: null, until: e.until, upcoming: !!e.upcoming,
    offers: e.upcoming ? [] : [{ storeId: '25', store: 'Epic Games Store', price: 0, normal: num(String(e.was || '').replace(/[^0-9.]/g, '')) || 0, savings: 100, slug: e.slug }]
  };
}

// ---------- merging: the same game from several places becomes one with every price ----------
function merge(list) {
  const by = new Map();
  for (const it of list) {
    if (!it || !it.key) continue;
    const cur = by.get(it.key);
    if (!cur) { by.set(it.key, Object.assign({}, it, { offers: it.offers.slice() })); continue; }
    for (const k of ['image', 'tile', 'steamAppID', 'gameID', 'slug', 'until']) if (!cur[k] && it[k]) cur[k] = it[k];
    cur.soon = cur.soon && it.soon;
    cur.upcoming = cur.upcoming && it.upcoming;
    for (const o of it.offers) {
      const i = cur.offers.findIndex((x) => x.storeId === o.storeId);
      if (i < 0) cur.offers.push(o);
      else if (o.price < cur.offers[i].price) cur.offers[i] = Object.assign({}, cur.offers[i], o);
      else cur.offers[i] = Object.assign({}, o, cur.offers[i]); // keep the cheaper, fill in what it lacks (a link)
    }
  }
  return [...by.values()].map(finish);
}
function finish(it) {
  it.offers.sort((a, b) => a.price - b.price);
  const best = it.offers[0];
  it.price = best ? best.price : null;
  it.normal = best ? best.normal : null;
  it.savings = best ? best.savings : 0;
  it.free = !!best && best.price === 0;
  it.stores = it.offers.map((o) => o.store);
  return it;
}

function createShop(opts) {
  opts = opts || {};
  const doFetch = opts.fetch || ((...a) => fetch(...a));
  const now = opts.now || Date.now;
  let cache = null, busy = null, names = null;

  async function json(url) {
    const res = await doFetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 CouchLauncher', Accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }
  async function storeNames() {
    if (names) return names;
    try {
      const m = {};
      for (const s of await json(CS + '/stores')) if (s && /^\d+$/.test(String(s.storeID)) && s.storeName) m[String(s.storeID)] = String(s.storeName).slice(0, 40);
      if (Object.keys(m).length) names = m;
    } catch (_) { /* the built-in names do */ }
    return names || STORE_NAMES;
  }

  // The front page: { at, hero, sections: [{ id, title, items }] }
  async function build() {
    const stores = await storeNames();
    const t = now();
    const [feat, sale, give, epic] = await Promise.allSettled([
      json(STEAM + '/featuredcategories?cc=us&l=english'),
      json(CS + '/deals?sortBy=Deal%20Rating&onSale=1&pageSize=60&storeID=' + STORE_IDS.join(',')),
      json(CS + '/deals?upperPrice=0&pageSize=60&storeID=' + STORE_IDS.join(',')),
      json('https://store-site-backend-static-ipv4.ak.epicgames.com/freeGamesPromotions?locale=en-US&country=US&allowCountries=US')
    ]);
    if (feat.status === 'rejected' && sale.status === 'rejected' && epic.status === 'rejected') throw new Error('Couldn’t reach the stores');
    const lists = {};
    const f = feat.status === 'fulfilled' && feat.value && typeof feat.value === 'object' ? feat.value : {};
    for (const k of ['top_sellers', 'specials', 'new_releases', 'coming_soon']) lists[k] = (f[k] && Array.isArray(f[k].items) ? f[k].items : []).map((x) => steamItem(x, k)).filter(Boolean);
    const csSale = sale.status === 'fulfilled' && Array.isArray(sale.value) ? sale.value.map((d) => csItem(d, stores)).filter((x) => x && x.offers[0].price > 0 && x.offers[0].savings >= 20 && STORE_IDS.includes(x.offers[0].storeId)) : [];
    const csFree = give.status === 'fulfilled' && Array.isArray(give.value) ? give.value.map((d) => csItem(d, stores)).filter((x) => x && x.offers[0].price === 0 && x.offers[0].normal > 0 && STORE_IDS.includes(x.offers[0].storeId)) : [];
    const epicFree = epic.status === 'fulfilled' ? deals.parseEpic(epic.value, t).map(epicItem) : [];
    // Every list feeds one pool, so a game on a list also carries its prices from the others.
    const pool = new Map(merge([].concat(lists.top_sellers, lists.specials, lists.new_releases, lists.coming_soon, csSale, csFree, epicFree)).map((x) => [x.key, x]));
    const pick = (arr, max) => { const seen = new Set(), out = []; for (const x of arr) { if (!x || seen.has(x.key) || !pool.has(x.key)) continue; seen.add(x.key); out.push(pool.get(x.key)); if (out.length >= max) break; } return out; };
    const bySave = (a, b) => b.savings - a.savings || a.price - b.price;
    const sections = [
      { id: 'top', title: 'Top sellers', items: pick(lists.top_sellers, 24) },
      { id: 'sale', title: 'On sale', items: pick([].concat(lists.specials, csSale), 40).sort(bySave).slice(0, 24) },
      { id: 'free', title: 'Free to claim', items: pick([].concat(epicFree, csFree), 16) },
      { id: 'new', title: 'New releases', items: pick(lists.new_releases, 24) },
      { id: 'soon', title: 'Coming soon', items: pick(lists.coming_soon, 24) }
    ].filter((s) => s.items.length);
    if (!sections.length) throw new Error('The stores sent nothing');
    return { at: t, hero: (sections.find((s) => s.id === 'top') || sections[0]).items.slice(0, 3), sections };
  }
  async function get(force) {
    if (!force && cache && now() - cache.at < EVERY) return cache;
    if (busy) return busy;
    busy = build().then((v) => { cache = v; return v; }).catch((e) => { if (cache) return cache; throw e; }).finally(() => { busy = null; });
    return busy;
  }

  // Search all of Steam plus the other stores' lists, merged by game.
  async function search(q) {
    q = String(q || '').trim().slice(0, 80);
    if (q.length < 2) return [];
    const enc = encodeURIComponent(q);
    const [st, cs] = await Promise.allSettled([json(STEAM + '/storesearch/?term=' + enc + '&l=english&cc=us'), json(CS + '/games?title=' + enc + '&limit=20')]);
    if (st.status === 'rejected' && cs.status === 'rejected') throw new Error('Couldn’t reach the stores');
    const a = st.status === 'fulfilled' && st.value && Array.isArray(st.value.items) ? st.value.items.map(steamSearchItem).filter(Boolean) : [];
    const b = cs.status === 'fulfilled' && Array.isArray(cs.value) ? cs.value.map((g) => {
      if (!g || !g.external || !GAME_ID.test(String(g.gameID))) return null;
      const app = APP_ID.test(String(g.steamAppID || '')) && g.steamAppID !== '0' ? String(g.steamAppID) : null;
      return { key: normTitle(g.external), title: String(g.external).slice(0, 120), gameID: String(g.gameID), steamAppID: app, soon: false, image: app ? steamImg(app) : httpsUrl(g.thumb), tile: app ? steamTile(app) : null, offers: [], from: num(g.cheapest) };
    }).filter(Boolean) : [];
    return merge(a.concat(b)).slice(0, 30);
  }

  // Every store that sells one game, cheapest first: [{ storeId, store, price, normal, savings, dealID?, slug?, steamAppID? }]
  async function offers(it) {
    it = it || {};
    const app = APP_ID.test(String(it.steamAppID || '')) ? String(it.steamAppID) : null;
    let gid = GAME_ID.test(String(it.gameID || '')) ? String(it.gameID) : null;
    const title = String(it.title || '').slice(0, 120);
    const stores = await storeNames();
    if (!gid && app) { try { const l = await json(CS + '/games?steamAppID=' + app); if (Array.isArray(l) && l[0] && GAME_ID.test(String(l[0].gameID))) gid = String(l[0].gameID); } catch (_) { /* try the title */ } }
    if (!gid && title) { try { const l = await json(CS + '/games?title=' + encodeURIComponent(title) + '&limit=8'); const m = Array.isArray(l) && l.find((x) => x && normTitle(x.external) === normTitle(title) && GAME_ID.test(String(x.gameID))); if (m) gid = String(m.gameID); } catch (_) { /* no prices elsewhere */ } }
    const out = [];
    if (gid) {
      try {
        const j = await json(CS + '/games?ids=' + gid);
        const g = j && j[gid];
        for (const d of (g && Array.isArray(g.deals) ? g.deals : [])) {
          const price = num(d && d.price), normal = num(d && d.retailPrice), sid = String(d && d.storeID);
          if (price == null || !STORE_IDS.includes(sid) || !/^[A-Za-z0-9%+/=_-]{8,200}$/.test(String(d.dealID || ''))) continue;
          out.push({ storeId: sid, store: stores[sid] || STORE_NAMES[sid] || 'A store', price, normal: normal == null ? price : Math.max(normal, price), savings: Math.round(num(d.savings) || 0), dealID: String(d.dealID), steamAppID: sid === '1' ? app || undefined : undefined });
        }
      } catch (_) { /* what we already know still shows */ }
    }
    // What the page already knew (Steam's own price and link, Epic's free offer) joins or fills in.
    const known = (Array.isArray(it.offers) ? it.offers : []).filter((o) => o && /^\d+$/.test(String(o.storeId)) && num(o.price) != null);
    const merged = merge(out.concat(known.map((o) => ({ storeId: String(o.storeId), store: String(o.store || STORE_NAMES[o.storeId] || 'A store').slice(0, 40), price: num(o.price), normal: num(o.normal) == null ? num(o.price) : num(o.normal), savings: Math.round(num(o.savings) || 0), dealID: o.dealID && /^[A-Za-z0-9%+/=_-]{8,200}$/.test(String(o.dealID)) ? String(o.dealID) : undefined, slug: o.storeId === '25' && SLUG.test(String(o.slug || '')) ? String(o.slug) : undefined, steamAppID: String(o.storeId) === '1' && app ? app : undefined }))).map((o) => ({ key: 'x', offers: [o] })))[0];
    const list = merged ? merged.offers : [];
    const steam = list.find((o) => o.storeId === '1');
    if (steam && app && !steam.steamAppID) steam.steamAppID = app;
    return list;
  }

  // More about one Steam game for its page: description, studio, genres, rating, screenshots.
  const dcache = new Map();
  const steamHost = (u) => { try { const h = new URL(u).hostname; return /^https:/i.test(u) && (h.endsWith('.steamstatic.com') || h === 'steamstatic.com' || h.endsWith('.steamcdn-a.akamaihd.net')) ? u : null; } catch (_) { return null; } };
  const plain = (t) => String(t || '').replace(/<[^>]*>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim().slice(0, 700);
  const list = (a, f) => (Array.isArray(a) ? a : []).map(f).filter(Boolean).map((x) => String(x).slice(0, 60)).slice(0, 6);
  async function details(appid) {
    appid = String(appid || '');
    if (!APP_ID.test(appid)) return null;
    const c = dcache.get(appid);
    if (c && now() - c.at < EVERY) return c.value;
    const j = await json(STEAM + '/appdetails?appids=' + appid + '&l=english&cc=us');
    const e = j && j[appid];
    if (!e || !e.success || !e.data) return null;
    const d = e.data;
    const shots = (Array.isArray(d.screenshots) ? d.screenshots : []).map((x) => x && steamHost(x.path_full) ? { full: steamHost(x.path_full), thumb: steamHost(x.path_thumbnail) || steamHost(x.path_full) } : null).filter(Boolean).slice(0, 12);
    const age = Number(d.required_age);
    const value = {
      description: plain(d.short_description), developers: list(d.developers, (x) => x), publishers: list(d.publishers, (x) => x), genres: list(d.genres, (x) => x && x.description),
      score: d.metacritic && num(d.metacritic.score) ? Math.round(num(d.metacritic.score)) : null, reviews: d.recommendations && num(d.recommendations.total) ? Math.round(num(d.recommendations.total)) : null,
      released: d.release_date && d.release_date.date ? String(d.release_date.date).slice(0, 30) : '', age: Number.isFinite(age) && age > 0 ? age : null,
      notes: d.content_descriptors && d.content_descriptors.notes ? plain(d.content_descriptors.notes).slice(0, 300) : '',
      hero: shots[0] ? shots[0].full : steamHost(d.background_raw) || steamHost(d.background) || null, screenshots: shots
    };
    dcache.set(appid, { at: now(), value });
    return value;
  }

  return { get, search, offers, details };
}

module.exports = { createShop, steamItem, steamSearchItem, csItem, epicItem, merge, normTitle };
