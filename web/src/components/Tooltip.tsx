// One shared tooltip. Values lead, labels follow; every value is also reachable via a table view.
import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState, type FocusEvent, type PointerEvent, type ReactNode } from 'react';

export interface TipRow {
    value: string;
    label?: string;
    color?: string; // CSS variable name, e.g. '--sA'
}
export interface TipContent {
    title?: string;
    rows: TipRow[];
}
type TipEvent = PointerEvent<Element> | FocusEvent<Element>;

interface TipApi {
    show: (e: TipEvent, content: TipContent) => void;
    hide: () => void;
}
const TipContext = createContext<TipApi>({ show: () => {}, hide: () => {} });
export const useTooltip = () => useContext(TipContext);

export function TooltipProvider({ children }: { children: ReactNode }) {
    const [tip, setTip] = useState<{ content: TipContent; x: number; y: number } | null>(null);
    const box = useRef<HTMLDivElement>(null);
    const show = useCallback((e: TipEvent, content: TipContent) => {
        if ('clientX' in e && e.type !== 'focus') setTip({ content, x: e.clientX, y: e.clientY });
        else {
            const b = (e.target as Element).getBoundingClientRect();
            setTip({ content, x: b.right, y: b.top });
        }
    }, []);
    const hide = useCallback(() => setTip(null), []);
    useLayoutEffect(() => {
        const el = box.current;
        if (!tip || !el) return;
        let left = tip.x + 14,
            top = tip.y + 14;
        if (left + el.offsetWidth > innerWidth - 8) left = tip.x - el.offsetWidth - 14;
        if (top + el.offsetHeight > innerHeight - 8) top = tip.y - el.offsetHeight - 14;
        el.style.left = `${left}px`;
        el.style.top = `${top}px`;
    }, [tip]);
    return (
        <TipContext.Provider value={{ show, hide }}>
            {children}
            {tip && (
                <div className="tip" role="tooltip" ref={box}>
                    {tip.content.title && <div className="tip-title">{tip.content.title}</div>}
                    {tip.content.rows.map((r, i) => (
                        <div className="tip-row" key={i}>
                            {r.color && <span className="tip-key" style={{ background: `var(${r.color})` }} />}
                            <strong>{r.value}</strong>
                            {r.label && <span className="tip-label">{r.label}</span>}
                        </div>
                    ))}
                </div>
            )}
        </TipContext.Provider>
    );
}

/** Spread onto any mark to give it a tooltip on hover AND keyboard focus. */
export function useTipTarget() {
    const { show, hide } = useTooltip();
    return (content: () => TipContent) => ({
        tabIndex: 0,
        className: 'mark',
        onPointerMove: (e: PointerEvent<Element>) => show(e, content()),
        onPointerLeave: hide,
        onFocus: (e: FocusEvent<Element>) => show(e, content()),
        onBlur: hide,
    });
}
