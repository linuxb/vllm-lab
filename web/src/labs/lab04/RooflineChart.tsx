// A log-log roofline: x = FLOPs per byte, y = TFLOP/s. Each roof is min(compute, bandwidth × x);
// measured steps are dots joined in sweep order, each with a tooltip on hover and keyboard focus.
import { useTipTarget, type TipContent } from '../../components/Tooltip.tsx';

export interface Roof {
    key: string;
    label: string;
    tflops: number;
    bwGBs: number;
    dashed?: boolean;
}

export interface RoofSeries {
    key: string;
    label: string;
    color: string;
    points: { x: number; y: number; tip: TipContent }[];
}

const W = 800,
    ML = 62,
    MR = 150,
    MT = 18,
    MB = 42;
const X_TICKS = [0.5, 2, 8, 32, 128, 512, 2048];

export function RooflineChart({ roofs, series, height = 380 }: { roofs: Roof[]; series: RoofSeries[]; height?: number }) {
    const tip = useTipTarget();
    const H = height;
    const [x0, x1] = [Math.log2(X_TICKS[0]), Math.log2(X_TICKS[X_TICKS.length - 1])];
    const X = (v: number) => ML + ((Math.log2(v) - x0) / (x1 - x0)) * (W - ML - MR);
    const ys = [...series.flatMap((s) => s.points.map((p) => p.y)), ...roofs.map((r) => r.tflops)];
    const lo = Math.floor(Math.log10(Math.min(...ys, (roofs[0].bwGBs * X_TICKS[0]) / 1000)));
    const hi = Math.log10(Math.max(...ys)) + 0.3; // a little headroom above the highest roof
    const Y = (v: number) => MT + ((hi - Math.log10(Math.max(v, 10 ** lo))) / (hi - lo)) * (H - MT - MB);
    const yTicks = Array.from({ length: Math.floor(hi) - lo + 1 }, (_, i) => 10 ** (lo + i));
    const roofAt = (r: Roof, x: number) => Math.min(r.tflops, (r.bwGBs * x) / 1000);
    const ridge = (r: Roof) => (r.tflops * 1000) / r.bwGBs;
    const main = roofs[0];
    const rx = X(ridge(main));
    const fmtY = (v: number) => (v >= 1 ? `${v} TFLOP/s` : `${v * 1000} GFLOP/s`);
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="Roofline: achieved TFLOP/s against FLOPs per byte">
            <rect x={ML} y={MT} width={rx - ML} height={H - MT - MB} className="zone" />
            <text x={ML + 8} y={MT + 14} className="zonelabel">
                bandwidth-bound: waiting for bytes
            </text>
            <text x={W - MR - 8} y={H - MB - 10} className="zonelabel" textAnchor="end">
                compute-bound: waiting for math
            </text>
            {yTicks.map((t, i) => (
                <g key={t}>
                    <line x1={ML} x2={W - MR} y1={Y(t)} y2={Y(t)} className={i === 0 ? 'axis' : 'grid'} />
                    <text x={ML - 8} y={Y(t) + 4} className="tick" textAnchor="end">
                        {fmtY(t)}
                    </text>
                </g>
            ))}
            {X_TICKS.map((t) => (
                <text key={t} x={X(t)} y={H - MB + 18} className="tick" textAnchor="middle">
                    {t}
                </text>
            ))}
            <text x={(ML + W - MR) / 2} y={H - 6} className="tick" textAnchor="middle">
                arithmetic intensity: FLOPs done per byte moved (log scale)
            </text>
            {roofs.map((r) => {
                const xs = [X_TICKS[0], ridge(r), X_TICKS[X_TICKS.length - 1]];
                return (
                    <g key={r.key}>
                        <path
                            d={xs.map((x, i) => `${i ? 'L' : 'M'}${X(x)},${Y(roofAt(r, x))}`).join('')}
                            fill="none"
                            strokeWidth={r.dashed ? 1.5 : 2.5}
                            strokeDasharray={r.dashed ? '5 5' : undefined}
                            style={{ stroke: 'var(--ink-2)' }}
                        />
                        {/* The main roof is labelled below its line, the other above, so the two never collide. */}
                        <text x={W - MR + 8} y={Y(r.tflops) + (r === main ? 14 : -18)} className="value2">
                            {r.label}
                            <tspan x={W - MR + 8} dy={13} className="tiny muted">
                                {Math.round(r.tflops)} TFLOP/s · {Math.round(r.bwGBs)} GB/s
                            </tspan>
                        </text>
                    </g>
                );
            })}
            <line x1={rx} x2={rx} y1={Y(main.tflops)} y2={H - MB} className="crosshair" strokeDasharray="2 4" />
            <text x={rx + 6} y={H - MB - 28} className="tiny ink2">
                ridge ≈ {Math.round(ridge(main))} FLOPs/byte
            </text>
            {series.map((s) => (
                <g key={s.key}>
                    <path
                        d={s.points.map((p, i) => `${i ? 'L' : 'M'}${X(p.x)},${Y(p.y)}`).join('')}
                        fill="none"
                        strokeWidth={1.5}
                        opacity={0.55}
                        style={{ stroke: `var(${s.color})` }}
                    />
                    {s.points.map((p, i) => (
                        <circle
                            key={i}
                            cx={X(p.x)}
                            cy={Y(p.y)}
                            r={5}
                            strokeWidth={2}
                            style={{ fill: `var(${s.color})`, stroke: 'var(--surface)' }}
                            {...tip(() => p.tip)}
                        />
                    ))}
                </g>
            ))}
        </svg>
    );
}
