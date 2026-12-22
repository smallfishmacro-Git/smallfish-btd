import { useState, useEffect, useMemo, useCallback } from "react";
import {
  T, sliceByTf, TimeframeBar, ZoomSlider, useZoom, TitleBar, SubTabs, InfoBox, StatCell,
} from "./App.jsx";
import {
  LiveView as PreviousLive, useWidth, StatusBadge, SectionTitle, SignalChart, th, td, pct, pctColor,
} from "./BreadthThrustV1.jsx";

// ═══════════════════════════════════════════════════════════════
// BREADTH THRUST page, version 2 — opened with ?view=thrust
// Data: data/datasets/btd_thrusts_v2.json (market-dashboard, compute_thrust_v2_json.py) via /api/thrust_v2
// The first version (nine-signal count) stays available in the PREVIOUS MODEL tab.
// ═══════════════════════════════════════════════════════════════
async function getJson(api, force = false) {
  const res = await fetch(force ? `${api}?force=true` : api);
  if (!res.ok) throw new Error(`API ${res.status}`);
  return res.json();
}

const LEVELS = {
  0: { name: "NO THRUST", color: T.dim },
  1: { name: "EARLY SIGN", color: T.amber },
  2: { name: "CONFIRMED", color: T.green },
  3: { name: "STRONG", color: T.green },
};
const OUTCOME_COLORS = { WORKED: T.green, SETBACK: T.amber, "LOWER AFTER 1Y": T.red, OPEN: T.dim };
const RULE_COLORS = { price: T.cyan, surge: T.purple, zweig: T.orange, deemer: T.orange, whaley: T.orange };
const H_KEYS = ["1W", "1M", "3M", "6M", "1Y"];
const TABS = ["LIVE SIGNAL", "CONFIRMATIONS", "PREVIOUS MODEL"];
const barColor = (s) => s >= 3 ? "rgba(240,184,0,0.95)" : s === 2 ? "rgba(240,184,0,0.7)" : "rgba(150,90,0,0.8)";
const day = (d) => d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—";
const unit = { price: "%", surge: "%", zweig: "", deemer: "", whaley: "%" };
const show = (sig, v) => v == null ? "—" : unit[sig.id] ? `${v.toFixed(1)}%` : v.toFixed(sig.id === "zweig" ? 3 : 2);

// ═══════════════════════════════════════════════════════════════
// ScoreChart — S&P 500 (log), score as bars (0–4), 10% fall as a strip under the plot
// ═══════════════════════════════════════════════════════════════
function ScoreChart({ dates, spx, score, fall, confirmed, early, oversold, height = 440 }) {
  const [ref, W] = useWidth(600);
  const [hover, setHover] = useState(null);
  const n = dates.length;
  const sets = useMemo(() => ({ c: new Set(confirmed), e: new Set(early), o: new Set(oversold) }), [confirmed, early, oversold]);
  if (n < 2) return null;

  const pad = { l: 44, r: 32, t: 4, b: 24 };
  const H = height - pad.t - pad.b;
  const xS = (i) => pad.l + (i / (n - 1)) * (W - pad.l - pad.r);
  const ok = spx.filter((v) => v != null && v > 0);
  const lo = Math.log(Math.min(...ok)) - 0.04, hi = Math.log(Math.max(...ok)) + 0.04;
  const y = (v) => (!v || v <= 0) ? null : pad.t + H - ((Math.log(v) - lo) / (hi - lo)) * H;
  const barH = (s) => (s / 4) * H * 0.55;
  const bw = Math.max(1, (W - pad.l - pad.r) / n * 0.8);

  let path = "";
  const pts = { c: [], e: [], o: [] };
  const strips = [];
  for (let i = 0; i < n; i++) {
    const yy = y(spx[i]);
    if (yy == null) continue;
    path += (path ? "L" : "M") + `${xS(i).toFixed(1)},${yy.toFixed(1)}`;
    for (const k of ["c", "e", "o"]) if (sets[k].has(dates[i])) pts[k].push({ x: xS(i), y: yy });
    if (fall[i]) {
      const last = strips[strips.length - 1];
      if (last && last.to === i - 1) last.to = i; else strips.push({ from: i, to: i });
    }
  }
  const ticks = [lo, (lo + hi) / 2, hi].map((v) => ({ y: pad.t + H - ((v - lo) / (hi - lo)) * H, label: Math.exp(v).toFixed(0) }));
  const move = (e) => {
    const r = ref.current?.getBoundingClientRect(); if (!r) return;
    const i = Math.round(((e.clientX - r.left - pad.l) / (W - pad.l - pad.r)) * (n - 1));
    if (i >= 0 && i < n) setHover(i);
  };
  const hx = hover != null ? xS(hover) : null;
  const labels = [];
  for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 6))) labels.push(i);

  return (
    <div ref={ref} style={{ position: "relative", width: "100%" }} onMouseMove={move} onMouseLeave={() => setHover(null)}>
      <svg width={W} height={height} style={{ display: "block" }}>
        {ticks.map((l, i) => <line key={i} x1={pad.l} x2={W - pad.r} y1={l.y} y2={l.y} stroke="rgba(255,255,255,0.03)" />)}
        {[1, 2, 3, 4].map((s) => <line key={s} x1={pad.l} x2={W - pad.r} y1={pad.t + H - barH(s)} y2={pad.t + H - barH(s)}
          stroke={s === 2 ? "rgba(0,200,83,0.35)" : "rgba(0,200,83,0.1)"} strokeDasharray="2,4" />)}
        <text x={W - pad.r - 4} y={pad.t + H - barH(2) - 3} fill={T.green} fontSize={8} textAnchor="end" fontFamily={T.font} opacity={0.6}>2 = CONFIRMED</text>
        {score.map((s, i) => s > 0 && <rect key={i} x={xS(i) - bw / 2} y={pad.t + H - barH(s)} width={bw} height={barH(s)} fill={barColor(s)} />)}
        {strips.map((s) => <rect key={s.from} x={xS(s.from)} y={pad.t + H + 2} width={Math.max(1, xS(s.to) - xS(s.from))} height={3} fill={T.red} opacity={0.55} />)}
        <path d={path} fill="none" stroke={T.bright} strokeWidth={1.2} />
        {pts.o.map((p, i) => <circle key={`o${i}`} cx={p.x} cy={p.y + 6} r={2.2} fill={T.orange} opacity={0.8} />)}
        {pts.e.map((p, i) => <circle key={`e${i}`} cx={p.x} cy={p.y - 3} r={3} fill={T.bg} stroke={T.amber} strokeWidth={1.2} />)}
        {pts.c.map((p, i) => <polygon key={`c${i}`} points={`${p.x},${p.y - 8} ${p.x - 5},${p.y + 1.5} ${p.x + 5},${p.y + 1.5}`} fill={T.green} stroke={T.bg} strokeWidth={0.8} />)}
        {ticks.map((l, i) => <text key={i} x={pad.l - 4} y={l.y + 3} fill={T.dim} fontSize={8} textAnchor="end" fontFamily={T.font}>{l.label}</text>)}
        {[1, 2, 3, 4].map((s) => <text key={s} x={W - pad.r + 4} y={pad.t + H - barH(s) + 3} fill={T.green} fontSize={8} fontFamily={T.font} opacity={0.5}>{s}</text>)}
        {labels.map((i) => <text key={i} x={xS(i)} y={height - 4} fill={T.dim} fontSize={8} textAnchor="middle" fontFamily={T.font}>{new Date(dates[i]).toLocaleDateString("en-US", { year: "2-digit", month: "short" })}</text>)}
        {hover != null && <line x1={hx} x2={hx} y1={pad.t} y2={pad.t + H} stroke="rgba(255,255,255,0.15)" strokeWidth={0.5} />}
        {hover != null && y(spx[hover]) != null && <circle cx={hx} cy={y(spx[hover])} r={2.5} fill={T.bright} stroke={T.bg} strokeWidth={1} />}
      </svg>
      {hover != null && (
        <div style={{
          position: "absolute", left: Math.min(hx + 10, W - 200), top: pad.t, background: "rgba(10,10,12,0.94)", border: `1px solid ${T.borderBright}`,
          padding: "5px 8px", pointerEvents: "none", zIndex: 10, fontFamily: T.font, fontSize: 9, lineHeight: 1.5,
        }}>
          <div style={{ color: T.dim }}>{dates[hover]}</div>
          <div style={{ color: T.bright }}>SPX: {spx[hover]?.toLocaleString(undefined, { maximumFractionDigits: 1 })}</div>
          <div style={{ color: score[hover] ? barColor(score[hover]) : T.dim }}>SCORE: {score[hover]} / 4 · {LEVELS[Math.min(3, score[hover])].name}</div>
          <div style={{ color: fall[hover] ? T.red : T.dim }}>10% FALL IN 63 SESSIONS: {fall[hover] ? "YES" : "NO"}</div>
          {sets.c.has(dates[hover]) && <div style={{ color: T.green }}>▲ CONFIRMED</div>}
          {sets.e.has(dates[hover]) && <div style={{ color: T.amber }}>○ EARLY SIGN</div>}
          {sets.o.has(dates[hover]) && <div style={{ color: T.orange }}>● BTD OVERSOLD TRIGGER</div>}
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// RuleRow — expandable, one per rule
// ═══════════════════════════════════════════════════════════════
function stillNeeded(sig, data) {
  const { zweig, asOf } = data;
  if (sig.status === "FIRED") return sig.expires ? `Point valid until ${day(sig.expires)}.` : "Last day of its 20 sessions.";
  if (sig.id === "zweig" && zweig.open) return `Can still complete until ${day(zweig.deadline)} (${zweig.sessionsLeft} sessions): needs about ${(zweig.needAverageShare * 100).toFixed(0)}% of issues advancing on average.`;
  if (sig.id === "zweig") return "Needs a new reading of 0.40 or less first.";
  if (sig.id === "surge") return sig.status === "ARMED" ? "One 85% day in the last 10 sessions; a second one completes the surge." : "Needs two sessions at 85% or more within 10.";
  if (sig.id === "price") return "Needs three up closes in a row adding 5% or more.";
  return `Needs ${sig.upper}${unit[sig.id]}; ${show(sig, sig.value)} on ${day(asOf)}.`;
}

function RuleRow({ num, sig, data }) {
  const [open, setOpen] = useState(false);
  const [tf, setTf] = useState("5Y");
  const color = RULE_COLORS[sig.id];
  const levels = useMemo(() => ({ up: sig.values.map(() => sig.upper), lo: sig.values.map(() => sig.lower) }), [sig]);
  const { dates: d, arrays: [px, val, up, lo] } = useMemo(
    () => sliceByTf(data.signalDates, [data.signalSpx, sig.values, levels.up, levels.lo], tf), [data, sig, levels, tf]);
  const { zoomStart, zoomEnd, setZoom } = useZoom(d.length);
  const z = (a) => a.slice(zoomStart, zoomEnd + 1);
  return (
    <div style={{ background: open ? T.bgCard : "transparent", borderBottom: `1px solid ${T.border}` }}>
      <div onClick={() => setOpen(!open)} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "7px 8px 7px 0", cursor: "pointer", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
          <span style={{ width: 16, height: 16, borderRadius: 2, background: T.border, color: T.text, fontSize: 9, fontWeight: 700, flex: "0 0 auto", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>{num}</span>
          <span style={{ fontSize: 10, color: open ? T.bright : T.text, fontWeight: 500, letterSpacing: 0.2 }}>{sig.name}</span>
          <span style={{ fontSize: 8, color: T.dim, letterSpacing: 0.3, whiteSpace: "nowrap" }}>{sig.points} POINT{sig.points > 1 ? "S" : ""}</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flex: "0 0 auto" }}>
          <span style={{ fontSize: 9, color: T.dim }}><span style={{ color: T.bright }}>{show(sig, sig.value)}</span> / {show(sig, sig.upper)}</span>
          <span style={{ fontSize: 9, color: T.dim, width: 62, textAlign: "right" }}>{sig.lastFired || "—"}</span>
          <StatusBadge status={sig.status} />
          <span style={{ color: T.dim, fontSize: 10 }}>{open ? "▾" : "▸"}</span>
        </div>
      </div>
      <div style={{ fontSize: 9, color: sig.status === "IDLE" ? T.dim : T.text, padding: "0 8px 7px 24px", lineHeight: 1.5 }}>{stillNeeded(sig, data)}</div>
      {open && (
        <div style={{ padding: "0 8px 10px" }}>
          <div style={{ fontSize: 9, color: T.dim, lineHeight: 1.6, marginBottom: 6 }}><span style={{ color: T.orange }}>RULE: </span>{sig.rule}. Counts only after a 10% fall.</div>
          <div style={{ marginBottom: 4 }}><TimeframeBar value={tf} onChange={setTf} count={zoomEnd - zoomStart + 1} /></div>
          <SignalChart dates={z(d)} spx={z(px)} values={z(val)} uppers={z(up)} lowers={z(lo)} events={sig.events} label={sig.name.toUpperCase()} color={color} height={320} />
          <ZoomSlider totalCount={d.length} zoomStart={zoomStart} zoomEnd={zoomEnd} onChange={setZoom} dates={d} />
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// Panel: the condition and the confirmation window
// ═══════════════════════════════════════════════════════════════
function StatePanel({ data }) {
  const { condition: c, oversold: o, latest } = data;
  const line = (label, value, color, text) => (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
      <span style={{ color: T.dim }}>{label} <span style={{ color: T.text }}>{text}</span></span>
      <span style={{ color, fontWeight: 700, letterSpacing: 0.5, whiteSpace: "nowrap" }}>{value}</span>
    </div>
  );
  let verdict = "Keep the second half in cash until the next oversold trigger.", vc = T.dim, tag = "CLOSED";
  if (o?.confirmedOn) { verdict = `Score reached 2 on ${day(o.confirmedOn)}, after the trigger: the second half is in play.`; vc = T.green; tag = "CONFIRMED"; }
  else if (o?.windowOpen) { verdict = `First half in play. Keep the second half until the score reaches 2 (${o.sessionsLeft} sessions left, to ${day(o.windowEnds)}).`; vc = T.amber; tag = "WAITING"; }
  return (
    <div style={{ margin: "6px 8px", padding: "8px 10px", background: T.bgPanel, border: `1px solid ${T.border}`, fontSize: 9, lineHeight: 1.8 }}>
      {line("CONDITION: 10% FALL IN 63 SESSIONS", c.met ? "MET" : "NOT MET", c.met ? T.green : T.dim, c.met ? `${pct(c.worst)} on ${day(c.worstDate)} · valid until ${day(c.validUntil)}` : `worst ${pct(c.worst)}; thrusts do not count`)}
      {line("SCORE", `${latest.score} / 4`, LEVELS[latest.level].color, LEVELS[latest.level].name.toLowerCase())}
      {o?.lastTrigger && line("LAST BTD OVERSOLD TRIGGER", tag, vc, `${day(o.lastTrigger)} · ${o.sessionsSince} sessions ago`)}
      {o?.lastTrigger && <div style={{ color: vc }}>{verdict}</div>}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// LIVE SIGNAL view
// ═══════════════════════════════════════════════════════════════
function LiveView({ data }) {
  const [tf, setTf] = useState("10Y");
  const s = useMemo(() => {
    const c = data.composite;
    const { dates, arrays: [spx, score, fall] } = sliceByTf(c.dates, [c.spx, c.score, c.fall], tf);
    return { dates, spx, score, fall };
  }, [data, tf]);
  const { zoomStart, zoomEnd, setZoom } = useZoom(s.dates.length);
  const z = (a) => a.slice(zoomStart, zoomEnd + 1);
  const ls = data.levelStats, b = data.baseline, conf = ls.find((r) => r.level === 2);
  return (
    <>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "6px 0", borderBottom: `1px solid ${T.border}`, flexWrap: "wrap", gap: 8 }}>
        <div style={{ fontSize: 9, color: T.dim }}>
          <span style={{ color: T.green }}>▲</span> Confirmed
          &nbsp;&nbsp;<span style={{ color: T.amber }}>○</span> Early sign
          &nbsp;&nbsp;<span style={{ color: T.orange }}>●</span> BTD oversold trigger
          &nbsp;&nbsp;<span style={{ color: "rgba(240,184,0,0.8)" }}>█</span> Score (0–4)
          &nbsp;&nbsp;<span style={{ color: T.red }}>▬</span> 10% fall within 63 sessions
        </div>
        <TimeframeBar value={tf} onChange={setTf} count={zoomEnd - zoomStart + 1} />
      </div>
      <div style={{ display: "flex", flex: 1, minHeight: 0 }}>
        <div style={{ flex: "1 1 55%", minWidth: 0, borderRight: `1px solid ${T.border}` }}>
          <SectionTitle>BREADTH THRUST SCORE</SectionTitle>
          <InfoBox>
            <span style={{ color: T.orange, fontWeight: 600 }}>How to read this: </span>
            Thrusts count only after the S&P 500 has fallen 10% or more. Price thrust and breadth surge give 1 point each, a classic NYSE thrust (Zweig, Deemer or Whaley) gives 2; points last 20 sessions.
            One point is an early sign to watch. Two points are a <span style={{ color: T.green }}>▲ confirmation</span>: since 1965 the S&P 500 then gained {(conf["6M"] * 100).toFixed(1)}% on average over six months, and it was higher a year later in {Math.round(conf["1Y_up"] * 100)}% of {conf.n} cases (an average day: {(b["6M"] * 100).toFixed(1)}% over six months).
            Expect less in future: half the historical edge is a sober assumption.
          </InfoBox>
          <div style={{ background: T.bgPanel }}>
            <ScoreChart dates={z(s.dates)} spx={z(s.spx)} score={z(s.score)} fall={z(s.fall)} confirmed={data.composite.confirmed} early={data.composite.early} oversold={data.oversold?.triggers || []} height={420} />
          </div>
          <div style={{ padding: "0 8px" }}><ZoomSlider totalCount={s.dates.length} zoomStart={zoomStart} zoomEnd={zoomEnd} onChange={setZoom} dates={s.dates} /></div>
          <SectionTitle right="S&P 500 return from the next close, average since 1965">WHAT HISTORY SAYS</SectionTitle>
          <div style={{ padding: "4px 8px 8px" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 9, fontFamily: T.font }}>
              <thead><tr style={{ borderBottom: `1px solid ${T.border}` }}>{["SCORE", "CASES", "1M", "3M", "6M", "1Y", "UP AFTER 1Y", "WORST 1Y"].map((h) => <th key={h} style={th(h === "SCORE" ? "left" : "right")}>{h}</th>)}</tr></thead>
              <tbody>
                {ls.map((r) => (
                  <tr key={r.level} style={{ borderBottom: `1px solid ${T.border}`, background: data.latest.level === r.level ? "rgba(240,184,0,0.06)" : "transparent" }}>
                    <td style={td("left", LEVELS[r.level].color)}>{r.label}</td>
                    <td style={td()}>{r.n}</td>
                    {["1M", "3M", "6M", "1Y"].map((k) => <td key={k} style={td("right", pctColor(r[k]))}>{pct(r[k])}</td>)}
                    <td style={td("right", T.bright)}>{r["1Y_up"] == null ? "—" : `${Math.round(r["1Y_up"] * 100)}%`}</td>
                    <td style={td("right", pctColor(r["1Y_min"]))}>{pct(r["1Y_min"])}</td>
                  </tr>
                ))}
                <tr>
                  <td style={td("left", T.dim)}>ANY DAY</td><td style={td("right", T.dim)}>—</td>
                  {["1M", "3M", "6M", "1Y"].map((k) => <td key={k} style={td("right", T.dim)}>{pct(b[k])}</td>)}
                  <td style={td("right", T.dim)}>—</td><td style={td("right", T.dim)}>—</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
        <div style={{ flex: "1 1 45%", minWidth: 0, overflow: "auto" }}>
          <SectionTitle right="Value / trigger · last fired · click to expand">THRUST RULES</SectionTitle>
          <StatePanel data={data} />
          <div>{data.signals.map((sig, i) => <RuleRow key={sig.id} num={i + 1} sig={sig} data={data} />)}</div>
          <InfoBox>
            <span style={{ color: T.orange, fontWeight: 600 }}>Rules: </span>
            1. BTD oversold trigger that has a tier on the BUY WINDOW page: first half. 2. Early sign: wait; when a confirmation came, it came a median of two sessions later. 3. Score 2 after the trigger: second half at the next close.
            4. No confirmation within 126 sessions: the second half stays in cash. 5. Falls of less than 10%: only the first half is in play. 6. Hold six to twelve months.
            7. A new low after a confirmation means stop adding, not sell.
            Backtest on 38 separate set-ups, 2001–2025: +7.1% average after 12 months with 59% invested and a worst case of −22.2%, against +8.7% and −44.5% for all-in at the trigger.
          </InfoBox>
        </div>
      </div>
    </>
  );
}

// ═══════════════════════════════════════════════════════════════
// CONFIRMATIONS view
// ═══════════════════════════════════════════════════════════════
function HistoryView({ data }) {
  const rows = data.history, done = rows.filter((r) => r["1Y"] != null);
  const avg = (k) => { const v = rows.map((r) => r[k]).filter((x) => x != null); return v.length ? v.reduce((a, c) => a + c, 0) / v.length : null; };
  const up = done.length ? done.filter((r) => r["1Y"] > 0).length / done.length : null;
  return (
    <>
      <div style={{ display: "flex", gap: 6, padding: "8px 0", flexWrap: "wrap" }}>
        <StatCell label="CONFIRMATIONS" value={rows.length} sub={`since 1965 · last ${data.latest.lastConfirmed || "—"}`} />
        <StatCell label="AVG 6M" value={pct(avg("6M"))} color={pctColor(avg("6M"))} sub={`any day ${pct(data.baseline["6M"])}`} />
        <StatCell label="AVG 1Y" value={pct(avg("1Y"))} color={pctColor(avg("1Y"))} sub={`any day ${pct(data.baseline["1Y"])}`} />
        <StatCell label="HIGHER AFTER 1Y" value={up == null ? "—" : `${Math.round(up * 100)}%`} color={T.green} sub={`${done.length} with a full year of data`} />
        <StatCell label="SETBACKS" value={rows.filter((r) => r.outcome === "SETBACK").length} color={T.amber} sub="low broken or −10% within 3M" />
      </div>
      <InfoBox>
        <span style={{ color: T.orange, fontWeight: 600 }}>Reading the table: </span>
        Every day the score reached 2 after a 10% fall, once per 21 quiet sessions. Returns run from the next close. <span style={{ color: T.amber }}>SETBACK</span> = within three months the S&P 500 closed below the low of the sell-off or fell 10% from the entry.
        No confirmation came between 1992 and 2007, not even at the 1998 and 2002 lows: silence is not a warning.
      </InfoBox>
      <div style={{ overflow: "auto", padding: "0 8px 8px" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 9, fontFamily: T.font }}>
          <thead><tr style={{ borderBottom: `1px solid ${T.border}` }}>{["DATE", "SPX", "BELOW HIGH", "SCORE", "RULES", ...H_KEYS, "OUTCOME"].map((h) => <th key={h} style={th(["DATE", "RULES", "OUTCOME"].includes(h) ? "left" : "right")}>{h}</th>)}</tr></thead>
          <tbody>
            {rows.slice().reverse().map((r) => (
              <tr key={r.date} style={{ borderBottom: `1px solid ${T.border}` }}>
                <td style={td("left")}>{r.date}</td>
                <td style={td("right", T.bright)}>{r.spx?.toFixed(0)}</td>
                <td style={td()}>{pct(r.belowHigh)}</td>
                <td style={td("right", T.orange)}>{r.score}</td>
                <td style={td("left", T.dim)}>{r.rules.join(" + ")}</td>
                {H_KEYS.map((k) => <td key={k} style={td("right", pctColor(r[k]))}>{pct(r[k])}</td>)}
                <td style={td("left", OUTCOME_COLORS[r.outcome] || T.dim)}>{r.outcome}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

// ═══════════════════════════════════════════════════════════════
// PREVIOUS MODEL view — the first version, loaded only when opened
// ═══════════════════════════════════════════════════════════════
function PreviousView() {
  const [old, setOld] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => { getJson("/api/thrust").then(setOld).catch((e) => setError(e.message)); }, []);
  if (error) return <div style={{ color: T.red, fontSize: 10, padding: 16 }}>ERROR: {error}</div>;
  if (!old) return <div style={{ color: T.dim, fontSize: 10, padding: 16 }}>LOADING</div>;
  return (
    <>
      <InfoBox>
        <span style={{ color: T.orange, fontWeight: 600 }}>First version, kept for reference. </span>
        The review of December 2026 found that its look-back was one session short, that clusters without a classic thrust add no significant edge, and that more than a third of its confirmations fired near market highs. Use the LIVE SIGNAL tab for decisions.
      </InfoBox>
      <PreviousLive data={old} />
    </>
  );
}

// ═══════════════════════════════════════════════════════════════
// Page
// ═══════════════════════════════════════════════════════════════
export default function BreadthThrust() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [subTab, setSubTab] = useState(TABS[0]);
  useEffect(() => { document.title = "SmallFish | Breadth Thrust"; }, []);

  const load = useCallback(async (force = false) => {
    try {
      if (force) setRefreshing(true); else setLoading(true);
      setError(null);
      setData(await getJson("/api/thrust_v2", force));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const latest = data?.latest, lv = latest ? LEVELS[latest.level] : null;
  const chip = (label, value) => (
    <div style={{ padding: "3px 10px", fontSize: 9, fontFamily: T.font, color: T.dim, background: T.bgPanel, border: `1px solid ${T.border}` }}>
      {label} <span style={{ color: T.bright }}>{value || "—"}</span>
    </div>
  );
  const shell = (content) => (
    <div style={{ background: T.bg, minHeight: "100vh", color: T.text, fontFamily: T.font, display: "flex", flexDirection: "column" }}>
      <TitleBar fetchedAt={data?.computedAt} onRefresh={() => load(true)} refreshing={refreshing} />
      <div style={{ flex: 1, display: "flex", flexDirection: "column", padding: "0 16px" }}>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", borderBottom: `1px solid ${T.border}`, padding: "6px 0 0", marginBottom: 12, flexWrap: "wrap", gap: 6 }}>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 12 }}>
            <span style={{ fontSize: 10, fontWeight: 700, color: T.orange, letterSpacing: 1.5, paddingBottom: 6 }}>BREADTH THRUST</span>
            <SubTabs tabs={TABS} active={subTab} onChange={setSubTab} />
          </div>
          {data?.composite && (
            <div style={{ display: "flex", alignItems: "center", gap: 2, paddingBottom: 5, flexWrap: "wrap" }}>
              <div style={{ padding: "3px 10px", fontSize: 10, background: `${lv.color}18`, border: `1px solid ${lv.color}44`, color: lv.color, fontWeight: 700, letterSpacing: 0.5 }}>{lv.name} ({latest.score}/4)</div>
              {chip("LAST CONFIRMED", latest.lastConfirmed)}
              {chip("OVERSOLD", data.oversold?.lastTrigger)}
              {chip("AS OF", data.asOf)}
            </div>
          )}
        </div>
        <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>{content}</div>
      </div>
      <div style={{ textAlign: "center", padding: "10px 0", borderTop: `1px solid ${T.border}` }}>
        <span style={{ color: T.dim, fontSize: 8, letterSpacing: 1, fontFamily: T.font }}>SMALLFISHMACRO · BARCHART BREADTH · GITHUB ACTIONS · VERCEL EDGE</span>
      </div>
    </div>
  );

  if (loading) return shell(
    <div style={{ textAlign: "center", paddingTop: 100 }}>
      <div style={{ fontSize: 12, color: T.orange, letterSpacing: 2, marginBottom: 6 }}>LOADING</div>
      <div style={{ fontSize: 10, color: T.dim }}>Fetching breadth thrust data...</div>
    </div>
  );
  if (error || !data?.composite) return shell(
    <div style={{ textAlign: "center", paddingTop: 100 }}>
      <div style={{ fontSize: 12, color: T.red, marginBottom: 8 }}>ERROR: {error || "no data"}</div>
      <button onClick={() => load(true)} style={{ padding: "4px 14px", fontSize: 10, fontFamily: T.font, border: `1px solid ${T.border}`, background: "transparent", color: T.dim, cursor: "pointer" }}>RETRY</button>
    </div>
  );
  return shell(subTab === TABS[0] ? <LiveView data={data} /> : subTab === TABS[1] ? <HistoryView data={data} /> : <PreviousView />);
}
