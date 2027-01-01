// Lab id -> interactive page. Pages load on demand, so each lab's code is its own chunk.
import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

export const LAB_PAGES: Record<string, LazyExoticComponent<ComponentType>> = {
    '01': lazy(() => import('./lab01/Lab01Page.tsx')),
    '02': lazy(() => import('./lab02/Lab02Page.tsx')),
    '03': lazy(() => import('./lab03/Lab03Page.tsx')),
    '04': lazy(() => import('./lab04/Lab04Page.tsx')),
    '09': lazy(() => import('./lab09/Lab09Page.tsx')),
};
