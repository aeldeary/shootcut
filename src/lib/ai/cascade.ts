/**
 * ShootCut AI: a cascade of free AI image services.
 *
 * The strongest free service is tried first. When it runs out of its free allowance, is busy or fails,
 * the next one is tried, and the page is told which service is active and why it changed.
 * This file is pure logic (no network, no React) so it can be tested.
 */

export type Job = 'generate' | 'edit';
export type Ratio = '1:1' | '4:3' | '3:4' | '16:9' | '9:16';

export interface AiRequest {
  job: Job;
  prompt: string;
  image?: Blob;
  ratio: Ratio;
}

/** Why a service could not give a picture. */
export type FailKind =
  | 'limit' // the free allowance or rate limit is used up
  | 'unavailable' // busy, offline, timed out or an unexpected error
  | 'signin' // the person closed or refused the sign-in window
  | 'refused' // the service's safety filter refused this request: do not try to get around it
  | 'cancelled'; // the person pressed Stop

export class AiError extends Error {
  constructor(
    public kind: FailKind,
    message = '',
    /** seconds to wait before this service is tried again, when the service said so */
    public retryAfter?: number,
  ) {
    super(message || kind);
  }
}

export interface RunContext {
  signal: AbortSignal;
  /** Called with the English version of the prompt when a tier works better in English. */
  englishPrompt: () => Promise<string | null>;
}

export interface Tier {
  id: string;
  /** the name of the service, shown to the person */
  name: string;
  jobs: Job[];
  /** this service is not reliable with Arabic: the prompt is translated first */
  englishOnly: boolean;
  /** false when this build has no way to reach it (for example no Worker address set) */
  available: () => boolean;
  /** i18n key of a short caveat shown next to this service and with its result (for example a logo on the picture) */
  note?: string;
  run: (req: AiRequest, ctx: RunContext) => Promise<Blob>;
}

export interface Switch {
  from: string;
  to: string;
  reason: FailKind | 'job';
}

export interface Cooldowns {
  get(id: string): number;
  set(id: string, until: number): void;
}

export function memoryCooldowns(): Cooldowns {
  const m = new Map<string, number>();
  return { get: (id) => m.get(id) ?? 0, set: (id, u) => void m.set(id, u) };
}

/** Cooldowns that survive a page reload (a service that said "limit" is not asked again until it resets). */
export function storedCooldowns(key = 'shootcut-ai-cooldowns'): Cooldowns {
  const read = (): Record<string, number> => {
    try {
      return JSON.parse(localStorage.getItem(key) || '{}') as Record<string, number>;
    } catch {
      return {};
    }
  };
  return {
    get: (id) => read()[id] ?? 0,
    set: (id, until) => {
      try {
        localStorage.setItem(key, JSON.stringify({ ...read(), [id]: until }));
      } catch {
        /* storage may be off: the cooldown then lasts only until reload */
      }
    },
  };
}

/** When a service that hit its limit should be tried again. */
export function cooldownUntil(kind: FailKind, now: number, retryAfter?: number): number {
  if (retryAfter && retryAfter > 0) return now + Math.min(retryAfter, 24 * 3600) * 1000;
  if (kind === 'limit') {
    // most free allowances reset at 00:00 UTC; wait at most 6 hours before asking again
    const d = new Date(now);
    const reset = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
    return Math.min(reset, now + 6 * 3600 * 1000);
  }
  if (kind === 'signin') return now + 10 * 60 * 1000;
  return now + 3 * 60 * 1000;
}

export interface RunHooks {
  /** a service has started on this request */
  onTry?: (tier: Tier, translated: boolean) => void;
  /** the active service changed, with the reason */
  onSwitch?: (s: Switch) => void;
}

export interface Result {
  blob: Blob;
  tier: Tier;
  /** the prompt was translated to English for this service */
  translated: boolean;
}

export class CascadeExhausted extends Error {
  constructor(public tried: { tier: Tier; kind: FailKind | 'job' | 'cooldown' | 'unconfigured' }[]) {
    super('cascade exhausted');
  }
}

export const hasArabic = (s: string): boolean => /[\u0600-\u06FF\u0750-\u077F]/.test(s);

/**
 * Try the services in order. A request the safety filter refused stops the run (it is not passed on to
 * another service to get around the refusal); pressing Stop stops it too.
 */
export async function runCascade(
  tiers: Tier[],
  req: AiRequest,
  opts: { signal: AbortSignal; cooldowns: Cooldowns; now?: () => number; hooks?: RunHooks; translate?: (text: string) => Promise<string | null> },
): Promise<Result> {
  const now = opts.now ?? Date.now;
  const tried: CascadeExhausted['tried'] = [];
  let previous: Tier | null = null;
  let pendingReason: Switch['reason'] | null = null;
  let english: string | null | undefined;

  for (const tier of tiers) {
    if (opts.signal.aborted) throw new AiError('cancelled');
    if (!tier.available()) {
      tried.push({ tier, kind: 'unconfigured' });
      continue;
    }
    if (!tier.jobs.includes(req.job)) {
      tried.push({ tier, kind: 'job' });
      continue;
    }
    if (opts.cooldowns.get(tier.id) > now()) {
      tried.push({ tier, kind: 'cooldown' });
      continue;
    }
    if (previous) opts.hooks?.onSwitch?.({ from: previous.name, to: tier.name, reason: pendingReason ?? 'unavailable' });
    previous = tier;

    let prompt = req.prompt;
    let translated = false;
    if (tier.englishOnly && hasArabic(req.prompt) && opts.translate) {
      if (english === undefined) english = await opts.translate(req.prompt).catch(() => null);
      if (english) {
        prompt = english;
        translated = true;
      }
    }
    if (opts.signal.aborted) throw new AiError('cancelled');
    opts.hooks?.onTry?.(tier, translated);
    try {
      const blob = await tier.run({ ...req, prompt }, {
          signal: opts.signal,
          englishPrompt: async () => {
            if (english === undefined && opts.translate && hasArabic(req.prompt)) english = await opts.translate(req.prompt).catch(() => null);
            return english ?? null;
          },
        });
      return { blob, tier, translated };
    } catch (e) {
      if (opts.signal.aborted) throw new AiError('cancelled');
      const err = e instanceof AiError ? e : new AiError('unavailable', e instanceof Error ? e.message : String(e));
      if (err.kind === 'cancelled' || err.kind === 'refused') throw err;
      // a closed or blocked sign-in window is not a reason to leave the service alone for 10 minutes: the person can try again
      if (err.kind !== 'signin') opts.cooldowns.set(tier.id, cooldownUntil(err.kind, now(), err.retryAfter));
      tried.push({ tier, kind: err.kind });
      pendingReason = err.kind;
    }
  }
  throw new CascadeExhausted(tried);
}
