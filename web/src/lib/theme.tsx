// Light / Dark / Auto theme. Auto follows the OS; the choice is stored per browser.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

type Mode = 'auto' | 'light' | 'dark';
const MODES: Mode[] = ['auto', 'light', 'dark'];

interface ThemeState {
    mode: Mode;
    cycle: () => void;
    /** Increments whenever the effective colors change; canvases redraw on it. */
    version: number;
}
const ThemeContext = createContext<ThemeState>({ mode: 'auto', cycle: () => {}, version: 0 });

function savedMode(): Mode {
    try {
        const m = localStorage.getItem('vlab-theme');
        if (m === 'light' || m === 'dark') return m;
    } catch {
        /* storage unavailable: fall back to auto */
    }
    return 'auto';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
    const [mode, setMode] = useState<Mode>(savedMode);
    const [version, setVersion] = useState(0);
    useEffect(() => {
        const root = document.documentElement;
        if (mode === 'auto') root.removeAttribute('data-theme');
        else root.setAttribute('data-theme', mode);
        try {
            localStorage.setItem('vlab-theme', mode);
        } catch {
            /* ignore */
        }
        setVersion((v) => v + 1);
    }, [mode]);
    useEffect(() => {
        const mq = matchMedia('(prefers-color-scheme: dark)');
        const onChange = () => setVersion((v) => v + 1);
        mq.addEventListener('change', onChange);
        return () => mq.removeEventListener('change', onChange);
    }, []);
    const cycle = useCallback(() => setMode((m) => MODES[(MODES.indexOf(m) + 1) % MODES.length]), []);
    return <ThemeContext.Provider value={{ mode, cycle, version }}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);

/** Current value of a CSS custom property, e.g. cssVar('--accent'). */
export const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
