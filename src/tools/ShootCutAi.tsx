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

const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? '');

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
  const [result, setResult] = useState<{ blob: Blob; url: string; name: string } | null>(null);
  const [tick, setTick] = useState(0);
  const abort = useRef<AbortController | null>(null);
  const cooldowns = useMemo(() => storedCooldowns(), []);

  // load the first service early so its sign-in window can open straight from the button press
  useEffect(() => {
    void loadPuter().catch(() => undefined);
  }, []);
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
    setError(null);
    if (!prompt.trim()) return setError('aiNeedPrompt');
    if (job === 'edit' && !source) return setError('aiNeedPicture');
    setBusy(true);
    setBanners([]);
    setResult(null);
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
      setResult({ blob: png, url: URL.createObjectURL(png), name: r.tier.name });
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
    downloadBytes(bytes, 'shootcut-ai.png', result.blob.type || 'image/png');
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
                <button type="button" className="btn" onClick={() => setSource(null)} disabled={busy}>
                  ×
                </button>
              </div>
            ) : (
              <Dropzone kind="image" compact title={t('aiAddPicture')} onFiles={(f) => f[0] && setSource({ blob: f[0], url: URL.createObjectURL(f[0]) })} />
            ))}

          <Field label={t(job === 'edit' ? 'aiPromptEdit' : 'aiPrompt')}>
            {(id) => (
              <textarea id={id} className="input ai-prompt" dir="auto" rows={4} value={prompt} placeholder={t(job === 'edit' ? 'aiPromptPhEdit' : 'aiPromptPh')} onChange={(e) => setPrompt(e.target.value)} disabled={busy} />
            )}
          </Field>
          {job === 'generate' && (
            <div className="chips ai-examples">
              {examples.map((x) => (
                <button key={x} type="button" className="chip" onClick={() => setPrompt(x)} disabled={busy}>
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
              <button type="button" className="btn btn-primary" onClick={() => void go()}>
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
                    <b>{tier.name}</b> <span>{tier.jobs.includes('edit') ? `${t('aiCanMake')} + ${t('aiCanEdit')}` : t('aiCanMake')}</span> <em>{state}</em>
                  </li>
                );
              })}
            </ol>
          </details>
        </div>

        <div className="preview-box ai-out" aria-live="polite">
          {busy && active && (
            <p className="ai-working">
              <span className="ai-dot" aria-hidden /> {fill(t('aiTrying'), { name: active.name })}
            </p>
          )}
          {!busy && !result && !error && <p className="hint">{t('toolShootAiDesc')}</p>}
          {banners.map((b, i) => (
            <Notice key={i} kind="info">
              {b}
            </Notice>
          ))}
          {translated && <Notice kind="info">{t('aiTranslated')}</Notice>}
          {error && <Notice kind="error">{t(error)}</Notice>}
          {result && (
            <>
              <img className="ai-result" src={result.url} alt={t('aiResultAlt')} />
              <div className="ai-badge">
                <span>{t('aiActive')}</span> <b>{result.name}</b>
              </div>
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
              <span>{t('aiActive')}</span> <b>{active.name}</b>
            </div>
          )}
        </div>
      </div>
    </ToolPage>
  );
}
