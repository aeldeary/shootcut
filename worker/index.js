// ShootCut AI Worker: a thin, free proxy to Cloudflare Workers AI for the static site.
// Routes: POST /image  {model, prompt, width, height, image?(base64)}  ->  image bytes
//         POST /translate {text} -> {text}
const ORIGINS = ['https://aeldeary.github.io'];
ORIGINS.push('https://shootcut.vercel.app');
const MODELS = {
  klein9: '@cf/black-forest-labs/flux-2-klein-9b',
  klein4: '@cf/black-forest-labs/flux-2-klein-4b',
  schnell: '@cf/black-forest-labs/flux-1-schnell',
};
const TRANSLATE = '@cf/meta/m2m100-1.2b';
const PER_IP_PER_DAY = 12; // best effort, per Worker instance
const hits = new Map();

const cors = (origin) => ({
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Expose-Headers': 'Retry-After',
  Vary: 'Origin',
});
const json = (o, status, origin, extra = {}) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json', ...cors(origin), ...extra } });

function secondsToMidnightUtc() {
  const n = new Date();
  return Math.ceil((Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate() + 1) - n.getTime()) / 1000);
}
function overCap(ip) {
  const day = new Date().toISOString().slice(0, 10);
  const k = `${day}|${ip}`;
  for (const key of hits.keys()) if (!key.startsWith(day)) hits.delete(key);
  const n = (hits.get(k) || 0) + 1;
  hits.set(k, n);
  return n > PER_IP_PER_DAY;
}
const isLimit = (e) => /3036|3040|limit|quota|capacity|neurons|too many/i.test(String(e && (e.message || e)));
const isRefused = (e) => /flagged|nsfw|safety|policy|moderation|3030/i.test(String(e && (e.message || e)));

function b64ToBytes(b64) {
  const s = atob(b64);
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    if (request.method === 'GET') return new Response('ShootCut AI Worker is running', { status: 200 });
    if (!ORIGINS.includes(origin)) return new Response('forbidden', { status: 403 });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
    if (request.method !== 'POST') return json({ error: 'method' }, 405, origin);
    const url = new URL(request.url);
    let body;
    try { body = await request.json(); } catch { return json({ error: 'bad-json' }, 400, origin); }

    try {
      if (url.pathname === '/translate') {
        const text = String(body.text || '').slice(0, 800);
        if (!text) return json({ error: 'empty' }, 400, origin);
        let r;
        try { r = await env.AI.run(TRANSLATE, { text, source_lang: 'ar', target_lang: 'en' }); }
        catch { r = await env.AI.run(TRANSLATE, { text, source_lang: 'arabic', target_lang: 'english' }); }
        return json({ text: r.translated_text || '' }, 200, origin);
      }
      if (url.pathname === '/image') {
        const ip = request.headers.get('CF-Connecting-IP') || 'x';
        if (overCap(ip)) return json({ error: 'limit' }, 429, origin, { 'Retry-After': String(secondsToMidnightUtc()) });
        const model = MODELS[body.model];
        const prompt = String(body.prompt || '').slice(0, 1500);
        if (!model || !prompt) return json({ error: 'bad-request' }, 400, origin);
        const width = Math.min(Math.max(Number(body.width) || 1024, 256), 1280);
        const height = Math.min(Math.max(Number(body.height) || 1024, 256), 1280);
        let out;
        if (body.model === 'schnell') {
          out = await env.AI.run(model, { prompt, steps: 6 });
          return new Response(b64ToBytes(out.image), { headers: { 'Content-Type': 'image/jpeg', ...cors(origin) } });
        }
        const form = new FormData();
        form.append('prompt', prompt);
        form.append('width', String(width));
        form.append('height', String(height));
        if (body.image) form.append('input_image_0', new Blob([b64ToBytes(String(body.image))], { type: 'image/png' }));
        const req = new Response(form);
        out = await env.AI.run(model, { multipart: { body: req.body, contentType: req.headers.get('content-type') } });
        return new Response(b64ToBytes(out.image), { headers: { 'Content-Type': 'image/jpeg', ...cors(origin) } });
      }
      return json({ error: 'not-found' }, 404, origin);
    } catch (e) {
      if (isRefused(e)) return json({ error: 'refused' }, 422, origin);
      if (isLimit(e)) return json({ error: 'limit' }, 429, origin, { 'Retry-After': String(secondsToMidnightUtc()) });
      return json({ error: 'unavailable' }, 502, origin);
    }
  },
};
