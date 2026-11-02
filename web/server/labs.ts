// Finding labs on disk and assembling their data: the committed reference run
// (labs/<lab>/reference.json) with your latest run (build/labNN.json) merged on top.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DataMeta, LabDataResponse, LabSummary } from '../shared/api.ts';

export const WEB_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const REPO_ROOT = path.resolve(WEB_ROOT, '..');

interface LabOnDisk extends LabSummary {
    dir: string;
    runFile: string;
}

const LAB_DIR = /^lab(\d\d)_/;

function timestamp(file: string): string | null {
    if (!fs.existsSync(file)) return null;
    const d = fs.statSync(file).mtime;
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
            const runFile = path.join(REPO_ROOT, 'build', `lab${id}.json`);
            return {
                id,
                dir,
                runFile,
                title: (lines[0] ?? name).replace(/^#\s*/, '').trim(),
                blurb: (lines.find((l) => l.startsWith('>')) ?? '').replace(/^>\s*/, '').trim(),
                measuredAt: timestamp(runFile),
            };
        });
}

export function findLab(id: string): LabOnDisk | undefined {
    return /^\d\d$/.test(id) ? listLabs().find((l) => l.id === id) : undefined;
}

function readJson(file: string): Record<string, unknown> | null {
    try {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
        return null;
    }
}

const cpuOf = (d: Record<string, unknown> | null) => ((d?.machine as { cpu?: string } | undefined)?.cpu ?? null) || null;

export function loadLabData(lab: LabOnDisk): LabDataResponse | null {
    const reference = readJson(path.join(lab.dir, 'reference.json'));
    const run = readJson(lab.runFile);
    if (!reference && !run) return null;
    // Sections your run did not produce (e.g. you ran with --step) fall back to the reference.
    const data = { ...(reference ?? {}), ...(run ?? {}) };
    const meta: DataMeta = {
        measured: run ? Object.keys(run) : [],
        measuredAt: run ? lab.measuredAt : null,
        machine: cpuOf(run),
        referenceMachine: cpuOf(reference),
    };
    return { data, meta };
}
