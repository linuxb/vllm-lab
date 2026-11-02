// A canvas that redraws when its size, the theme, a web font, or any listed dependency changes.
import { useEffect, useRef } from 'react';
import { useTheme } from './theme.tsx';

export type Draw = (g: CanvasRenderingContext2D, width: number, height: number) => void;

export function useCanvas(draw: Draw, deps: unknown[]) {
    const ref = useRef<HTMLCanvasElement>(null);
    const drawRef = useRef(draw);
    drawRef.current = draw;
    const { version } = useTheme();
    const paint = () => {
        const c = ref.current;
        if (!c) return;
        const dpr = devicePixelRatio || 1;
        const w = c.clientWidth,
            h = c.clientHeight;
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
        const g = c.getContext('2d');
        if (!g) return;
        g.scale(dpr, dpr);
        drawRef.current(g, w, h);
    };
    useEffect(() => {
        const ro = new ResizeObserver(paint);
        if (ref.current) ro.observe(ref.current);
        // Canvas text is drawn once: repaint when a web font finishes loading, or it keeps the fallback.
        document.fonts?.addEventListener('loadingdone', paint);
        return () => {
            ro.disconnect();
            document.fonts?.removeEventListener('loadingdone', paint);
        };
    }, []); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(paint, [version, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
    return ref;
}
