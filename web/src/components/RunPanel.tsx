// "Run on this machine": runs the lab's probe against the vLLM checkout through the local
// service, streams its terminal output, then refreshes the page's data with your trace.
import { useEffect, useRef, useState } from 'react';
import { useLabRun } from '../lib/useRun.ts';

const STATUS = {
    idle: (id: string) => (
        <>
            Runs <code>./lab {id}</code> here against the vLLM source one folder up, then shows your data.
        </>
    ),
    running: () => <>Running… the probe drives real vLLM code, so the first import takes a few seconds.</>,
    done: () => <>Done: every section marked “your run” now shows the returned measurements.</>,
    failed: () => <>The run failed; see the log.</>,
    busy: () => <>Another lab is running; try again in a moment.</>,
};

export function RunPanel({ id, onDone }: { id: string; onDone: () => void }) {
    const { state, lines, start } = useLabRun(id, onDone);
    const log = useRef<HTMLPreElement>(null);
    const [target, setTarget] = useState<string | null>(null);
    useEffect(() => {
        const controller = new AbortController();
        fetch('/api/runner', { signal: controller.signal })
            .then((response) => response.json())
            .then((runner: { target: string }) => setTarget(runner.target))
            .catch(() => {});
        return () => controller.abort();
    }, []);
    useEffect(() => {
        if (log.current) log.current.scrollTop = log.current.scrollHeight;
    }, [lines]);
    return (
        <>
            <div className="runbar">
                <button className="btn" type="button" onClick={start} disabled={state === 'running'}>
                    {state === 'running' ? 'Running…' : target === 'ecs' ? 'Run on ECS' : target === 'local' ? 'Run on this machine' : 'Run lab'}
                </button>
                <span className="sub">
                    {state === 'idle' && target === 'ecs' ? 'Runs on ECS, then brings the results back to this page.' : STATUS[state](id)}
                </span>
            </div>
            {lines.length > 0 && (
                <pre className="runlog" ref={log}>
                    {lines.join('\n')}
                </pre>
            )}
        </>
    );
}
