// Fetching lab metadata and data from the local service.
import { useCallback, useEffect, useState } from 'react';
import type { LabDataResponse, LabSummary } from '../../shared/api.ts';

async function getJson<T>(url: string): Promise<T> {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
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

/** The lab's data (reference merged with your latest run); reload() refetches after a run. */
export function useLabData<T>(id: string) {
    const [res, setRes] = useState<LabDataResponse<T> | null>(null);
    const [error, setError] = useState<string | null>(null);
    const reload = useCallback(() => {
        getJson<LabDataResponse<T>>(`/api/labs/${id}/data`).then(setRes, (e: Error) => setError(e.message));
    }, [id]);
    useEffect(reload, [reload]);
    return { res, error, reload };
}
