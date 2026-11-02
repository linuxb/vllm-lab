// Lines over a shared x axis: 2px strokes, optional measured dots with a surface ring, dashed
// series for theory, direct labels at the right end (pushed apart so they never overlap),
// a crosshair that follows the pointer (or a slider via selectedX), and one shared tooltip.
import type { PointerEvent } from 'react';
import { niceTicks } from '../lib/svg.ts';
import { useTooltip, type TipContent } from './Tooltip.tsx';

export interface LineSeries {
    key: string;
    label: string; // direct label at the line's right end
    color: string; // CSS variable name
    points: { x: number; y: number }[];
    dashed?: boolean;
    dots?: boolean;
}

interface Props {
    series: LineSeries[];
    ariaLabel: string;
    xLabel: string;
    xLog?: boolean; // log2 x axis
    yLog?: boolean; // log10 y axis
    xTicks?: number[];
    xFormat?: (v: number) => string;
    yFormat?: (v: number) => string;
    height?: number;
    selectedX?: number;
    onSelectX?: (x: number) => void;
    tip?: (x: number) => TipContent;
    refLines?: { y: number; label: string }[];
}

const W = 800,
    ML = 62,
    MR = 190, // room for the direct labels
    MT = 14,
    MB = 42;

export function LineChart(props: Props) {
    const { series, xLog = false, yLog = false, height = 340, xFormat = String, yFormat = String, refLines = [] } = props;
    const { show, hide } = useTooltip();
    const H = height;
    const all = series.flatMap((s) => s.points);
    const xs = [...new Set(all.map((p) => p.x))].sort((a, b) => a - b);
    const fx = (v: number) => (xLog ? Math.log2(v) : v);
    const x0 = fx(xs[0]),
        x1 = fx(xs[xs.length - 1]);
    const X = (v: number) => ML + ((fx(v) - x0) / (x1 - x0 || 1)) * (W - ML - MR);

    const ys = [...all.map((p) => p.y), ...refLines.map((r) => r.y)].filter((v) => !yLog || v > 0);
    let yTicks: number[], Y: (v: number) => number;
    if (yLog) {
        const lo = Math.floor(Math.log10(Math.min(...ys))),
            hi = Math.ceil(Math.log10(Math.max(...ys)));
        yTicks = Array.from({ length: hi - lo + 1 }, (_, i) => 10 ** (lo + i));
        Y = (v: number) => MT + ((hi - Math.log10(Math.max(v, 10 ** lo))) / (hi - lo || 1)) * (H - MT - MB);
    } else {
        yTicks = niceTicks(Math.max(...ys));
        const top = yTicks[yTicks.length - 1];
        Y = (v: number) => MT + (1 - v / top) * (H - MT - MB);
    }

    // Direct labels at each series' last point, nudged apart (at least 15 px) top to bottom.
    const ends = series
        .filter((s) => s.points.length)
        .map((s) => ({ s, y: Y(s.points[s.points.length - 1].y) }))
        .sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 15);

    const onMove = (e: PointerEvent<SVGRectElement>) => {
        const b = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
        const px = ((e.clientX - b.left) / b.width) * W;
        let best = xs[0];
        for (const v of xs) if (Math.abs(X(v) - px) < Math.abs(X(best) - px)) best = v;
        props.onSelectX?.(best);
        if (props.tip) show(e, props.tip(best));
    };
    const sel = props.selectedX;

    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label={props.ariaLabel}>
            {yTicks.map((t, i) => (
                <g key={t}>
                    <line x1={ML} x2={W - MR} y1={Y(t)} y2={Y(t)} className={i === 0 ? 'axis' : 'grid'} />
                    <text x={ML - 8} y={Y(t) + 4} className="tick" textAnchor="end">
                        {yFormat(t)}
                    </text>
                </g>
            ))}
            {(props.xTicks ?? xs).map((t) => (
                <text key={t} x={X(t)} y={H - MB + 18} className="tick" textAnchor="middle">
                    {xFormat(t)}
                </text>
            ))}
            <text x={(ML + W - MR) / 2} y={H - 6} className="tick" textAnchor="middle">
                {props.xLabel}
            </text>
            {refLines.map((r) => (
                <g key={r.label}>
                    <line x1={ML} x2={W - MR} y1={Y(r.y)} y2={Y(r.y)} className="crosshair" strokeDasharray="2 4" />
                    <text x={ML + 6} y={Y(r.y) - 6} className="tiny ink2">
                        {r.label}
                    </text>
                </g>
            ))}
            {sel !== undefined && <line x1={X(sel)} x2={X(sel)} y1={MT} y2={H - MB} className="crosshair" />}
            {series.map((s) => (
                <path
                    key={s.key}
                    d={s.points.map((p, i) => `${i ? 'L' : 'M'}${X(p.x)},${Y(p.y)}`).join('')}
                    fill="none"
                    strokeWidth={2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    strokeDasharray={s.dashed ? '5 5' : undefined}
                    style={{ stroke: `var(${s.color})` }}
                />
            ))}
            {series
                .filter((s) => s.dots)
                .flatMap((s) =>
                    s.points.map((p) => (
                        <circle
                            key={`${s.key}${p.x}`}
                            cx={X(p.x)}
                            cy={Y(p.y)}
                            r={p.x === sel ? 6 : 4}
                            strokeWidth={2}
                            style={{ fill: `var(${s.color})`, stroke: 'var(--surface)' }}
                        />
                    )),
                )}
            {ends.map(({ s, y }) => (
                <g key={s.key}>
                    <line
                        x1={W - MR + 8}
                        x2={W - MR + 20}
                        y1={y}
                        y2={y}
                        strokeWidth={2}
                        strokeDasharray={s.dashed ? '3 3' : undefined}
                        style={{ stroke: `var(${s.color})` }}
                    />
                    <text x={W - MR + 25} y={y + 4} className="value2">
                        {s.label}
                    </text>
                </g>
            ))}
            <rect x={ML} y={MT} width={W - ML - MR} height={H - MT - MB} fill="transparent" onPointerMove={onMove} onPointerLeave={hide} />
        </svg>
    );
}
