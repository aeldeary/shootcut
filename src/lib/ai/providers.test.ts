import { describe, expect, it } from 'vitest';
import { TIERS, pollinationsUrl } from './providers';

describe('pollinationsUrl', () => {
  it('builds a keyless image URL with size, seed and safe filter', () => {
    const u = pollinationsUrl('a cat in space', '1:1', 42);
    expect(u.startsWith('https://image.pollinations.ai/prompt/')).toBe(true);
    expect(u).toContain('width=768');
    expect(u).toContain('height=768');
    expect(u).toContain('seed=42');
    expect(u).toContain('safe=true');
    expect(u).toContain(encodeURIComponent('a cat in space'));
  });

  it('keeps every ratio inside the free 768 px area', () => {
    for (const ratio of ['1:1', '4:3', '3:4', '16:9', '9:16'] as const) {
      const u = pollinationsUrl('x', ratio, 1);
      const w = Number(new URL(u).searchParams.get('width'));
      const h = Number(new URL(u).searchParams.get('height'));
      expect(w * h).toBeLessThanOrEqual(768 * 768);
    }
  });

  it('encodes Arabic prompts', () => {
    const u = pollinationsUrl('قطة في الفضاء', '16:9', 7);
    expect(u).toContain(encodeURIComponent('قطة في الفضاء'));
    expect(u).toContain('width=768');
    expect(u).toContain('height=432');
  });
});

describe('TIERS', () => {
  it('offers Pollinations as a keyless generate fallback before the volunteer queue', () => {
    const ids = TIERS.map((x) => x.id);
    expect(ids.indexOf('pollinations')).toBeGreaterThan(-1);
    expect(ids.indexOf('pollinations')).toBeLessThan(ids.indexOf('horde'));
    const p = TIERS.find((x) => x.id === 'pollinations')!;
    expect(p.jobs).toEqual(['generate']);
    expect(p.available()).toBe(true);
    expect(p.note).toBe('aiNotePollinations');
  });
});
