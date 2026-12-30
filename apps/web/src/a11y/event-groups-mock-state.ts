import { vi, type Mock } from 'vitest';
import enMessages from '../../locales/en.json';
import idMessages from '../../locales/id.json';
import { EventGroupKind, EventGroupStatus } from '@/generated/graphql';

export const MESSAGES = { en: enMessages, id: idMessages } as const;

/**
 * Story 13.1 part B (Task 11): the fixed data and the mock state of the "Event groups" tab, shared by its component test and the three
 * accessibility suites. Kept apart from `event-groups-support.tsx` for the reason `link-blocks-mock-state.ts` gives (a circular import).
 * Fictional fixtures only: made-up uuids and `example.test` names.
 */
export const GROUP_ID = '3f2b8c1e-5a4d-4e6f-8a9b-0c1d2e3f4a5b';
export const OTHER_GROUP_ID = '9a8b7c6d-1e2f-4a3b-8c4d-5e6f7a8b9c0d';

export const LIST_GROUP = { id: GROUP_ID, name: 'Sample Run', kind: 'SERIES', source: 'SERIES_CROSS_ACCOUNT', status: 'ACTIVE', needsReview: true, memberCount: 2, windowStartDate: '2026-03-01', windowEndDate: '2026-06-14' };
export const LIST_GROUP_2 = { id: OTHER_GROUP_ID, name: 'Sample Fest', kind: 'ACTIVITY', source: 'ACTIVITY_TYPE', status: 'ACTIVE', needsReview: false, memberCount: 1, windowStartDate: '2026-04-10', windowEndDate: null };

export const MEMBER_1 = { id: 'e1', slug: 'sample-run-one', eventName: 'Sample Run One', location: 'Sample Park', schedules: [{ id: 's1', isMainSchedule: true, eventStartDate: '2026-03-01', eventEndDate: null }] };
export const MEMBER_2 = { id: 'e2', slug: 'sample-run-two', eventName: 'Sample Run Two', location: null, schedules: [{ id: 's2', isMainSchedule: true, eventStartDate: '2026-06-13', eventEndDate: '2026-06-14' }] };
export const DETAIL = { ...LIST_GROUP, anchorEvent: null, members: [MEMBER_1, MEMBER_2] };
export const ACTIVITY_DETAIL = { ...LIST_GROUP_2, needsReview: false, anchorEvent: { id: 'm1', slug: 'sample-main', eventName: 'Sample Main' }, members: [MEMBER_1] };

export type EventGroupsState = {
  list: unknown[]; page2: unknown[]; detail: unknown; isLoading: boolean; error: unknown; hasNextPage: boolean;
  /** The list answers as `placeholderData` (the previous page while the next loads). */
  placeholder: boolean;
  /** The detail query is fetching in the background (cached data shown first). */
  detailFetching: boolean;
  /** The detail refetch failed but the query still has its data (React Query keeps `data` and sets `error`). */
  detailRefetchError: boolean;
};
const INITIAL_STATE: EventGroupsState = {
  list: [LIST_GROUP, LIST_GROUP_2], page2: [], detail: DETAIL, isLoading: false, error: null, hasNextPage: false,
  placeholder: false, detailFetching: false, detailRefetchError: false,
};
export const eventGroupsState: EventGroupsState = { ...INITIAL_STATE };
export const eventGroupsCalls: { detach: Mock; rename: Mock; changeKind: Mock; dissolve: Mock; markReviewed: Mock; refetchList: Mock; refetchDetail: Mock; listQuery: Mock; dropDetail: Mock; patchDetail: Mock } = {
  detach: vi.fn(), rename: vi.fn(), changeKind: vi.fn(), dissolve: vi.fn(), markReviewed: vi.fn(), refetchList: vi.fn(), refetchDetail: vi.fn(), listQuery: vi.fn(), dropDetail: vi.fn(), patchDetail: vi.fn(),
};

export const FAILURE = new Error('boom');

export function resetEventGroups(partial: Partial<EventGroupsState> = {}) {
  Object.assign(eventGroupsState, INITIAL_STATE, partial);
  eventGroupsCalls.detach.mockReset().mockResolvedValue({ id: GROUP_ID, status: 'ACTIVE', memberCount: 1 });
  eventGroupsCalls.rename.mockReset().mockResolvedValue({ id: GROUP_ID, name: 'x' });
  eventGroupsCalls.changeKind.mockReset().mockResolvedValue({ id: GROUP_ID, kind: 'PROGRAMME' });
  eventGroupsCalls.dissolve.mockReset().mockResolvedValue({ id: GROUP_ID, status: 'DISSOLVED', memberCount: 0 });
  eventGroupsCalls.markReviewed.mockReset().mockResolvedValue({ id: GROUP_ID, needsReview: false });
  eventGroupsCalls.refetchList.mockReset().mockResolvedValue({ isError: false });
  eventGroupsCalls.refetchDetail.mockReset().mockResolvedValue({ isError: false });
  eventGroupsCalls.listQuery.mockReset();
  eventGroupsCalls.dropDetail.mockReset();
  eventGroupsCalls.patchDetail.mockReset();
}

/** The factory of `vi.mock('.../event-groups-hooks')`. */
export function eventGroupsHooksMock() {
  return {
    EventGroupKind,
    EventGroupStatus,
    // `after` is the cursor of page 1 ('2', the list length) for page 2; the mock answers `page2` then.
    useQueryEventGroups: (first: number, after: string | undefined) => {
      eventGroupsCalls.listQuery(first, after);
      const nodes = after ? eventGroupsState.page2 : eventGroupsState.list;
      return {
        data: eventGroupsState.isLoading || eventGroupsState.error ? undefined : {
          moderatorEventGroups: {
            edges: nodes.map((node, i) => ({ node, cursor: String(i + 1) })),
            pageInfo: { hasNextPage: after ? false : eventGroupsState.hasNextPage, endCursor: nodes.length ? String(nodes.length) : null },
          },
        },
        isLoading: eventGroupsState.isLoading,
        isPlaceholderData: eventGroupsState.placeholder,
        error: eventGroupsState.error,
        refetch: eventGroupsCalls.refetchList,
      };
    },
    // The second group of the list opens as its own (activity) detail, so a test can move from one group to another.
    useQueryEventGroup: (id: string | null) => ({
      data: eventGroupsState.isLoading || (eventGroupsState.error && !eventGroupsState.detailRefetchError) ? undefined : { moderatorEventGroup: id === OTHER_GROUP_ID ? ACTIVITY_DETAIL : eventGroupsState.detail },
      isLoading: eventGroupsState.isLoading,
      isFetching: eventGroupsState.detailFetching,
      error: eventGroupsState.detailRefetchError ? FAILURE : eventGroupsState.error,
      refetch: eventGroupsCalls.refetchDetail,
    }),
    useDropEventGroupDetail: () => eventGroupsCalls.dropDetail,
    usePatchEventGroupDetail: () => eventGroupsCalls.patchDetail,
    useDetachEventMutation: () => ({ mutateAsync: eventGroupsCalls.detach, isPending: false }),
    useRenameGroupMutation: () => ({ mutateAsync: eventGroupsCalls.rename, isPending: false }),
    useChangeGroupKindMutation: () => ({ mutateAsync: eventGroupsCalls.changeKind, isPending: false }),
    useDissolveGroupMutation: () => ({ mutateAsync: eventGroupsCalls.dissolve, isPending: false }),
    useMarkGroupReviewedMutation: () => ({ mutateAsync: eventGroupsCalls.markReviewed, isPending: false }),
  };
}
