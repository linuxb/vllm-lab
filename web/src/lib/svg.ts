// Small geometry helpers for hand-rolled SVG charts.

/** Round axis ticks from 0 up to (at least) max. */
export function niceTicks(max: number, count = 4): number[] {
    const raw = max / count;
    const mag = 10 ** Math.floor(Math.log10(raw));
    const f = raw / mag;
    const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag;
    const ticks: number[] = [];
    for (let v = 0; v < max + step * 0.999; v += step) ticks.push(+v.toPrecision(10));
    return ticks;
}

/** A horizontal bar anchored at x, square at the baseline, 4px rounded data end. */
export function barPath(x: number, y: number, w: number, h: number, r = 4): string {
    w = Math.max(w, 1.5);
    r = Math.min(r, w, h / 2);
    return `M${x},${y}H${x + w - r}A${r},${r} 0 0 1 ${x + w},${y + r}V${y + h - r}A${r},${r} 0 0 1 ${x + w - r},${y + h}H${x}Z`;
}

/** A flat segment of a stacked bar, leaving a 2px surface gap before the next segment. */
export const segmentPath = (x: number, y: number, w: number, h: number) => `M${x},${y}h${Math.max(w - 2, 0.5)}v${h}h${-Math.max(w - 2, 0.5)}Z`;

/** A horizontal S-curve from (x1, y1) to (x2, y2), used for pointer arrows. */
export function curvePath(x1: number, y1: number, x2: number, y2: number): string {
    const dx = (x2 - x1) * 0.5;
    return `M${x1},${y1}C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`;
}
