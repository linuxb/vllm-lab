// Two routes: "/" lists the labs, "/lab/NN" shows one lab's interactive page.
import { Suspense } from 'react';
import { TopBar } from './components/TopBar.tsx';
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
                        <p className="muted">加载中…</p>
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
                <h1>没有这个页面</h1>
                <p className="lead">
                    这里没有 <code>{path}</code>。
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
