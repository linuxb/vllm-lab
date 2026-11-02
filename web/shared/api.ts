// Types shared by the server (web/server) and the React app (web/src).

/** One entry of GET /api/labs. */
export interface LabSummary {
    id: string; // "01"
    title: string; // first line of the lab's README
    blurb: string; // the README's first "> " quote
    measuredAt: string | null; // when build/labNN.json was last written, if ever
}

/** Where each top-level section of a lab's data came from. */
export interface DataMeta {
    /** Sections taken from your latest run (build/labNN.json); all others are reference data. */
    measured: string[];
    measuredAt: string | null;
    machine: string | null; // CPU of your run
    referenceMachine: string | null; // CPU of the reference run
}

/** GET /api/labs/:id/data */
export interface LabDataResponse<T = Record<string, unknown>> {
    data: T;
    meta: DataMeta;
}

/** Server-Sent Events emitted by GET /api/labs/:id/run */
export type RunEvent = 'log' | 'busy' | 'done';
export interface RunDone {
    code: number | null;
}
