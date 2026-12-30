// Private storage for one person's settings and homes, so all their devices match (see sync.js).
// Everything arrives already encrypted with a key made from their password; this server never sees the password or the key,
// so it can neither read what it stores nor hand it to anyone without the sign-in token.
// Needs an Upstash Redis database connected to the Vercel project (its free plan is plenty).
import { createHash, timingSafeEqual } from 'node:crypto';

const env = (end) => process.env[Object.keys(process.env).find((k) => k.endsWith(end)) || ''];
const TRIES = 10; // wrong passwords allowed per address per hour
const MAX = { state: 700_000, homes: 3_500_000 }; // characters
const PUT = `if tonumber(redis.call('GET',KEYS[1]) or '0')~=tonumber(ARGV[1]) then return -1 end
redis.call('SET',KEYS[2],ARGV[2]) return redis.call('INCR',KEYS[1])`; // only replaces the version the device last saw

const sha = (s) => createHash('sha256').update(s).digest('hex');
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

async function redis(...commands) {
  const r = await fetch((env('REDIS_REST_URL') || env('KV_REST_API_URL')).replace(/\/$/, '') + '/pipeline', {
    method: 'POST', headers: { authorization: 'Bearer ' + (env('REDIS_REST_TOKEN') || env('KV_REST_API_TOKEN')) }, body: JSON.stringify(commands),
  });
  if (!r.ok) throw new Error('database ' + r.status);
  return (await r.json()).map((x) => { if (x.error) throw new Error(x.error); return x.result; });
}

export async function POST(request) {
  try {
    // a page on another site can't send this type without permission, which is never given
    if (!/^application\/json/.test(request.headers.get('content-type') || '')) return reply(415, { error: 'type' });
    if (!(env('REDIS_REST_URL') || env('KV_REST_API_URL'))) return reply(200, { ready: false });
    const q = await request.json().catch(() => null);
    if (!q || typeof q.op !== 'string') return reply(400, { error: 'request' });
    if (q.op === 'status') return reply(200, { ready: true, claimed: !!(await redis(['EXISTS', 'ahm:auth']))[0] });

    if (typeof q.token !== 'string' || !/^[0-9a-f]{64}$/.test(q.token)) return reply(400, { error: 'request' });
    const who = 'ahm:fail:' + sha(request.headers.get('x-real-ip') || 'unknown').slice(0, 24), mine = sha(q.token);
    if (q.op === 'claim') return (await redis(['SET', 'ahm:auth', mine, 'NX']))[0] === 'OK' ? reply(200, { ok: true }) : reply(409, { error: 'claimed' });

    const [auth, fails] = await redis(['GET', 'ahm:auth'], ['GET', who]);
    if (!auth) return reply(401, { error: 'unclaimed' });
    if (+fails >= TRIES) return reply(429, { error: 'tries' });
    if (!same(auth, mine)) { await redis(['INCR', who], ['EXPIRE', who, 3600]); return reply(401, { error: 'password' }); }

    if (q.op === 'get') { const [[rev, d]] = await redis(['MGET', 'ahm:rev', 'ahm:state']); return reply(200, { rev: +rev || 0, d: d || null }); }
    if (q.op === 'homes-get') return reply(200, { d: (await redis(['GET', 'ahm:homes']))[0] || null });
    const big = MAX[q.op === 'put' ? 'state' : 'homes'];
    if (typeof q.d !== 'string' || q.d.length > big) return reply(413, { error: 'size' });
    if (q.op === 'put') {
      const [rev] = await redis(['EVAL', PUT, 2, 'ahm:rev', 'ahm:state', +q.rev || 0, q.d]);
      return rev < 0 ? reply(409, { error: 'changed' }) : reply(200, { rev });
    }
    if (q.op === 'homes-put') { await redis(['SET', 'ahm:homes', q.d]); return reply(200, { ok: true }); }
    return reply(400, { error: 'request' });
  } catch (e) {
    console.error(e.message);
    return reply(502, { error: 'storage' });
  }
}
