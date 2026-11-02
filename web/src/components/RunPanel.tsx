// "Run on this machine": runs the lab's probe against the vLLM checkout through the local
// service, streams its terminal output, then refreshes the page's data with your trace.
import { useEffect, useRef } from 'react';
import { useLabRun } from '../lib/useRun.ts';

const STATUS = {
    idle: (id: string) => (
        <>
            在本机运行 <code>./lab {id}</code>：用上一层目录里的 vLLM 源码重新跑一遍，页面换成你的数据。
        </>
    ),
    running: () => <>运行中……probe 驱动的是真实的 vLLM 代码，第一次 import 要几秒。</>,
    done: () => <>完成：标着「你的运行」的部分已经换成本机、当前 vLLM 版本的数据。</>,
    failed: () => <>运行失败，看下面的日志。</>,
    busy: () => <>另一个 lab 正在运行，稍等再试。</>,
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
                    {state === 'running' ? '运行中…' : '在本机运行'}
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
