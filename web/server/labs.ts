// Finding labs and data sources on disk, and assembling a lab's data: the reference source's
// sources/<reference>/labNN.json with the served source's sources/<name>/labNN.json merged on top.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DataMeta, LabDataResponse, LabSummary, SourceInfo } from '../shared/api.ts';

export const WEB_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const REPO_ROOT = path.resolve(WEB_ROOT, '..');
const SOURCES_DIR = path.join(REPO_ROOT, 'sources');
const SOURCE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/; // the same rule as labs/common/sources.py

interface LabOnDisk extends Omit<LabSummary, 'measuredAt'> {
    dir: string;
}

/** sources/<name>/source.json */
interface SourceMeta {
    description?: string;
    runner: 'local' | 'ecs' | 'aws';
    reference?: boolean;
    labs?: Record<string, { measuredAt: string; machine?: string }>;
}

const LAB_DIR = /^lab(\d\d)_/;

function readJson<T = Record<string, unknown>>(file: string): T | null {
    try {
        return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
    } catch {
        return null;
    }
}

function readSource(name: string): SourceMeta | null {
    return SOURCE_NAME.test(name) ? readJson<SourceMeta>(path.join(SOURCES_DIR, name, 'source.json')) : null;
}

function sourceNames(): string[] {
    if (!fs.existsSync(SOURCES_DIR)) return [];
    return fs
        .readdirSync(SOURCES_DIR)
        .filter((n) => fs.existsSync(path.join(SOURCES_DIR, n, 'source.json')))
        .sort();
}

/** The source to serve: the one asked for, or the reference source. Throws a message for the console when it cannot. */
export function resolveSource(requested: string | undefined): string {
    const names = sourceNames();
    const marked = names.filter((n) => readSource(n)?.reference);
    if (marked.length > 1) {
        throw new Error(`At most one data source may have "reference": true in its source.json; found ${marked.join(', ')}`);
    }
    if (requested === undefined) {
        if (marked.length) return marked[0];
        throw new Error(
            names.length
                ? `No reference data source, so name one: ./lab serve --source NAME (have: ${names.join(', ')}), or set "reference": true in one source.json`
                : 'No data sources yet (sources/ is generated). Create one and measure into it: ./lab source new mac --runner local; ./lab 01 --source mac',
        );
    }
    if (!readSource(requested)) {
        throw new Error(
            `No data source '${requested}' (have: ${names.join(', ') || 'none'}). Create it first: ./lab source new ${requested} --runner local|ecs`,
        );
    }
    return requested;
}

function referenceName(): string {
    return sourceNames().find((n) => readSource(n)?.reference) ?? '';
}

export function sourceInfo(name: string): SourceInfo {
    const meta = readSource(name);
    return { name, runner: meta?.runner ?? 'local', description: meta?.description ?? '', reference: referenceName() };
}

/** "2026-11-07T01:14:44+08:00" -> "2026-11-07 01:14" in this machine's time zone. */
function shortTime(iso: string | undefined): string | null {
    if (!iso) return null;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function listLabs(): LabOnDisk[] {
    const labsDir = path.join(REPO_ROOT, 'labs');
    return fs
        .readdirSync(labsDir)
        .filter((name) => LAB_DIR.test(name))
        .sort()
        .map((name) => {
            const id = LAB_DIR.exec(name)![1];
            const dir = path.join(labsDir, name);
            const readme = path.join(dir, 'README.md');
            const lines = fs.existsSync(readme) ? fs.readFileSync(readme, 'utf8').split('\n') : [];
            return {
                id,
                dir,
                title: (lines[0] ?? name).replace(/^#\s*/, '').trim(),
                blurb: (lines.find((l) => l.startsWith('>')) ?? '').replace(/^>\s*/, '').trim(),
            };
        });
}

export function labSummaries(source: string): LabSummary[] {
    const runs = readSource(source)?.labs ?? {};
    return listLabs().map(({ id, title, blurb }) => ({ id, title, blurb, measuredAt: shortTime(runs[id]?.measuredAt) }));
}

export function findLab(id: string): LabOnDisk | undefined {
    return /^\d\d$/.test(id) ? listLabs().find((l) => l.id === id) : undefined;
}

const cpuOf = (d: Record<string, unknown> | null) => ((d?.machine as { cpu?: string } | undefined)?.cpu ?? null) || null;

export function loadLabData(lab: LabOnDisk, source: string): LabDataResponse | null {
    const reference = referenceName();
    const file = (name: string) => path.join(SOURCES_DIR, name, `lab${lab.id}.json`);
    const ref = reference ? readJson(file(reference)) : null;
    const own = source === reference ? ref : readJson(file(source));
    if (!ref && !own) return null;
    // Sections the served source does not have (a lab it never ran, or a GPU section from a CPU run) come from the reference.
    const data = { ...(ref ?? {}), ...(own ?? {}) };
    const meta: DataMeta = {
        source,
        reference,
        measured: own ? Object.keys(own) : [],
        fromReference: ref && ref !== own ? Object.keys(ref).filter((k) => !own || !(k in own)) : [],
        measuredAt: own ? shortTime(readSource(source)?.labs?.[lab.id]?.measuredAt) : null,
        machine: cpuOf(own),
        referenceMachine: cpuOf(ref),
    };
    return { data, meta };
}
