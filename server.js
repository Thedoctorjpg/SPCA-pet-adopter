const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 3850;
const ROOT = __dirname;
const MIME = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.json': 'application/json',
};

const ARCGIS_LAYER =
  'https://services2.arcgis.com/PzH1H8A8KohqZivu/arcgis/rest/services/Off_Leash_Parks_(2)/FeatureServer/0/query';

const OUT_FIELDS = [
  'FID',
  'SAPPARK_DA',
  'SAPPARK__1',
  'SAPPARK__3',
  'Off_Leash',
  'SAPPARK__6',
  'Shape__Area',
].join(',');

const cache = new Map();
const CACHE_TTL = 60 * 60 * 1000;

function cacheKey(params) {
  return JSON.stringify(params);
}

function getCached(key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.ts > CACHE_TTL) {
    cache.delete(key);
    return null;
  }
  return entry.data;
}

function setCache(key, data) {
  cache.set(key, { ts: Date.now(), data });
}

function parkName(attrs) {
  const candidates = [attrs.SAPPARK_DA, attrs.SAPPARK__1, attrs.Off_Leash, attrs.SAPPARK__6];
  for (const raw of candidates) {
    const val = (raw || '').trim();
    if (val.length > 2) return val;
  }
  return 'Off-leash area';
}

function normalizeFeature(feature) {
  const a = feature.attributes || {};
  const c = feature.centroid;
  if (!c) return null;

  return {
    id: String(a.FID),
    name: parkName(a),
    suburb: (a.SAPPARK__3 || '').trim(),
    areaSqM: Math.round(a.Shape__Area || 0),
    lat: c.y,
    lng: c.x,
  };
}

async function fetchDogParks({ lat, lng, radius, query }) {
  const params = new URLSearchParams({
    f: 'json',
    outFields: OUT_FIELDS,
    returnGeometry: 'false',
    returnCentroid: 'true',
    outSR: '4326',
    resultRecordCount: '100',
  });

  if (query) {
    const safe = query.replace(/'/g, "''");
    params.set(
      'where',
      `UPPER(SAPPARK_DA) LIKE '%${safe.toUpperCase()}%' OR UPPER(SAPPARK__3) LIKE '%${safe.toUpperCase()}%' OR UPPER(Off_Leash) LIKE '%${safe.toUpperCase()}%'`
    );
  } else if (lat != null && lng != null) {
    params.set('geometry', JSON.stringify({ x: lng, y: lat }));
    params.set('geometryType', 'esriGeometryPoint');
    params.set('inSR', '4326');
    params.set('spatialRel', 'esriSpatialRelIntersects');
    params.set('distance', String(radius));
    params.set('units', 'esriSRUnit_Meter');
  } else {
    throw new Error('lat/lng or query required');
  }

  const url = `${ARCGIS_LAYER}?${params}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`ArcGIS error: ${res.status}`);

  const data = await res.json();
  if (data.error) throw new Error(data.error.message || 'ArcGIS query failed');

  const parks = (data.features || [])
    .map(normalizeFeature)
    .filter(Boolean);

  if (lat != null && lng != null) {
    parks.sort((a, b) => {
      const da = haversineKm(lat, lng, a.lat, a.lng);
      const db = haversineKm(lat, lng, b.lat, b.lng);
      a.distanceKm = da;
      b.distanceKm = db;
      return da - db;
    });
  }

  return {
    parks,
    count: parks.length,
    source: 'Auckland Council open GIS (park extents + dog policy)',
    sourceUrl: 'https://data-aucklandcouncil.opendata.arcgis.com/',
    attribution: 'Compiled from Auckland Council Policy on Dogs and Park Extent data (CC BY 4.0)',
  };
}

function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const OVERPASS_URL = 'https://overpass.kumi.systems/api/interpreter';
const OVERPASS_UA = 'SPCA-Pet-Search/1.0 (local demo; contact: demo@local)';

const NZ_CHAINS = [
  { match: /animates/i, label: 'Animates', emoji: '🐾' },
  { match: /petstock/i, label: 'Petstock', emoji: '🦴' },
  { match: /pet barn|petbarn/i, label: 'Pet Barn', emoji: '🏠' },
  { match: /best friends/i, label: 'Best Friends', emoji: '⭐' },
  { match: /all breeds/i, label: 'All Breeds', emoji: '🐕' },
  { match: /raw essentials/i, label: 'Raw Essentials', emoji: '🥩' },
];

function detectChain(name, brand) {
  const text = `${name || ''} ${brand || ''}`;
  for (const c of NZ_CHAINS) {
    if (c.match.test(text)) return c;
  }
  return null;
}

function storeTypeLabel(shopTag) {
  if (shopTag === 'pet_food') return 'Pet food';
  if (shopTag === 'pet') return 'Pet store';
  return 'Pet retailer';
}

function buildAddress(tags) {
  const parts = [
    tags['addr:housenumber'],
    tags['addr:street'],
    tags['addr:suburb'] || tags['addr:city'],
  ].filter(Boolean);
  return parts.join(' ') || tags['addr:full'] || '';
}

function normalizeOsmStore(el, originLat, originLng) {
  const tags = el.tags || {};
  const name = (tags.name || tags.brand || '').trim();
  if (!name || /rug|carpet/i.test(name)) return null;

  const lat = el.lat ?? el.center?.lat;
  const lng = el.lon ?? el.center?.lon;
  if (lat == null || lng == null) return null;

  const chain = detectChain(name, tags.brand);
  const shopType = tags.shop || 'pet';
  const store = {
    id: `${el.type}/${el.id}`,
    name,
    brand: tags.brand || chain?.label || null,
    type: shopType,
    typeLabel: storeTypeLabel(shopType),
    chain: chain?.label || null,
    chainEmoji: chain?.emoji || '🛒',
    address: buildAddress(tags),
    phone: tags.phone || tags['contact:phone'] || null,
    website: tags.website || tags['contact:website'] || null,
    hours: tags.opening_hours || null,
    lat,
    lng,
    source: 'osm',
  };

  if (originLat != null && originLng != null) {
    store.distanceKm = haversineKm(originLat, originLng, lat, lng);
  }

  return store;
}

const FALLBACK_STORES = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'data', 'fallback-stores.json'), 'utf8')
);

function enrichFallbackStore(raw, originLat, originLng) {
  const chain = detectChain(raw.name, raw.brand);
  const store = {
    ...raw,
    typeLabel: storeTypeLabel(raw.type),
    chain: raw.chain || chain?.label || null,
    chainEmoji: raw.chainEmoji || chain?.emoji || '🛒',
    source: 'directory',
  };
  if (originLat != null && originLng != null) {
    store.distanceKm = haversineKm(originLat, originLng, store.lat, store.lng);
  }
  return store;
}

function getFallbackStores(lat, lng, radius) {
  return FALLBACK_STORES.map((s) => enrichFallbackStore(s, lat, lng))
    .filter((s) => s.distanceKm <= radius / 1000)
    .sort((a, b) => a.distanceKm - b.distanceKm);
}

async function tryOverpass(lat, lng, radius) {
  const r = Math.min(Math.max(radius, 500), 25000);
  const query = `[out:json][timeout:15];
node["shop"~"pet|pet_food"](around:${r},${lat},${lng});
out tags;`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const res = await fetch(OVERPASS_URL, {
      method: 'POST',
      headers: { 'User-Agent': OVERPASS_UA },
      body: `data=${encodeURIComponent(query)}`,
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) return null;

    const data = await res.json();
    const seen = new Set();
    const stores = [];

    for (const el of data.elements || []) {
      const store = normalizeOsmStore(el, lat, lng);
      if (!store || seen.has(store.id)) continue;
      seen.add(store.id);
      stores.push(store);
    }

    return stores.length ? stores : null;
  } catch {
    return null;
  }
}

function mergeStores(osmStores, fallbackStores) {
  const merged = [...osmStores];
  const names = new Set(osmStores.map((s) => s.name.toLowerCase()));

  for (const fb of fallbackStores) {
    if (!names.has(fb.name.toLowerCase())) merged.push(fb);
  }

  return merged.sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0));
}

async function fetchPetStores({ lat, lng, radius }) {
  const r = Math.min(Math.max(radius, 500), 25000);
  const fallback = getFallbackStores(lat, lng, r);

  const osmStores = await Promise.race([
    tryOverpass(lat, lng, r),
    new Promise((resolve) => setTimeout(() => resolve(null), 6000)),
  ]);

  if (!osmStores) {
    return {
      stores: fallback,
      count: fallback.length,
      source: 'Curated NZ pet retailer directory',
      sourceUrl: 'https://www.openstreetmap.org/',
      attribution: 'Major chain locations; OSM live layer when available',
    };
  }

  const stores = mergeStores(osmStores, fallback);

  return {
    stores,
    count: stores.length,
    source: 'OpenStreetMap + curated directory',
    sourceUrl: 'https://www.openstreetmap.org/',
    attribution: '© OpenStreetMap contributors (ODbL); supplemented with chain directory',
  };
}

async function handlePetStores(url, res) {
  const lat = parseFloat(url.searchParams.get('lat'));
  const lng = parseFloat(url.searchParams.get('lng'));
  const radius = parseInt(url.searchParams.get('radius') || '5000', 10);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'lat and lng required' }));
    return;
  }

  const key = cacheKey({ type: 'stores', lat, lng, radius });
  let payload = getCached(key);
  if (!payload) {
    payload = await fetchPetStores({ lat, lng, radius });
    setCache(key, payload);
  }

  res.writeHead(200, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'public, max-age=1800',
  });
  res.end(JSON.stringify(payload));
}

async function handleDogParks(url, res) {
  const lat = parseFloat(url.searchParams.get('lat'));
  const lng = parseFloat(url.searchParams.get('lng'));
  const radius = parseInt(url.searchParams.get('radius') || '5000', 10);
  const query = (url.searchParams.get('q') || '').trim();

  const key = cacheKey({
    lat: Number.isFinite(lat) ? lat : null,
    lng: Number.isFinite(lng) ? lng : null,
    radius,
    query,
  });

  let payload = getCached(key);
  if (!payload) {
    payload = await fetchDogParks({
      lat: Number.isFinite(lat) ? lat : null,
      lng: Number.isFinite(lng) ? lng : null,
      radius: Math.min(Math.max(radius, 500), 20000),
      query: query || null,
    });
    setCache(key, payload);
  }

  res.writeHead(200, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'public, max-age=3600',
  });
  res.end(JSON.stringify(payload));
}

const SHELTER_DATA = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'data', 'shelters.json'), 'utf8')
);
const BLIND_SCHOOL_DATA = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'data', 'blind-schools.json'), 'utf8')
);

function enrichPlace(raw, originLat, originLng) {
  const place = { ...raw, source: raw.source || 'directory' };
  if (Number.isFinite(originLat) && Number.isFinite(originLng)) {
    place.distanceKm = haversineKm(originLat, originLng, place.lat, place.lng);
  }
  return place;
}

function filterPlaces(data, lat, lng, radius) {
  const r = Math.min(Math.max(radius, 1000), 500000);
  return data
    .map((p) => enrichPlace(p, lat, lng))
    .filter((p) => p.distanceKm * 1000 <= r)
    .sort((a, b) => a.distanceKm - b.distanceKm);
}

function normalizeOsmShelter(el, originLat, originLng) {
  const tags = el.tags || {};
  const name = (tags.name || tags.operator || '').trim();
  if (!name) return null;

  const lat = el.lat ?? el.center?.lat;
  const lng = el.lon ?? el.center?.lon;
  if (lat == null || lng == null) return null;

  const address = [tags['addr:housenumber'], tags['addr:street'], tags['addr:city']]
    .filter(Boolean)
    .join(' ');

  return enrichPlace(
    {
      id: `osm/${el.id}`,
      name,
      org: tags.operator || 'Animal shelter',
      region: (tags['addr:city'] || 'nz').toLowerCase().replace(/\s/g, '_'),
      suburb: tags['addr:suburb'] || tags['addr:city'] || '',
      address: address || '',
      phone: tags.phone || tags['contact:phone'] || null,
      website: tags.website || null,
      hours: tags.opening_hours || null,
      services: ['Dogs', 'Shelter'],
      lat,
      lng,
      note: 'Listed on OpenStreetMap',
      source: 'osm',
    },
    originLat,
    originLng
  );
}

async function tryOsmShelters(lat, lng, radius) {
  const query = `[out:json][timeout:12];
node["amenity"="animal_shelter"](around:${Math.min(radius, 50000)},${lat},${lng});
out tags;`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const res = await fetch(OVERPASS_URL, {
      method: 'POST',
      headers: { 'User-Agent': OVERPASS_UA },
      body: `data=${encodeURIComponent(query)}`,
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;

    const data = await res.json();
    const stores = (data.elements || [])
      .map((el) => normalizeOsmShelter(el, lat, lng))
      .filter(Boolean);
    return stores.length ? stores : null;
  } catch {
    return null;
  }
}

function mergePlaces(directory, osmPlaces) {
  if (!osmPlaces?.length) return directory;
  const names = new Set(directory.map((p) => p.name.toLowerCase()));
  const merged = [...directory];
  for (const o of osmPlaces) {
    if (!names.has(o.name.toLowerCase())) merged.push(o);
  }
  return merged.sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0));
}

async function fetchDogShelters(lat, lng, radius) {
  const directory = filterPlaces(SHELTER_DATA, lat, lng, radius);
  const osm = await Promise.race([
    tryOsmShelters(lat, lng, radius),
    new Promise((resolve) => setTimeout(() => resolve(null), 6000)),
  ]);
  const places = mergePlaces(directory, osm);

  return {
    places,
    count: places.length,
    source: osm ? 'Directory + OpenStreetMap' : 'NZ dog shelter directory',
    attribution: osm
      ? 'SPCA & rescue listings; © OpenStreetMap contributors'
      : 'SPCA centres and rescue organisations across NZ',
  };
}

function fetchBlindSchools(lat, lng, radius) {
  const places = filterPlaces(BLIND_SCHOOL_DATA, lat, lng, radius);
  return {
    places,
    count: places.length,
    source: 'NZ blind & low vision education directory',
    attribution: 'BLENNZ, Guide Dogs NZ, Blind Low Vision NZ, Ko Taku Reo',
  };
}

async function handlePlacesApi(url, res, fetcher) {
  const lat = parseFloat(url.searchParams.get('lat'));
  const lng = parseFloat(url.searchParams.get('lng'));
  const radius = parseInt(url.searchParams.get('radius') || '100000', 10);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'lat and lng required' }));
    return;
  }

  const key = cacheKey({ path: url.pathname, lat, lng, radius });
  let payload = getCached(key);
  if (!payload) {
    payload = await fetcher(lat, lng, radius);
    setCache(key, payload);
  }

  res.writeHead(200, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'public, max-age=1800',
  });
  res.end(JSON.stringify(payload));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);

  if (url.pathname === '/api/dog-parks' && req.method === 'GET') {
    try {
      await handleDogParks(url, res);
    } catch (err) {
      console.error('Dog parks API error:', err.message);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message || 'Failed to load dog parks' }));
    }
    return;
  }

  if (url.pathname === '/api/pet-stores' && req.method === 'GET') {
    try {
      await handlePetStores(url, res);
    } catch (err) {
      console.error('Pet stores API error:', err.message);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message || 'Failed to load pet stores' }));
    }
    return;
  }

  if (url.pathname === '/api/dog-shelters' && req.method === 'GET') {
    try {
      await handlePlacesApi(url, res, fetchDogShelters);
    } catch (err) {
      console.error('Dog shelters API error:', err.message);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message || 'Failed to load shelters' }));
    }
    return;
  }

  if (url.pathname === '/api/blind-schools' && req.method === 'GET') {
    try {
      await handlePlacesApi(url, res, fetchBlindSchools);
    } catch (err) {
      console.error('Blind schools API error:', err.message);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message || 'Failed to load blind schools' }));
    }
    return;
  }

  let filePath = path.join(ROOT, url.pathname === '/' ? 'index.html' : url.pathname);

  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'text/plain' });
    res.end(data);
  });
});

server.listen(PORT, () => {
  console.log(`SPCA Pet Search running at http://localhost:${PORT}`);
  console.log('Dog parks API: /api/dog-parks (Auckland Council open GIS)');
  console.log('Pet stores API: /api/pet-stores (OpenStreetMap)');
  console.log('Dog shelters API: /api/dog-shelters');
  console.log('Blind schools API: /api/blind-schools');
});