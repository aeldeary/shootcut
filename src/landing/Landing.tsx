import React, { useEffect, useMemo, useState } from 'react';
import { useI18n } from '../i18n';
import { cats, tools, studios, t, type Cat } from './data';
import { TOOLS } from '../lib/tools';
import './landing.css';

const logo = './logo.svg';

function scrollToId(id: string) {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

const col: Record<Cat, string> = { pdf: '#d71920', img: '#e8590c', vid: '#7048e8', aud: '#7048e8', doc: '#1c7ed6', eng: '#0ca678' };
const icon: Record<Cat, string> = { pdf: '▤', img: '◩', vid: '▶', aud: '♪', doc: '▦', eng: '△' };
const sCol = ['#7048e8', '#d71920', '#e8590c', '#1c7ed6', '#d71920', '#0ca678'];
const FEATURED = ['optimize', 'merge', 'fill-sign', 'img-compress', 'img-transparent', 'vid-compress', 'vid-trim', 'vid-gif'];
const PREVIEW = 4;
const catOf = (c: Cat): Cat => (c === 'aud' ? 'vid' : c);
const clips: [number, number, string][] = [[2, 30, '#d71920'], [34, 22, '#e8590c'], [58, 38, '#7048e8'], [8, 40, '#1c7ed6'], [52, 30, '#0ca678'], [0, 18, '#d71920'], [24, 44, '#7048e8']];

export function Landing() {
    const { lang } = useI18n();
    const [q, setQ] = useState('');
    const [openCat, setOpenCat] = useState<Cat | null>(null);
    const [more, setMore] = useState<Record<string, boolean>>({});
    const [open, setOpen] = useState<number | null>(0);
    const [prog, setProg] = useState(0);
    const L = t[lang];
    const ar = lang === 'ar';
    useEffect(() => { const i = setInterval(() => setProg((p) => (p >= 100 ? 0 : p + 2)), 90); return () => clearInterval(i); }, []);
    const list = useMemo(() => tools.filter((x) => q !== '' && (x.en + x.ar + x.d + x.da).toLowerCase().includes(q.toLowerCase())), [q]);
    const S = ar
        ? { top: 'الأكثر استخدامًا', of: 'من 58', bySec: 'كل الأدوات حسب القسم', n: (k: number) => (k === 1 ? 'أداة واحدة' : k === 2 ? 'أداتان' : k <= 10 ? `${k} أدوات` : `${k} أداة`), rest: (k: number) => `عرض الـ${k} الباقية`, less: 'عرض أقل' }
        : { top: 'Most used', of: 'of 58', bySec: 'All tools by section', n: (k: number) => (k === 1 ? '1 tool' : `${k} tools`), rest: (k: number) => `Show the other ${k}`, less: 'Show less' };
    const Row = ({ x }: { x: (typeof tools)[number] }) => {
        const Icon = TOOLS.find((d) => d.id === x.id)?.icon;
        return <a href={'#/' + x.id} className="sc-lrow" style={{ '--c': col[x.c] } as React.CSSProperties}>
            <span className="sc-li">{Icon ? <Icon size={18} aria-hidden /> : icon[x.c]}</span><b>{ar ? x.ar : x.en}</b><em>{ar ? '←' : '→'}</em>
        </a>;
    };
    const ticker = tools.map((x) => (ar ? x.ar : x.en));
    return <div className="sc" dir={ar ? 'rtl' : 'ltr'} lang={lang}>
        <section className="sc-hero" id="top">
            <span className="sc-blob b1" /><span className="sc-blob b2" /><span className="sc-blob b3" />
            <div className="sc-hero-in">
                <div className="sc-hero-txt">
                    <span className="sc-pill"><i />{L.pill}</span>
                    <h1><span>{L.h1a}</span><em>{L.h1b}</em></h1>
                    <p>{L.sub}</p>
                    <div className="sc-ctas"><button type="button" className="sc-btn" onClick={() => scrollToId('tools')}>{L.cta2}</button><a className="sc-btn sc-btn-ai" href="#/shootcut-ai">✦ {L.aiCta}</a><button type="button" className="sc-btn sc-white" onClick={() => scrollToId('privacy')}>{L.privH}</button></div>
                </div>
                <div className="sc-stage" aria-hidden="true">
                    <div className="sc-sticker st1"><b>{ar ? 'مجاني' : 'FREE'}</b><small>{ar ? 'دائماً' : 'always'}</small></div>
                    <div className="sc-sticker st2"><b dir="ltr">0 B</b><small>{ar ? 'مرفوع' : 'uploaded'}</small></div>
                    <div className="sc-win">
                        <div className="sc-win-bar"><span /><span /><span /><b>{ar ? 'ضغط الفيديو' : 'Compress video'}</b></div>
                        <div className="sc-win-body">
                            <div className="sc-file"><div className="sc-play">▶</div><div><b dir="ltr">holiday-4k.mov</b><small dir="ltr">1.8 GB → 142 MB</small></div></div>
                            <div className="sc-bar"><div style={{ width: `${prog}%` }} /></div>
                            <div className="sc-row"><span>{ar ? 'يعمل على جهازك' : 'Running on your device'}</span><b dir="ltr">{prog}%</b></div>
                            <div className="sc-tl" dir="ltr">
                                {clips.map(([l, w, c], i) => <div key={i} className="sc-track"><i style={{ left: `${l}%`, width: `${w}%`, background: c }} /></div>)}
                                <u style={{ left: `${prog}%` }} />
                            </div>
                        </div>
                    </div>
                </div>
            </div>
            <div className="sc-stats">{L.stats.map(([a, b], i) => <div key={b} style={{ '--c': ['#d71920', '#7048e8', '#1c7ed6', '#0ca678'][i] } as React.CSSProperties}><b dir="ltr">{a}</b><span>{b}</span></div>)}</div>
        </section>

        <div className="sc-marq" dir="ltr" aria-hidden="true"><div>{[...ticker, ...ticker].map((x, i) => <span key={i}>{x}<i>✦</i></span>)}</div></div>

        <section className="sc-sec sc-ai" id="ai">
            <a href="#/shootcut-ai" className="sc-ai-card">
                <div className="sc-ai-txt">
                    <span className="sc-ai-tag">{L.aiTag}</span>
                    <h2>{L.aiH}</h2>
                    <p>{L.aiS}</p>
                    <ul>{L.aiPts.map((p) => <li key={p}><i>✦</i>{p}</li>)}</ul>
                    <span className="sc-btn sc-btn-lg sc-btn-ai">{L.aiCta} {ar ? '←' : '→'}</span>
                </div>
                <div className="sc-ai-art" aria-hidden="true"><b>✦</b><i /><i /><i /><span dir="ltr">AI</span></div>
            </a>
        </section>

        <section className="sc-sec" id="tools">
            <div className="sc-head"><h2>{L.toolsH}</h2><p>{L.toolsS}</p></div>
            <label className="sc-search"><span>⌕</span><input id="tool-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={L.searchPh} aria-label={L.searchPh} /></label>
            {q !== '' ? <div className="sc-lgrid">
                {list.map((x) => <Row key={x.id} x={x} />)}
                {list.length === 0 && <p className="sc-none">{L.none}</p>}
            </div> : <>
                <h3 className="sc-sub">{S.top}<small>{FEATURED.length} {S.of}</small></h3>
                <div className="sc-feat">
                    {FEATURED.map((id) => {
                        const x = tools.find((y) => y.id === id)!;
                        const Icon = TOOLS.find((d) => d.id === id)?.icon;
                        return <a href={'#/' + id} className="sc-ft" key={id} style={{ '--c': col[x.c] } as React.CSSProperties}>
                            <span className="sc-li">{Icon ? <Icon size={20} aria-hidden /> : icon[x.c]}</span><b>{ar ? x.ar : x.en}</b>
                        </a>;
                    })}
                </div>
                <h3 className="sc-sub">{S.bySec}</h3>
                <div className="sc-accs">
                    {[0, 1].map((col2) => <div className="sc-accol" key={col2}>{cats.filter((_, ci) => ci % 2 === col2).map((c) => {
                        const all = tools.filter((x) => catOf(x.c) === c.id).sort((p, q2) => Number(FEATURED.includes(q2.id)) - Number(FEATURED.includes(p.id)));
                        const isOpen = openCat === c.id;
                        const full = !!more[c.id];
                        const shown = full ? all : all.slice(0, PREVIEW);
                        return <div className={'sc-ac' + (isOpen ? ' open' : '')} key={c.id} style={{ '--c': col[c.id] } as React.CSSProperties}>
                            <button type="button" aria-expanded={isOpen} onClick={() => setOpenCat(isOpen ? null : c.id)}><i />{ar ? c.ar : c.en}<small>{S.n(all.length)}</small><span>{isOpen ? '−' : '+'}</span></button>
                            {isOpen && <div className="sc-ac-body">
                                {shown.map((x) => <Row key={x.id} x={x} />)}
                                {all.length > PREVIEW && <button type="button" className="sc-more" onClick={() => setMore({ ...more, [c.id]: !full })}>{full ? S.less : `${S.rest(all.length - PREVIEW)} +`}</button>}
                            </div>}
                        </div>;
                    })}</div>)}
                </div>
            </>}
        </section>

        <section className="sc-band sc-yellow" id="studios">
            <div className="sc-wrap">
                <div className="sc-head"><h2>{L.studiosH}</h2><p>{L.studiosS}</p></div>
                <div className="sc-studios">
                    {studios.map((s, i) => <a href={'#/studio/' + s.id} className="sc-studio" key={s.en} style={{ '--c': sCol[i] } as React.CSSProperties}>
                        <span className="sc-num">0{i + 1}</span><h3>{ar ? s.ar : s.en}</h3><p>{ar ? s.da : s.d}</p><small>{s.n} {L.apps}</small>
                    </a>)}
                </div>
            </div>
        </section>

        <section className="sc-sec" id="privacy">
            <div className="sc-head"><h2>{L.privH}</h2><p>{L.privS}</p></div>
            <div className="sc-vs">
                {L.priv.map((col2, k) => <div key={k} className={'sc-vcol ' + (k ? 'good' : 'bad')}>
                    <h3>{col2[0]}</h3>
                    <ol>{col2.slice(1).map((s, i) => <li key={i}><span>{k ? '✓' : '✕'}</span>{s}</li>)}</ol>
                </div>)}
            </div>
        </section>

        <section className="sc-sec sc-faq">
            <div className="sc-head"><h2>{L.faqH}</h2></div>
            <div className="sc-acc">
                {L.faq.map(([a, b], i) => <div key={a} className={open === i ? 'open' : ''} style={{ '--c': sCol[i % 6] } as React.CSSProperties}>
                    <button type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>{a}<i>{open === i ? '−' : '+'}</i></button>
                    {open === i && <p>{b}</p>}
                </div>)}
            </div>
        </section>

        <section className="sc-end"><img src={logo} alt="" /><h2>{L.endH}</h2><button type="button" className="sc-btn sc-btn-lg" onClick={() => scrollToId('tools')}>{L.cta2}</button></section>

    </div>;
}
