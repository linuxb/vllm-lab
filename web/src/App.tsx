// Two routes: "/" lists the labs, "/lab/NN" shows one lab's interactive page.
import { Suspense } from 'react';
import { TopBar } from './components/TopBar.tsx';
import { Zh } from './components/ui.tsx';
import { TooltipProvider } from './components/Tooltip.tsx';
import { IndexPage } from './IndexPage.tsx';
import { LAB_PAGES } from './labs/registry.ts';
import { ThemeProvider } from './lib/theme.tsx';

function Route() {
    const path = location.pathname.replace(/\/+$/, '') || '/';
    if (path === '/') return <IndexPage />;
    const m = /^\/lab\/(\d\d)$/.exec(path);
    const Page = m ? LAB_PAGES[m[1]] : undefined;
    if (Page) {
        return (
            <Suspense
                fallback={
                    <main>
                        <p className="muted">Loading…</p>
                    </main>
                }
            >
                <Page />
            </Suspense>
        );
    }
    return (
        <>
            <TopBar />
            <main>
                <h1>Not found</h1>
                <p className="lead">
                    No page at <code>{path}</code>.<Zh>这个地址没有页面。</Zh>
                </p>
            </main>
        </>
    );
}

export function App() {
    return (
        <ThemeProvider>
            <TooltipProvider>
                <Route />
            </TooltipProvider>
        </ThemeProvider>
    );
}
