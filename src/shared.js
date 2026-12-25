import { useCallback, useEffect, useRef, useState } from "react";

// Shared by the three pages of this app: Buy the dip, Breadth thrust, Buy window.

// ═══════════════════════════════════════════════════════════════
// Timeframe
// ═══════════════════════════════════════════════════════════════
const TF_LIST = ["1M", "3M", "6M", "YTD", "1Y", "2Y", "5Y", "10Y", "15Y", "20Y", "ALL"];

function tfCutoff(tf) {
  const now = new Date(), y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
  switch (tf) {
    case "1M": return new Date(y, m - 1, d);
    case "3M": return new Date(y, m - 3, d);
    case "6M": return new Date(y, m - 6, d);
    case "YTD": return new Date(y, 0, 1);
    case "1Y": return new Date(y - 1, m, d);
    case "2Y": return new Date(y - 2, m, d);
    case "5Y": return new Date(y - 5, m, d);
    case "10Y": return new Date(y - 10, m, d);
    case "15Y": return new Date(y - 15, m, d);
    case "20Y": return new Date(y - 20, m, d);
    default: return null;
  }
}

function sliceByTf(dates, arrays, tf) {
  const cutoff = tfCutoff(tf);
  if (!cutoff) return { dates, arrays };
  const cutStr = cutoff.toISOString().split("T")[0];
  const si = dates.findIndex((d) => d >= cutStr);
  if (si < 0) return { dates, arrays };
  return { dates: dates.slice(si), arrays: arrays.map((a) => a.slice(si)) };
}

// ═══════════════════════════════════════════════════════════════
// useZoom: zoom state of a chart, as first and last row shown
// ═══════════════════════════════════════════════════════════════
function useZoom(totalCount) {
  const [zoomStart, setZoomStart] = useState(0);
  const [zoomEnd, setZoomEnd] = useState(totalCount - 1);
  const prevCount = useRef(totalCount);

  // Reset zoom when data length changes (e.g. timeframe switch)
  useEffect(() => {
    if (totalCount !== prevCount.current) {
      setZoomStart(0);
      setZoomEnd(totalCount - 1);
      prevCount.current = totalCount;
    }
  }, [totalCount]);

  const setZoom = useCallback((s, e) => {
    setZoomStart(Math.max(0, Math.min(s, totalCount - 2)));
    setZoomEnd(Math.max(1, Math.min(e, totalCount - 1)));
  }, [totalCount]);

  return { zoomStart, zoomEnd: Math.min(zoomEnd, totalCount - 1), setZoom };
}

export { TF_LIST, tfCutoff, sliceByTf, useZoom };
