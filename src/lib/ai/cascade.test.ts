import { describe, expect, it } from 'vitest';
import { AiError, CascadeExhausted, hasArabic, memoryCooldowns, runCascade, type Tier } from './cascade';

const blob = new Blob(['x']);
const tier = (id: string, run: Tier['run'], over: Partial<Tier> = {}): Tier => ({ id, name: id, jobs: ['generate', 'edit'], englishOnly: false, available: () => true, run, ...over });
const req = { job: 'generate' as const, prompt: 'a cat', ratio: '1:1' as const };
const opts = () => ({ signal: new AbortController().signal, cooldowns: memoryCooldowns() });

describe('runCascade', () => {
  it('uses the first service when it works', async () => {
    const r = await runCascade([tier('a', async () => blob), tier('b', async () => blob)], req, opts());
    expect(r.tier.id).toBe('a');
  });
  it('switches on limit and reports the reason', async () => {
    const sw: string[] = [];
    const r = await runCascade([tier('a', async () => { throw new AiError('limit'); }), tier('b', async () => blob)], req, { ...opts(), hooks: { onSwitch: (s) => sw.push(`${s.from}>${s.to}:${s.reason}`) } });
    expect(r.tier.id).toBe('b');
    expect(sw).toEqual(['a>b:limit']);
  });
  it('skips a service in cooldown, one without the job and an unavailable one', async () => {
    const o = opts();
    o.cooldowns.set('a', Date.now() + 60000);
    const r = await runCascade([tier('a', async () => blob), tier('n', async () => blob, { available: () => false }), tier('g', async () => blob, { jobs: ['generate'] }), tier('b', async () => blob)], { ...req, job: 'edit' }, o);
    expect(r.tier.id).toBe('b');
  });
  it('does not pass a refused request to another service', async () => {
    await expect(runCascade([tier('a', async () => { throw new AiError('refused'); }), tier('b', async () => blob)], req, opts())).rejects.toMatchObject({ kind: 'refused' });
  });
  it('throws when every service fails', async () => {
    await expect(runCascade([tier('a', async () => { throw new Error('boom'); })], req, opts())).rejects.toBeInstanceOf(CascadeExhausted);
  });
  it('stops when cancelled', async () => {
    const ac = new AbortController();
    ac.abort();
    await expect(runCascade([tier('a', async () => blob)], req, { ...opts(), signal: ac.signal })).rejects.toMatchObject({ kind: 'cancelled' });
  });
  it('translates an Arabic prompt only for English-only services', async () => {
    const seen: string[] = [];
    const run: Tier['run'] = async (r) => { seen.push(r.prompt); return blob; };
    const r = await runCascade([tier('a', run, { englishOnly: true })], { ...req, prompt: 'قطة' }, { ...opts(), translate: async () => 'a cat' });
    expect(seen).toEqual(['a cat']);
    expect(r.translated).toBe(true);
  });
  it('detects Arabic', () => {
    expect(hasArabic('قطة')).toBe(true);
    expect(hasArabic('cat')).toBe(false);
  });
});
