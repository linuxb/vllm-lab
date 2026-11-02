// Horizontal bars (stacked when a row has several segments): thin marks, 4px rounded data end,
// 2px surface gap between segments, value at the tip, recessive grid.
import { barPath, niceTicks, segmentPath } from '../lib/svg.ts';
import { useTipTarget, type TipContent } from './Tooltip.tsx';

export interface BarSegment {
    value: number;
    color: string; // CSS variable name
    name?: string;
}
export interface BarRow {
    key: string;
    label: string;
    swatch?: string; // CSS variable name of the entity's color
    segments: BarSegment[];
    valueText: string;
    tip: (segment: BarSegment) => TipContent;
}

interface Props {
    rows: BarRow[];
    ariaLabel: string;
    tickFormat?: (v: number) => string;
    labelWidth?: number;
    right?: number;
    max?: number; // fixed end of the axis, e.g. 1 for shares; default: fit the longest bar
}

export function BarChart({ rows, ariaLabel, tickFormat = String, labelWidth = 320, right = 140, max }: Props) {
    const target = useTipTarget();
    const W = 800,
        rowH = 44,
        bh = 22,
        top = 8,
        axisH = 24;
    const H = top + rows.length * rowH + axisH;
    const plotW = W - labelWidth - right;
    const ticks = niceTicks(max ?? Math.max(...rows.map((r) => r.segments.reduce((a, s) => a + s.value, 0))));
    const xmax = ticks[ticks.length - 1];
    const X = (v: number) => labelWidth + (v / xmax) * plotW;
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label={ariaLabel}>
            {ticks.map((t) => (
                <g key={t}>
                    <line x1={X(t)} x2={X(t)} y1={top - 4} y2={top + rows.length * rowH} className={t === 0 ? 'axis' : 'grid'} />
                    <text x={X(t)} y={H - 6} className="tick" textAnchor="middle">
                        {tickFormat(t)}
                    </text>
                </g>
            ))}
            {rows.map((r, i) => {
                const y = top + i * rowH + (rowH - bh) / 2;
                const segs = r.segments.filter((s) => s.value > 0);
                const starts = segs.map((_, j) => segs.slice(0, j).reduce((a, s) => a + s.value, 0));
                const end = X(segs.reduce((a, s) => a + s.value, 0));
                return (
                    <g key={r.key}>
                        {r.swatch && <rect x={4} y={y + bh / 2 - 5} width={10} height={10} rx={2} style={{ fill: `var(${r.swatch})` }} />}
                        <text x={r.swatch ? 20 : 4} y={y + bh / 2 + 4.5} className="rowlabel">
                            {r.label}
                        </text>
                        {segs.map((s, j) => {
                            const x0 = X(starts[j]),
                                w = (s.value / xmax) * plotW;
                            const d = j === segs.length - 1 ? barPath(x0, y, w, bh) : segmentPath(x0, y, w, bh);
                            return <path key={j} d={d} style={{ fill: `var(${s.color})` }} {...target(() => r.tip(s))} />;
                        })}
                        <text x={end + 8} y={y + bh / 2 + 4.5} className="value">
                            {r.valueText}
                        </text>
                    </g>
                );
            })}
        </svg>
    );
}
