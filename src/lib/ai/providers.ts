import { AiError, type AiRequest, type Ratio, type RunContext, type Tier } from './cascade';
import { AI_WORKER_URL } from './config';

/** Turn whatever a service threw into a reason the cascade understands. */
export function classify(err: unknown, status?: number): AiError {
  if (err instanceof AiError) return err;
  const o = err as { code?: unknown; message?: unknown; error?: { code?: unknown; message?: unknown } | string; status?: unknown } | null;
  const code = String((typeof o?.error === 'object' ? o.error?.code : undefined) ?? o?.code ?? '');
  const msg = String((typeof o?.error === 'object' ? o.error?.message : typeof o?.error === 'string' ? o.error : undefined) ?? o?.message ?? (typeof err === 'string' ? err : ''));
  const st = status ?? (typeof o?.status === 'number' ? o.status : 0);
  const all = `${code} ${msg}`.toLowerCase();
  if (/moderation|flagged|safety|content[_ ]?policy|refus/.test(all)) return new AiError('refused', msg);
  if (/insufficient|funds|quota|credit|limit|too_many|rate|exceed|usage/.test(all) || st === 402 || st === 429) return new AiError('limit', msg);
  if (/auth|sign.?in|cancel|closed|denied|popup|login/.test(all) || st === 401 || st === 403) return new AiError('signin', msg);
  return new AiError('unavailable', msg);
}

const WORKER_SIZES: Record<Ratio, [number, number]> = { '1:1': [1024, 1024], '4:3': [1024, 768], '3:4': [768, 1024], '16:9': [1024, 576], '9:16': [576, 1024] };
const HORDE_SIZES: Record<Ratio, [number, number]> = { '1:1': [512, 512], '4:3': [576, 448], '3:4': [448, 576], '16:9': [640, 384], '9:16': [384, 640] };

function aborted(_signal?: AbortSignal): never {
  throw new AiError('cancelled');
}

const toBase64 = (blob: Blob): Promise<string> =>
  new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(',')[1] ?? '');
    r.onerror = () => no(r.error);
    r.readAsDataURL(blob);
  });

// ---- Puter: the strongest models; the visitor's own free Puter allowance pays ----
interface PuterAi {
  ai: { txt2img: (prompt: string, opts?: Record<string, unknown>) => Promise<HTMLImageElement> };
  auth: { isSignedIn: () => boolean; signIn: () => Promise<unknown> };
}
let puterPromise: Promise<PuterAi> | null = null;
export function loadPuter(): Promise<PuterAi> {
  puterPromise ??= import('@heyputer/puter.js').then((m) => {
    const mod = m as unknown as { puter?: PuterAi; default?: PuterAi };
    const p = mod.puter ?? mod.default;
    if (!p) throw new AiError('unavailable', 'puter');
    try {
      (p as unknown as { quiet?: boolean }).quiet = true;
    } catch {
      /* not important */
    }
    return p;
  });
  puterPromise.catch(() => (puterPromise = null));
  return puterPromise;
}

async function srcToBlob(src: string): Promise<Blob> {
  const r = await fetch(src);
  if (!r.ok) throw new AiError('unavailable', `image ${r.status}`);
  return r.blob();
}

const puterTier: Tier = {
  id: 'puter',
  name: 'Puter (Nano Banana / GPT Image)',
  jobs: ['generate', 'edit'],
  englishOnly: false,
  available: () => true,
  async run(req: AiRequest, ctx: RunContext) {
    if (ctx.signal.aborted) aborted(ctx.signal);
    const puter = await loadPuter();
    try {
      if (!puter.auth.isSignedIn()) await puter.auth.signIn();
    } catch (e) {
      throw new AiError('signin', e instanceof Error ? e.message : 'sign-in closed');
    }
    const opts: Record<string, unknown> = { model: 'gemini-nano-banana-2.1', quality: '1K' };
    if (req.job === 'edit' && req.image) {
      opts.input_images = [`data:${req.image.type || 'image/png'};base64,${await toBase64(req.image)}`];
      opts.input_image_mime_type = req.image.type || 'image/png';
    }
    try {
      const img = await puter.ai.txt2img(req.prompt, opts);
      if (ctx.signal.aborted) aborted(ctx.signal);
      return await srcToBlob(img.src);
    } catch (e) {
      throw classify(e);
    }
  },
};

// ---- Cloudflare Workers AI, through ShootCut AI's free Worker (shared daily pool) ----
function workerTier(id: string, name: string, model: string, jobs: Tier['jobs'], englishOnly = false): Tier {
  return {
    id,
    name,
    jobs,
    englishOnly,
    available: () => AI_WORKER_URL !== '',
    async run(req, ctx) {
      const [width, height] = WORKER_SIZES[req.ratio];
      const body: Record<string, unknown> = { model, prompt: req.prompt, width, height };
      if (req.job === 'edit' && req.image) body.image = await toBase64(req.image);
      let res: Response;
      try {
        res = await fetch(`${AI_WORKER_URL}/image`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctx.signal });
      } catch (e) {
        if (ctx.signal.aborted) aborted(ctx.signal);
        throw new AiError('unavailable', e instanceof Error ? e.message : 'network');
      }
      if (res.ok && (res.headers.get('content-type') || '').startsWith('image/')) return res.blob();
      const info = (await res.json().catch(() => ({}))) as { error?: string };
      const retry = Number(res.headers.get('retry-after')) || undefined;
      if (info.error === 'refused') throw new AiError('refused');
      if (res.status === 429 || info.error === 'limit') throw new AiError('limit', info.error, retry);
      throw new AiError('unavailable', info.error || String(res.status));
    },
  };
}

/** Arabic prompt -> English, on the same free Worker. Returns null when it cannot. */
export async function translateToEnglish(text: string): Promise<string | null> {
  if (!AI_WORKER_URL) return null;
  try {
    const r = await fetch(`${AI_WORKER_URL}/translate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
    if (!r.ok) return null;
    const j = (await r.json()) as { text?: string };
    return j.text?.trim() || null;
  } catch {
    return null;
  }
}

// ---- Pollinations: free, no sign-in, no key; every visitor gets their own small allowance (one picture every 45 s).
// Pictures are at most 768 px and carry a small Pollinations logo, so it sits after Puter and before the volunteer queue.
const POLLINATIONS_SIZES: Record<Ratio, [number, number]> = { '1:1': [768, 768], '4:3': [768, 576], '3:4': [576, 768], '16:9': [768, 432], '9:16': [432, 768] };

export function pollinationsUrl(prompt: string, ratio: Ratio, seed: number): string {
  const [width, height] = POLLINATIONS_SIZES[ratio];
  return `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=${width}&height=${height}&seed=${seed}&safe=true`;
}

const pollinationsTier: Tier = {
  id: 'pollinations',
  name: 'Pollinations (free for each visitor)',
  jobs: ['generate'],
  englishOnly: true,
  note: 'aiNotePollinations',
  available: () => true,
  async run(req, ctx) {
    const url = pollinationsUrl(req.prompt, req.ratio, Math.floor(Math.random() * 1_000_000));
    let res: Response;
    try {
      res = await fetch(url, { signal: ctx.signal });
    } catch (e) {
      if (ctx.signal.aborted) aborted(ctx.signal);
      throw new AiError('unavailable', e instanceof Error ? e.message : 'network');
    }
    if (res.ok && (res.headers.get('content-type') || '').startsWith('image/')) return res.blob();
    const retry = Number(res.headers.get('retry-after')) || undefined;
    // 402 and 429 both mean the visitor's own free slot is used for now; Retry-After says when it is ready
    if (res.status === 402 || res.status === 429) throw new AiError('limit', String(res.status), retry);
    throw new AiError('unavailable', String(res.status));
  },
};

// ---- AI Horde: volunteer computers, anonymous, lowest priority; often busy ----
const HORDE = 'https://aihorde.net/api/v2';
const hordeTier: Tier = {
  id: 'horde',
  name: 'AI Horde (volunteer computers)',
  jobs: ['generate'],
  englishOnly: true,
  available: () => true,
  async run(req, ctx) {
    const [width, height] = HORDE_SIZES[req.ratio];
    const headers = { 'Content-Type': 'application/json', apikey: '0000000000', 'Client-Agent': 'shootcut:1:shootcut' };
    let res: Response;
    try {
      res = await fetch(`${HORDE}/generate/async`, {
        method: 'POST',
        headers,
        signal: ctx.signal,
        body: JSON.stringify({ prompt: req.prompt, params: { width, height, steps: 25, n: 1, sampler_name: 'k_euler_a', cfg_scale: 7 }, nsfw: false, censor_nsfw: true, r2: true, models: [] }),
      });
    } catch (e) {
      if (ctx.signal.aborted) aborted(ctx.signal);
      throw new AiError('unavailable', e instanceof Error ? e.message : 'network');
    }
    if (res.status === 429) throw new AiError('limit', 'busy');
    if (!res.ok) throw new AiError('unavailable', String(res.status));
    const { id } = (await res.json()) as { id: string };
    const stop = Date.now() + 120_000;
    try {
      while (Date.now() < stop) {
        await new Promise((r) => setTimeout(r, 3000));
        if (ctx.signal.aborted) aborted(ctx.signal);
        const c = await fetch(`${HORDE}/generate/check/${id}`, { signal: ctx.signal });
        const st = (await c.json()) as { done?: boolean; faulted?: boolean };
        if (st.faulted) throw new AiError('unavailable', 'faulted');
        if (st.done) {
          const f = await fetch(`${HORDE}/generate/status/${id}`, { signal: ctx.signal });
          const j = (await f.json()) as { generations?: { img?: string; censored?: boolean }[] };
          const g = j.generations?.[0];
          if (!g?.img || g.censored) throw new AiError('unavailable', 'no image');
          return g.img.startsWith('http') ? await srcToBlob(g.img) : await srcToBlob(`data:image/webp;base64,${g.img}`);
        }
      }
      throw new AiError('unavailable', 'queue too long');
    } catch (e) {
      void fetch(`${HORDE}/generate/status/${id}`, { method: 'DELETE' }).catch(() => undefined);
      if (e instanceof AiError) throw e;
      if (ctx.signal.aborted) aborted(ctx.signal);
      throw new AiError('unavailable', e instanceof Error ? e.message : 'network');
    }
  },
};

/** Tried in this order. Cloudflare (fast, no sign-in) first; Puter can hang for a long time, so it comes after. */
export const TIERS: Tier[] = [
  workerTier('cf-klein9', 'Cloudflare FLUX.2 klein 9B', 'klein9', ['generate', 'edit']),
  workerTier('cf-klein4', 'Cloudflare FLUX.2 klein 4B', 'klein4', ['generate', 'edit']),
  workerTier('cf-schnell', 'Cloudflare FLUX.1 schnell', 'schnell', ['generate'], true),
  puterTier,
  pollinationsTier,
  hordeTier,
];
