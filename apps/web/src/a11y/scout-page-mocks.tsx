import React from 'react';

/** Story 16.10: the editor has its own three suites (16.8); the page suites replace it with a probe that shows what the page hands it. */
export const editorMock = {
  ScoutFilterEditorConnected: (props: { open: boolean; filter: { id: string } | null; filterNumber: number }) => (
    <div data-testid="editor-probe" data-open={String(props.open)} data-filter-id={props.filter?.id ?? ''} data-number={props.filterNumber} />
  ),
};
