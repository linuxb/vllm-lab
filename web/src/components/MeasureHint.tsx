// Pages only read. This line names the data source on show and the separate command that measures
// into it; after that command finishes, "Reload data" rereads the files without leaving the page.
import { useSource } from '../lib/api.ts';

export function MeasureHint({ id, onReload }: { id: string; onReload: () => void }) {
    const source = useSource();
    if (!source) return null;
    return (
        <div className="measurebar">
            <span className="sub">
                To measure this lab into <b>{source.name}</b>, run{' '}
                <code>
                    ./lab {id} --source {source.name}
                </code>{' '}
                in a terminal ({source.runner === 'ecs' ? 'it runs on the ECS GPU box' : 'it runs on this machine'}), then reload.
            </span>
            <button className="ghost" type="button" onClick={onReload}>
                Reload data
            </button>
        </div>
    );
}
