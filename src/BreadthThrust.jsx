import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  T, sliceByTf, TimeframeBar, ZoomSlider, useZoom, TitleBar, SubTabs, InfoBox, StatCell,
} from "./App.jsx";

// ═══════════════════════════════════════════════════════════════
// BREADTH THRUST page — opened with ?view=thrust
// Data: data/datasets/btd_thrusts.json (market-dashboard, compute_thrust_json.py) via /api/thrust
// ═══════════════════════════════════════════════════════════════
const API = "/api/thrust";
async function fetchThrust(force = false) {
  const res = await fetch(force ? `${API}?force=true` : API);
  if (!res.ok) throw new Error(`API ${res.status}`);
  return res.json();
}

const LEVELS = {
  0: { name: "NO THRUST", color: T.dim },
  1: { name: "INITIAL", color: T.amber },
  2: { name: "DEVELOPING", color: T.amber },
  3: { name: "CONFIRMED", color: T.green },
  4: { name: "STRONG CLUSTER", color: T.green },
};
const STATUS_COLORS = { FIRED: T.green, ARMED: T.amber, IDLE: T.dim };
const OUTCOME_COLORS = { WORKED: T.green, SETBACK: T.amber, "LOWER AFTER 1Y": T.red, OPEN: T.dim };
const SIGNAL_COLORS = [T.orange, T.cyan, T.orange, T.purple, T.cyan, T.orange, T.purple, T.cyan, T.orange];
const H_KEYS = ["1W", "1M", "3M", "6M", "1Y"];

const pct = (v, d = 1) => v == null ? "—" : `${v >= 0 ? "+" : ""}${(v * 100).toFixed(d)}%`;
const pctColor = (v) => v == null ? T.dim : v >= 0 ? T.green : T.red;
const fmtNum = (v) => v == null ? "—" : Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(3);
const barColor = (c) => c >= 5 ? "rgba(240,184,0,0.95)" : c >= 3 ? "rgba(240,184,0,0.7)" : c === 2 ? "rgba(150,90,0,0.8)" : "rgba(100,45,0,0.85)";

function useWidth(initial) {
  const ref = useRef(null);
  const [W, setW] = useState(initial);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver((e) => { const w = e[0].contentRect.width; if (w > 0) setW(w); });
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, W];
}

// ═══════════════════════════════════════════════════════════════
// ThrustChart — S&P 500 (log) with the thrust count as bars (0–9)
// ═══════════════════════════════════════════════════════════════
function ThrustChart({ dates, spx, count, level3, oversold, height = 440 }) {
  const [ref, W] = useWidth(600);
  const [hover, setHover] = useState(null);
  const n = dates.length;
  if (n < 2) return null;

  const pad = { l: 44, r: 32, t: 4, b: 16 };
  const H = height - pad.t - pad.b;
  const xS = (i) => pad.l + (i / (n - 1)) * (W - pad.l - pad.r);
  const spxV = spx.filter((v) => v != null && v > 0);
  const logMin = Math.log(Math.min(...spxV)) - 0.04;
  const logMax = Math.log(Math.max(...spxV)) + 0.04;
  const ySpx = (v) => (!v || v <= 0) ? null : pad.t + H - ((Math.log(v) - logMin) / (logMax - logMin)) * H;
  const barH = (s) => (s / 9) * H;

  let path = "";
  for (let i = 0; i < n; i++) { const y = ySpx(spx[i]); if (y == null) continue; path += (path ? "L" : "M") + `${xS(i).toFixed(1)},${y.toFixed(1)}`; }

  const l3Set = new Set(level3);
  const osSet = new Set(oversold);
  const l3Pts = [], osPts = [];
  for (let i = 0; i < n; i++) {
    const y = ySpx(spx[i]);
    if (y == null) continue;
    if (l3Set.has(dates[i])) l3Pts.push({ x: xS(i), y });
    if (osSet.has(dates[i])) osPts.push({ x: xS(i), y });
  }

  const bw = Math.max(1, (W - pad.l - pad.r) / n * 0.8);
  const spxLbls = [logMin, (logMin + logMax) / 2, logMax].map((lv) => ({
    y: pad.t + H - ((lv - logMin) / (logMax - logMin)) * H, label: Math.exp(lv).toFixed(0),
  }));
  const scLbls = [0, 3, 6, 9].map((s) => ({ y: pad.t + H - barH(s), label: s.toString() }));

  const handleMouse = (e) => {
    const r = ref.current?.getBoundingClientRect(); if (!r) return;
    const idx = Math.round(((e.clientX - r.left - pad.l) / (W - pad.l - pad.r)) * (n - 1));
    if (idx >= 0 && idx < n) setHover(idx);
  };
  const hx = hover != null ? xS(hover) : null;
  const lvOf = (c) => c >= 5 ? 4 : c >= 3 ? 3 : c;

  return (
    <div ref={ref} style={{ position: "relative", width: "100%" }}
      onMouseMove={handleMouse} onMouseLeave={() => setHover(null)}>
      <svg width={W} height={height} style={{ display: "block" }}>
        {spxLbls.map((l, i) => <line key={i} x1={pad.l} x2={W - pad.r} y1={l.y} y2={l.y} stroke="rgba(255,255,255,0.03)" />)}
        {[2, 3, 5].map((s) => <line key={s} x1={pad.l} x2={W - pad.r} y1={pad.t + H - barH(s)} y2={pad.t + H - barH(s)}
          stroke={s === 3 ? "rgba(0,200,83,0.35)" : "rgba(0,200,83,0.1)"} strokeDasharray="2,4" />)}
        <text x={W - pad.r - 4} y={pad.t + H - barH(3) - 3} fill={T.green} fontSize={8} textAnchor="end" fontFamily={T.font} opacity={0.6}>LEVEL 3</text>
        {count.map((s, i) => s > 0 && <rect key={i} x={xS(i) - bw / 2} y={pad.t + H - barH(s)} width={bw} height={barH(s)} fill={barColor(s)} />)}
        <path d={path} fill="none" stroke={T.bright} strokeWidth={1.2} />
        {osPts.map((p, i) => <circle key={`o${i}`} cx={p.x} cy={p.y + 6} r={2.2} fill={T.orange} opacity={0.8} />)}
        {l3Pts.map((p, i) => <polygon key={`l${i}`} points={`${p.x},${p.y - 7} ${p.x - 4.5},${p.y + 1.5} ${p.x + 4.5},${p.y + 1.5}`} fill={T.green} stroke={T.bg} strokeWidth={0.8} />)}
        {spxLbls.map((l, i) => <text key={i} x={pad.l - 4} y={l.y + 3} fill={T.dim} fontSize={8} textAnchor="end" fontFamily={T.font}>{l.label}</text>)}
        {scLbls.map((l, i) => <text key={i} x={W - pad.r + 4} y={l.y + 3} fill={T.green} fontSize={8} textAnchor="start" fontFamily={T.font} opacity={0.5}>{l.label}</text>)}
        {(() => { const ls = []; const st = Math.max(1, Math.floor(n / 6)); for (let i = 0; i < n; i += st) ls.push(<text key={i} x={xS(i)} y={height - 2} fill={T.dim} fontSize={8} textAnchor="middle" fontFamily={T.font}>{new Date(dates[i]).toLocaleDateString("en-US", { year: "2-digit", month: "short" })}</text>); return ls; })()}
        {hover != null && <>
          <line x1={hx} x2={hx} y1={pad.t} y2={pad.t + H} stroke="rgba(255,255,255,0.15)" strokeWidth={0.5} />
          {ySpx(spx[hover]) != null && <circle cx={hx} cy={ySpx(spx[hover])} r={2.5} fill={T.bright} stroke={T.bg} strokeWidth={1} />}
        </>}
      </svg>
      {hover != null && (
        <div style={{
          position: "absolute", left: Math.min(hx + 10, W - 190), top: pad.t,
          background: "rgba(10,10,12,0.94)", border: `1px solid ${T.borderBright}`,
          padding: "5px 8px", pointerEvents: "none", zIndex: 10,
          fontFamily: T.font, fontSize: 9, lineHeight: 1.5,
        }}>
          <div style={{ color: T.dim }}>{dates[hover]}</div>
          <div style={{ color: T.bright }}>SPX: {spx[hover]?.toLocaleString(undefined, { maximumFractionDigits: 1 })}</div>
          <div style={{ color: barColor(Math.max(1, count[hover])) }}>SIGNALS: {count[hover]} / 9 · {LEVELS[lvOf(count[hover])].name}</div>
          {l3Set.has(dates[hover]) && <div style={{ color: T.green }}>▲ LEVEL 3 REACHED</div>}
          {osSet.has(dates[hover]) && <div style={{ color: T.orange }}>● BTD OVERSOLD TRIGGER</div>}
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// SignalChart — S&P 500 on top, the thrust series below with its trigger levels
// ═══════════════════════════════════════════════════════════════
function SignalChart({ dates, spx, values, uppers, lowers, events, label, color, height = 340 }) {
  const [ref, W] = useWidth(700);
  const [hover, setHover] = useState(null);
  const n = dates.length;
  if (n < 2) return <div style={{ color: T.dim, padding: 16, fontSize: 10 }}>NO DATA</div>;

  const pad = { l: 48, r: 8, t: 4, mid: 16, b: 16 };
  const topH = Math.floor((height - pad.t - pad.mid - pad.b) * 0.5);
  const botH = Math.floor((height - pad.t - pad.mid - pad.b) * 0.5);
  const xScale = (i) => pad.l + (i / (n - 1)) * (W - pad.l - pad.r);
  const minMax = (arrs) => {
    const v = arrs.flat().filter((x) => x != null && isFinite(x));
    if (!v.length) return [0, 1];
    const mn = Math.min(...v), mx = Math.max(...v);
    const m = (mx - mn) * 0.04 || 1;
    return [mn - m, mx + m];
  };
  const [tMin, tMax] = minMax([spx]);
  const [bMin, bMax] = minMax([values, uppers, lowers]);
  const yTop = (v) => v == null ? null : pad.t + topH - ((v - tMin) / (tMax - tMin)) * topH;
  const yBot = (v) => v == null ? null : pad.t + topH + pad.mid + botH - ((v - bMin) / (bMax - bMin)) * botH;
  const buildPath = (vals, yFn) => {
    let p = "", pen = false;
    for (let i = 0; i < n; i++) {
      const y = yFn(vals[i]);
      if (y == null) { pen = false; continue; }
      p += (pen ? "L" : "M") + `${xScale(i).toFixed(1)},${y.toFixed(1)}`;
      pen = true;
    }
    return p;
  };
  const evSet = new Set(events);
  const evPts = [];
  for (let i = 0; i < n; i++) if (evSet.has(dates[i])) { const y = yTop(spx[i]); if (y != null) evPts.push({ x: xScale(i), y }); }
  const topTicks = [tMin, (tMin + tMax) / 2, tMax].map((v) => ({ y: yTop(v), label: fmtNum(v) }));
  const botTicks = [bMin, (bMin + bMax) / 2, bMax].map((v) => ({ y: yBot(v), label: fmtNum(v) }));
  const dateLbls = [];
  const step = Math.max(1, Math.floor(n / 7));
  for (let i = 0; i < n; i += step) dateLbls.push({ x: xScale(i), label: new Date(dates[i]).toLocaleDateString("en-US", { year: "2-digit", month: "short" }) });

  const handleMouse = (e) => {
    const r = ref.current?.getBoundingClientRect(); if (!r) return;
    const idx = Math.round(((e.clientX - r.left - pad.l) / (W - pad.l - pad.r)) * (n - 1));
    if (idx >= 0 && idx < n) setHover(idx);
  };
  const hx = hover != null ? xScale(hover) : null;

  return (
    <div ref={ref} style={{ position: "relative", width: "100%" }}
      onMouseMove={handleMouse} onMouseLeave={() => setHover(null)}>
      <svg width={W} height={height} style={{ display: "block" }}>
        {topTicks.map((l, i) => <line key={`tg${i}`} x1={pad.l} x2={W - pad.r} y1={l.y} y2={l.y} stroke="rgba(255,255,255,0.03)" />)}
        {botTicks.map((l, i) => <line key={`bg${i}`} x1={pad.l} x2={W - pad.r} y1={l.y} y2={l.y} stroke="rgba(255,255,255,0.03)" />)}
        <line x1={pad.l} x2={W - pad.r} y1={pad.t + topH + pad.mid / 2} y2={pad.t + topH + pad.mid / 2} stroke={T.border} strokeWidth={0.5} />
        <path d={buildPath(spx, yTop)} fill="none" stroke={T.bright} strokeWidth={1.2} />
        <path d={buildPath(lowers, yBot)} fill="none" stroke={T.dim} strokeWidth={0.7} strokeDasharray="3,3" opacity={0.8} />
        <path d={buildPath(uppers, yBot)} fill="none" stroke={T.green} strokeWidth={0.7} strokeDasharray="3,3" opacity={0.7} />
        <path d={buildPath(values, yBot)} fill="none" stroke={color} strokeWidth={1} />
        {evPts.map((p, i) => <polygon key={i} points={`${p.x},${p.y - 5} ${p.x - 3.5},${p.y + 1.5} ${p.x + 3.5},${p.y + 1.5}`} fill={T.green} opacity={0.85} />)}
        {topTicks.map((l, i) => <text key={`tl${i}`} x={pad.l - 4} y={l.y + 3} fill={T.dim} fontSize={8} textAnchor="end" fontFamily={T.font}>{l.label}</text>)}
        {botTicks.map((l, i) => <text key={`bl${i}`} x={pad.l - 4} y={l.y + 3} fill={T.dim} fontSize={8} textAnchor="end" fontFamily={T.font}>{l.label}</text>)}
        <text x={pad.l + 4} y={pad.t + 12} fill={T.dim} fontSize={8} fontFamily={T.font} letterSpacing={0.5}>S&P 500 · ▲ SIGNAL FIRED</text>
        <text x={pad.l + 4} y={pad.t + topH + pad.mid + 12} fill={color} fontSize={8} fontFamily={T.font} letterSpacing={0.5}>
          {label} <tspan fill={T.green}>- - TRIGGER LEVEL</tspan> <tspan fill={T.dim}>- - WASHOUT LEVEL</tspan>
        </text>
        {dateLbls.map((l, i) => <text key={i} x={l.x} y={height - 2} fill={T.dim} fontSize={8} textAnchor="middle" fontFamily={T.font}>{l.label}</text>)}
        {hover != null && <>
          <line x1={hx} x2={hx} y1={pad.t} y2={height - pad.b} stroke="rgba(255,255,255,0.15)" strokeWidth={0.5} />
          {yTop(spx[hover]) != null && <circle cx={hx} cy={yTop(spx[hover])} r={2.5} fill={T.bright} stroke={T.bg} strokeWidth={1} />}
          {yBot(values[hover]) != null && <circle cx={hx} cy={yBot(values[hover])} r={2.5} fill={color} stroke={T.bg} strokeWidth={1} />}
        </>}
      </svg>
      {hover != null && (
        <div style={{
          position: "absolute", left: Math.min(hx + 10, W - 190), top: pad.t,
          background: "rgba(10,10,12,0.94)", border: `1px solid ${T.borderBright}`,
          padding: "5px 8px", pointerEvents: "none", zIndex: 10,
          fontFamily: T.font, fontSize: 9, lineHeight: 1.5,
        }}>
          <div style={{ color: T.dim }}>{dates[hover]}</div>
          <div style={{ color: T.bright }}>S&P 500: {spx[hover]?.toLocaleString(undefined, { maximumFractionDigits: 1 })}</div>
          <div style={{ color }}>{label}: {fmtNum(values[hover])}</div>
          <div style={{ color: T.green }}>TRIGGER: {fmtNum(uppers[hover])}</div>
          {lowers[hover] != null && <div style={{ color: T.dim }}>WASHOUT: {fmtNum(lowers[hover])}</div>}
          {evSet.has(dates[hover]) && <div style={{ color: T.green }}>▲ FIRED</div>}
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// Small pieces
// ═══════════════════════════════════════════════════════════════
function StatusBadge({ status }) {
  const color = STATUS_COLORS[status] || T.dim;
  const on = status !== "IDLE";
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", justifyContent: "center",
      width: 48, padding: "2px 0", fontSize: 9, fontWeight: 700,
      fontFamily: T.font, letterSpacing: 0.5,
      background: on ? `${color}18` : "transparent", color,
      border: `1px solid ${on ? color + "55" : T.border}`,
    }}>{status}</span>
  );
}

function SectionTitle({ children, right }) {
  return (
    <div style={{
      fontSize: 11, fontWeight: 700, color: T.white, letterSpacing: 0.8,
      padding: "8px 8px 0", display: "flex", justifyContent: "space-between",
    }}>
      <span>{children}</span>
      {right && <span style={{ fontWeight: 400, color: T.dim, fontSize: 9, letterSpacing: 0.3 }}>{right}</span>}
    </div>
  );
}

const th = (align = "right") => ({
  padding: "5px 4px", textAlign: align, color: T.dim, fontWeight: 600, letterSpacing: 0.5,
  position: "sticky", top: 0, background: T.bg, zIndex: 1,
});
const td = (align = "right", color = T.text) => ({ padding: "4px 4px", textAlign: align, color });

// ═══════════════════════════════════════════════════════════════
// SignalRow — expandable, like the BTD indicator rows
// ═══════════════════════════════════════════════════════════════
function SignalRow({ num, sig, dates, spx, color }) {
  const [expanded, setExpanded] = useState(false);
  const [tf, setTf] = useState("5Y");
  const { dates: slD, arrays: [slSpx, slVal, slUp, slLo] } = useMemo(
    () => sliceByTf(dates, [spx, sig.values, sig.uppers, sig.lowers], tf),
    [dates, spx, sig, tf]
  );
  const { zoomStart, zoomEnd, setZoom } = useZoom(slD.length);
  const z = (a) => a.slice(zoomStart, zoomEnd + 1);

  return (
    <div style={{ background: expanded ? T.bgCard : "transparent", borderBottom: `1px solid ${T.border}` }}>
      <div onClick={() => setExpanded(!expanded)} style={{
        display: "flex", alignItems: "center", justifyContent: "space-between",
        padding: "7px 8px 7px 0", cursor: "pointer", gap: 8,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
          <span style={{
            width: 16, height: 16, borderRadius: 2, background: T.border, color: T.text,
            fontSize: 9, fontWeight: 700, fontFamily: T.font, flex: "0 0 auto",
            display: "inline-flex", alignItems: "center", justifyContent: "center",
          }}>{num}</span>
          <span style={{ fontSize: 10, color: expanded ? T.bright : T.text, fontWeight: 500, letterSpacing: 0.2 }}>{sig.name}</span>
          <span style={{ fontSize: 8, color: T.dim, letterSpacing: 0.3, whiteSpace: "nowrap" }}>{sig.family.toUpperCase()}</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flex: "0 0 auto" }}>
          <span style={{ fontSize: 9, color: T.dim }}>
            <span style={{ color: T.bright }}>{fmtNum(sig.value)}</span> / {fmtNum(sig.upper)}
          </span>
          <span style={{ fontSize: 9, color: T.dim, width: 62, textAlign: "right" }}>{sig.lastFired || "—"}</span>
          <StatusBadge status={sig.status} />
          <span style={{ color: T.dim, fontSize: 10 }}>{expanded ? "▾" : "▸"}</span>
        </div>
      </div>
      {expanded && (
        <div style={{ padding: "0 8px 10px" }}>
          <div style={{ fontSize: 9, color: T.dim, lineHeight: 1.6, marginBottom: 6 }}>
            <span style={{ color: T.orange }}>RULE: </span>{sig.rule}.
            {sig.kind === "walk-forward" && " Both levels are percentiles of the series' own history up to the previous close, so they drift over time."}
          </div>
          <div style={{ display: "flex", justifyContent: "flex-start", marginBottom: 4 }}>
            <TimeframeBar value={tf} onChange={setTf} count={zoomEnd - zoomStart + 1} />
          </div>
          <SignalChart dates={z(slD)} spx={z(slSpx)} values={z(slVal)} uppers={z(slUp)} lowers={z(slLo)}
            events={sig.events} label={sig.name.toUpperCase()} color={color} height={320} />
          <ZoomSlider totalCount={slD.length} zoomStart={zoomStart} zoomEnd={zoomEnd} onChange={setZoom} dates={slD} />
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// Confirmation window — link to the BTD oversold triggers
// ═══════════════════════════════════════════════════════════════
function ConfirmationWindow({ os, latest }) {
  if (!os?.lastTrigger) return null;
  let verdict, color;
  if (os.confirmedOn) {
    verdict = `Level 3 reached on ${os.confirmedOn}: the confirmation half is in play.`;
    color = T.green;
  } else if (os.windowOpen) {
    verdict = `Waiting for Level 3. Oversold half in play; keep the second half until the count reaches 3 (${os.sessionsLeft} sessions left, to about ${os.windowEndsApprox}).`;
    color = T.amber;
  } else {
    verdict = "Window closed without Level 3: keep the second half in cash until the next oversold trigger.";
    color = T.dim;
  }
  return (
    <div style={{ margin: "6px 8px", padding: "8px 10px", background: T.bgPanel, border: `1px solid ${T.border}`, fontSize: 9, lineHeight: 1.7 }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 2 }}>
        <span style={{ color: T.white, fontWeight: 700, letterSpacing: 0.8, fontSize: 10 }}>CONFIRMATION WINDOW</span>
        <span style={{ color, fontWeight: 700, letterSpacing: 0.5 }}>{os.confirmedOn ? "CONFIRMED" : os.windowOpen ? "OPEN" : "CLOSED"}</span>
      </div>
      <div style={{ color: T.dim }}>
        LAST BTD OVERSOLD TRIGGER <span style={{ color: T.bright }}>{os.lastTrigger}</span> · {os.sessionsSince} SESSIONS AGO ·
        HIGHEST LEVEL SINCE <span style={{ color: LEVELS[os.maxLevelSince]?.color || T.dim }}>{os.maxLevelSince}</span> ·
        NOW <span style={{ color: LEVELS[latest.level].color }}>{latest.count}/9</span>
      </div>
      <div style={{ color }}>{verdict}</div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// LIVE SIGNAL view
// ═══════════════════════════════════════════════════════════════
function LiveView({ data }) {
  const [tf, setTf] = useState("10Y");
  const sliced = useMemo(() => {
    const c = data.composite;
    const { dates, arrays: [spx, count] } = sliceByTf(c.dates, [c.spx, c.count], tf);
    return { dates, spx, count };
  }, [data, tf]);
  const len = sliced.dates.length;
  const { zoomStart, zoomEnd, setZoom } = useZoom(len);
  const zoomed = useMemo(() => ({
    dates: sliced.dates.slice(zoomStart, zoomEnd + 1),
    spx: sliced.spx.slice(zoomStart, zoomEnd + 1),
    count: sliced.count.slice(zoomStart, zoomEnd + 1),
  }), [sliced, zoomStart, zoomEnd]);

  const ls = data.levelStats || [];
  const l3 = ls.find((r) => r.level === 3);
  const b = data.baseline || {};
  const active = data.signals.filter((s) => s.status === "FIRED").length;
  const armed = data.signals.filter((s) => s.status === "ARMED").length;

  return (
    <>
      <div style={{
        display: "flex", alignItems: "center", justifyContent: "space-between",
        padding: "6px 0", borderBottom: `1px solid ${T.border}`, flexWrap: "wrap", gap: 8,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 9, color: T.dim }}>
          <span>
            <span style={{ color: T.green }}>▲</span> Level 3 reached
            &nbsp;&nbsp;<span style={{ color: T.orange }}>●</span> BTD oversold trigger
            &nbsp;&nbsp;<span style={{ color: "rgba(240,184,0,0.8)" }}>█</span> Thrust signals (last 20 sessions)
          </span>
          <span>FIRED: <span style={{ color: T.green, fontWeight: 700 }}>{active}</span><span> / 9</span></span>
          <span>ARMED: <span style={{ color: T.amber, fontWeight: 700 }}>{armed}</span></span>
        </div>
        <TimeframeBar value={tf} onChange={setTf} count={zoomed.dates.length} />
      </div>

      <div style={{ display: "flex", gap: 0, flex: 1, minHeight: 0 }}>
        {/* LEFT */}
        <div style={{ flex: "1 1 55%", minWidth: 0, borderRight: `1px solid ${T.border}` }}>
          <SectionTitle>BREADTH THRUST COMPOSITE</SectionTitle>
          <InfoBox>
            <span style={{ color: T.orange, fontWeight: 600 }}>How to read this: </span>
            Bars count how many of the 9 breadth thrust signals fired in the last 20 sessions (0–9). A thrust is a sudden swing from washed-out to broad buying across many stocks. One signal alone has no reliable edge; two is a watch; three or more is a <span style={{ color: T.green }}>▲ confirmed thrust</span>
            {l3 && <>: since 1968 the S&P 500 then rose {pct(l3["6M"])} on average over six months and was higher a year later in {Math.round((l3["1Y_up"] || 0) * 100)}% of {l3.n} cases (an average day: {pct(b["6M"])} over six months)</>}.
            {" "}<span style={{ color: T.orange }}>●</span> marks the oversold triggers of the BTD tab: buy half there, the other half at Level 3.
          </InfoBox>
          <div style={{ background: T.bgPanel }}>
            <ThrustChart dates={zoomed.dates} spx={zoomed.spx} count={zoomed.count}
              level3={data.composite.level3} oversold={data.oversold?.triggers || []} height={420} />
          </div>
          <div style={{ padding: "0 8px" }}>
            <ZoomSlider totalCount={len} zoomStart={zoomStart} zoomEnd={zoomEnd} onChange={setZoom} dates={sliced.dates} />
          </div>

          <SectionTitle right="S&P 500 return from the next close, average since 1968">WHAT HISTORY SAYS</SectionTitle>
          <div style={{ padding: "4px 8px 8px" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 9, fontFamily: T.font }}>
              <thead>
                <tr style={{ borderBottom: `1px solid ${T.border}` }}>
                  {["LEVEL", "CASES", "1M", "3M", "6M", "1Y", "UP AFTER 1Y"].map((h) => <th key={h} style={th(h === "LEVEL" ? "left" : "right")}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {ls.map((r) => (
                  <tr key={r.level} style={{ borderBottom: `1px solid ${T.border}`, background: data.latest.level === r.level ? "rgba(240,184,0,0.06)" : "transparent" }}>
                    <td style={td("left", LEVELS[r.level].color)}>{r.label}</td>
                    <td style={td()}>{r.n}</td>
                    {["1M", "3M", "6M", "1Y"].map((k) => <td key={k} style={td("right", pctColor(r[k]))}>{pct(r[k])}</td>)}
                    <td style={td("right", T.bright)}>{r["1Y_up"] == null ? "—" : `${Math.round(r["1Y_up"] * 100)}%`}</td>
                  </tr>
                ))}
                <tr>
                  <td style={td("left", T.dim)}>ANY DAY</td>
                  <td style={td("right", T.dim)}>—</td>
                  {["1M", "3M", "6M", "1Y"].map((k) => <td key={k} style={td("right", T.dim)}>{pct(b[k])}</td>)}
                  <td style={td("right", T.dim)}>—</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* RIGHT */}
        <div style={{ flex: "1 1 45%", minWidth: 0, overflow: "auto" }}>
          <SectionTitle right="Value / trigger · last fired · click to expand">THRUST SIGNALS</SectionTitle>
          <ConfirmationWindow os={data.oversold} latest={data.latest} />
          <InfoBox>
            <span style={{ color: T.orange, fontWeight: 600 }}>Reading the table: </span>
            <span style={{ color: T.green, fontWeight: 600 }}>FIRED</span> = the signal fired within the last 20 sessions and counts toward the level.{" "}
            <span style={{ color: T.amber, fontWeight: 600 }}>ARMED</span> = the series was washed out within the last 10 sessions, so a thrust can fire now.{" "}
            <span style={{ color: T.dim }}>IDLE</span> = neither. Expand a row for its history: green dashes are the trigger level, grey dashes the washout level, ▲ each firing.
          </InfoBox>
          <div>
            {data.signals.map((s, i) => (
              <SignalRow key={s.id} num={i + 1} sig={s} dates={data.signalDates} spx={data.signalSpx} color={SIGNAL_COLORS[i % SIGNAL_COLORS.length]} />
            ))}
          </div>
          <InfoBox>
            <span style={{ color: T.orange, fontWeight: 600 }}>Deployment rules: </span>
            1. BTD oversold trigger: invest half. 2. Level 2: watch only. 3. Level 3 within 63 sessions of a trigger: invest the other half.
            4. No Level 3 within 63 sessions: keep the second half in cash; the next trigger restarts the clock.
            5. Hold six to twelve months. 6. A new low after Level 3 means stop adding, not sell.
            Research backtest, 116 triggers 2001–2025: +13.7% average after 12 months and a worst case of −22.7%, against +14.8% and −45.4% for all-in at the trigger.
          </InfoBox>
        </div>
      </div>
    </>
  );
}

// ═══════════════════════════════════════════════════════════════
// LEVEL 3 HISTORY view
// ═══════════════════════════════════════════════════════════════
function HistoryView({ data }) {
  const rows = data.level3History || [];
  const done = rows.filter((r) => r["1Y"] != null);
  const avg = (k) => { const v = rows.map((r) => r[k]).filter((x) => x != null); return v.length ? v.reduce((a, c) => a + c, 0) / v.length : null; };
  const up = done.length ? done.filter((r) => r["1Y"] > 0).length / done.length : null;
  const setbacks = rows.filter((r) => r.outcome === "SETBACK").length;

  return (
    <>
      <div style={{ display: "flex", gap: 6, padding: "8px 0" }}>
        <StatCell label="LEVEL 3 EVENTS" value={rows.length} sub={`since 1968 · last ${data.latest.lastLevel3 || "—"}`} />
        <StatCell label="AVG 6M" value={pct(avg("6M"))} color={pctColor(avg("6M"))} sub={`any day ${pct(data.baseline?.["6M"])}`} />
        <StatCell label="AVG 1Y" value={pct(avg("1Y"))} color={pctColor(avg("1Y"))} sub={`any day ${pct(data.baseline?.["1Y"])}`} />
        <StatCell label="HIGHER AFTER 1Y" value={up == null ? "—" : `${Math.round(up * 100)}%`} color={T.green} sub={`${done.length} with a full year of data`} />
        <StatCell label="SETBACKS" value={setbacks} color={T.amber} sub="prior low broken or −10% within 3M" />
      </div>
      <InfoBox>
        <span style={{ color: T.orange, fontWeight: 600 }}>Reading the table: </span>
        Every day the count first reached 3 (after 21 sessions below it). Returns run from the next close.{" "}
        <span style={{ color: T.green }}>WORKED</span> = no setback and higher after a year.{" "}
        <span style={{ color: T.amber }}>SETBACK</span> = within three months the S&P 500 closed below its lowest close of the prior three months, or fell 10% from the entry.{" "}
        <span style={{ color: T.red }}>LOWER AFTER 1Y</span> = down a year later. <span style={{ color: T.dim }}>OPEN</span> = less than a year of data.
      </InfoBox>
      <div style={{ overflow: "auto", padding: "0 8px 8px" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 9, fontFamily: T.font }}>
          <thead>
            <tr style={{ borderBottom: `1px solid ${T.border}` }}>
              {["DATE", "SPX", "SIGNALS", ...H_KEYS, "OUTCOME"].map((h) => <th key={h} style={th(h === "DATE" || h === "OUTCOME" ? "left" : "right")}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.slice().reverse().map((r) => (
              <tr key={r.date} style={{ borderBottom: `1px solid ${T.border}` }}>
                <td style={td("left")}>{r.date}</td>
                <td style={td("right", T.bright)}>{r.spx?.toFixed(0)}</td>
                <td style={td("right", T.orange)}>{r.count}</td>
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
// Page
// ═══════════════════════════════════════════════════════════════
export default function BreadthThrust() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [subTab, setSubTab] = useState("LIVE SIGNAL");

  useEffect(() => { document.title = "SmallFish | Breadth Thrust"; }, []);

  const load = useCallback(async (force = false) => {
    try {
      if (force) setRefreshing(true); else setLoading(true);
      setError(null);
      setData(await fetchThrust(force));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const latest = data?.latest;
  const lv = latest ? LEVELS[latest.level] : null;

  const shell = (content) => (
    <div style={{ background: T.bg, minHeight: "100vh", color: T.text, fontFamily: T.font, display: "flex", flexDirection: "column" }}>
      <TitleBar fetchedAt={data?.computedAt} onRefresh={() => load(true)} refreshing={refreshing} />
      <div style={{ flex: 1, display: "flex", flexDirection: "column", padding: "0 16px" }}>
        <div style={{
          display: "flex", alignItems: "flex-end", justifyContent: "space-between",
          borderBottom: `1px solid ${T.border}`, padding: "6px 0 0", marginBottom: 12,
        }}>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 12 }}>
            <span style={{ fontSize: 10, fontWeight: 700, color: T.orange, letterSpacing: 1.5, paddingBottom: 6 }}>BREADTH THRUST</span>
            <SubTabs tabs={["LIVE SIGNAL", "LEVEL 3 HISTORY"]} active={subTab} onChange={setSubTab} />
          </div>
          {data && (
            <div style={{ display: "flex", alignItems: "center", gap: 2, paddingBottom: 5 }}>
              <div style={{
                padding: "3px 10px", fontSize: 10, fontFamily: T.font,
                background: `${lv.color}18`, border: `1px solid ${lv.color}44`,
                color: lv.color, fontWeight: 700, letterSpacing: 0.5,
              }}>
                {lv.name} ({latest.count}/9)
              </div>
              <div style={{ padding: "3px 10px", fontSize: 9, fontFamily: T.font, color: T.dim, background: T.bgPanel, border: `1px solid ${T.border}` }}>
                LAST L3 <span style={{ color: T.bright }}>{latest.lastLevel3 || "—"}</span>
              </div>
              <div style={{ padding: "3px 10px", fontSize: 9, fontFamily: T.font, color: T.dim, background: T.bgPanel, border: `1px solid ${T.border}` }}>
                OVERSOLD <span style={{ color: T.bright }}>{data.oversold?.lastTrigger || "—"}</span>
              </div>
              <div style={{ padding: "3px 10px", fontSize: 9, fontFamily: T.font, color: T.dim, background: T.bgPanel, border: `1px solid ${T.border}` }}>
                AS OF <span style={{ color: T.bright }}>{data.asOf}</span>
              </div>
            </div>
          )}
        </div>
        <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>{content}</div>
      </div>
      <div style={{ textAlign: "center", padding: "10px 0", borderTop: `1px solid ${T.border}` }}>
        <span style={{ color: T.dim, fontSize: 8, letterSpacing: 1, fontFamily: T.font }}>
          SMALLFISHMACRO · BARCHART BREADTH · GITHUB ACTIONS · VERCEL EDGE
        </span>
      </div>
    </div>
  );

  if (loading) {
    return shell(
      <div style={{ textAlign: "center", paddingTop: 100 }}>
        <div style={{ fontSize: 12, color: T.orange, letterSpacing: 2, marginBottom: 6 }}>LOADING</div>
        <div style={{ fontSize: 10, color: T.dim }}>Fetching breadth thrust data...</div>
      </div>
    );
  }
  if (error || !data?.composite) {
    return shell(
      <div style={{ textAlign: "center", paddingTop: 100 }}>
        <div style={{ fontSize: 12, color: T.red, marginBottom: 8 }}>ERROR: {error || "no data"}</div>
        <button onClick={() => load(true)} style={{
          padding: "4px 14px", fontSize: 10, fontFamily: T.font,
          border: `1px solid ${T.border}`, background: "transparent", color: T.dim, cursor: "pointer",
        }}>RETRY</button>
      </div>
    );
  }
  return shell(subTab === "LIVE SIGNAL" ? <LiveView data={data} /> : <HistoryView data={data} />);
}
