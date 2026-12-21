import { Fragment, useState, useEffect, useMemo, useCallback } from "react";
import {
  T, sliceByTf, TimeframeBar, ZoomSlider, useZoom, TitleBar, SubTabs, InfoBox, StatCell,
} from "./App.jsx";
import { useWidth, SectionTitle, SignalChart, th, td, pct, pctColor } from "./BreadthThrustV1.jsx";

// ═══════════════════════════════════════════════════════════════
// BUY WINDOW page — opened with ?view=window
// Data: data/datasets/btd_window.json (market-dashboard, compute_buy_window_json.py) via /api/window
// ═══════════════════════════════════════════════════════════════
const TABS = ["LIVE WINDOW", "SIGNALS"];
const H_KEYS = ["1W", "1M", "3M", "6M", "1Y"];
const FILTERS = { "TIER 1": 1, "TIER 2": 2, "TIER 3": 3, "TIER 4": 4, OUTSIDE: 0 };
const TIERS = {
  1: { name: "HIGH CONVICTION", color: T.green, act: "A full tranche (the cash you set aside for one dip). Hold 6 to 12 months." },
  2: { name: "STRONG", color: T.cyan, act: "Half a tranche. A one-quarter trade: after 63 sessions keep it only if a thrust has confirmed or the index is above its 200-day average." },
  3: { name: "TACTICAL", color: T.purple, act: "A quarter of a tranche, for one quarter." },
  4: { name: "EARLY", color: T.amber, act: "No purchase yet. The window opens: wait for the next dip." },
  0: { name: "NO EDGE", color: T.dim, act: "Do not add. Since 1965 these triggers earned no more than an average day." },
};
const day = (d) => d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—";
const fmt = (v) => v == null ? "—" : Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2);

// S&P 500 (log), buy window as shaded bands, share of gauges at an extreme as bars, one marker per signal
function WindowChart({ dates, spx, share, win, marks, need, height = 440 }) {
  const [ref, W] = useWidth(600);
  const [hover, setHover] = useState(null);
  const n = dates.length;
  if (n < 2) return null;
  const pad = { l: 44, r: 32, t: 4, b: 24 };
  const H = height - pad.t - pad.b;
  const xS = (i) => pad.l + (i / (n - 1)) * (W - pad.l - pad.r);
  const ok = spx.filter((v) => v != null && v > 0);
  const lo = Math.log(Math.min(...ok)) - 0.05, hi = Math.log(Math.max(...ok)) + 0.04;
  const y = (v) => (!v || v <= 0) ? null : pad.t + H - ((Math.log(v) - lo) / (hi - lo)) * H;
  const barH = (s) => (s / 100) * H * 0.45;
  const bw = Math.max(1, (W - pad.l - pad.r) / n * 0.8);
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
  const ticks = [lo, (lo + hi) / 2, hi].map((v) => ({ y: pad.t + H - ((v - lo) / (hi - lo)) * H, label: Math.exp(v).toFixed(0) }));
  const labels = [];
  for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 6))) labels.push(i);
  const move = (e) => {
    const r = ref.current?.getBoundingClientRect(); if (!r) return;
    const i = Math.round(((e.clientX - r.left - pad.l) / (W - pad.l - pad.r)) * (n - 1));
    if (i >= 0 && i < n) setHover(i);
  };
  const hx = hover != null ? xS(hover) : null, hm = hover != null ? marks[dates[hover]] : null;
  return (
    <div ref={ref} style={{ position: "relative", width: "100%" }} onMouseMove={move} onMouseLeave={() => setHover(null)}>
      <svg width={W} height={height} style={{ display: "block" }}>
        {bands.map((b) => <rect key={b.from} x={xS(b.from)} y={pad.t} width={Math.max(1.5, xS(b.to) - xS(b.from))} height={H} fill={b.k === 2 ? "rgba(0,200,83,0.13)" : "rgba(0,188,212,0.13)"} />)}
        {ticks.map((l, i) => <line key={i} x1={pad.l} x2={W - pad.r} y1={l.y} y2={l.y} stroke="rgba(255,255,255,0.03)" />)}
        <line x1={pad.l} x2={W - pad.r} y1={pad.t + H - barH(need)} y2={pad.t + H - barH(need)} stroke="rgba(240,184,0,0.35)" strokeDasharray="2,4" />
        <text x={W - pad.r - 4} y={pad.t + H - barH(need) - 3} fill={T.amber} fontSize={8} textAnchor="end" fontFamily={T.font} opacity={0.7}>PANIC = {need}% OF GAUGES</text>
        {share.map((s, i) => s > 0 && <rect key={i} x={xS(i) - bw / 2} y={pad.t + H - barH(s)} width={bw} height={barH(s)} fill={s >= need ? "rgba(240,184,0,0.75)" : "rgba(150,90,0,0.55)"} />)}
        <path d={path} fill="none" stroke={T.bright} strokeWidth={1.2} />
        {pts.map((p, i) => p.t === 0
          ? <circle key={i} cx={p.x} cy={p.y + 6} r={2.2} fill="none" stroke={T.dim} strokeWidth={1} />
          : p.t === 4 ? <circle key={i} cx={p.x} cy={p.y} r={3} fill={T.bg} stroke={T.amber} strokeWidth={1.4} />
          : <polygon key={i} points={`${p.x},${p.y - (p.t === 3 ? 5 : 8)} ${p.x - (p.t === 3 ? 3 : 5)},${p.y + 1.5} ${p.x + (p.t === 3 ? 3 : 5)},${p.y + 1.5}`} fill={TIERS[p.t].color} stroke={T.bg} strokeWidth={0.8} />)}
        {ticks.map((l, i) => <text key={i} x={pad.l - 4} y={l.y + 3} fill={T.dim} fontSize={8} textAnchor="end" fontFamily={T.font}>{l.label}</text>)}
        {labels.map((i) => <text key={i} x={xS(i)} y={height - 4} fill={T.dim} fontSize={8} textAnchor="middle" fontFamily={T.font}>{new Date(dates[i]).toLocaleDateString("en-US", { year: "2-digit", month: "short" })}</text>)}
        {hover != null && <line x1={hx} x2={hx} y1={pad.t} y2={pad.t + H} stroke="rgba(255,255,255,0.15)" strokeWidth={0.5} />}
      </svg>
      {hover != null && (
        <div style={{ position: "absolute", left: Math.max(0, Math.min(hx + 10, W - 215)), top: pad.t, background: "rgba(10,10,12,0.94)", border: `1px solid ${T.borderBright}`, padding: "5px 8px", pointerEvents: "none", zIndex: 10, fontFamily: T.font, fontSize: 9, lineHeight: 1.5 }}>
          <div style={{ color: T.dim }}>{dates[hover]}</div>
          <div style={{ color: T.bright }}>SPX: {spx[hover]?.toLocaleString(undefined, { maximumFractionDigits: 1 })}</div>
          <div style={{ color: win[hover] ? (win[hover] === 2 ? T.green : T.cyan) : T.dim }}>WINDOW: {win[hover] === 2 ? "OPEN AFTER THRUST" : win[hover] === 1 ? "OPEN AFTER PANIC" : "CLOSED"}</div>
          <div style={{ color: share[hover] >= need ? T.amber : T.dim }}>GAUGES AT AN EXTREME: {share[hover] == null ? "—" : `${share[hover]}%`}</div>
          {hm && <div style={{ color: TIERS[hm.tier].color }}>{hm.kind} · {hm.tier ? `TIER ${hm.tier} ` : ""}{TIERS[hm.tier].name}</div>}
        </div>
      )}
    </div>
  );
}

function NowPanel({ data }) {
  const w = data.now, today = w.tierToday != null ? TIERS[w.tierToday] : null;
  const color = today ? today.color : w.open ? T.amber : T.dim;
  const verdict = today ? `${w.tierToday ? `TIER ${w.tierToday} · ` : ""}${today.name}. ${today.act}`
    : w.open ? `Wait for a dip. A close below ${w.tenDayLowBelow?.toLocaleString()} would be a ten-day low (tier 3); a BTD trigger would be tier ${w.openedBy === "THRUST" ? 1 : 2}.`
    : "No purchase signal can count until a thrust or a panic opens the window.";
  const line = (label, value, c, text) => (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
      <span style={{ color: T.dim }}>{label} <span style={{ color: T.text }}>{text}</span></span>
      <span style={{ color: c, fontWeight: 700, letterSpacing: 0.5, whiteSpace: "nowrap" }}>{value}</span>
    </div>
  );
  return (
    <div style={{ margin: "6px 8px", padding: "8px 10px", background: T.bgPanel, border: `1px solid ${T.border}`, fontSize: 9, lineHeight: 1.8 }}>
      {line("BUY WINDOW", w.open ? "OPEN" : "CLOSED", w.open ? T.green : T.dim, w.open ? `${w.openedBy.toLowerCase()} on ${day(w.openedOn)} · closes about ${day(w.closes)} (${w.sessionsLeft} sessions)` : "")}
      {line("TRIGGERS INSIDE IT", w.triggersInside?.length || 0, w.triggersInside?.length ? T.cyan : T.dim, (w.triggersInside || []).map(day).join(", "))}
      {line("GAUGES AT AN EXTREME", `${w.panicGauges} / ${w.availableGauges}`, w.panicGauges >= w.needGauges ? T.amber : T.dim, `${w.needGauges} make a panic, if the high is less than ${data.rule.fresh} sessions old`)}
      {line("52-WEEK HIGH", pct(w.belowHigh), pctColor(w.belowHigh), `${day(w.highDate)} · ${w.sessionsSinceHigh} sessions ago`)}
      {line("BREADTH THRUST SCORE", `${w.thrustScore} / 4`, w.thrustScore >= 2 ? T.green : T.dim, "2 is a confirmation and opens the window")}
      <div style={{ color, marginTop: 2 }}>{verdict}</div>
    </div>
  );
}

function GaugeRow({ num, g, data }) {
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
          <span style={{ width: 16, height: 16, borderRadius: 2, background: T.border, color: T.text, fontSize: 9, fontWeight: 700, flex: "0 0 auto", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>{num}</span>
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

function LiveView({ data }) {
  const [tf, setTf] = useState("10Y");
  const s = useMemo(() => {
    const c = data.series;
    const { dates, arrays: [spx, share, win] } = sliceByTf(c.dates, [c.spx, c.share, c.window], tf);
    return { dates, spx, share, win };
  }, [data, tf]);
  const marks = useMemo(() => Object.fromEntries(data.events.map((e) => [e.date, e])), [data]);
  const { zoomStart, zoomEnd, setZoom } = useZoom(s.dates.length);
  const z = (a) => a.slice(zoomStart, zoomEnd + 1);
  const row = Object.fromEntries(data.study.map((r) => [r.tier, r]));
  return (
    <>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "6px 0", borderBottom: `1px solid ${T.border}`, flexWrap: "wrap", gap: 8 }}>
        <div style={{ fontSize: 9, color: T.dim }}>
          {[1, 2, 3].map((k) => <span key={k}><span style={{ color: TIERS[k].color }}>▲</span> Tier {k}&nbsp;&nbsp;</span>)}
          <span style={{ color: T.amber }}>○</span> Tier 4, panic&nbsp;&nbsp;<span style={{ color: T.dim }}>○</span> trigger outside&nbsp;&nbsp;
          <span style={{ color: T.green }}>█</span> window after a thrust&nbsp;&nbsp;<span style={{ color: T.cyan }}>█</span> after a panic
        </div>
        <TimeframeBar value={tf} onChange={setTf} count={zoomEnd - zoomStart + 1} />
      </div>
      <div style={{ display: "flex", flex: 1, minHeight: 0, flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 55%", minWidth: 320, borderRight: `1px solid ${T.border}` }}>
          <SectionTitle>BUY WINDOW</SectionTitle>
          <InfoBox>
            <span style={{ color: T.orange, fontWeight: 600 }}>How to read this: </span>
            A BTD trigger has an edge only while the window is open: the 63 sessions after a breadth thrust or after a panic close to the highs.
            Since 1965, triggers inside the window were followed by a higher S&P 500 after one quarter in {Math.round((row[1].up3 * row[1].n + row[2].up3 * row[2].n) / (row[1].n + row[2].n) * 100)}% of cases (tiers 1 and 2); outside it in {Math.round(row[0].up3 * 100)}%, less often than on an average day.
            Outside the window the index can still rise; the trigger just does not improve the odds. Plan with half the historical edge.
          </InfoBox>
          <div style={{ background: T.bgPanel }}>
            <WindowChart dates={z(s.dates)} spx={z(s.spx)} share={z(s.share)} win={z(s.win)} marks={marks} need={Math.round(data.rule.share * 100)} height={420} />
          </div>
          <div style={{ padding: "0 8px" }}><ZoomSlider totalCount={s.dates.length} zoomStart={zoomStart} zoomEnd={zoomEnd} onChange={setZoom} dates={s.dates} /></div>
          <SectionTitle right="S&P 500 return from the next close, average since 1965">WHAT HISTORY SAYS, AND WHAT TO DO</SectionTitle>
          <div style={{ padding: "4px 8px 8px", overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 9, fontFamily: T.font }}>
              <thead><tr style={{ borderBottom: `1px solid ${T.border}` }}>{["TIER", "A YEAR", "1M", "3M", "6M", "1Y", "UP AFTER 3M", "WORST 6M"].map((h) => <th key={h} style={th(h === "TIER" ? "left" : "right")}>{h}</th>)}</tr></thead>
              <tbody>
                {data.study.map((r) => (
                  <Fragment key={r.tier}>
                    <tr style={{ background: data.now.tierToday === r.tier ? "rgba(240,184,0,0.06)" : "transparent" }}>
                      <td style={td("left", TIERS[r.tier].color)}>{r.label}</td>
                      <td style={td()}>{r.perYear.toFixed(1)}</td>
                      {["m1", "m3", "m6", "m12"].map((k) => <td key={k} style={td("right", pctColor(r[k]))}>{pct(r[k])}</td>)}
                      <td style={td("right", T.bright)}>{Math.round(r.up3 * 100)}%</td>
                      <td style={td("right", pctColor(r.worst6))}>{pct(r.worst6)}</td>
                    </tr>
                    <tr style={{ borderBottom: `1px solid ${T.border}` }}>
                      <td colSpan={8} style={{ ...td("left", T.dim), paddingTop: 0, lineHeight: 1.5 }}>{r.what}. <span style={{ color: T.text }}>{TIERS[r.tier].act}</span></td>
                    </tr>
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div style={{ flex: "1 1 40%", minWidth: 320, overflow: "auto" }}>
          <SectionTitle right="Value / extreme · five-year percentile · click to expand">STATE AND STRESS GAUGES</SectionTitle>
          <NowPanel data={data} />
          <div>{data.gauges.map((g, i) => <GaugeRow key={g.id} num={i + 1} g={g} data={data} />)}</div>
          <InfoBox>
            <span style={{ color: T.orange, fontWeight: 600 }}>What does not count: </span>
            a falling VIX, tighter credit spreads, small stocks in the lead, a high put/call ratio or a short-term oversold reading alone. Each was tested on data since 1965 or its first year, and none added anything reliable.
          </InfoBox>
        </div>
      </div>
    </>
  );
}

function HistoryView({ data }) {
  const [only, setOnly] = useState("ALL");
  const rows = data.events.filter((r) => r.date >= "2001-03-01" && (only === "ALL" || FILTERS[only] === r.tier));
  const avg = (k, t) => { const v = data.events.filter((r) => r.date >= "2001-03-01" && t.includes(r.tier)).map((r) => r[k]).filter((x) => x != null); return v.length ? { m: v.reduce((a, c) => a + c, 0) / v.length, up: v.filter((x) => x > 0).length / v.length, n: v.length } : { m: null, up: null, n: 0 }; };
  const a = avg("3M", [1, 2]), b = avg("3M", [0]), c = avg("6M", [1, 2]), d = avg("6M", [0]);
  return (
    <>
      <div style={{ display: "flex", gap: 6, padding: "8px 0", flexWrap: "wrap" }}>
        <StatCell label="TIERS 1 AND 2, 3M" value={pct(a.m)} color={pctColor(a.m)} sub={`${a.n} signals since 2001`} />
        <StatCell label="HIGHER AFTER 3M" value={a.up == null ? "—" : `${Math.round(a.up * 100)}%`} color={T.green} sub="tiers 1 and 2" />
        <StatCell label="TIERS 1 AND 2, 6M" value={pct(c.m)} color={pctColor(c.m)} sub={`any day ${pct(data.baseline2001["6M"])}`} />
        <StatCell label="OUTSIDE, 3M" value={pct(b.m)} color={pctColor(b.m)} sub={`${b.n} triggers since 2001`} />
        <StatCell label="OUTSIDE, 6M" value={pct(d.m)} color={pctColor(d.m)} sub={`${d.up == null ? "—" : Math.round(d.up * 100)}% higher`} />
      </div>
      <div style={{ padding: "0 0 8px" }}><SubTabs tabs={["ALL", ...Object.keys(FILTERS)]} active={only} onChange={setOnly} /></div>
      <div style={{ overflow: "auto", padding: "0 8px 8px" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 9, fontFamily: T.font }}>
          <thead><tr style={{ borderBottom: `1px solid ${T.border}` }}>{["DATE", "SPX", "BELOW HIGH", "EVENT", "WINDOW", "TIER", ...H_KEYS].map((h) => <th key={h} style={th(["DATE", "EVENT", "WINDOW", "TIER"].includes(h) ? "left" : "right")}>{h}</th>)}</tr></thead>
          <tbody>
            {rows.slice().reverse().map((r) => (
              <tr key={`${r.date}${r.kind}`} style={{ borderBottom: `1px solid ${T.border}` }}>
                <td style={td("left")}>{r.date}</td>
                <td style={td("right", T.bright)}>{r.spx?.toFixed(0)}</td>
                <td style={td()}>{pct(r.belowHigh)}</td>
                <td style={td("left")} title={(r.gauges || []).join(", ")}>{r.kind}{r.gauges ? ` (${r.gauges.length} gauges)` : ""}</td>
                <td style={td("left", r.window === "THRUST" ? T.green : r.window === "PANIC" ? T.cyan : T.dim)}>{r.window || "closed"}</td>
                <td style={td("left", TIERS[r.tier].color)}>{r.tier ? `${r.tier} ` : ""}{TIERS[r.tier].name}</td>
                {H_KEYS.map((k) => <td key={k} style={td("right", pctColor(r[k]))}>{pct(r[k])}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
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
      const res = await fetch(force ? "/api/window?force=true" : "/api/window");
      if (!res.ok) throw new Error(`API ${res.status}`);
      setData(await res.json());
    } catch (e) { setError(e.message); } finally { setRefreshing(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const w = data?.now, c = !w ? T.dim : w.open ? T.green : T.dim;
  const chip = (label, value) => <div style={{ padding: "3px 10px", fontSize: 9, fontFamily: T.font, color: T.dim, background: T.bgPanel, border: `1px solid ${T.border}` }}>{label} <span style={{ color: T.bright }}>{value || "—"}</span></div>;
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
              <div style={{ padding: "3px 10px", fontSize: 10, background: `${c}18`, border: `1px solid ${c}44`, color: c, fontWeight: 700, letterSpacing: 0.5 }}>{w.open ? `OPEN · ${w.sessionsLeft} SESSIONS LEFT` : "CLOSED"}</div>
              {chip("OPENED BY", w.openedBy)}
              {chip("LAST TRIGGER INSIDE", w.triggersInside?.[w.triggersInside.length - 1])}
              {chip("AS OF", data.asOf)}
            </div>
          )}
        </div>
        <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
          {error ? <div style={{ textAlign: "center", paddingTop: 100, color: T.red, fontSize: 12 }}>ERROR: {error}</div>
            : !data ? <div style={{ textAlign: "center", paddingTop: 100, color: T.orange, fontSize: 12, letterSpacing: 2 }}>LOADING</div>
            : subTab === TABS[0] ? <LiveView data={data} /> : <HistoryView data={data} />}
        </div>
      </div>
      <div style={{ textAlign: "center", padding: "10px 0", borderTop: `1px solid ${T.border}` }}>
        <span style={{ color: T.dim, fontSize: 8, letterSpacing: 1, fontFamily: T.font }}>SMALLFISHMACRO · BARCHART, CBOE, FRED · GITHUB ACTIONS · VERCEL EDGE</span>
      </div>
    </div>
  );
}
