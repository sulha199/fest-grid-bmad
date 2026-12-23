import { vi, type Mock } from 'vitest';
import enMessages from '../../locales/en.json';
import idMessages from '../../locales/id.json';

export const FORBIDDEN_ERROR = Object.assign(new Error('forbidden'), { response: { errors: [{ extensions: { code: 'FORBIDDEN' } }] } });

export const MESSAGES = { en: enMessages, id: idMessages } as const;

/**
 * Story 12.4a (Task 6): the fixed data and the mock state of the "Link blocks" tab for the three accessibility suites. Kept apart from
 * `link-blocks-support.tsx` because the suites' `vi.mock` factories import this file, and the support file imports the tab itself (which imports
 * the mocked hooks): one file for both would be a circular import that never finishes loading.
 */
const UUID = '3f2b8c1e-5a4d-4e6f-8a9b-0c1d2e3f4a5b';
export const EVENT_LINK_ID = `el_${UUID}_AbCdEfGhIjKlMnOpQrSt_-`;
export const OPTION_ID = `ro_${UUID}`;

export const HOST_ENTRY = { id: 'b1', kind: 'HOST', host: 'blocked.example', targetId: null, reason: 'Phishing page', createdByUserId: 'user-me', createdAt: '2026-12-20T10:00:00.000Z', deletedAt: null };
export const LINK_ENTRY = { id: 'b2', kind: 'LINK', host: null, targetId: EVENT_LINK_ID, reason: 'Wrong destination', createdByUserId: 'user-other', createdAt: '2026-12-19T10:00:00.000Z', deletedAt: null };
export const OPTION_ENTRY = { id: 'b3', kind: 'LINK', host: null, targetId: OPTION_ID, reason: 'Closed registration', createdByUserId: 'user-other', createdAt: '2026-12-18T10:00:00.000Z', deletedAt: null };

export type LinkBlocksState = { entries: unknown[]; isLoading: boolean; error: unknown };
export const linkBlocksState: LinkBlocksState = { entries: [HOST_ENTRY, LINK_ENTRY, OPTION_ENTRY], isLoading: false, error: null };
export const linkBlocksCalls: { add: Mock; remove: Mock; refetch: Mock } = { add: vi.fn(), remove: vi.fn(), refetch: vi.fn() };

export function resetLinkBlocks(partial: Partial<LinkBlocksState> = {}) {
  Object.assign(linkBlocksState, { entries: [HOST_ENTRY, LINK_ENTRY, OPTION_ENTRY], isLoading: false, error: null }, partial);
  linkBlocksCalls.add.mockReset().mockResolvedValue(HOST_ENTRY);
  linkBlocksCalls.remove.mockReset().mockResolvedValue(HOST_ENTRY);
  linkBlocksCalls.refetch.mockReset().mockResolvedValue({ isError: false });
}

/** The factory of `vi.mock('.../link-blocks-hooks')`. */
export function linkBlocksHooksMock() {
  return {
    useQueryOutboundLinkBlocks: () => ({
      data: linkBlocksState.isLoading || linkBlocksState.error ? undefined : { outboundLinkBlocks: linkBlocksState.entries },
      isLoading: linkBlocksState.isLoading,
      error: linkBlocksState.error,
      refetch: linkBlocksCalls.refetch,
    }),
    useAddOutboundLinkBlockMutation: () => ({ mutateAsync: linkBlocksCalls.add, isPending: false }),
    useRemoveOutboundLinkBlockMutation: () => ({ mutateAsync: linkBlocksCalls.remove, isPending: false }),
  };
}

export class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

