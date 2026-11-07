// Fetching lab metadata and data from the local service.
import { useCallback, useEffect, useState } from 'react';
import type { LabDataResponse, LabSummary, SourceInfo } from '../../shared/api.ts';

async function getJson<T>(url: string): Promise<T> {
    const r = await fetch(url);
    if (!r.ok) {
        const body = (await r.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? `${url}: HTTP ${r.status}`);
    }
    return r.json() as Promise<T>;
}

export function useLabs() {
    const [labs, setLabs] = useState<LabSummary[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    useEffect(() => {
        getJson<LabSummary[]>('/api/labs').then(setLabs, (e: Error) => setError(e.message));
    }, []);
    return { labs, error };
}

let sourceRequest: Promise<SourceInfo> | null = null;

/** The data source the server shows and saves runs into; fixed while the server runs, so it is fetched once. */
export function useSource() {
    const [source, setSource] = useState<SourceInfo | null>(null);
    useEffect(() => {
        sourceRequest ??= getJson<SourceInfo>('/api/source');
        let live = true;
        sourceRequest.then(
            (s) => live && setSource(s),
            () => (sourceRequest = null),
        );
        return () => {
            live = false;
        };
    }, []);
    return source;
}

/** The lab's data (the reference source with the served source merged on top); reload() refetches after a run. */
export function useLabData<T>(id: string) {
    const [res, setRes] = useState<LabDataResponse<T> | null>(null);
    const [error, setError] = useState<string | null>(null);
    const reload = useCallback(() => {
        getJson<LabDataResponse<T>>(`/api/labs/${id}/data`).then(setRes, (e: Error) => setError(e.message));
    }, [id]);
    useEffect(reload, [reload]);
    return { res, error, reload };
}
