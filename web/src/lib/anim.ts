// Promise-based animation scripts that can be cancelled: a new run (or unmount) aborts the old one.
import { useCallback, useEffect, useRef } from 'react';

export const REDUCED_MOTION = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

class Cancelled extends Error {}

export const easeInOut = (k: number) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);
export const linear = (k: number) => k;

function tween(ms: number, fn: (k: number) => void, signal: AbortSignal, ease = easeInOut): Promise<void> {
    return new Promise((resolve, reject) => {
        if (signal.aborted) return reject(new Cancelled());
        if (REDUCED_MOTION || ms <= 0) {
            fn(1);
            return resolve();
        }
        const t0 = performance.now();
        const step = (t: number) => {
            if (signal.aborted) return reject(new Cancelled());
            const k = Math.min(1, (t - t0) / ms);
            fn(ease(k));
            if (k < 1) requestAnimationFrame(step);
            else resolve();
        };
        requestAnimationFrame(step);
    });
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
        if (signal.aborted) return reject(new Cancelled());
        const id = setTimeout(resolve, REDUCED_MOTION ? 0 : ms);
        signal.addEventListener('abort', () => (clearTimeout(id), reject(new Cancelled())), { once: true });
    });
}

export interface Script {
    tween(ms: number, fn: (k: number) => void, ease?: (k: number) => number): Promise<void>;
    sleep(ms: number): Promise<void>;
}

/** run(script) cancels any running script, then runs the new one; cancel() just stops. */
export function useScript() {
    const current = useRef<AbortController | null>(null);
    useEffect(() => () => current.current?.abort(), []);
    const cancel = useCallback(() => current.current?.abort(), []);
    const run = useCallback(async (script: (s: Script) => Promise<void>) => {
        current.current?.abort();
        const ctrl = new AbortController();
        current.current = ctrl;
        try {
            await script({ tween: (ms, fn, ease) => tween(ms, fn, ctrl.signal, ease), sleep: (ms) => sleep(ms, ctrl.signal) });
        } catch (e) {
            if (!(e instanceof Cancelled)) throw e;
        }
    }, []);
    return { run, cancel };
}

/** Calls onFrame(dtMs) on every animation frame while `active` is true. */
export function useRafLoop(active: boolean, onFrame: (dtMs: number) => void) {
    const cb = useRef(onFrame);
    cb.current = onFrame;
    useEffect(() => {
        if (!active) return;
        let last: number | null = null;
        let id = requestAnimationFrame(function frame(t) {
            cb.current(last === null ? 0 : t - last);
            last = t;
            id = requestAnimationFrame(frame);
        });
        return () => cancelAnimationFrame(id);
    }, [active]);
}
