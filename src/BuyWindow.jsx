import { Fragment, useState, useEffect, useMemo, useCallback } from "react";
import {
  T, sliceByTf, TimeframeBar, ZoomSlider, useZoom, TitleBar, SubTabs, InfoBox, StatCell,
} from "./App.jsx";
import { useWidth, SectionTitle, SignalChart, th, td, pct, pctColor } from "./BreadthThrustV1.jsx";

// ═══════════════════════════════════════════════════════════════
// BUY WINDOW page, version 2 (22 December 2026): buy window + clean dips — opened with ?view=window
// Data: data/datasets/btd_window.json (market-dashboard, compute_buy_window_json.py) via /api/window
// CLEAN = fear gap (z of VIX minus z of MOVE, 756 sessions) of 1 or more, and WTI below its level on the day of the last S&P 500 high
// ═══════════════════════════════════════════════════════════════
const TABS = ["LIVE", "SIGNALS", "FINDINGS"];
const H_KEYS = ["1W", "1M", "3M", "6M", "1Y"];
const BUYS = [1, 2, 3, 4];
const FILTERS = { "ALL PURCHASES": BUYS, "TIER 1": [1], "TIER 2": [2], "TIER 3": [3], "TIER 4": [4], SKIPPED: [0], "PANIC DAYS": [5] };
const TIERS = {
  1: { name: "HIGH CONVICTION", color: T.green, act: "A full tranche (the cash you set aside for one dip). Best held 3 to 12 months." },
  2: { name: "STRONG", color: T.cyan, act: "Half a tranche, for 1 to 12 months." },
  3: { name: "TACTICAL", color: T.purple, act: "A quarter of a tranche, for up to 6 months." },
  4: { name: "CLEAN DIP", color: T.amber, act: "A quarter of a tranche, for up to 6 months. The newest rule: treat it as unproven." },
  0: { name: "SKIP", color: T.dim, act: "Do not add. These dips earned less than an average day." },
  5: { name: "PANIC DAY", color: T.red, act: "No purchase by itself. It opens the window." },
};
const day = (d) => d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—";
const fmt = (v) => v == null ? "—" : Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2);
const num = (v) => v == null ? "—" : v.toLocaleString("en-US", { maximumFractionDigits: 0 });
const pc = (v) => v == null ? "—" : `${Math.round(v * 100)}%`;
const PAD = { l: 44, r: 32 };
const plain = (v, d = 1) => v == null ? "—" : `${(v * 100).toFixed(d)}%`;

function useNarrow(limit = 700) {
  const [narrow, setNarrow] = useState(window.innerWidth < limit);
  useEffect(() => {
    const f = () => setNarrow(window.innerWidth < limit);
    window.addEventListener("resize", f);
    return () => window.removeEventListener("resize", f);
  }, [limit]);
  return narrow;
}

// S&P 500 (log), buy window as shaded bands, one marker per event
function WindowChart({ dates, spx, win, gap, oil, marks, hover, setHover, height = 400 }) {
  const [ref, W] = useWidth(600);
  const n = dates.length;
  if (n < 2) return null;
  const top = 4, H = height - top - 6;
  const xS = (i) => PAD.l + (i / (n - 1)) * (W - PAD.l - PAD.r);
  const ok = spx.filter((v) => v != null && v > 0);
  const lo = Math.log(Math.min(...ok)) - 0.05, hi = Math.log(Math.max(...ok)) + 0.04;
  const y = (v) => (!v || v <= 0) ? null : top + H - ((Math.log(v) - lo) / (hi - lo)) * H;
  let path = "";
  const bands = [], pts = [];
  for (let i = 0; i < n; i++) {
    const yy = y(spx[i]);
    if (yy != null) {
      path += (path ? "L" : "M") + `${xS(i).toFixed(1)},${yy.toFixed(1)}`;
      if (marks[dates[i]]) pts.push({ x: xS(i), y: yy, t: marks[dates[i]].tier });
    }
    if (win[i]) {
      const last = bands[bands.length - 1];
      if (last && last.to === i - 1 && last.k === win[i]) last.to = i; else bands.push({ from: i, to: i, k: win[i] });
    }
  }
  const ticks = [lo, (lo + hi) / 2, hi].map((v) => ({ y: top + H - ((v - lo) / (hi - lo)) * H, label: Math.exp(v).toFixed(0) }));
  const move = (e) => {
    const r = ref.current?.getBoundingClientRect(); if (!r) return;
    const i = Math.round(((e.clientX - r.left - PAD.l) / (W - PAD.l - PAD.r)) * (n - 1));
    if (i >= 0 && i < n) setHover(i);
  };
  const on = hover != null && hover < n, hx = on ? xS(hover) : null, hm = on ? marks[dates[hover]] : null;
  return (
    <div ref={ref} style={{ position: "relative", width: "100%" }} onMouseMove={move} onMouseLeave={() => setHover(null)}>
      <svg width={W} height={height} style={{ display: "block" }}>
        {bands.map((b) => <rect key={b.from} x={xS(b.from)} y={top} width={Math.max(1.5, xS(b.to) - xS(b.from))} height={H} fill={b.k === 2 ? "rgba(0,200,83,0.13)" : "rgba(0,188,212,0.13)"} />)}
        {ticks.map((l, i) => <line key={i} x1={PAD.l} x2={W - PAD.r} y1={l.y} y2={l.y} stroke="rgba(255,255,255,0.03)" />)}
        <path d={path} fill="none" stroke={T.bright} strokeWidth={1.2} />
        {pts.filter((p) => !BUYS.includes(p.t)).map((p, i) => <circle key={i} cx={p.x} cy={p.t === 0 ? p.y + 6 : p.y} r={p.t === 0 ? 2 : 3} fill={p.t === 0 ? "none" : T.bg} stroke={TIERS[p.t].color} strokeWidth={p.t === 0 ? 0.8 : 1.4} />)}
        {pts.filter((p) => BUYS.includes(p.t)).map((p, i) => { const s = p.t === 3 ? 3.4 : 5; return <polygon key={i} points={`${p.x},${p.y - s * 1.5} ${p.x - s},${p.y + 1.5} ${p.x + s},${p.y + 1.5}`} fill={TIERS[p.t].color} stroke={T.bg} strokeWidth={0.8} />; })}
        {ticks.map((l, i) => <text key={i} x={PAD.l - 4} y={l.y + 3} fill={T.dim} fontSize={8} textAnchor="end" fontFamily={T.font}>{l.label}</text>)}
        {on && <line x1={hx} x2={hx} y1={top} y2={height} stroke="rgba(255,255,255,0.15)" strokeWidth={0.5} />}
      </svg>
      {on && (
        <div style={{ position: "absolute", left: Math.max(0, Math.min(hx + 10, W - 230)), top, background: "rgba(10,10,12,0.94)", border: `1px solid ${T.borderBright}`, padding: "5px 8px", pointerEvents: "none", zIndex: 10, fontFamily: T.font, fontSize: 9, lineHeight: 1.5 }}>
          <div style={{ color: T.dim }}>{dates[hover]}</div>
          <div style={{ color: T.bright }}>S&P 500 {spx[hover]?.toLocaleString("en-US", { maximumFractionDigits: 1 })}</div>
          <div style={{ color: gap[hover] >= 1 ? T.green : T.dim }}>FEAR GAP {gap[hover] == null ? "—" : gap[hover].toFixed(2)}</div>
          <div style={{ color: oil[hover] < 0 ? T.green : T.dim }}>OIL SINCE THE HIGH {pct(oil[hover])}</div>
          <div style={{ color: win[hover] ? (win[hover] === 2 ? T.green : T.cyan) : T.dim }}>WINDOW {win[hover] === 2 ? "OPEN AFTER THRUST" : win[hover] === 1 ? "OPEN AFTER PANIC" : "CLOSED"}</div>
          {hm && <div style={{ color: TIERS[hm.tier].color }}>{hm.kind} · {BUYS.includes(hm.tier) ? `TIER ${hm.tier} ` : ""}{TIERS[hm.tier].name}</div>}
        </div>
      )}
    </div>
  );
}

// Fear gap under the price chart, same time axis. Filled where it is 1 or more; the strip marks clean days (oil below its level at the high as well)
function GapChart({ dates, gap, oil, need, hover, setHover, height = 130 }) {
  const [ref, W] = useWidth(600);
  const n = dates.length;
  if (n < 2) return null;
  const top = 12, H = height - top - 24, lo = -4, hi = 5;
  const xS = (i) => PAD.l + (i / (n - 1)) * (W - PAD.l - PAD.r);
  const y = (v) => top + H - ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * H;
  const bw = Math.max(1, (W - PAD.l - PAD.r) / n);
  let path = "", pen = "M";
  for (let i = 0; i < n; i++) { if (gap[i] == null) { pen = "M"; continue; } path += `${pen}${xS(i).toFixed(1)},${y(gap[i]).toFixed(1)}`; pen = "L"; }
  const labels = [];
  for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 6))) labels.push(i);
  const move = (e) => {
    const r = ref.current?.getBoundingClientRect(); if (!r) return;
    const i = Math.round(((e.clientX - r.left - PAD.l) / (W - PAD.l - PAD.r)) * (n - 1));
    if (i >= 0 && i < n) setHover(i);
  };
  const on = hover != null && hover < n;
  return (
    <div ref={ref} style={{ width: "100%" }} onMouseMove={move} onMouseLeave={() => setHover(null)}>
      <svg width={W} height={height} style={{ display: "block" }}>
        <text x={PAD.l} y={9} fill={T.dim} fontSize={8} fontFamily={T.font} letterSpacing={0.5}>FEAR GAP: VIX MINUS MOVE, IN STANDARD DEVIATIONS</text>
        <line x1={PAD.l} x2={W - PAD.r} y1={y(0)} y2={y(0)} stroke="rgba(255,255,255,0.08)" />
        <line x1={PAD.l} x2={W - PAD.r} y1={y(need)} y2={y(need)} stroke="rgba(0,200,83,0.45)" strokeDasharray="2,4" />
        {gap.map((g, i) => g >= need && <rect key={i} x={xS(i) - bw / 2} y={y(g)} width={bw} height={y(need) - y(g)} fill="rgba(0,200,83,0.45)" />)}
        {gap.map((g, i) => g >= need && oil[i] < 0 && <rect key={i} x={xS(i) - bw / 2} y={top + H + 2} width={bw} height={4} fill={T.green} />)}
        <path d={path} fill="none" stroke="#8a8f9c" strokeWidth={0.9} />
        {[need, 0, -4, 4].map((v) => <text key={v} x={PAD.l - 4} y={y(v) + 3} fill={v === need ? T.green : T.dim} fontSize={8} textAnchor="end" fontFamily={T.font}>{v}</text>)}
        {labels.map((i) => <text key={i} x={xS(i)} y={height - 4} fill={T.dim} fontSize={8} textAnchor="middle" fontFamily={T.font}>{new Date(dates[i]).toLocaleDateString("en-US", { year: "2-digit", month: "short" })}</text>)}
        {on && <line x1={xS(hover)} x2={xS(hover)} y1={0} y2={top + H + 6} stroke="rgba(255,255,255,0.15)" strokeWidth={0.5} />}
      </svg>
    </div>
  );
}

function verdict(data) {
  const w = data.now, m = w.macro, t = w.tierToday, thrust = w.open && w.openedBy === "THRUST";
  if (BUYS.includes(t)) return { color: TIERS[t].color, head: `BUY SIGNAL · TIER ${t}`, text: `${w.dipToday.length ? `Today: ${w.dipToday.join(", ")}. ` : ""}${TIERS[t].act} Buy at the next close.` };
  const why = [!m.gapOk && `the fear gap is ${fmt(m.gap)} and has to be ${m.gapMin} or more`, !m.oilOk && `oil is above its level of ${day(m.highDate)}`].filter(Boolean).join(", and ");
  if (!m.known) return { color: T.red, head: "NO READING", text: `${m.oilChange == null ? "The oil price" : "The VIX or MOVE"} is missing for the last session, so the macro question cannot be answered today.` };
  if (t === 5) return { color: T.amber, head: "PANIC DAY", text: `The stress gauges reached their extremes close to the high. That opens the window for ${data.rule.window} sessions. It is not a purchase by itself: the next BTD trigger or ten-day low counts if it is clean.` };
  if (w.dipToday.length) return { color: T.dim, head: "SKIP THIS DIP", text: `Today: ${w.dipToday.join(", ")}. ${w.open && w.dipToday.every((x) => x.startsWith("first close")) ? "While the window is open only BTD triggers and ten-day lows count." : `It is not clean: ${why}.`}` };
  const lows = `a BTD trigger, or a close below ${num(w.nextLow)} (ten-day low)${!w.open && w.fivePercentLevel ? `, or the first close below ${num(w.fivePercentLevel)} (5% off the high)` : ""}`;
  if (thrust) return { color: T.green, head: "NO DIP TODAY", text: `A thrust is live, so the next dip counts without the macro question: ${lows}.` };
  if (m.clean) return { color: T.green, head: "CLEAN, WAITING FOR A DIP", text: `The next dip signal would count: ${lows}.` };
  return { color: T.dim, head: "NO PURCHASE TODAY", text: `No dip signal, and not clean: ${why}. The next dip counts only if it is clean, or after a breadth thrust.${m.gapOk ? "" : ` With MOVE where it is, the VIX would have to be ${fmt(m.vixNeeded)} or more.`}` };
}

function TodayPanel({ data }) {
  const w = data.now, m = w.macro, v = verdict(data);
  const yes = (on) => ({ text: on ? "YES" : "NO", color: on ? T.green : T.dim });
  const rel = (z) => z == null ? "—" : `${Math.abs(z).toFixed(2)} ${z >= 0 ? "above" : "below"}`;
  const line = (label, value, color, text) => (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "3px 0", borderTop: `1px solid ${T.border}` }}>
      <span style={{ color: T.dim }}>{label}{text && <><br /><span style={{ color: T.text }}>{text}</span></>}</span>
      <span style={{ color, fontWeight: 700, letterSpacing: 0.5, whiteSpace: "nowrap" }}>{value}</span>
    </div>
  );
  const of = (d) => d && d !== data.asOf ? ` of ${day(d)}` : "";      // the MOVE of the day can arrive after the first evening run
  const g = yes(m.gapOk), o = yes(m.oilOk), c = yes(m.clean);
  return (
    <div style={{ margin: "6px 8px", padding: "8px 10px", background: T.bgPanel, border: `1px solid ${T.border}`, fontSize: 9, lineHeight: 1.7 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: v.color === T.dim ? T.bright : v.color, letterSpacing: 0.8 }}>{v.head}</div>
      <div style={{ color: T.text, fontSize: 10, lineHeight: 1.6, margin: "2px 0 8px" }}>{v.text}</div>
      {line(`1 · FEAR ONLY IN STOCKS? Gap ${fmt(m.gap)}, needs ${m.gapMin}`, g.text, g.color, `VIX ${fmt(m.vix)}${of(m.vixDate)} is ${rel(m.zVix)} its three-year average, MOVE ${fmt(m.move)}${of(m.moveDate)} is ${rel(m.zMove)} (standard deviations)`)}
      {line(`2 · OIL BELOW ITS LEVEL AT THE LAST HIGH? ${pct(m.oilChange)}`, o.text, o.color, `$${m.oil?.toFixed(2)} (price of ${day(m.oilDate)}${m.oilSource === "EIA" ? "" : ", futures"}) against $${m.oilAtHigh?.toFixed(2)} on ${day(m.highDate)}`)}
      {line("CLEAN: 1 AND 2", c.text, c.color, null)}
      {line("BUY WINDOW", w.open ? "OPEN" : "CLOSED", w.open ? T.green : T.dim, w.open ? `${w.openedBy.toLowerCase()} on ${day(w.openedOn)}, closes on ${day(w.closes)} (${w.sessionsLeft} sessions left)` : "opens after a breadth thrust or a panic near the highs")}
      {line("LAST PURCHASE SIGNAL", w.lastBuy ? `TIER ${w.lastBuy.tier}` : "—", w.lastBuy ? TIERS[w.lastBuy.tier].color : T.dim, w.lastBuy ? `${day(w.lastBuy.date)} at ${num(w.lastBuy.spx)}, fear gap ${fmt(w.lastBuy.gap)}` : null)}
      {line("52-WEEK HIGH", pct(w.belowHigh), pctColor(w.belowHigh), `${day(w.highDate)}, ${w.sessionsSinceHigh} sessions ago`)}
      {line("BREADTH THRUST SCORE", `${w.thrustScore} / 4`, w.thrustScore >= 2 ? T.green : T.dim, "2 is a confirmation: tier 1, and it opens the window")}
      {line("STRESS GAUGES AT AN EXTREME", `${w.panicGauges} / ${w.availableGauges}`, w.panicGauges >= w.needGauges ? T.amber : T.dim, `${w.needGauges} make a panic day if the high is less than ${data.rule.fresh} sessions old`)}
    </div>
  );
}

function GaugeRow({ num: no, g, data }) {
  const [open, setOpen] = useState(false);
  const [tf, setTf] = useState("5Y");
  const none = useMemo(() => g.values.map(() => null), [g]);
  const { dates: d, arrays: [px, val, up, lo] } = useMemo(() => sliceByTf(data.gaugeDates, [data.gaugeSpx, g.values, g.uppers, none], tf), [data, g, none, tf]);
  const { zoomStart, zoomEnd, setZoom } = useZoom(d.length);
  const z = (a) => a.slice(zoomStart, zoomEnd + 1);
  const p = g.percentile;
  return (
    <div style={{ background: open ? T.bgCard : "transparent", borderBottom: `1px solid ${T.border}` }}>
      <div onClick={() => setOpen(!open)} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "7px 8px 7px 0", cursor: "pointer", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
          <span style={{ width: 16, height: 16, borderRadius: 2, background: T.border, color: T.text, fontSize: 9, fontWeight: 700, flex: "0 0 auto", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>{no}</span>
          <span style={{ fontSize: 10, color: open ? T.bright : T.text, fontWeight: 500 }}>{g.name}</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flex: "0 0 auto" }}>
          <span style={{ fontSize: 9, color: T.dim }}><span style={{ color: T.bright }}>{fmt(g.value)}</span> / {fmt(g.extreme)}</span>
          <span style={{ width: 70, height: 6, background: T.border, position: "relative", display: "inline-block" }}>
            <span style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${Math.round((p || 0) * 100)}%`, background: g.active ? T.amber : p >= 0.8 ? T.orange : T.dim }} />
          </span>
          <span style={{ fontSize: 9, color: g.active ? T.amber : T.dim, width: 26, textAlign: "right" }}>{p == null ? "—" : Math.round(p * 100)}</span>
          <span style={{ fontSize: 8, fontWeight: 700, letterSpacing: 0.8, width: 52, textAlign: "center", padding: "2px 0", color: g.active ? T.amber : T.dim, border: `1px solid ${g.active ? T.amber + "66" : T.border}`, background: g.active ? T.amber + "18" : "transparent" }}>{g.active ? "EXTREME" : "NORMAL"}</span>
          <span style={{ color: T.dim, fontSize: 10 }}>{open ? "▾" : "▸"}</span>
        </div>
      </div>
      {open && (
        <div style={{ padding: "0 8px 10px" }}>
          <div style={{ fontSize: 9, color: T.dim, lineHeight: 1.6, marginBottom: 6 }}><span style={{ color: T.orange }}>RULE: </span>at or above its own 97.5th percentile of the last five years (the dashed line), within the last five sessions. Last extreme {day(g.lastExtreme)}. Reading of {day(g.valueDate)}.</div>
          <div style={{ marginBottom: 4 }}><TimeframeBar value={tf} onChange={setTf} count={zoomEnd - zoomStart + 1} /></div>
          <SignalChart dates={z(d)} spx={z(px)} values={z(val)} uppers={z(up)} lowers={z(lo)} events={[]} label={g.name.toUpperCase()} color={T.amber} height={300} />
          <ZoomSlider totalCount={d.length} zoomStart={zoomStart} zoomEnd={zoomEnd} onChange={setZoom} dates={d} />
        </div>
      )}
    </div>
  );
}

const Heads = ({ names, left = [] }) => <thead><tr style={{ borderBottom: `1px solid ${T.border}` }}>{names.map((h, i) => <th key={h} style={{ ...th(i === 0 || left.includes(h) ? "left" : "right"), ...(left.includes(h) ? { paddingLeft: 14 } : {}) }}>{h}</th>)}</tr></thead>;
const table = { width: "100%", borderCollapse: "collapse", fontSize: 9, fontFamily: T.font };
const txt = (color) => ({ ...td("left", color), paddingLeft: 14, whiteSpace: "nowrap" });

function LiveView({ data }) {
  const [tf, setTf] = useState("10Y");
  const [hover, setHover] = useState(null);
  const narrow = useNarrow();
  const cols = narrow ? [["1M", "m1"], ["6M", "m6"]] : [["1W", "w1"], ["1M", "m1"], ["3M", "m3"], ["6M", "m6"], ["1Y", "m12"]];
  const s = useMemo(() => {
    const c = data.series;
    const { dates, arrays: [spx, win, gap, oil] } = sliceByTf(c.dates, [c.spx, c.window, c.gap, c.oil], tf);
    return { dates, spx, win, gap, oil };
  }, [data, tf]);
  const marks = useMemo(() => Object.fromEntries(data.events.map((e) => [e.date, e])), [data]);
  const { zoomStart, zoomEnd, setZoom } = useZoom(s.dates.length);
  const z = (a) => a.slice(zoomStart, zoomEnd + 1);
  const d = data.study.days;
  const cut = { dates: z(s.dates), gap: z(s.gap), oil: z(s.oil), hover, setHover };
  return (
    <>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "6px 0", borderBottom: `1px solid ${T.border}`, flexWrap: "wrap", gap: 8 }}>
        <div style={{ fontSize: 9, color: T.dim, lineHeight: 1.7 }}>
          {BUYS.map((k) => <span key={k}><span style={{ color: TIERS[k].color }}>▲</span> Tier {k}&nbsp;&nbsp;</span>)}
          <span style={{ color: T.red }}>○</span> panic day&nbsp;&nbsp;<span>○</span> skipped dip&nbsp;&nbsp;
          <span style={{ color: T.green }}>█</span> window after a thrust&nbsp;&nbsp;<span style={{ color: T.cyan }}>█</span> after a panic
        </div>
        <div style={{ overflowX: "auto", maxWidth: "100%" }}><TimeframeBar value={tf} onChange={setTf} count={narrow ? null : zoomEnd - zoomStart + 1} /></div>
      </div>
      <div style={{ display: "flex", flex: 1, minHeight: 0, flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 55%", minWidth: 320, maxWidth: "100%", borderRight: narrow ? "none" : `1px solid ${T.border}` }}>
          {narrow && <><SectionTitle right={`Close of ${day(data.asOf)}`}>TODAY</SectionTitle><TodayPanel data={data} /></>}
          <SectionTitle>CLEAN DIPS AND THE BUY WINDOW</SectionTitle>
          <InfoBox>
            <span style={{ color: T.orange, fontWeight: 600 }}>How to read this: </span>
            before buying a dip, ask one question: is the fear only in stocks, or in bonds too? A dip is clean when the VIX is at least one standard deviation more stretched than MOVE, and oil is below its level at the last S&P 500 high.
            Since 1992 the index, when 3% or more below its high, gained {plain(d.clean6)} in six months on clean days and {plain(d.other6)} on all others. After a breadth thrust the question is not needed. Plan with half the historical edge.
          </InfoBox>
          <div style={{ background: T.bgPanel }}>
            <WindowChart {...cut} spx={z(s.spx)} win={z(s.win)} marks={marks} height={380} />
            <GapChart {...cut} need={data.rule.gapMin} />
          </div>
          <div style={{ padding: "0 8px" }}><ZoomSlider totalCount={s.dates.length} zoomStart={zoomStart} zoomEnd={zoomEnd} onChange={setZoom} dates={s.dates} /></div>
          <SectionTitle right="S&P 500 return from the next close, average 1992 to 2026">WHAT HISTORY SAYS, AND WHAT TO DO</SectionTitle>
          <div style={{ padding: "4px 8px 8px", overflowX: "auto" }}>
            <table style={table}>
              <Heads names={["TIER", "A YEAR", ...cols.map((c) => c[0]), narrow ? "UP 6M" : "UP AFTER 6M", "WORST 6M"]} />
              <tbody>
                {data.study.tiers.map((r) => (
                  <Fragment key={r.tier}>
                    <tr style={{ background: data.now.tierToday === r.tier ? "rgba(240,184,0,0.06)" : "transparent" }}>
                      <td style={{ ...td("left", TIERS[r.tier].color), whiteSpace: "nowrap" }}>{r.tier ? `${r.tier} ` : ""}{TIERS[r.tier].name}</td>
                      <td style={td()}>{r.perYear.toFixed(1)}</td>
                      {cols.map(([, k]) => <td key={k} style={td("right", pctColor(r[k]))}>{pct(r[k])}</td>)}
                      <td style={td("right", T.bright)}>{pc(r.up6)}</td>
                      <td style={td("right", pctColor(r.worst6))}>{pct(r.worst6)}</td>
                    </tr>
                    <tr style={{ borderBottom: `1px solid ${T.border}` }}>
                      <td colSpan={cols.length + 4} style={{ ...td("left", T.dim), paddingTop: 0, lineHeight: 1.5 }}>{r.what}. <span style={{ color: T.text }}>{TIERS[r.tier].act}</span></td>
                    </tr>
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div style={{ flex: "1 1 40%", minWidth: 320, overflow: "auto" }}>
          {!narrow && <><SectionTitle right={`Close of ${day(data.asOf)}`}>TODAY</SectionTitle><TodayPanel data={data} /></>}
          <SectionTitle right="Value / extreme · five-year percentile · click to expand">STRESS GAUGES BEHIND THE PANIC DAY</SectionTitle>
          <div>{data.gauges.map((g, i) => <GaugeRow key={g.id} num={i + 1} g={g} data={data} />)}</div>
        </div>
      </div>
    </>
  );
}

function HistoryView({ data }) {
  const names = Object.keys(FILTERS);
  const [only, setOnly] = useState(names[0]);
  const rows = data.events.filter((r) => FILTERS[only].includes(r.tier));
  const avg = (k, t) => { const v = data.events.filter((r) => t.includes(r.tier)).map((r) => r[k]).filter((x) => x != null); return v.length ? { m: v.reduce((a, c) => a + c, 0) / v.length, up: v.filter((x) => x > 0).length / v.length, n: v.length } : { m: null, up: null, n: 0 }; };
  const a = avg("3M", BUYS), b = avg("6M", BUYS), c = avg("6M", [4]), d = avg("6M", [0]);
  return (
    <>
      <div style={{ display: "flex", gap: 6, padding: "8px 0", flexWrap: "wrap" }}>
        <StatCell label="ALL PURCHASES, 3M" value={pct(a.m)} color={pctColor(a.m)} sub={`${a.n} signals since 1992, ${pc(a.up)} higher`} />
        <StatCell label="ALL PURCHASES, 6M" value={pct(b.m)} color={pctColor(b.m)} sub={`${pc(b.up)} higher`} />
        <StatCell label="TIER 4 ALONE, 6M" value={pct(c.m)} color={pctColor(c.m)} sub={`${c.n} clean dips, ${pc(c.up)} higher`} />
        <StatCell label="SKIPPED DIPS, 6M" value={pct(d.m)} color={pctColor(d.m)} sub={`${d.n} dips, ${pc(d.up)} higher`} />
        <StatCell label="ANY DAY, 6M" value={pct(data.baseline["6M"])} color={T.text} sub="average since 1992" />
      </div>
      <div style={{ padding: "0 0 8px", overflowX: "auto" }}><SubTabs tabs={names} active={only} onChange={setOnly} /></div>
      <div style={{ overflow: "auto", padding: "0 8px 8px" }}>
        <table style={table}>
          <Heads names={["DATE", "S&P 500", "BELOW HIGH", "EVENT", "WINDOW", "FEAR GAP", "OIL SINCE HIGH", "CLEAN", "TIER", ...H_KEYS]} left={["EVENT", "WINDOW", "TIER"]} />
          <tbody>
            {rows.slice().reverse().map((r) => (
              <tr key={`${r.date}${r.kind}`} style={{ borderBottom: `1px solid ${T.border}` }}>
                <td style={{ ...td("left"), whiteSpace: "nowrap" }}>{r.date}</td>
                <td style={td("right", T.bright)}>{r.spx?.toFixed(0)}</td>
                <td style={td()}>{pct(r.belowHigh)}</td>
                <td style={txt(T.text)} title={(r.gauges || []).join(", ")}>{r.kind}{r.panic && r.tier !== 5 ? " + PANIC" : ""}</td>
                <td style={txt(r.window === "THRUST" ? T.green : r.window === "PANIC" ? T.cyan : T.dim)}>{r.window || "closed"}</td>
                <td style={td("right", r.gap >= 1 ? T.green : T.text)}>{r.gap == null ? "—" : r.gap.toFixed(1)}</td>
                <td style={td("right", r.oil < 0 ? T.green : T.text)}>{pct(r.oil, 0)}</td>
                <td style={td("right", r.clean ? T.green : T.dim)}>{r.clean ? "yes" : "no"}</td>
                <td style={txt(TIERS[r.tier].color)}>{BUYS.includes(r.tier) ? `${r.tier} ` : ""}{TIERS[r.tier].name}</td>
                {H_KEYS.map((k) => <td key={k} style={td("right", pctColor(r[k]))}>{pct(r[k])}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
        <div style={{ fontSize: 8, color: T.dim, padding: "8px 0", lineHeight: 1.6 }}>Signals before 2006 come from the study, later ones are calculated here every day. A stand-in replaces the BTD trigger before March 2001. Returns count from the close of the next session.</div>
      </div>
    </>
  );
}

const VROWS = ["VIX > +5", "0 to +5", "-5 to 0", "VIX < -5"], VCOLS = ["MOVE < -15", "-15 to 0", "0 to +15", "MOVE > +15"];
function MoveMap({ data }) {
  const m = data.now.macro, dv = m.vix - m.vixMean, dm = m.move - m.moveMean;
  const r0 = dv > 5 ? 0 : dv > 0 ? 1 : dv > -5 ? 2 : 3, c0 = dm > 15 ? 3 : dm > 0 ? 2 : dm > -15 ? 1 : 0;
  const cell = Object.fromEntries(data.study.cells.map((c) => [`${c.row}|${c.col}`, c]));
  return (
    <div style={{ padding: "6px 8px", overflowX: "auto" }}>
      <table style={{ ...table, borderCollapse: "separate", borderSpacing: 3 }}>
        <thead><tr><th style={th("left")} />{["MOVE more than 15 below", "0 to 15 below", "0 to 15 above", "more than 15 above"].map((h) => <th key={h} style={{ ...th("center"), whiteSpace: "normal" }}>{h}</th>)}</tr></thead>
        <tbody>{VROWS.map((r, i) => (
          <tr key={r}>
            <td style={{ ...td("left", T.dim), width: 92 }}>{["VIX more than 5 above", "0 to 5 above", "0 to 5 below", "more than 5 below"][i]}</td>
            {VCOLS.map((c, j) => { const q = cell[`${r}|${c}`], here = i === r0 && j === c0; return (
              <td key={c} title={`${q.days} days in ${q.spells} separate spells`} style={{ textAlign: "center", padding: "7px 4px", background: `rgba(0,200,83,${Math.max(0.03, Math.min(0.42, (q.mean - 0.02) * 1.7)).toFixed(2)})`, outline: here ? `2px solid ${T.orange}` : "none" }}>
                <div style={{ color: T.bright, fontSize: 11, fontWeight: 700 }}>{pct(q.mean, 0)}</div>
                <div style={{ color: T.text, fontSize: 8, opacity: 0.75 }}>{pc(q.up)} up · {q.spells} spells{here ? " · NOW" : ""}</div>
              </td>); })}
          </tr>))}</tbody>
      </table>
    </div>
  );
}

function FindingsView({ data }) {
  const S = data.study, [since, setSince] = useState("SINCE 1992"), narrow = useNarrow();
  const rows = since === "SINCE 1992" ? S.compare : S.since2016, big = Math.max(...S.sameVix.map((q) => Math.max(q.calm6, q.wild6)));
  const bar = (v, c) => <span style={{ display: "inline-block", width: narrow ? 34 : 110, height: 7, background: T.border, position: "relative", marginRight: 8, verticalAlign: "middle" }}><span style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${Math.max(0, v) / big * 100}%`, background: c }} /></span>;
  const vixName = { "VIX below its mean": "VIX below its average", "VIX 0 to 1 sd above": "0 to 1 deviations above", "VIX 1 to 2 sd above": "1 to 2 above", "VIX more than 2 sd above": "more than 2 above", "VIX 1 sd or more above": "1 or more above, together" };
  return (
    <div style={{ display: "flex", flexWrap: "wrap" }}>
      <div style={{ flex: "1 1 48%", minWidth: 320, maxWidth: "100%", borderRight: narrow ? "none" : `1px solid ${T.border}` }}>
        <SectionTitle right="Dips since 1992, S&P 500 after six months">THE SAME VIX, CALM OR NERVOUS BONDS</SectionTitle>
        <div style={{ padding: "4px 8px", overflowX: "auto" }}>
          <table style={table}>
            <Heads names={narrow ? ["VIX", "CALM BONDS", "NERVOUS BONDS"] : ["VIX ON THE DAY OF THE DIP", "CALMER HALF OF MOVE", "MORE NERVOUS HALF"]} left={["CALMER HALF OF MOVE", "MORE NERVOUS HALF", "CALM BONDS", "NERVOUS BONDS"]} />
            <tbody>{S.sameVix.map((q, i) => (
              <tr key={q.vix} style={{ borderBottom: `1px solid ${T.border}`, borderTop: i === S.sameVix.length - 1 ? `1px solid ${T.borderBright}` : "none" }}>
                <td style={td("left")}>{vixName[q.vix] || q.vix}</td>
                <td style={txt(T.text)}>{bar(q.calm6, T.green)}<span style={{ color: T.bright }}>{pct(q.calm6)}</span> · {pc(q.calmUp)} up</td>
                <td style={txt(T.text)}>{bar(q.wild6, T.dim)}<span style={{ color: T.bright }}>{pct(q.wild6)}</span> · {pc(q.wildUp)} up</td>
              </tr>))}</tbody>
          </table>
        </div>
        <InfoBox><span style={{ color: T.orange, fontWeight: 600 }}>What it means: </span>a high VIX alone is not a reason to buy. With calm bonds it was followed by strong gains, with nervous bonds by almost none. This is what the fear gap measures.</InfoBox>
        <SectionTitle right="S&P 500 in the following year, days since 1992">VIX AND MOVE AGAINST THEIR THREE-YEAR AVERAGES</SectionTitle>
        <MoveMap data={data} />
        <div style={{ fontSize: 9, color: T.dim, padding: "0 10px 8px", lineHeight: 1.6 }}>In index points. Days next to each other share their returns, so count the spells, not the days. Only two of the 16 boxes differ reliably from all other days: the direction is what counts.</div>
        <SectionTitle right="First close at each distance below the high, six months later">SMALL PULLBACKS</SectionTitle>
        <div style={{ padding: "4px 8px 8px", overflowX: "auto" }}>
          <table style={table}>
            <Heads names={["PULLBACK", "CLEAN", "UP", "CASES", "NOT CLEAN", "UP ", "CASES "]} />
            <tbody>{S.pullbacks.map((q) => (
              <tr key={q.d} style={{ borderBottom: `1px solid ${T.border}` }}>
                <td style={td("left")}>{q.d}</td>
                <td style={td("right", T.green)}>{pct(q.clean.m6)}</td><td style={td()}>{pc(q.clean.up)}</td><td style={td("right", T.dim)}>{q.clean.n}</td>
                <td style={td("right", T.text)}>{pct(q.other.m6)}</td><td style={td()}>{pc(q.other.up)}</td><td style={td("right", T.dim)}>{q.other.n}</td>
              </tr>))}</tbody>
          </table>
        </div>
      </div>
      <div style={{ flex: "1 1 48%", minWidth: 320 }}>
        <SectionTitle right="S&P 500 return from the next close">AGAINST THE ALTERNATIVES</SectionTitle>
        <div style={{ padding: "2px 0" }}><SubTabs tabs={["SINCE 1992", "SINCE 2016"]} active={since} onChange={setSince} /></div>
        <div style={{ padding: "4px 8px 8px", overflowX: "auto" }}>
          <table style={table}>
            <Heads names={["BUYING ON", "A YEAR", "1M", "3M", "6M", "1Y", "UP AFTER 6M", "WORST 6M"]} />
            <tbody>{rows.map((r) => (
              <tr key={r.name} style={{ borderBottom: `1px solid ${T.border}`, background: r.name.startsWith("This page") ? "rgba(240,184,0,0.06)" : "transparent" }}>
                <td style={td("left", r.name.startsWith("This page") ? T.orange : T.text)}>{r.name}</td>
                <td style={td()}>{r.name === "Any day" ? "—" : r.perYear.toFixed(1)}</td>
                {["m1", "m3", "m6", "m12"].map((k) => <td key={k} style={td("right", pctColor(r[k]))}>{pct(r[k])}</td>)}
                <td style={td("right", T.bright)}>{pc(r.up6)}</td>
                <td style={td("right", pctColor(r.worst6))}>{pct(r.worst6)}</td>
              </tr>))}</tbody>
          </table>
        </div>
        <InfoBox>
          <span style={{ color: T.orange, fontWeight: 600 }}>What did not work: </span>
          Fed liquidity, the yield curve, credit spreads, bank lending and the Chicago Fed index changed direction after 2015. Of 21 macro features that looked good up to 2015, 11 kept their direction, which is a coin toss. Machine learning, regime models and a seven-question score were no more reliable than the plain fear gap.
        </InfoBox>
        <InfoBox>
          <span style={{ color: T.orange, fontWeight: 600 }}>How far to trust it: </span>
          the two conditions were combined after the test years had been seen. Among 5,670 rules, luck alone would produce one this good in 31 of 100 tries. Clean dips outside the window come about once a year, so proof will be slow. Since 2016 this page gives more signals than the old window, not higher returns.
          Drop the rule if 4 or more of the next 10 clean episodes are down after six months.
        </InfoBox>
        <InfoBox>
          <span style={{ color: T.orange, fontWeight: 600 }}>Two notes: </span>
          the study used 16 stress gauges for the panic day, this page the 11 that are updated daily; 147 of the 150 purchases since 2006 have the same tier in both. The study also grades clean dips by growth news, which has no free daily source and is not shown here. Study of {day(S.asOf)}.
        </InfoBox>
      </div>
    </div>
  );
}

export default function BuyWindow() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [subTab, setSubTab] = useState(TABS[0]);
  useEffect(() => { document.title = "SmallFish | Buy Window"; }, []);
  const load = useCallback(async (force = false) => {
    try {
      if (force) setRefreshing(true);
      setError(null);
      const res = await fetch(force ? `/api/window?t=${Date.now()}` : "/api/window");
      if (!res.ok) throw new Error(`API ${res.status}`);
      setData(await res.json());
    } catch (e) { setError(e.message); } finally { setRefreshing(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const w = data?.now, v = data && verdict(data), c = v ? (v.color === T.dim ? T.text : v.color) : T.dim;
  const chip = (label, value, color) => <div style={{ padding: "3px 10px", fontSize: 9, fontFamily: T.font, color: T.dim, background: T.bgPanel, border: `1px solid ${T.border}` }}>{label} <span style={{ color: color || T.bright }}>{value || "—"}</span></div>;
  return (
    <div style={{ background: T.bg, minHeight: "100vh", color: T.text, fontFamily: T.font, display: "flex", flexDirection: "column" }}>
      <TitleBar fetchedAt={data?.computedAt} onRefresh={() => load(true)} refreshing={refreshing} />
      <div style={{ flex: 1, display: "flex", flexDirection: "column", padding: "0 16px" }}>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", borderBottom: `1px solid ${T.border}`, padding: "6px 0 0", marginBottom: 12, flexWrap: "wrap", gap: 6 }}>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 12 }}>
            <span style={{ fontSize: 10, fontWeight: 700, color: T.orange, letterSpacing: 1.5, paddingBottom: 6 }}>BUY WINDOW</span>
            <SubTabs tabs={TABS} active={subTab} onChange={setSubTab} />
          </div>
          {w && (
            <div style={{ display: "flex", alignItems: "center", gap: 2, paddingBottom: 5, flexWrap: "wrap" }}>
              <div style={{ padding: "3px 10px", fontSize: 10, background: `${c}18`, border: `1px solid ${c}44`, color: c, fontWeight: 700, letterSpacing: 0.5 }}>{v.head}</div>
              {chip("FEAR GAP", fmt(w.macro.gap), w.macro.gapOk ? T.green : T.bright)}
              {chip("WINDOW", w.open ? `OPEN, ${w.sessionsLeft} LEFT` : "CLOSED", w.open ? T.green : T.bright)}
              {chip("LAST SIGNAL", w.lastBuy && `${w.lastBuy.date} · TIER ${w.lastBuy.tier}`)}
              {chip("AS OF", data.asOf)}
            </div>
          )}
        </div>
        <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
          {error ? <div style={{ textAlign: "center", paddingTop: 100, color: T.red, fontSize: 12 }}>ERROR: {error}</div>
            : !data ? <div style={{ textAlign: "center", paddingTop: 100, color: T.orange, fontSize: 12, letterSpacing: 2 }}>LOADING</div>
            : subTab === TABS[0] ? <LiveView data={data} /> : subTab === TABS[1] ? <HistoryView data={data} /> : <FindingsView data={data} />}
        </div>
      </div>
      <div style={{ textAlign: "center", padding: "10px 0", borderTop: `1px solid ${T.border}` }}>
        <span style={{ color: T.dim, fontSize: 8, letterSpacing: 1, fontFamily: T.font }}>SMALLFISHMACRO · BARCHART, CBOE, FRED, EIA · RESEARCH ON PAST PRICES, NOT ADVICE</span>
      </div>
    </div>
  );
}
