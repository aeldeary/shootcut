import { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n, type Key } from '../i18n';
import { Dropzone } from '../components/Dropzone';
import { Field } from '../components/Fields';
import { Notice, ToolPage } from '../components/Shell';
import { AiError, CascadeExhausted, runCascade, storedCooldowns, type FailKind, type Job, type Ratio, type Tier } from '../lib/ai/cascade';
import { TIERS, loadPuter, translateToEnglish } from '../lib/ai/providers';
import { downloadBytes } from '../lib/pdf';

const RATIOS: { id: Ratio; label: Key }[] = [
  { id: '1:1', label: 'aiRatioSquare' },
  { id: '16:9', label: 'aiRatioWide' },
  { id: '9:16', label: 'aiRatioTall' },
  { id: '4:3', label: 'aiRatio43' },
  { id: '3:4', label: 'aiRatio34' },
];

const WHY: Record<FailKind | 'job', Key> = {
  limit: 'aiWhyLimit',
  unavailable: 'aiWhyUnavailable',
  signin: 'aiWhySignin',
  job: 'aiWhyJob',
  refused: 'aiRefused',
  cancelled: 'aiWhyUnavailable',
};

// a Latin service name inside an Arabic sentence must not pull the punctuation next to it the wrong way
const iso = (s: string) => `\u2068${s}\u2069`;
const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k: string) => (v[k] ? iso(v[k]) : ''));

export function ShootCutAiTool({ tiers = TIERS }: { tiers?: Tier[] } = {}) {
  const { t } = useI18n();
  const [job, setJob] = useState<Job>('generate');
  const [prompt, setPrompt] = useState('');
  const [ratio, setRatio] = useState<Ratio>('1:1');
  const [source, setSource] = useState<{ blob: Blob; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState<Tier | null>(null);
  const [translated, setTranslated] = useState(false);
  const [banners, setBanners] = useState<string[]>([]);
  const [error, setError] = useState<Key | null>(null);
  const [result, setResult] = useState<{ blob: Blob; url: string; name: string; note?: string } | null>(null);
  const [tick, setTick] = useState(0);
  const abort = useRef<AbortController | null>(null);
  const cooldowns = useMemo(() => storedCooldowns(), []);

  const outRef = useRef<HTMLDivElement>(null);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  // The first service's script is loaded when the person shows intent (typing, a sample, the button), not on page open,
  // so its sign-in window can still open straight from the button press and nothing is fetched from a third party before.
  const warm = () => void loadPuter().catch(() => undefined);
  useEffect(
    () => () => {
      abort.current?.abort();
    },
    [],
  );
  useEffect(() => () => void (result && URL.revokeObjectURL(result.url)), [result]);
  useEffect(() => () => void (source && URL.revokeObjectURL(source.url)), [source]);

  const examples = [t('aiExample1'), t('aiExample2'), t('aiExample3')];

  async function go() {
    if (abort.current) return; // a run is already in progress
    setError(null);
    if (!prompt.trim()) {
      promptRef.current?.focus();
      return setError('aiNeedPrompt');
    }
    if (job === 'edit' && !source) return setError('aiNeedPicture');
    setBusy(true);
    outRef.current?.scrollIntoView({ block: 'nearest' });
    setBanners([]);
    setResult(null);
    setActive(null);
    setTranslated(false);
    const ac = new AbortController();
    abort.current = ac;
    try {
      const r = await runCascade(
        tiers,
        { job, prompt: prompt.trim(), image: source?.blob, ratio },
        {
          signal: ac.signal,
          cooldowns,
          translate: translateToEnglish,
          hooks: {
            onTry: (tier, tr) => {
              setActive(tier);
              setTranslated(tr);
            },
            onSwitch: (s) => setBanners((b) => [...b, fill(t('aiSwitched'), { from: s.from, to: s.to, reason: t(WHY[s.reason]) })]),
          },
        },
      );
      const png = r.blob;
      setResult({ blob: png, url: URL.createObjectURL(png), name: r.tier.name, note: r.tier.note });
      setActive(r.tier);
    } catch (e) {
      if (e instanceof AiError && e.kind === 'cancelled') {
        /* the person pressed Stop */
      } else if (e instanceof AiError && e.kind === 'refused') setError('aiRefused');
      else if (e instanceof CascadeExhausted) setError(job === 'edit' ? 'aiAllFailedEdit' : 'aiAllFailed');
      else setError('aiAllFailed');
      if (!(e instanceof AiError && e.kind === 'cancelled')) setActive(null);
    } finally {
      setBusy(false);
      setTick((n) => n + 1);
      abort.current = null;
    }
  }

  async function save() {
    if (!result) return;
    const bytes = new Uint8Array(await result.blob.arrayBuffer());
    const type = result.blob.type || 'image/png';
    const ext = ({ 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/png': 'png' } as Record<string, string>)[type] ?? 'png';
    downloadBytes(bytes, `shootcut-ai.${ext}`, type);
  }

  function useResultAsSource() {
    if (!result) return;
    setSource({ blob: result.blob, url: URL.createObjectURL(result.blob) });
    setJob('edit');
    setResult(null);
  }

  const now = Date.now();
  void tick;

  return (
    <ToolPage title={t('toolShootAi')} desc={t('toolShootAiDesc')}>
      <div className="split">
        <div className="panel ai-panel">
          <div className="chips ai-modes" role="group" aria-label={t('toolShootAi')}>
            {(['generate', 'edit'] as const).map((k) => (
              <button key={k} type="button" className={`chip${job === k ? ' is-active' : ''}`} aria-pressed={job === k} onClick={() => setJob(k)} disabled={busy}>
                {t(k === 'generate' ? 'aiModeGenerate' : 'aiModeEdit')}
              </button>
            ))}
          </div>

          {job === 'edit' &&
            (source ? (
              <div className="ai-source">
                <img src={source.url} alt="" />
                <button type="button" className="btn" onClick={() => setSource(null)} disabled={busy} aria-label={t('aiRemovePicture')} title={t('aiRemovePicture')}>
                  <span aria-hidden="true">×</span>
                </button>
              </div>
            ) : (
              <Dropzone kind="image" compact title={t('aiAddPicture')} onFiles={(f) => f[0] && setSource({ blob: f[0], url: URL.createObjectURL(f[0]) })} />
            ))}

          <Field label={t(job === 'edit' ? 'aiPromptEdit' : 'aiPrompt')}>
            {(id) => (
              <textarea
                id={id}
                ref={promptRef}
                aria-invalid={error === 'aiNeedPrompt'}
                className="input ai-prompt"
                dir="auto"
                rows={4}
                value={prompt}
                placeholder={t(job === 'edit' ? 'aiPromptPhEdit' : 'aiPromptPh')}
                onFocus={warm}
                onChange={(e) => {
                  setPrompt(e.target.value);
                  if (error === 'aiNeedPrompt') setError(null);
                }}
                disabled={busy}
              />
            )}
          </Field>
          <p className="hint ai-privacy">{t('aiPrivacyNote')}</p>
          {job === 'generate' && (
            <div className="chips ai-examples">
              {examples.map((x) => (
                <button key={x} type="button" className="chip" onClick={() => {
                    warm();
                    setPrompt(x);
                  }}
                  disabled={busy}
                >
                  {x}
                </button>
              ))}
            </div>
          )}
          <Field label={t('aiRatio')}>
            {(id) => (
              <select id={id} className="input" value={ratio} onChange={(e) => setRatio(e.target.value as Ratio)} disabled={busy}>
                {RATIOS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {t(r.label)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <div className="actions">
            {!busy ? (
              <button type="button" className="btn btn-primary" onPointerEnter={warm} onFocus={warm} onClick={() => void go()}>
                {t(job === 'edit' ? 'aiGoEdit' : 'aiGo')}
              </button>
            ) : (
              <button type="button" className="btn" onClick={() => abort.current?.abort()}>
                {t('aiStop')}
              </button>
            )}
          </div>

          <details className="ai-services">
            <summary>{t('aiServices')}</summary>
            <p className="hint">{t('aiServicesHint')}</p>
            <ol>
              {tiers.map((tier) => {
                const paused = cooldowns.get(tier.id) > now;
                const state = !tier.available() ? t('aiStateSetup') : paused ? t('aiStatePaused') : t('aiStateReady');
                return (
                  <li key={tier.id} className={!tier.available() || paused ? 'is-off' : ''}>
                    <b><bdi>{tier.name}</bdi></b> <span>{tier.jobs.includes('edit') ? `${t('aiCanMake')} + ${t('aiCanEdit')}` : t('aiCanMake')}</span> <em>{state}</em>
                    {tier.note && <small className="hint ai-tier-note">{t(tier.note as Key)}</small>}
                  </li>
                );
              })}
            </ol>
            {tiers.some((x) => cooldowns.get(x.id) > now) && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  tiers.forEach((x) => cooldowns.set(x.id, 0));
                  setTick((n) => n + 1);
                }}
              >
                {t('aiRetryPaused')}
              </button>
            )}
          </details>
        </div>

        <div ref={outRef} className="preview-box ai-out" aria-busy={busy}>
          <div role="status">
            {busy && (
              <p className="ai-working">
                <span className="ai-dot" aria-hidden /> {active ? fill(t('aiTrying'), { name: active.name }) : t('loading')}
              </p>
            )}
            {banners.map((b, i) => (
              <Notice key={i} kind="info">
                {b}
              </Notice>
            ))}
            {translated && <Notice kind="info">{t('aiTranslated')}</Notice>}
          </div>
          {!busy && !result && !error && <p className="hint">{t('toolShootAiDesc')}</p>}
          {error && (
            <div role="alert">
              <Notice kind="error">{t(error)}</Notice>
            </div>
          )}
          {result && (
            <>
              <img className="ai-result" src={result.url} alt={t('aiResultAlt')} />
              <div className="ai-badge">
                <span>{t('aiActive')}</span> <b><bdi>{result.name}</bdi></b>
              </div>
              {result.note && <Notice kind="info">{t(result.note as Key)}</Notice>}
              <div className="actions">
                <button type="button" className="btn btn-primary" onClick={() => void save()}>
                  {t('aiDownload')}
                </button>
                <button type="button" className="btn" onClick={useResultAsSource}>
                  {t('aiUseAgain')}
                </button>
              </div>
            </>
          )}
          {busy && active && (
            <div className="ai-badge ai-badge-live">
              <span>{t('aiActive')}</span> <b><bdi>{active.name}</bdi></b>
            </div>
          )}
        </div>
      </div>
    </ToolPage>
  );
}
