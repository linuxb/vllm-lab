// Local web service for the labs' interactive pages.
//
//   ./lab serve [PORT] [--source NAME]   http://127.0.0.1:PORT/  (default 8766, Vite dev mode with hot reload)
//   npm run build && npm start [PORT] [--source NAME]   serve the production build from web/dist instead
//
// The server only reads: it shows one data source (lab/sources/NAME), by default the reference source,
// and refuses to start when NAME does not exist. Measuring is a separate command, `./lab NN --source NAME`;
// the page rereads the files on every request, so a reload shows a run that just finished.
//
// Routes
//   GET /api/source           the served data source: name, runner, description, the reference source
//   GET /api/labs             every lab: id, title, blurb, when the served source last measured it
//   GET /api/labs/:id/data    the reference source's data with the served source's merged on top, plus provenance
//   everything else           the React app
//
// The server binds to 127.0.0.1 and /api refuses cross-site requests.
import http from 'node:http';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { WEB_ROOT, findLab, labSummaries, loadLabData, resolveSource, sourceInfo } from './labs.ts';

const args = process.argv.slice(2);
let prod = false;
let port = 8766;
let requested: string | undefined;
for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--prod') prod = true;
    else if (a === '--source') requested = args[++i] ?? '';
    else if (a.startsWith('--source=')) requested = a.slice('--source='.length);
    else if (/^\d+$/.test(a)) port = Number(a);
    else {
        console.error(`Unknown argument ${a}. Usage: ./lab serve [PORT] [--source NAME]`);
        process.exit(1);
    }
}
let source: string;
try {
    source = resolveSource(requested);
} catch (err) {
    console.error((err as Error).message);
    process.exit(1);
}

const app = express();

// A web page on another site could otherwise read your data through the browser.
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

app.get('/api/source', (_req, res) => {
    res.set('Cache-Control', 'no-store').json(sourceInfo(source));
});

app.get('/api/labs', (_req, res) => {
    res.set('Cache-Control', 'no-store').json(labSummaries(source));
});

app.get('/api/labs/:id/data', (req, res) => {
    const lab = findLab(req.params.id);
    const payload = lab && loadLabData(lab, source);
    if (!payload) {
        res.status(404).json({
            error: lab ? `data source ${source} has no data for lab ${lab.id} yet; measure it: ./lab ${lab.id} --source ${source}` : 'no such lab',
        });
        return;
    }
    res.set('Cache-Control', 'no-store').json(payload);
});

app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'no such route' });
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
    console.log(`data source: ${source} (sources/${source}/), runner ${sourceInfo(source).runner}`);
});
