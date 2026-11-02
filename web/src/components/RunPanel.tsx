// "Run on this machine": runs the lab's probe against the vLLM checkout through the local
// service, streams its terminal output, then refreshes the page's data with your trace.
import { useEffect, useRef } from 'react';
import { useLabRun } from '../lib/useRun.ts';

const STATUS = {
    idle: (id: string) => (
        <>
            Runs <code>./lab {id}</code> here against the vLLM source one folder up, then shows your data.
        </>
    ),
    running: () => <>Running… the probe drives real vLLM code, so the first import takes a few seconds.</>,
    done: () => <>Done: every section marked “your run” now shows this machine and this vLLM version.</>,
    failed: () => <>The run failed; see the log.</>,
    busy: () => <>Another lab is running; try again in a moment.</>,
};

export function RunPanel({ id, onDone }: { id: string; onDone: () => void }) {
    const { state, lines, start } = useLabRun(id, onDone);
    const log = useRef<HTMLPreElement>(null);
    useEffect(() => {
        if (log.current) log.current.scrollTop = log.current.scrollHeight;
    }, [lines]);
    return (
        <>
            <div className="runbar">
                <button className="btn" type="button" onClick={start} disabled={state === 'running'}>
                    {state === 'running' ? 'Running…' : 'Run on this machine'}
                </button>
                <span className="sub">{STATUS[state](id)}</span>
            </div>
            {lines.length > 0 && (
                <pre className="runlog" ref={log}>
                    {lines.join('\n')}
                </pre>
            )}
        </>
    );
}
