// Runs a lab on this machine through the local service and collects its streamed output.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { RunDone } from '../../shared/api.ts';

export type RunState = 'idle' | 'running' | 'done' | 'failed' | 'busy';

export function useLabRun(id: string, onSuccess: () => void) {
    const [state, setState] = useState<RunState>('idle');
    const [lines, setLines] = useState<string[]>([]);
    const source = useRef<EventSource | null>(null);
    useEffect(() => () => source.current?.close(), []);
    const start = useCallback(() => {
        source.current?.close();
        setLines([]);
        setState('running');
        const es = new EventSource(`/api/labs/${id}/run`);
        source.current = es;
        es.addEventListener('log', (e) => setLines((ls) => [...ls, (e as MessageEvent<string>).data]));
        es.addEventListener('busy', () => (es.close(), setState('busy')));
        es.addEventListener('done', (e) => {
            es.close();
            const { code } = JSON.parse((e as MessageEvent<string>).data) as RunDone;
            setState(code === 0 ? 'done' : 'failed');
            if (code === 0) onSuccess();
        });
        es.onerror = () => (es.close(), setState((s) => (s === 'running' ? 'failed' : s)));
    }, [id, onSuccess]);
    return { state, lines, start };
}
