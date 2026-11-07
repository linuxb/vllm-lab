// Types shared by the server (web/server) and the React app (web/src).

/** One entry of GET /api/labs. */
export interface LabSummary {
    id: string; // "01"
    title: string; // first line of the lab's README
    blurb: string; // the README's first "> " quote
    measuredAt: string | null; // when the served data source last measured this lab, if ever
}

/** GET /api/source: the data source this server shows (sources/<name>/source.json). */
export interface SourceInfo {
    name: string;
    runner: 'local' | 'ecs'; // where `./lab NN --source NAME` measures: this machine, or the ECS GPU box
    description: string;
    reference: string; // name of the reference source, the fallback for anything this source lacks; '' when there is none
}

/** Where each top-level section of a lab's data came from. */
export interface DataMeta {
    source: string; // the served data source
    reference: string; // the reference data source; '' when there is none
    /** Sections taken from the served source. */
    measured: string[];
    /** Sections the served source lacks, filled in from the reference source. Any other section has no data at all. */
    fromReference: string[];
    measuredAt: string | null;
    machine: string | null; // CPU (or GPU) of the served source's run
    referenceMachine: string | null; // CPU (or GPU) of the reference run
}

/** GET /api/labs/:id/data */
export interface LabDataResponse<T = Record<string, unknown>> {
    data: T;
    meta: DataMeta;
}
