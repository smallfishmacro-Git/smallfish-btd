import { useState, useMemo } from "react";
import { TF_LIST, sliceByTf, useZoom } from "./shared.js";
import { useLatest } from "./taillight/latest.js";
import { Coded, H_KEYS, HistoryItem, Status, dotsOn, pct, spxDomain, tone, total, wear, whole } from "./parts.jsx";
import { scoreColor } from "./codes.js";
import { firstDays } from "./backtest.js";
import BacktestView from "./Backtest.jsx";
import { LiveView as PreviousLive } from "./BreadthThrustV1.jsx";
import { day } from "./taillight/tokens.js";
import { Failure, Footer, Header, KV, Loading, Note, Pill, Range, Section, Signal, Stat, Stats, Steps, ZoomSlider } from "./taillight/ui.jsx";
import { Key, TimeChart, stretches } from "./taillight/chart.jsx";

// ═══════════════════════════════════════════════════════════════
// BREADTH THRUST page, version 2: opened with ?view=thrust
// Data: data/datasets/btd_thrusts_v2.json (market-dashboard, compute_thrust_v2_json.py) via /api/thrust_v2
// The first version (nine-signal count) stays available in the Previous model tab.
// ═══════════════════════════════════════════════════════════════
async function getJson(api, force = false) {
  const res = await fetch(force ? `${api}?force=true` : api, force ? { cache: "no-store" } : undefined);
  if (!res.ok) throw new Error(`API ${res.status}`);
  return res.json();
}
const getScore = (force) => getJson("/api/thrust_v2", force);
const getPrevious = (force) => getJson("/api/thrust", force);

const LEVELS = {
  0: { name: "No thrust", kind: "off" },
  1: { name: "Early sign", kind: "armed" },
  2: { name: "Confirmed", kind: "on" },
  3: { name: "Strong", kind: "on" },
};
const OUTCOMES = { WORKED: ["Worked", "on"], SETBACK: ["Setback", "ring"], "LOWER AFTER 1Y": ["Lower after 1Y", "ring"], OPEN: ["Open", "off"] };
const TABS = ["LIVE SIGNAL", "CONFIRMATIONS", "BACKTEST", "PREVIOUS MODEL"];
const TAB_NAMES = ["Live signal", "Confirmations", "Backtest", "Previous model"];
const unit = { price: "%", surge: "%", zweig: "", deemer: "", whaley: "%" };
const show = (sig, v) => v == null ? "—" : unit[sig.id] ? `${v.toFixed(1)}%` : v.toFixed(sig.id === "zweig" ? 3 : 2);
const label = (s) => s ? s[0] + s.slice(1).toLowerCase() : s; // "1 EARLY SIGN" reads "1 early sign"

// ═══════════════════════════════════════════════════════════════
// ScoreChart: S&P 500 (log), the score (0 to 4) under it, the 10% fall as a strip
// ═══════════════════════════════════════════════════════════════
function ScoreChart({ dates, spx, score, fall, confirmed, early, oversold }) {
  const sets = useMemo(() => ({ c: new Set(confirmed), e: new Set(early), o: new Set(oversold) }), [confirmed, early, oversold]);
  if (dates.length < 2) return null;
  return (
    <TimeChart
      dates={dates} height={470} label="S&P 500 with confirmations, early signs and BTD triggers, and the breadth thrust score"
      panels={[
        { title: "S&P 500, log scale", share: 2.6, scale: "log", domain: spxDomain(spx), format: whole, lines: [{ name: "S&P 500", values: spx, tone: "soft", end: true }],
          marks: [...dotsOn(dates, spx, oversold, { kind: "dot", r: 2.8, dy: 7 }), ...dotsOn(dates, spx, early, { kind: "armed", r: 4 }), ...dotsOn(dates, spx, confirmed, { kind: "on", r: 5.2 }).map((m) => ({ ...m, color: scoreColor(Math.max(2, score[m.i])) }))] },
        { title: "Score, two is a confirmation", share: 1, domain: [0, 4], ticks: [0, 1, 2, 3, 4], bars: [{ values: score, tone: (v) => (v >= 2 ? "light" : "g3") }],
          strips: stretches(fall, Boolean).map(([from, to]) => ({ from, to, tone: "g2" })) },
      ]}
      tip={(i) => ({ head: day(dates[i]), rows: [
        ["S&P 500", spx[i]?.toLocaleString("en-US", { maximumFractionDigits: 1 })],
        ["Score", `${score[i]}/4, ${LEVELS[Math.min(3, score[i])].name.toLowerCase()}`, score[i] >= 2],
        ["10% fall in 63 sessions", fall[i] ? "Yes" : "No"],
        sets.c.has(dates[i]) && ["Confirmed", "Today", scoreColor(Math.max(2, score[i]))], sets.e.has(dates[i]) && ["Early sign", "Today"], sets.o.has(dates[i]) && ["BTD oversold trigger", "Today"],
      ] })}
    />
  );
}

// ═══════════════════════════════════════════════════════════════
// RuleRow: one per rule, opens to its history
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
  const series = useMemo(() => [data.signalSpx, sig.values, sig.values.map(() => sig.upper), sig.values.map(() => sig.lower)], [data, sig]);
  return (
    <HistoryItem no={num} name={sig.name} sub={`${sig.points} point${sig.points > 1 ? "s" : ""}`} line={stillNeeded(sig, data)}
      aside={<><span><b>{show(sig, sig.value)}</b> of {show(sig, sig.upper)}</span><span>{sig.lastFired ? day(sig.lastFired) : "—"}</span><Status status={sig.status} /></>}
      rule={<><b>Rule.</b> {sig.rule}. Counts only after a 10% fall.</>}
      dates={data.signalDates} series={series} events={sig.events} />
  );
}

// ═══════════════════════════════════════════════════════════════
// Panel: the condition and the confirmation window
// ═══════════════════════════════════════════════════════════════
function StatePanel({ data }) {
  const { condition: c, oversold: o, latest } = data, lv = LEVELS[latest.level];
  let verdict = "Keep the second half in cash until the next oversold trigger.", kind = "off", tag = "Closed";
  if (o?.confirmedOn) { verdict = `Score reached 2 on ${day(o.confirmedOn)}, after the trigger: the second half is in play.`; kind = "on"; tag = "Confirmed"; }
  else if (o?.windowOpen) { verdict = `First half in play. Keep the second half until the score reaches 2 (${o.sessionsLeft} sessions left, to ${day(o.windowEnds)}).`; kind = "armed"; tag = "Waiting"; }
  return (
    <div style={{ marginBottom: 14 }}>
      <KV label="Condition: a 10% fall within 63 sessions" sub={c.met ? `${pct(c.worst)} on ${day(c.worstDate)}, valid until ${day(c.validUntil)}` : `Worst ${pct(c.worst)}; thrusts do not count`}><Signal kind={c.met ? "on" : "off"}>{c.met ? "Met" : "Not met"}</Signal></KV>
      <KV label="Score" sub={lv.name}><Coded color={scoreColor(latest.score)}><Signal kind={lv.kind}>{latest.score}/4</Signal></Coded></KV>
      {o?.lastTrigger && <KV label="Last BTD oversold trigger" sub={`${day(o.lastTrigger)}, ${o.sessionsSince} sessions ago`}><Signal kind={kind}>{tag}</Signal></KV>}
      {o?.lastTrigger && <p className="tl-callout" style={{ marginTop: 6 }}>{verdict}</p>}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// Live signal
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
      <div className="tl-bar">
        <Key style={{ margin: 0 }} items={[{ name: "Early sign, 1", shape: "armed" }, { name: "Confirmed, 2", shape: "on", color: scoreColor(2) }, { name: "Strong, 3 or 4", shape: "on", color: scoreColor(3) }, { name: "BTD oversold trigger", shape: "dot", r: 3.4 }, { name: "10% fall, strip below", shape: "bar", tone: "g2" }]} />
        <Range options={TF_LIST} value={tf} onChange={setTf} count={zoomEnd - zoomStart + 1} className="tl-bar-end" />
      </div>
      <div className="tl-cols">
        <div className="tl-stack">
          <Section title="Breadth thrust score" note={<>
            <b>How to read it.</b> Thrusts count only after the S&P 500 has fallen 10% or more. Price thrust and breadth surge give 1 point each, a classic NYSE thrust (Zweig, Deemer or Whaley) gives 2; points last 20 sessions.
            One point is an early sign to watch. Two points are a confirmation: since 1965 the S&P 500 then gained {(conf["6M"] * 100).toFixed(1)}% on average over six months, and it was higher a year later in {Math.round(conf["1Y_up"] * 100)}% of {conf.n} cases (an average day: {(b["6M"] * 100).toFixed(1)}% over six months).
            Expect less in future: half the historical edge is a sober assumption.
          </>}>
            <ScoreChart dates={z(s.dates)} spx={z(s.spx)} score={z(s.score)} fall={z(s.fall)} confirmed={data.composite.confirmed} early={data.composite.early} oversold={data.oversold?.triggers || []} />
            <ZoomSlider totalCount={s.dates.length} zoomStart={zoomStart} zoomEnd={zoomEnd} onChange={setZoom} dates={s.dates} />
          </Section>
          <Section title="What history says" sub="S&P 500 return from the next close, average since 1965">
            <div className="tl-scroll"><table className="tl-table">
              <thead><tr>{["Score", "Cases", "1M", "3M", "6M", "1Y", "Up after 1Y", "Worst 1Y"].map((h, i) => <th key={h} scope="col" className={i ? "r" : undefined}>{h}</th>)}</tr></thead>
              <tbody>
                {ls.map((r) => (
                  <tr key={r.level} className={data.latest.level === r.level ? "lit" : undefined} style={wear(scoreColor(r.level))}>
                    <th scope="row" className={scoreColor(r.level) && "lit"}>{label(r.label)}</th>
                    <td className="r">{r.n}</td>
                    {["1M", "3M", "6M", "1Y"].map((k) => <td key={k} className={`r ${tone(r[k])}`}>{pct(r[k])}</td>)}
                    <td className="r up">{r["1Y_up"] == null ? "—" : `${Math.round(r["1Y_up"] * 100)}%`}</td>
                    <td className={`r ${tone(r["1Y_min"])}`}>{pct(r["1Y_min"])}</td>
                  </tr>
                ))}
                <tr>
                  <th scope="row" className="dim">Any day</th><td className="r dim">—</td>
                  {["1M", "3M", "6M", "1Y"].map((k) => <td key={k} className="r dim">{pct(b[k])}</td>)}
                  <td className="r dim">—</td><td className="r dim">—</td>
                </tr>
              </tbody>
            </table></div>
            {data.latest.level > 0 && <Note>The lit row is the score of today.</Note>}
          </Section>
        </div>
        <div className="tl-stack">
          <Section title="Thrust rules" aside={<span className="tl-sub">Value of trigger, last fired. Open a row for its history</span>}>
            <StatePanel data={data} />
            <div>{data.signals.map((sig, i) => <RuleRow key={sig.id} num={i + 1} sig={sig} data={data} />)}</div>
          </Section>
          <Section title="What to do" note="Backtest on 38 separate set-ups, 2001–2025: +7.1% average after 12 months with 59% invested and a worst case of −22.2%, against +8.7% and −44.5% for all-in at the trigger.">
            <Steps items={[
              "BTD oversold trigger that has a tier on the Buy window page: first half.",
              "Early sign: wait; when a confirmation came, it came a median of two sessions later.",
              "Score 2 after the trigger: second half at the next close.",
              "No confirmation within 126 sessions: the second half stays in cash.",
              "Falls of less than 10%: only the first half is in play.",
              "Hold six to twelve months.",
              "A new low after a confirmation means stop adding, not sell.",
            ]} />
          </Section>
        </div>
      </div>
    </>
  );
}

// ═══════════════════════════════════════════════════════════════
// Confirmations
// ═══════════════════════════════════════════════════════════════
function HistoryView({ data }) {
  const rows = data.history, done = rows.filter((r) => r["1Y"] != null);
  const avg = (k) => total(rows, k);
  const up = done.length ? done.filter((r) => r["1Y"] > 0).length / done.length : null;
  return (
    <div className="tl-stack tl-first">
      <Stats min={170}>
        <Stat label="Higher after 1Y" value={up == null ? "—" : `${Math.round(up * 100)}%`} tone="lit" sub={`${done.length} with a full year of data`} />
        <Stat label="Average after 6M" value={pct(avg("6M"))} sub={<>Any day <b>{pct(data.baseline["6M"])}</b></>} />
        <Stat label="Average after 1Y" value={pct(avg("1Y"))} sub={<>Any day <b>{pct(data.baseline["1Y"])}</b></>} />
        <Stat label="Confirmations" value={rows.length} sub={`Since 1965, last ${day(data.latest.lastConfirmed) || "—"}`} />
        <Stat label="Setbacks" value={rows.filter((r) => r.outcome === "SETBACK").length} sub="Low broken or −10% within 3M" />
      </Stats>
      <Section title="Every confirmation" sub="Returns run from the next close" note={<>
        Every day the score reached 2 after a 10% fall, once per 21 quiet sessions. <b>Setback</b>: within three months the S&P 500 closed below the low of the sell-off or fell 10% from the entry.
        No confirmation came between 1992 and 2007, not even at the 1998 and 2002 lows: silence is not a warning.
      </>}>
        <div className="tl-scroll"><table className="tl-table tight">
          <thead><tr>{["Date", "S&P 500", "Below high", "Score", "Rules", ...H_KEYS, "Outcome"].map((h) => <th key={h} scope="col" className={["Date", "Rules", "Outcome"].includes(h) ? undefined : "r"}>{h}</th>)}</tr></thead>
          <tbody>
            {rows.slice().reverse().map((r) => { const [name, kind] = OUTCOMES[r.outcome] || [r.outcome, "off"]; return (
              <tr key={r.date} className="rail" style={{ "--code": scoreColor(r.score) }}>
                <th scope="row" style={{ whiteSpace: "nowrap" }}>{day(r.date)}</th>
                <td className="r">{whole(r.spx)}</td>
                <td className="r">{pct(r.belowHigh)}</td>
                <td className="r lit" style={wear(scoreColor(r.score))}>{r.score}</td>
                <td className="dim" style={{ whiteSpace: "nowrap" }}>{r.rules.join(" + ")}</td>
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

// ═══════════════════════════════════════════════════════════════
// Backtest: the cases of the table on the Live signal tab, held for a fixed time
// ═══════════════════════════════════════════════════════════════
const caseName = (t) => `${LEVELS[t.level].name}, score ${t.score}`, caseColor = (t) => scoreColor(t.score);
const CASE_COLUMNS = [["Score", (t) => <span className={scoreColor(t.score) ? "tl-lit" : undefined} style={wear(scoreColor(t.score))}>{t.score}</span>, "r"], ["Rules", (t) => <span className="tl-quiet">{t.rules}</span>]];
function ThrustBacktest({ data }) {
  const picks = useMemo(() => {
    const c = data.composite, at = new Map(c.dates.map((d, i) => [d, i])), window = data.rule.window;
    // the rules that have given the points of that day
    const rules = (date) => data.signals.filter((s) => s.events.some((e) => at.get(e) <= at.get(date) && at.get(e) > at.get(date) - window)).map((s) => s.id.toUpperCase()).join(" + ");
    const cases = (dates, level) => dates.map((date) => ({ date, level, score: c.score[at.get(date)], rules: rules(date) }));
    return [[1, "Early sign, 1", cases(c.early, 1)], [2, "Confirmed, 2", cases(c.confirmed, 2)], [3, "Strong, 3 or 4", cases(firstDays(c.dates, c.score, 3), 3)]];
  }, [data]);
  return <BacktestView dates={data.composite.dates} spx={data.composite.spx} pickLabel="Buy at" picks={picks} first={2} nameOf={caseName} colorOf={caseColor} columns={CASE_COLUMNS}
    about="A trade is every case of the table on the Live signal tab since 1965: the day the score reaches that level after a 10% fall, once per 21 quiet sessions." />;
}

// ═══════════════════════════════════════════════════════════════
// Previous model: the first version, loaded only when opened
// ═══════════════════════════════════════════════════════════════
function PreviousView({ data, loading, error, load }) {
  if (error) return <Failure onRetry={() => load(true)}>The data service answered: {error}</Failure>;
  if (loading || !data) return <Loading>Fetching the first version of the model</Loading>;
  return (
    <>
      <p className="tl-callout" style={{ marginTop: 16 }}>
        <b>First version, kept for reference.</b> The review of December 2026 found that its look-back was one session short, that clusters without a classic thrust add no significant edge, and that more than a third of its confirmations fired near market highs. Use the Live signal tab for decisions.
      </p>
      <PreviousLive data={data} />
    </>
  );
}

// ═══════════════════════════════════════════════════════════════
// Page
// ═══════════════════════════════════════════════════════════════
export default function BreadthThrust() {
  const [subTab, setSubTab] = useState(TABS[0]);
  const { data, loading, error, refreshing, load } = useLatest(getScore);
  const inPrevious = subTab === TABS[3], previous = useLatest(getPrevious, inPrevious);
  const refresh = () => { load(true); if (inPrevious) previous.load(true); };

  const latest = data?.latest, lv = latest ? LEVELS[latest.level] : null;
  return (
    <div className="tl-app">
      <Header
        title="Breadth thrust"
        state={data?.composite && <>
          <Coded color={scoreColor(latest.score)}><Pill kind={lv.kind}>{lv.name}, {latest.score}/4</Pill></Coded>
          <span>Last confirmed <b>{day(latest.lastConfirmed) || "—"}</b></span>
          <span>Oversold <b>{day(data.oversold?.lastTrigger) || "—"}</b></span>
          <span>As of <b>{day(data.asOf) || "—"}</b></span>
        </>}
        tabs={TABS.map((t, i) => [t, TAB_NAMES[i]])} tab={subTab} onTab={setSubTab}
        updated={data?.computedAt} onRefresh={refresh} refreshing={refreshing || previous.refreshing}
      />
      <main className="tl-main">
        {loading ? <Loading>Fetching the breadth thrust data</Loading>
          : error || !data?.composite ? <Failure onRetry={() => load(true)}>The data service answered: {error || "no data"}</Failure>
          : subTab === TABS[0] ? <LiveView data={data} /> : subTab === TABS[1] ? <HistoryView data={data} /> : subTab === TABS[2] ? <ThrustBacktest data={data} /> : <PreviousView {...previous} />}
      </main>
      <Footer>Barchart breadth, updated through GitHub Actions. Research on past prices, not advice.</Footer>
    </div>
  );
}
