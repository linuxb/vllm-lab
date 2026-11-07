// The frame every lab page shares: top bar, title, data provenance, how to measure, source pointers.
import { useEffect, type ReactNode } from 'react';
import type { LabDataResponse } from '../../shared/api.ts';
import { MeasureHint } from './MeasureHint.tsx';
import { TopBar } from './TopBar.tsx';
import { LabMetaContext } from './ui.tsx';

interface Props {
    id: string;
    title: string;
    lead: ReactNode;
    nav: { href: string; label: string }[];
    res: LabDataResponse<{ machine?: { summary?: string } }>;
    chips?: string[];
    onReload: () => void;
    children: ReactNode;
}

export function LabShell({ id, title, lead, nav, res, chips = [], onReload, children }: Props) {
    const { meta } = res;
    useEffect(() => {
        document.title = title.replace(' · ', ' ');
    }, [title]);
    const source = meta.measured.length
        ? `Data source: ${meta.source}${meta.measuredAt ? `, measured ${meta.measuredAt}` : ''}`
        : `Data source ${meta.source} has no run of this lab yet; showing ${meta.reference}`;
    return (
        <LabMetaContext.Provider value={meta}>
            <TopBar nav={nav} />
            <main>
                <header>
                    <h1>{title}</h1>
                    <p className="lead">{lead}</p>
                    <div className="meta-row">
                        <span className="chip">{source}</span>
                        {res.data.machine?.summary && <span className="chip">{res.data.machine.summary}</span>}
                        {chips.map((c) => (
                            <span className="chip" key={c}>
                                {c}
                            </span>
                        ))}
                    </div>
                    <MeasureHint id={id} onReload={onReload} />
                </header>
                {children}
                <footer>
                    <p>
                        Data: <code>labs/lab{id}_*/probe.py</code> (drives real vLLM code) · page: <code>web/src/labs/lab{id}/</code> · served by{' '}
                        <code>./lab serve</code>.
                    </p>
                </footer>
            </main>
        </LabMetaContext.Provider>
    );
}

/** A page that has no data yet: loading, or an error from the local service. */
export function LabLoading({ id, error }: { id: string; error: string | null }) {
    return (
        <>
            <TopBar />
            <main>
                <p className="muted">{error ? `Could not load the data of lab ${id}: ${error}` : 'Loading…'}</p>
            </main>
        </>
    );
}
