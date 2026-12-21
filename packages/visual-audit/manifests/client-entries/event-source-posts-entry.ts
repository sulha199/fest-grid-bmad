/**
 * Browser-side entry for the `client-bundle` render of `event-source-posts-prototype-parity.ts`.
 * Bundled by esbuild (`src/render.ts`), never imported by Node. Mounts the REAL `EventSourcePosts`.
 * The manifest's `beforeScript` sets `window.__EVENT_SOURCE_POSTS__` (props that are plain data); callbacks and anything
 * that must be relative to "now" are made here so the state stays true on every day the check runs.
 * `sourcesCountLabel` is a function, so it is made here.
 */

import React from 'react';
import { createRoot } from 'react-dom/client';
import { EventSourcePosts } from '@festgrid/ui/event-source-posts';

export interface EventSourcePostsHarnessInput {
  props: Record<string, unknown>;
}

declare global {
  interface Window {
    __EVENT_SOURCE_POSTS__?: EventSourcePostsHarnessInput;
  }
}

const input = window.__EVENT_SOURCE_POSTS__;
if (!input) {
  throw new Error('event-source-posts-entry: window.__EVENT_SOURCE_POSTS__ was not set by the manifest beforeScript');
}

const noop = (): void => undefined;
const props = {
  ...input.props,
  labels: { ...(input.props.labels as object), sourcesCountLabel: (count: number) => `${count} POST` },
  onExpandPrimarySource: noop,
} as unknown as Parameters<typeof EventSourcePosts>[0];

createRoot(document.getElementById('root') as HTMLElement).render(React.createElement(EventSourcePosts, props));

const flagWhenMounted = (): void => {
  const root = document.getElementById('root');
  if (root && root.firstElementChild) {
    document.body.setAttribute('data-ready', '');
  } else {
    requestAnimationFrame(flagWhenMounted);
  }
};
flagWhenMounted();
