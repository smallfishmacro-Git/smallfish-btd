import { useState, useMemo } from "react";
import { TF_LIST, sliceByTf, useZoom } from "./shared.js";
import { H_KEYS, HistoryItem, Status, dotsOn, fmtNum, pct, spxDomain, tone, total, wear, whole } from "./parts.jsx";
import { HEAT, countColor } from "./codes.js";
import { day } from "./taillight/tokens.js";
import { KV, Range, Section, Signal, Stat, Stats, Steps, ZoomSlider } from "./taillight/ui.jsx";
import { Key, TimeChart } from "./taillight/chart.jsx";

// ═══════════════════════════════════════════════════════════════
// BREADTH THRUST, first version (nine-signal count): kept for reference,
// shown in the Previous model tab of BreadthThrust.jsx
// Data: data/datasets/btd_thrusts.json (market-dashboard, compute_thrust_json.py) via /api/thrust
// ═══════════════════════════════════════════════════════════════
const LEVELS = {
  0: { name: "No thrust", kind: "off" },
  1: { name: "Initial", kind: "off" },
  2: { name: "Developing", kind: "armed" },
  3: { name: "Confirmed", kind: "on" },
  4: { name: "Strong cluster", kind: "on" },
};
const LEVEL_COLOR = { 2: countColor(2), 3: countColor(3), 4: countColor(5) };
const OUTCOMES = { WORKED: ["Worked", "on"], SETBACK: ["Setback", "ring"], "LOWER AFTER 1Y": ["Lower after 1Y", "ring"], OPEN: ["Open", "off"] };
const label = (s) => s ? s[0] + s.slice(1).toLowerCase() : s;

// ═══════════════════════════════════════════════════════════════
// ThrustChart: S&P 500 (log), the thrust count (0 to 9) under it
// ═══════════════════════════════════════════════════════════════
function ThrustChart({ dates, spx, count, level3, oversold }) {
  if (dates.length < 2) return null;
  const l3Set = new Set(level3), osSet = new Set(oversold);
  const lvOf = (c) => c >= 5 ? 4 : c >= 3 ? 3 : c;
  return (
    <TimeChart
      dates={dates} height={450} label="S&P 500 with Level 3 days and BTD triggers, and the number of thrust signals"
      panels={[
        { title: "S&P 500, log scale", share: 2.4, scale: "log", domain: spxDomain(spx), format: whole, lines: [{ name: "S&P 500", values: spx, tone: "soft", end: true }],
          marks: [...dotsOn(dates, spx, oversold, { kind: "dot", r: 2.8, dy: 7, color: HEAT.blue }), ...dotsOn(dates, spx, level3, { kind: "on", r: 5 }).map((m) => ({ ...m, color: countColor(Math.max(3, count[m.i])) }))] },
        { title: "Thrust signals of the last 20 sessions, three is Level 3", share: 1, domain: [0, 9], ticks: [0, 3, 6, 9], bars: [{ values: count, tone: (v) => countColor(v) || "off" }] },
      ]}
      tip={(i) => ({ head: day(dates[i]), rows: [
        ["S&P 500", spx[i]?.toLocaleString("en-US", { maximumFractionDigits: 1 })],
        ["Signals", `${count[i]}/9, ${LEVELS[lvOf(count[i])].name.toLowerCase()}`, countColor(count[i])],
        l3Set.has(dates[i]) && ["Level 3", "Reached", countColor(Math.max(3, count[i]))], osSet.has(dates[i]) && ["BTD oversold trigger", "Today", HEAT.blue],
      ] })}
    />
  );
}

// ═══════════════════════════════════════════════════════════════
// SignalRow: opens to the history, like the rules of the live model
// ═══════════════════════════════════════════════════════════════
function SignalRow({ num, sig, dates, spx }) {
  const series = useMemo(() => [spx, sig.values, sig.uppers, sig.lowers], [spx, sig]);
  return (
    <HistoryItem no={num} name={sig.name} sub={sig.family}
      aside={<><span><b>{fmtNum(sig.value)}</b> of {fmtNum(sig.upper)}</span><span>{sig.lastFired ? day(sig.lastFired) : "—"}</span><Status status={sig.status} /></>}
      rule={<><b>Rule.</b> {sig.rule}.{sig.kind === "walk-forward" && " Both levels are percentiles of the series' own history up to the previous close, so they drift over time."}</>}
      dates={dates} series={series} events={sig.events} />
  );
}

// ═══════════════════════════════════════════════════════════════
// Confirmation window: link to the BTD oversold triggers
// ═══════════════════════════════════════════════════════════════
function ConfirmationWindow({ os, latest }) {
  if (!os?.lastTrigger) return null;
  let verdict, kind;
  if (os.confirmedOn) {
    verdict = `Level 3 reached on ${day(os.confirmedOn)}: the confirmation half is in play.`;
    kind = "on";
  } else if (os.windowOpen) {
    verdict = `Waiting for Level 3. Oversold half in play; keep the second half until the count reaches 3 (${os.sessionsLeft} sessions left, to about ${day(os.windowEndsApprox)}).`;
    kind = "armed";
  } else {
    verdict = "Window closed without Level 3: keep the second half in cash until the next oversold trigger.";
    kind = "off";
  }
  return (
    <div style={{ marginBottom: 14 }}>
      <KV label="Confirmation window" sub={`Last BTD oversold trigger ${day(os.lastTrigger)}, ${os.sessionsSince} sessions ago`}><Signal kind={kind}>{os.confirmedOn ? "Confirmed" : os.windowOpen ? "Open" : "Closed"}</Signal></KV>
      <KV label="Highest level since">{os.maxLevelSince}</KV>
      <KV label="Signals now">{latest.count}/9</KV>
      <p className="tl-callout" style={{ marginTop: 6 }}>{verdict}</p>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// Live view of the first version
// ═══════════════════════════════════════════════════════════════
export function LiveView({ data }) {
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
      <div className="tl-bar">
        <Key style={{ margin: 0 }} items={[{ name: "Level 2", shape: "bar", tone: countColor(2) }, { name: "Level 3", shape: "on", color: countColor(3) }, { name: "Level 4", shape: "on", color: countColor(5) }, { name: "BTD oversold trigger", shape: "dot", r: 3.4, color: HEAT.blue }]} />
        <span className="tl-sub"><b>{active}</b> of 9 fired, <b>{armed}</b> armed</span>
        <Range options={TF_LIST} value={tf} onChange={setTf} count={zoomed.dates.length} className="tl-bar-end" />
      </div>
      <div className="tl-cols">
        <div className="tl-stack">
          <Section title="Breadth thrust composite" note={<>
            <b>How to read it.</b> The bars count how many of the 9 breadth thrust signals fired in the last 20 sessions. A thrust is a sudden swing from washed-out to broad buying across many stocks. One signal alone has no reliable edge; two is a watch; three or more is a confirmed thrust
            {l3 && <>: since 1968 the S&P 500 then rose {pct(l3["6M"])} on average over six months and was higher a year later in {Math.round((l3["1Y_up"] || 0) * 100)}% of {l3.n} cases (an average day: {pct(b["6M"])} over six months)</>}.
            {" "}The small dots under the line are the oversold triggers of the BTD page: buy half there, the other half at Level 3.
          </>}>
            <ThrustChart dates={zoomed.dates} spx={zoomed.spx} count={zoomed.count} level3={data.composite.level3} oversold={data.oversold?.triggers || []} />
            <ZoomSlider totalCount={len} zoomStart={zoomStart} zoomEnd={zoomEnd} onChange={setZoom} dates={sliced.dates} />
          </Section>
          <Section title="What history says" sub="S&P 500 return from the next close, average since 1968">
            <div className="tl-scroll"><table className="tl-table">
              <thead><tr>{["Level", "Cases", "1M", "3M", "6M", "1Y", "Up after 1Y"].map((h, i) => <th key={h} scope="col" className={i ? "r" : undefined}>{h}</th>)}</tr></thead>
              <tbody>
                {ls.map((r) => (
                  <tr key={r.level} className={data.latest.level === r.level ? "lit" : undefined} style={wear(LEVEL_COLOR[r.level])}>
                    <th scope="row" className={LEVEL_COLOR[r.level] && "lit"}>{label(r.label)}</th>
                    <td className="r">{r.n}</td>
                    {["1M", "3M", "6M", "1Y"].map((k) => <td key={k} className={`r ${tone(r[k])}`}>{pct(r[k])}</td>)}
                    <td className="r up">{r["1Y_up"] == null ? "—" : `${Math.round(r["1Y_up"] * 100)}%`}</td>
                  </tr>
                ))}
                <tr>
                  <th scope="row" className="dim">Any day</th><td className="r dim">—</td>
                  {["1M", "3M", "6M", "1Y"].map((k) => <td key={k} className="r dim">{pct(b[k])}</td>)}
                  <td className="r dim">—</td>
                </tr>
              </tbody>
            </table></div>
          </Section>
        </div>

        <div className="tl-stack">
          <Section title="Thrust signals" aside={<span className="tl-sub">Value of trigger, last fired. Open a row for its history</span>} note={<>
            <b>Fired</b>: the signal fired within the last 20 sessions and counts toward the level. <b>Armed</b>: the series was washed out within the last 10 sessions, so a thrust can fire now. <b>Idle</b>: neither. In the history of a row the dotted lines are the trigger and the washout level, and a lit dot marks each firing.
          </>}>
            <ConfirmationWindow os={data.oversold} latest={data.latest} />
            <div>{data.signals.map((s, i) => <SignalRow key={s.id} num={i + 1} sig={s} dates={data.signalDates} spx={data.signalSpx} />)}</div>
          </Section>
          <Section title="Deployment rules" note="Research backtest, 116 triggers 2001–2025: +13.7% average after 12 months and a worst case of −22.7%, against +14.8% and −45.4% for all-in at the trigger.">
            <Steps items={[
              "BTD oversold trigger: invest half.",
              "Level 2: watch only.",
              "Level 3 within 63 sessions of a trigger: invest the other half.",
              "No Level 3 within 63 sessions: keep the second half in cash; the next trigger restarts the clock.",
              "Hold six to twelve months.",
              "A new low after Level 3 means stop adding, not sell.",
            ]} />
          </Section>
        </div>
      </div>
    </>
  );
}

// ═══════════════════════════════════════════════════════════════
// Level 3 history of the first version
// ═══════════════════════════════════════════════════════════════
export function HistoryView({ data }) {
  const rows = data.level3History || [];
  const done = rows.filter((r) => r["1Y"] != null);
  const avg = (k) => total(rows, k);
  const up = done.length ? done.filter((r) => r["1Y"] > 0).length / done.length : null;
  const setbacks = rows.filter((r) => r.outcome === "SETBACK").length;

  return (
    <div className="tl-stack tl-first">
      <Stats min={170}>
        <Stat label="Higher after 1Y" value={up == null ? "—" : `${Math.round(up * 100)}%`} tone="lit" sub={`${done.length} with a full year of data`} />
        <Stat label="Average after 6M" value={pct(avg("6M"))} sub={<>Any day <b>{pct(data.baseline?.["6M"])}</b></>} />
        <Stat label="Average after 1Y" value={pct(avg("1Y"))} sub={<>Any day <b>{pct(data.baseline?.["1Y"])}</b></>} />
        <Stat label="Level 3 events" value={rows.length} sub={`Since 1968, last ${day(data.latest.lastLevel3) || "—"}`} />
        <Stat label="Setbacks" value={setbacks} sub="Prior low broken or −10% within 3M" />
      </Stats>
      <Section title="Every Level 3 day" sub="Returns run from the next close" note={<>
        Every day the count first reached 3 (after 21 sessions below it). <b>Worked</b>: no setback and higher after a year. <b>Setback</b>: within three months the S&P 500 closed below its lowest close of the prior three months, or fell 10% from the entry. <b>Lower after 1Y</b>: down a year later. <b>Open</b>: less than a year of data.
      </>}>
        <div className="tl-scroll"><table className="tl-table tight">
          <thead><tr>{["Date", "S&P 500", "Signals", ...H_KEYS, "Outcome"].map((h) => <th key={h} scope="col" className={h === "Date" || h === "Outcome" ? undefined : "r"}>{h}</th>)}</tr></thead>
          <tbody>
            {rows.slice().reverse().map((r) => { const [name, kind] = OUTCOMES[r.outcome] || [r.outcome, "off"]; return (
              <tr key={r.date}>
                <th scope="row" style={{ whiteSpace: "nowrap" }}>{day(r.date)}</th>
                <td className="r">{whole(r.spx)}</td>
                <td className="r">{r.count}</td>
                {H_KEYS.map((k) => <td key={k} className={`r ${tone(r[k])}`}>{pct(r[k])}</td>)}
                <td><Signal kind={kind}>{name}</Signal></td>
              </tr>
            ); })}
          </tbody>
        </table></div>
      </Section>
    </div>
  );
}
