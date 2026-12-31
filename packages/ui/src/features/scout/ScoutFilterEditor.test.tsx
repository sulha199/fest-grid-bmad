/// <reference types="@testing-library/jest-dom" />
import React, { useState } from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EventCategory, EventType, ScoutFilterParts } from '@festgrid/shared-types';
import type { ScoutFilterIssue } from '@festgrid/domain/scout';
import { ScoutFilterEditor } from './ScoutFilterEditor';
import type { ScoutFilterEditorProps } from './ScoutFilterEditor.types';
import { scoutFilterEditorLabels, scoutBellProps } from './test-labels';

afterEach(cleanup);

const empty: ScoutFilterParts = { types: [], categories: [], keyword: null, time: null, location: null };
const types = [
  { value: 'CONCERT' as EventType, label: 'Concert' },
  { value: 'FESTIVAL' as EventType, label: 'Festival' },
];
const categories = [
  { value: 'MUSIC' as EventCategory, label: 'Music' },
  { value: 'FOOD' as EventCategory, label: 'Food' },
];

function props(over: Partial<ScoutFilterEditorProps> = {}): ScoutFilterEditorProps {
  return {
    open: true,
    onOpenChange: vi.fn(),
    filterNumber: 1,
    value: empty,
    onChange: vi.fn(),
    issues: [],
    
    isSaving: false,
    saveError: null,
    locationSummary: 'Everywhere',
    onOpenLocation: vi.fn(),
    typeOptions: types,
    categoryOptions: categories,
    onSave: vi.fn(),
    labels: scoutFilterEditorLabels,
    ...over,
  };
}
const save = () => screen.getByRole('button', { name: 'Save filter' });

describe('ScoutFilterEditor sections', () => {
  it('is a dialog named by the title with the rule line and the five sections in order', () => {
    render(<ScoutFilterEditor {...props()} />);
    expect(screen.getByRole('dialog', { name: 'Filter 1' })).toBeInTheDocument();
    expect(screen.getByText(/must match every part you fill in/)).toBeInTheDocument();
    const order = [
      screen.getByLabelText('Keyword'),
      screen.getByRole('radiogroup', { name: 'Time' }),
      screen.getByRole('button', { name: /Location/ }),
      screen.getByRole('group', { name: 'Type' }),
      screen.getByRole('group', { name: 'Category' }),
    ];
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it('keyword is a native text input with a visible label, a placeholder and no maxLength', () => {
    render(<ScoutFilterEditor {...props()} />);
    const input = screen.getByLabelText('Keyword');
    expect(input).toHaveAttribute('type', 'text');
    expect(input).toHaveAttribute('placeholder', 'Event name, performer, venue or #tag');
    expect(input).not.toHaveAttribute('maxlength');
  });

  it('typing reports the keyword; emptying it reports null', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { rerender } = render(<ScoutFilterEditor {...props({ onChange })} />);
    await user.type(screen.getByLabelText('Keyword'), 'j');
    expect(onChange).toHaveBeenLastCalledWith({ ...empty, keyword: 'j' });
    rerender(<ScoutFilterEditor {...props({ onChange, value: { ...empty, keyword: 'j' } })} />);
    await user.clear(screen.getByLabelText('Keyword'));
    expect(onChange).toHaveBeenLastCalledWith({ ...empty, keyword: null });
  });

  it('time: Anytime is checked for null; choosing a window reports it, choosing Anytime reports null', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { rerender } = render(<ScoutFilterEditor {...props({ onChange })} />);
    expect(screen.getByRole('radio', { name: 'Anytime' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: 'This weekend' }));
    expect(onChange).toHaveBeenLastCalledWith({ ...empty, time: 'THIS_WEEKEND' });
    rerender(<ScoutFilterEditor {...props({ onChange, value: { ...empty, time: 'TODAY' } })} />);
    expect(screen.getByRole('radio', { name: 'Today' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: 'Anytime' }));
    expect(onChange).toHaveBeenLastCalledWith({ ...empty, time: null });
  });

  it('location row shows the summary and "Choose" and calls onOpenLocation', async () => {
    const user = userEvent.setup();
    const onOpenLocation = vi.fn();
    render(<ScoutFilterEditor {...props({ onOpenLocation, locationSummary: 'Test Hall · 8 km' })} />);
    const row = screen.getByRole('button', { name: /Location.*Test Hall · 8 km/ });
    expect(row).toHaveTextContent('Choose');
    await user.click(row);
    expect(onOpenLocation).toHaveBeenCalledTimes(1);
  });

  it('the location row is named "Location <summary> Choose": the browser specs find it by /^Location/, never /^Choose/', () => {
    render(<ScoutFilterEditor {...props({ locationSummary: 'Test Hall · 8 km' })} />);
    const row = screen.getByRole('button', { name: /^Location/ });
    expect(row).toHaveAccessibleName(/^Location Test Hall · 8 km\s?Choose$/);
    expect(screen.queryByRole('button', { name: /^Choose/ })).toBeNull();
  });

  it('the location row ref is filled', () => {
    const ref = React.createRef<HTMLButtonElement>();
    render(<ScoutFilterEditor {...props({ locationRowRef: ref })} />);
    expect(ref.current).toBe(screen.getByRole('button', { name: /Location/ }));
  });

  it('types and categories toggle with aria-pressed and report in option order', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ScoutFilterEditor {...props({ onChange, value: { ...empty, types: ['FESTIVAL' as EventType] } })} />);
    const group = screen.getByRole('group', { name: 'Type' });
    expect(within(group).getByRole('button', { name: 'Festival' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(group).getByRole('button', { name: 'Concert' }));
    expect(onChange).toHaveBeenLastCalledWith({ ...empty, types: ['CONCERT', 'FESTIVAL'] });
    await user.click(within(screen.getByRole('group', { name: 'Category' })).getByRole('button', { name: 'Food' }));
    expect(onChange).toHaveBeenLastCalledWith({ ...empty, types: ['FESTIVAL'], categories: ['FOOD'] });
  });

  it('section labels are 12 px at least and long Indonesian labels wrap', () => {
    const long = 'Pertunjukan musik tradisional dan modern yang sangat panjang sekali namanya';
    render(<ScoutFilterEditor {...props({ typeOptions: [{ value: 'CONCERT' as EventType, label: long }], labels: { ...scoutFilterEditorLabels, locationLabel: 'Lokasi' } })} />);
    const label = screen.getByText('Lokasi');
    expect(label.className).toContain('text-xs');
    expect(label.className).not.toMatch(/text-\[(8|9|10|11)px\]/);
    expect(screen.getByRole('button', { name: long }).className).not.toMatch(/truncate|whitespace-nowrap/);
  });

  it('has no bell and carries ph-no-capture on the sheet, the keyword input and the location row', () => {
    render(<ScoutFilterEditor {...props()} />);
    expect(screen.queryByRole('button', { name: /bell|notify|remind/i })).toBeNull();
    expect(screen.getByRole('dialog').className).toContain('ph-no-capture');
    expect(screen.getByLabelText('Keyword').className).toContain('ph-no-capture');
    expect(screen.getByRole('button', { name: /Location/ }).className).toContain('ph-no-capture');
  });
});

describe('ScoutFilterEditor Save', () => {
  it('a valid filter has an enabled Save that calls onSave', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<ScoutFilterEditor {...props({ onSave, value: { ...empty, keyword: 'jazz' } })} />);
    expect(save()).not.toHaveAttribute('aria-disabled');
    await user.click(save());
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('an empty new filter: Save is aria-disabled (not disabled), focusable, with a calm reason tied by aria-describedby', () => {
    render(<ScoutFilterEditor {...props({ issues: ['EMPTY_FILTER'] })} />);
    expect(save()).toHaveAttribute('aria-disabled', 'true');
    expect(save()).not.toBeDisabled();
    const reason = screen.getByRole('status');
    expect(reason).toHaveTextContent('Fill in at least one part to save.');
    expect(save().getAttribute('aria-describedby')).toBe(reason.id);
    expect(reason.className).not.toContain('text-destructive');
    save().focus();
    expect(save()).toHaveFocus();
  });

  it('pressing the off Save does nothing but move focus to the keyword input (empty) or the location row', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    const { rerender } = render(<ScoutFilterEditor {...props({ onSave, issues: ['EMPTY_FILTER'] })} />);
    await user.click(save());
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Keyword')).toHaveFocus();
    rerender(<ScoutFilterEditor {...props({ onSave, issues: ['LOCATION_SHAPE_INVALID'], value: { ...empty, location: { kind: 'SAVED_LOCATION', locationPreferenceId: null, radiusMeters: 5000 } } })} />);
    await user.click(save());
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /Location/ })).toHaveFocus();
  });

  const reasons: [ScoutFilterIssue, string][] = [
    ['KEYWORD_INVALID', 'The keyword needs at least one letter or number.'],
    ['KEYWORD_TOO_LONG', 'The keyword can have at most 100 characters.'],
    ['RADIUS_OUT_OF_RANGE', 'The distance must be between 1 and 50 km.'],
    ['PLACE_INVALID', 'The place is not valid. Choose it again.'],
    ['LOCATION_SHAPE_INVALID', 'The saved place of this filter was deleted. Choose another place.'],
    ['LOCATION_NOT_FOUND', 'That saved place no longer exists. Choose another place.'],
  ];
  it.each(reasons)('says why for %s', (issue, text) => {
    render(<ScoutFilterEditor {...props({ issues: [issue], value: { ...empty, keyword: '#', location: { kind: 'CURRENT_POSITION', radiusMeters: 5000 } } })} />);
    expect(save()).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('status')).toHaveTextContent(text);
  });

  it('EMPTY_FILTER has priority over field issues', () => {
    render(<ScoutFilterEditor {...props({ issues: ['KEYWORD_INVALID', 'EMPTY_FILTER'] })} />);
    expect(screen.getByRole('status')).toHaveTextContent('Fill in at least one part to save.');
  });

  it('a keyword issue shows next to the keyword and is linked to it; only while a keyword is typed', () => {
    const { rerender } = render(<ScoutFilterEditor {...props({ issues: ['KEYWORD_INVALID'], value: { ...empty, keyword: '#' } })} />);
    const input = screen.getByLabelText('Keyword');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    const id = input.getAttribute('aria-describedby')!;
    expect(document.getElementById(id)).toHaveTextContent('The keyword needs at least one letter or number.');
    rerender(<ScoutFilterEditor {...props({ issues: ['KEYWORD_INVALID'], value: empty })} />);
    expect(screen.getByLabelText('Keyword')).not.toHaveAttribute('aria-invalid');
    expect(screen.getByLabelText('Keyword')).not.toHaveAttribute('aria-describedby');
  });

  it('a location issue shows next to the location row and is linked to it', () => {
    render(<ScoutFilterEditor {...props({ issues: ['LOCATION_SHAPE_INVALID'], locationSummary: 'Saved place deleted' })} />);
    const row = screen.getByRole('button', { name: /Location/ });
    const id = row.getAttribute('aria-describedby')!;
    expect(document.getElementById(id)).toHaveTextContent('The saved place of this filter was deleted. Choose another place.');
  });

  it('while saving: Save is off, the status says so, the body is busy and the controls are inert', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<ScoutFilterEditor {...props({ onSave, isSaving: true, onDelete: vi.fn(), value: { ...empty, keyword: 'jazz' } })} />);
    expect(save()).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('Saving the filter...');
    await user.click(save());
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Keyword')).toHaveAttribute('readonly');
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveAttribute('aria-disabled', 'true');
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
  });

  it('while saving nothing is natively disabled, so a focused control keeps focus (WCAG 2.4.3), and its actions do nothing', async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    const onOpenLocation = vi.fn();
    const onChange = vi.fn();
    const value = { ...empty, keyword: 'jazz' };
    const { rerender } = render(<ScoutFilterEditor {...props({ onDelete, onOpenLocation, onChange, value })} />);
    const focusables = [
      screen.getByLabelText('Keyword'),
      screen.getByRole('radio', { name: 'Today' }),
      screen.getByRole('button', { name: /Location/ }),
      screen.getByRole('button', { name: 'Concert' }),
      screen.getByRole('button', { name: 'Music' }),
      screen.getByRole('button', { name: 'Delete' }),
    ];
    for (const el of focusables) {
      el.focus();
      expect(el).toHaveFocus();
      rerender(<ScoutFilterEditor {...props({ onDelete, onOpenLocation, onChange, value, isSaving: true })} />);
      expect(el).toHaveFocus();
      expect(el).not.toBeDisabled();
      rerender(<ScoutFilterEditor {...props({ onDelete, onOpenLocation, onChange, value })} />);
    }
    rerender(<ScoutFilterEditor {...props({ onDelete, onOpenLocation, onChange, value, isSaving: true })} />);
    await user.click(screen.getByRole('button', { name: /Location/ }));
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await user.click(screen.getByRole('button', { name: 'Concert' }));
    await user.click(screen.getByRole('radio', { name: 'Today' }));
    await user.type(screen.getByLabelText('Keyword'), 'x');
    expect(onOpenLocation).not.toHaveBeenCalled();
    expect(onDelete).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('saveError is an alert, values stay and focus is not stolen', () => {
    render(<ScoutFilterEditor {...props({ saveError: 'Could not save the filter. Try again.', value: { ...empty, keyword: 'jazz' } })} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Could not save the filter. Try again.');
    expect(screen.getByLabelText('Keyword')).toHaveValue('jazz');
    expect(screen.getByLabelText('Keyword')).not.toHaveFocus();
  });
});

describe('ScoutFilterEditor Delete', () => {
  it('has no Delete without onDelete', () => {
    render(<ScoutFilterEditor {...props()} />);
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  it('shows a red-outlined Delete left of Save that calls onDelete at once', async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    render(<ScoutFilterEditor {...props({ onDelete, })} />);
    const del = screen.getByRole('button', { name: 'Delete' });
    expect(del.className).toContain('border-destructive');
    expect(del.compareDocumentPosition(save()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await user.click(del);
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('the footer sits outside the scrolling body', () => {
    render(<ScoutFilterEditor {...props()} />);
    const body = document.querySelector('[data-sheet-body]')!;
    expect(body.contains(save())).toBe(false);
    expect(document.querySelector('[data-sheet-footer]')!.contains(save())).toBe(true);
  });
});

describe('ScoutFilterEditor controlled', () => {
  it('works as a controlled form', async () => {
    const user = userEvent.setup();
    function Harness() {
      const [value, setValue] = useState<ScoutFilterParts>(empty);
      return <ScoutFilterEditor {...props({ value, onChange: setValue, issues: value.keyword ? [] : ['EMPTY_FILTER'] })} />;
    }
    render(<Harness />);
    expect(save()).toHaveAttribute('aria-disabled', 'true');
    await user.type(screen.getByLabelText('Keyword'), 'jazz');
    expect(save()).not.toHaveAttribute('aria-disabled');
  });
});

describe('ScoutFilterEditor bell (Story 16.11, B3)', () => {
  it('shows the bell in the header only when `bell` is given (a new filter has none)', () => {
    const { rerender } = render(<ScoutFilterEditor {...props()} />);
    expect(screen.queryByRole('button', { name: /Notifications/ })).toBeNull();
    rerender(<ScoutFilterEditor {...props({ bell: scoutBellProps() })} />);
    const bell = screen.getByRole('button', { name: 'Notifications for filter 2, PRO' });
    expect(bell.closest('[data-sheet-header]')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Close' }).closest('[data-sheet-header]')).not.toBeNull();
  });

  it('presses through onPress and shows the waiting line only while on', async () => {
    const onPress = vi.fn();
    const { rerender } = render(<ScoutFilterEditor {...props({ bell: scoutBellProps({ onPress }) })} />);
    expect(screen.queryByText('Notifications are waiting for the feature')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: /Notifications/ }));
    expect(onPress).toHaveBeenCalledTimes(1);
    rerender(<ScoutFilterEditor {...props({ bell: scoutBellProps({ requested: true }) })} />);
    expect(screen.getByRole('button', { name: /Notifications/ })).toHaveAccessibleDescription('Notifications are waiting for the feature');
  });
});
