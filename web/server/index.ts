// Local web service for the labs' interactive pages.
//
//   ./lab serve [PORT]        http://127.0.0.1:PORT/  (default 8766, Vite dev mode with hot reload)
//   npm run build && npm start [PORT]   serve the production build from web/dist instead
//
// Routes
//   GET /api/labs             every lab: id, title, blurb, time of your latest run
//   GET /api/labs/:id/data    reference data with your latest run merged on top, plus provenance
//   GET /api/labs/:id/run     Server-Sent Events: run the probe via `./lab NN`, stream its output live
//   everything else           the React app
//
// The server binds to 127.0.0.1 and /api refuses cross-site requests, because /run
// executes code on this machine.
import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import type { RunDone } from '../shared/api.ts';
import { REPO_ROOT, WEB_ROOT, findLab, listLabs, loadLabData } from './labs.ts';

const args = process.argv.slice(2);
const prod = args.includes('--prod');
const port = Number(args.find((a) => /^\d+$/.test(a)) ?? 8766);

const app = express();

// A web page on another site could otherwise make the browser call /api/labs/01/run.
// Browsers label every request with Sec-Fetch-Site; the Host check stops DNS rebinding.
function localOnly(req: Request, res: Response, next: NextFunction) {
    const host = (req.headers.host ?? '').replace(/:\d+$/, '');
    const site = req.headers['sec-fetch-site'];
    if (!['127.0.0.1', 'localhost'].includes(host) || (site && site !== 'same-origin' && site !== 'none')) {
        res.status(403).json({ error: 'only same-origin requests from this machine are allowed' });
        return;
    }
    next();
}
app.use('/api', localOnly);

app.get('/api/runner', (_req, res) => {
    res.json({ target: process.env.VLAB_RUN_TARGET === 'ecs' ? 'ecs' : 'local' });
});

app.get('/api/labs', (_req, res) => {
    res.json(listLabs().map(({ id, title, blurb, measuredAt }) => ({ id, title, blurb, measuredAt })));
});

app.get('/api/labs/:id/data', (req, res) => {
    const lab = findLab(req.params.id);
    const payload = lab && loadLabData(lab);
    if (!payload) {
        res.status(404).json({ error: `no data for lab ${req.params.id}` });
        return;
    }
    res.set('Cache-Control', 'no-store').json(payload);
});

let running = false; // one run at a time: concurrent benchmarks would disturb each other's numbers

app.get('/api/labs/:id/run', (req, res) => {
    const lab = findLab(req.params.id);
    if (!lab) {
        res.status(404).end();
        return;
    }
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    res.write('retry: 3600000\n\n'); // never let the browser silently reconnect and start another run
    const send = (event: string, data: string) =>
        res.write(
            `event: ${event}\n${data
                .split('\n')
                .map((l) => `data: ${l}`)
                .join('\n')}\n\n`,
        );
    if (running) {
        send('busy', 'another lab run is in progress');
        res.end();
        return;
    }
    running = true;
    const child = spawn(path.join(REPO_ROOT, 'lab'), [lab.id], {
        cwd: REPO_ROOT,
        env: { ...process.env, NO_COLOR: '1' },
    });
    let pending = '';
    const onOutput = (chunk: Buffer) => {
        pending += chunk.toString();
        for (let i = pending.indexOf('\n'); i >= 0; i = pending.indexOf('\n')) {
            send('log', pending.slice(0, i));
            pending = pending.slice(i + 1);
        }
    };
    child.stdout.on('data', onOutput);
    child.stderr.on('data', onOutput);
    let finished = false;
    const finish = (code: number | null, error?: string) => {
        if (finished) return;
        finished = true;
        running = false;
        if (pending) send('log', pending);
        if (error) send('log', error);
        const done: RunDone = { code };
        send('done', JSON.stringify(done));
        res.end();
    };
    child.on('error', (err) => finish(null, `failed to start ./lab: ${err.message}`));
    child.on('close', (code) => finish(code));
    res.on('close', () => {
        if (child.exitCode === null && child.signalCode === null) child.kill(); // the page went away
    });
});

const server = http.createServer(app);

if (prod) {
    const dist = path.join(WEB_ROOT, 'dist');
    app.use(express.static(dist));
    app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
} else {
    // Hot reload's WebSocket shares this server's port; on its own port (24678) a second
    // ./lab serve could not start it, and its pages would reload from the first one.
    const { createServer } = await import('vite');
    const vite = await createServer({ root: WEB_ROOT, server: { middlewareMode: true, hmr: { server } }, appType: 'spa' });
    app.use(vite.middlewares);
}

server.on('error', (err: NodeJS.ErrnoException) => {
    console.error(
        err.code === 'EADDRINUSE'
            ? `Port ${port} is already in use: another ./lab serve? Stop it, or pick another port: ./lab serve ${port + 1}`
            : `Could not serve on 127.0.0.1:${port}: ${err.message}`,
    );
    process.exit(1);
});
server.listen(port, '127.0.0.1', () => {
    console.log(`vllm-lab is serving on http://127.0.0.1:${port}/  (${prod ? 'production build' : 'dev mode, hot reload'}; Ctrl+C to stop)`);
});
