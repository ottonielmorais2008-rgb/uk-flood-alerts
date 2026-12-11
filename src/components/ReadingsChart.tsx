import { formatValue } from "../lib/readings";
import { formatUkShortTime } from "../lib/time";
import type { Reading, TypicalRange } from "../lib/types";

const W = 640;
const H = 220;
const PAD = { top: 14, right: 16, bottom: 34, left: 60 };

interface Props {
  readings: readonly Reading[];
  range: TypicalRange | null;
  unit: string;
}

export function ReadingsChart({ readings, range, unit }: Props) {
  const values = readings.map((r) => r.value);
  let min = Math.min(...values, ...(range ? [range.low] : []));
  let max = Math.max(...values, ...(range ? [range.high] : []));
  if (min === max) {
    min -= 0.5;
    max += 0.5;
  }
  const pad = (max - min) * 0.08;
  min -= pad;
  max += pad;

  const t0 = Date.parse(readings[0].time);
  const t1 = Date.parse(readings[readings.length - 1].time);
  const span = Math.max(t1 - t0, 1);
  const x = (time: string) => PAD.left + ((Date.parse(time) - t0) / span) * (W - PAD.left - PAD.right);
  const y = (value: number) => PAD.top + (1 - (value - min) / (max - min)) * (H - PAD.top - PAD.bottom);

  const points = readings.map((r) => `${x(r.time).toFixed(1)},${y(r.value).toFixed(1)}`).join(" ");
  const last = readings[readings.length - 1];
  const description =
    `Line chart of ${readings.length} readings from ${formatUkShortTime(readings[0].time)} to ${formatUkShortTime(last.time)} UK time. ` +
    `Lowest ${formatValue(Math.min(...values))} ${unit}, highest ${formatValue(Math.max(...values))} ${unit}, latest ${formatValue(last.value)} ${unit}.` +
    (range ? ` Typical range ${formatValue(range.low)} to ${formatValue(range.high)} ${unit}.` : "");

  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={description}>
      {range && (
        <g>
          <rect
            x={PAD.left}
            y={y(range.high)}
            width={W - PAD.left - PAD.right}
            height={Math.max(y(range.low) - y(range.high), 1)}
            fill="var(--band)"
          />
          <text x={W - PAD.right - 4} y={y(range.high) + 13} textAnchor="end" className="chart-note">
            typical range
          </text>
        </g>
      )}
      <line x1={PAD.left} x2={PAD.left} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--axis)" />
      <line x1={PAD.left} x2={W - PAD.right} y1={H - PAD.bottom} y2={H - PAD.bottom} stroke="var(--axis)" />
      <text x={PAD.left - 6} y={y(max - pad) + 4} textAnchor="end" className="chart-label">
        {formatValue(max - pad)}
      </text>
      <text x={PAD.left - 6} y={y(min + pad) + 4} textAnchor="end" className="chart-label">
        {formatValue(min + pad)}
      </text>
      <text x={PAD.left - 6} y={PAD.top - 2} textAnchor="end" className="chart-label">
        {unit}
      </text>
      <text x={PAD.left} y={H - 10} textAnchor="start" className="chart-label">
        {formatUkShortTime(readings[0].time)}
      </text>
      <text x={W - PAD.right} y={H - 10} textAnchor="end" className="chart-label">
        {formatUkShortTime(last.time)}
      </text>
      <polyline points={points} fill="none" stroke="var(--line)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(last.time)} cy={y(last.value)} r="4.5" fill="var(--line)" stroke="#fff" strokeWidth="1.5" />
    </svg>
  );
}
