// Small building blocks: sections, cards (with an optional table view), legends,
// segmented controls, counters, and the data-source badge.
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { DataMeta } from '../../shared/api.ts';

export const LabMetaContext = createContext<DataMeta | null>(null);

/** Which data source this section came from: the served one, or the reference it falls back to. */
export function SourceBadge({ section }: { section: string }) {
    const meta = useContext(LabMetaContext);
    if (!meta) return null;
    const mine = meta.measured.includes(section);
    const borrowed = meta.fromReference.includes(section);
    return (
        <span className={`badge${mine ? ' run' : ''}`}>
            {mine
                ? `${meta.source} · ${meta.machine ?? ''}`
                : borrowed
                  ? `${meta.reference} (reference) · ${meta.referenceMachine ?? ''}`
                  : `not measured in ${meta.source}`}
        </span>
    );
}

/** The Chinese reading of the English text right before it. Text on charts and controls stays English only. */
export const Zh = ({ children }: { children: ReactNode }) => (
    <span className="zh" lang="zh-CN">
        {children}
    </span>
);

export function Section(props: { id: string; step: string; title: string; zh?: string; source?: string; lead?: ReactNode; children: ReactNode }) {
    return (
        <section id={props.id}>
            <div className="sec-head">
                <span className="step">{props.step}</span>
                <h2>
                    {props.title}
                    {props.zh && <Zh>{props.zh}</Zh>}
                </h2>
                {props.source && <SourceBadge section={props.source} />}
            </div>
            {props.lead && <p className="lead">{props.lead}</p>}
            {props.children}
        </section>
    );
}

export interface TableData {
    headers: string[];
    rows: (string | number)[][];
}

export function Card(props: { title?: ReactNode; zh?: string; tools?: ReactNode; table?: TableData; children?: ReactNode }) {
    const [showTable, setShowTable] = useState(false);
    const { title, zh, tools, table, children } = props;
    return (
        <div className="card">
            {(title || tools || table) && (
                <div className="card-head">
                    {typeof title === 'string' ? (
                        <h3>
                            {title}
                            {zh && <Zh>{zh}</Zh>}
                        </h3>
                    ) : (
                        (title ?? <span />)
                    )}
                    <div className="card-tools">
                        {tools}
                        {table && (
                            <button className="ghost small" type="button" onClick={() => setShowTable((s) => !s)}>
                                {showTable ? 'Hide table' : 'Show table'}
                            </button>
                        )}
                    </div>
                </div>
            )}
            {children}
            {table && showTable && (
                <div className="tablewrap">
                    <table>
                        <thead>
                            <tr>
                                {table.headers.map((h) => (
                                    <th key={h}>{h}</th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {table.rows.map((r, i) => (
                                <tr key={i}>
                                    {r.map((c, j) => (
                                        <td key={j}>{c}</td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}

export function Legend({ items }: { items: { label: string; color: string; line?: boolean }[] }) {
    return (
        <div className="legend">
            {items.map((it) => (
                <span key={it.label}>
                    <i className={it.line ? 'line' : undefined} style={{ background: `var(${it.color})` }} />
                    {it.label}
                </span>
            ))}
        </div>
    );
}

export interface SegOption<T extends string> {
    id: T;
    label: string;
    color?: string;
}
export function Segmented<T extends string>(props: { options: SegOption<T>[]; value: T; onChange: (v: T) => void; label: string }) {
    return (
        <div className="seg" role="group" aria-label={props.label}>
            {props.options.map((o) => (
                <button key={o.id} type="button" aria-pressed={o.id === props.value} onClick={() => props.onChange(o.id)}>
                    {o.color && <span className="sw" style={{ background: `var(${o.color})` }} />}
                    {o.label}
                </button>
            ))}
        </div>
    );
}

/** A labelled number that briefly highlights whenever its value changes. */
export function Counter({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
    const [pulse, setPulse] = useState(false);
    const first = useRef(true);
    useEffect(() => {
        if (first.current) {
            first.current = false;
            return;
        }
        setPulse(true);
        const id = setTimeout(() => setPulse(false), 260);
        return () => clearTimeout(id);
    }, [value]);
    return (
        <div className={`counter${pulse ? ' pulse' : ''}`}>
            <div className="label">{label}</div>
            <div className="val">{value}</div>
            {note}
        </div>
    );
}

export const Why = ({ children }: { children: ReactNode }) => <div className="why">{children}</div>;
export const Takeaway = ({ children }: { children: ReactNode }) => <div className="takeaway">{children}</div>;
