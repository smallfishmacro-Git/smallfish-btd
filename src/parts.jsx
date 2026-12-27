import { useMemo, useState } from "react";
import { TF_LIST, sliceByTf, useZoom } from "./shared.js";
import { day } from "./taillight/tokens.js";
import { Item, Range, Signal, ZoomSlider } from "./taillight/ui.jsx";
import { TimeChart, extent } from "./taillight/chart.jsx";

// What the three pages of this app draw the same way.

export const pct = (v, d = 1) => v == null ? "—" : `${v >= 0 ? "+" : ""}${(v * 100).toFixed(d)}%`;
export const fmtNum = (v) => v == null ? "—" : Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(3);
export const whole = (v) => v == null ? "—" : v.toLocaleString("en-US", { maximumFractionDigits: 0 });
/** Class of a return in a table: bright when up, quiet when down or missing. */
export const tone = (v) => v == null ? "dim" : v >= 0 ? "up" : "down";
export const H_KEYS = ["1W", "1M", "3M", "6M", "1Y"];

/** Log scale of an index, with the margins of the old charts. */
export function spxDomain(spx, below = 0.04, above = 0.04) {
  const v = spx.filter((x) => x != null && x > 0);
  return [Math.exp(Math.log(Math.min(...v)) - below), Math.exp(Math.log(Math.max(...v)) + above)];
}
/** A dot on the line for every date of a list that is in view. */
export function dotsOn(dates, values, list, style) {
  const at = new Map(); dates.forEach((d, i) => at.set(d, i));
  return list.map((d) => at.get(d)).filter((i) => i != null && values[i] > 0).map((i) => ({ i, y: values[i], ...style }));
}
export const total = (list, k) => { const v = list.map((r) => r[k]).filter((x) => x != null); return v.length ? v.reduce((a, c) => a + c, 0) / v.length : null; };

/** What is lit inside wears the colour of a code (codes.js) instead of the light. */
export const wear = (color) => (color ? { "--tl-light": color } : undefined);
export function Coded({ color, children }) { return <span style={{ display: "contents", ...wear(color) }}>{children}</span>; }

/** FIRED is lit, ARMED is about to light, IDLE is off. */
export function Status({ status }) {
  const kind = status === "FIRED" ? "on" : status === "ARMED" ? "armed" : "off";
  return <Signal kind={kind}>{status === "FIRED" ? "Fired" : status === "ARMED" ? "Armed" : "Idle"}</Signal>;
}

/** S&P 500 on top, the series below with its trigger and washout levels. */
export function SignalChart({ dates, spx, values, uppers, lowers, events, label, height = 340, triggerName = "Trigger", washoutName = "Washout", fired = "Signal" }) {
  if (dates.length < 2) return <p className="tl-sub">No data for this period.</p>;
  const hasLow = lowers.some((v) => v != null), set = new Set(events);
  return (
    <TimeChart
      dates={dates} height={height} label={`S&P 500 and ${label}`}
      panels={[
        { title: "S&P 500", domain: extent([spx]), format: whole, count: 3, lines: [{ name: "S&P 500", values: spx, tone: "g2" }], marks: dotsOn(dates, spx, events, { kind: "on" }) },
        { title: label, domain: extent([values, uppers, lowers]), format: fmtNum, count: 3, lines: [
          ...(hasLow ? [{ name: washoutName, values: lowers, tone: "g3", dots: true, gaps: true, end: true }] : []),
          { name: triggerName, values: uppers, tone: "g1", dots: true, gaps: true, end: true }, { name: "Now", values, tone: "text", gaps: true, end: true }] },
      ]}
      tip={(i) => ({ head: day(dates[i]), rows: [
        ["S&P 500", spx[i]?.toLocaleString("en-US", { maximumFractionDigits: 1 })], [label, fmtNum(values[i])], [triggerName, fmtNum(uppers[i])],
        lowers[i] != null && [washoutName, fmtNum(lowers[i])], set.has(dates[i]) && [fired, "Fired", true]] })}
    />
  );
}

/** A row of a rule or gauge that opens to its history. series: [spx, values, uppers, lowers]. */
export function HistoryItem({ no, name, sub, aside, line, rule, dates, series, events, label, triggerName, height = 330 }) {
  const [open, setOpen] = useState(false);
  const [tf, setTf] = useState("5Y");
  const { dates: d, arrays: [px, val, up, lo] } = useMemo(() => sliceByTf(dates, series, tf), [dates, series, tf]);
  const { zoomStart, zoomEnd, setZoom } = useZoom(d.length);
  const z = (a) => a.slice(zoomStart, zoomEnd + 1);
  return (
    <Item wide no={no} name={name} sub={sub} aside={aside} line={line} open={open} onToggle={() => setOpen(!open)}>
      <p className="tl-body" style={{ fontSize: 13.5, marginBottom: 10 }}>{rule}</p>
      <div style={{ marginBottom: 12 }}><Range options={TF_LIST} value={tf} onChange={setTf} count={zoomEnd - zoomStart + 1} /></div>
      <SignalChart dates={z(d)} spx={z(px)} values={z(val)} uppers={z(up)} lowers={z(lo)} events={events} label={label || name} triggerName={triggerName} height={height} />
      <ZoomSlider totalCount={d.length} zoomStart={zoomStart} zoomEnd={zoomEnd} onChange={setZoom} dates={d} />
    </Item>
  );
}
