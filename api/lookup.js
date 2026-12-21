// Vercel serverless function: looks up a Georgia address on RentCast and returns
// its active sale listing (if any), RentCast's value estimate and a few
// comparable listings, for the Homes tab.
//
// Needs two Vercel environment variables:
//   RENTCAST_API_KEY  your RentCast API key (never sent to the browser)
//   LOOKUP_CODE       a passcode you choose; the page asks for it once, so
//                     strangers can't spend your RentCast requests
//
// Each lookup makes at most 2 RentCast requests (sale listing + value estimate).
// `used` in the reply counts only the ones that succeeded, since failed requests aren't billed.
const crypto = require('crypto');

const API = 'https://api.rentcast.io/v1';
const same = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

async function rc(path, params, key) {
  const r = await fetch(`${API}${path}?${new URLSearchParams(params)}`, {
    headers: { 'X-Api-Key': key, Accept: 'application/json' },
  });
  if (r.status === 404) return null; // no record for this address
  if (!r.ok) {
    let msg = '';
    try { msg = (await r.json()).message || ''; } catch (e) { /* not JSON */ }
    const err = new Error(msg || `RentCast returned ${r.status}`);
    err.status = r.status;
    throw err;
  }
  return r.json();
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const key = process.env.RENTCAST_API_KEY, code = process.env.LOOKUP_CODE;
  if (!key || !code) return res.status(503).json({ error: 'not-configured' });
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  let body = req.body || {};
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  if (!same(body.code || '', code)) return res.status(401).json({ error: 'passcode' });
  // RentCast wants "Street, City, ST Zip"; the map's geocoder writes "Street, City, Georgia, Zip"
  const address = String(body.address || '').replace(/\s+/g, ' ').trim()
    .replace(/,\s*(?:USA|United States)$/i, '').replace(/,\s*Georgia,?\s+(\d{5})\b/i, ', GA $1').replace(/,\s*GA,\s+(\d{5})\b/i, ', GA $1');
  if (address.length < 8 || address.length > 200 || !/,\s*(GA|Georgia)\b/i.test(address)) {
    return res.status(400).json({ error: 'address', message: 'Use a full Georgia address, like 412 Adams St, Decatur, GA 30030.' });
  }

  let used = 0;
  try {
    const L = await rc('/listings/sale', { address, status: 'Active', limit: '1' }, key);
    const l = Array.isArray(L) && L[0] ? L[0] : null;
    const p = { address, compCount: '10' };
    if (l) {
      for (const k of ['propertyType', 'bedrooms', 'bathrooms', 'squareFootage']) if (l[k] != null) p[k] = String(l[k]);
    }
    used++; // the listing request succeeded
    const V = await rc('/avm/value', p, key);
    used++;
    const s = (V && V.subjectProperty) || {};
    const pick = o => ({
      address: o.formattedAddress || null, lat: o.latitude ?? null, lon: o.longitude ?? null,
      bedrooms: o.bedrooms ?? null, bathrooms: o.bathrooms ?? null, squareFootage: o.squareFootage ?? null,
      propertyType: o.propertyType || null, yearBuilt: o.yearBuilt ?? null,
    });
    res.status(200).json({
      used,
      listing: l ? { ...pick(l), price: l.price ?? null, status: l.status || null, listedDate: l.listedDate || null, daysOnMarket: l.daysOnMarket ?? null } : null,
      property: V ? pick(s) : null,
      value: V && V.price ? { price: V.price, low: V.priceRangeLow ?? null, high: V.priceRangeHigh ?? null } : null,
      comps: V && Array.isArray(V.comparables) ? V.comparables.slice(0, 6).map(c => ({
        address: c.formattedAddress || null, price: c.price ?? null, squareFootage: c.squareFootage ?? null,
        bedrooms: c.bedrooms ?? null, bathrooms: c.bathrooms ?? null, status: c.status || null,
        listedDate: c.listedDate || null, removedDate: c.removedDate || null, distance: c.distance ?? null,
      })) : [],
    });
  } catch (e) {
    const st = e.status === 401 || e.status === 403 ? 502 : e.status === 429 ? 429 : 502;
    res.status(st).json({ error: 'rentcast', status: e.status || null, message: e.message, used });
  }
};
