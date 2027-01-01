// The frame every lab page shares: top bar, title, data provenance, how to measure, source pointers.
import { useEffect, type ReactNode } from 'react';
import type { LabDataResponse } from '../../shared/api.ts';
import { MeasureHint } from './MeasureHint.tsx';
import { TopBar } from './TopBar.tsx';
import { LabMetaContext, Zh } from './ui.tsx';

interface Props {
    id: string;
    title: string;
    zh: string;

    lead: ReactNode;
    nav: { href: string; label: string }[];
    res: LabDataResponse<{ machine?: { summary?: string } }>;
    chips?: string[];
    onReload: () => void;
    children: ReactNode;
}

export function LabShell({ id, title, zh, lead, nav, res, chips = [], onReload, children }: Props) {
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
                    <h1>
                        {title}
                        <Zh>{zh}</Zh>
                    </h1>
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
                        <code>./lab serve</code>.<Zh>数据由探针运行真实的 vLLM 代码得到；页面只负责读取和展示。</Zh>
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
                <p className="muted">
                    {error ? (
                        <>
                            Could not load the data of lab {id}: {error}
                            <Zh>读不到 Lab {id} 的数据。换一个有数据的数据源，或者先运行这个 Lab。</Zh>
                        </>
                    ) : (
                        'Loading…'
                    )}
                </p>
            </main>
        </>
    );
}
