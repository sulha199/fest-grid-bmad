import React from 'react';
import { render, fireEvent, screen, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { LocationPickerField } from './LocationPickerField';

describe('LocationPickerField Component', () => {
  afterEach(() => {
    cleanup();
  });

  const defaultProps = {
    suggestions: [],
    isSuggestionsLoading: false,
    onSearchInputChange: vi.fn(),
    onSelectSuggestion: vi.fn(),
    onUseCurrentLocation: vi.fn(),
    onPickOnMap: vi.fn(),
    resolvedPreview: null,
    error: null,
  };

  it('renders standard labels and buttons', () => {
    render(<LocationPickerField {...defaultProps} />);
    expect(screen.getByLabelText('Address')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Use my current location' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pick on map' })).toBeInTheDocument();
  });

  it('renders custom labels', () => {
    render(
      <LocationPickerField
        {...defaultProps}
        labels={{
          addressLabel: 'Alamat',
          addressPlaceholder: 'Cari alamat...',
          useCurrentLocationLabel: 'Gunakan lokasi saat ini',
          pickOnMapLabel: 'Pilih di peta',
        }}
      />
    );
    expect(screen.getByLabelText('Alamat')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Cari alamat...')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gunakan lokasi saat ini' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pilih di peta' })).toBeInTheDocument();
  });

  it('handles text input and fires onSearchInputChange', () => {
    const onSearchInputChange = vi.fn();
    render(<LocationPickerField {...defaultProps} onSearchInputChange={onSearchInputChange} />);

    const input = screen.getByLabelText('Address');
    fireEvent.change(input, { target: { value: 'Jakarta' } });

    expect(onSearchInputChange).toHaveBeenCalledWith('Jakarta');
  });

  it('shows searching loading indicator in suggestions dropdown', () => {
    const { rerender } = render(
      <LocationPickerField
        {...defaultProps}
        isSuggestionsLoading={true}
      />
    );

    // Dropdown is not visible when length < 3
    expect(screen.queryByText('Searching...')).not.toBeInTheDocument();

    // Type 3 characters
    rerender(
      <LocationPickerField
        {...defaultProps}
        isSuggestionsLoading={true}
      />
    );
    const input = screen.getByLabelText('Address');
    fireEvent.change(input, { target: { value: 'Jak' } });

    expect(screen.getByText('Searching...')).toBeInTheDocument();
  });

  it('renders empty suggestions state', () => {
    render(<LocationPickerField {...defaultProps} suggestions={[]} />);
    const input = screen.getByLabelText('Address');
    fireEvent.change(input, { target: { value: 'UnknownPlaceThatDoesNotExist' } });

    expect(screen.getByText('No addresses found.')).toBeInTheDocument();
  });

  it('renders suggestions list and calls onSelectSuggestion', () => {
    const onSelectSuggestion = vi.fn();
    const suggestions = [
      { placeId: '1', description: 'Jakarta, Indonesia' },
      { placeId: '2', description: 'Jakarta Selatan, Jakarta, Indonesia' },
    ];

    render(
      <LocationPickerField
        {...defaultProps}
        suggestions={suggestions}
        onSelectSuggestion={onSelectSuggestion}
      />
    );

    const input = screen.getByLabelText('Address');
    fireEvent.change(input, { target: { value: 'Jak' } });

    expect(screen.getByText('Jakarta, Indonesia')).toBeInTheDocument();
    expect(screen.getByText('Jakarta Selatan, Jakarta, Indonesia')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Jakarta, Indonesia'));
    expect(onSelectSuggestion).toHaveBeenCalledWith('1', 'Jakarta, Indonesia');
  });

  it('disables buttons and shows spinner when geo capturing', () => {
    render(
      <LocationPickerField
        {...defaultProps}
        isCurrentLocationDisabled={true}
        isGeoCapturing={true}
      />
    );

    const useCurrentBtn = screen.getByRole('button', { name: 'Use my current location' });
    expect(useCurrentBtn).toBeDisabled();
    expect(useCurrentBtn.querySelector('.animate-spin')).toBeInTheDocument();
  });

  it('displays geolocation error message', () => {
    render(<LocationPickerField {...defaultProps} error="Geolocation permission denied" />);
    expect(screen.getByTestId('geolocation-error')).toBeInTheDocument();
    expect(screen.getByText('Geolocation permission denied')).toBeInTheDocument();
  });

  it('overrides input value with resolvedPreview text', () => {
    const { rerender } = render(<LocationPickerField {...defaultProps} />);
    const input = screen.getByLabelText('Address') as HTMLInputElement;

    fireEvent.change(input, { target: { value: 'typing...' } });
    expect(input.value).toBe('typing...');

    rerender(
      <LocationPickerField
        {...defaultProps}
        resolvedPreview={{ status: 'resolved', text: 'Resolved Address from GPS' }}
      />
    );

    expect(input.value).toBe('Resolved Address from GPS');
  });

  it('keeps suggestions closed after selecting a suggestion, even on subsequent renders (regression test #8)', () => {
    const suggestions = [{ placeId: '1', description: 'Jakarta, Indonesia' }];
    const { rerender } = render(
      <LocationPickerField
        {...defaultProps}
        suggestions={suggestions}
      />
    );

    const input = screen.getByLabelText('Address');
    fireEvent.change(input, { target: { value: 'Jak' } });
    expect(screen.getByText('Jakarta, Indonesia')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Jakarta, Indonesia'));
    expect(screen.queryByText('Jakarta, Indonesia')).not.toBeInTheDocument();

    // Rerender with same props and verify dropdown is still closed
    rerender(
      <LocationPickerField
        {...defaultProps}
        suggestions={suggestions}
      />
    );
    expect(screen.queryByText('Jakarta, Indonesia')).not.toBeInTheDocument();
  });

  it('closes suggestions dropdown on Escape key press (regression test #7)', () => {
    const suggestions = [{ placeId: '1', description: 'Jakarta, Indonesia' }];
    render(<LocationPickerField {...defaultProps} suggestions={suggestions} />);

    const input = screen.getByLabelText('Address');
    fireEvent.change(input, { target: { value: 'Jak' } });
    expect(screen.getByText('Jakarta, Indonesia')).toBeInTheDocument();

    fireEvent.keyDown(input, { key: 'Escape', code: 'Escape' });
    expect(screen.queryByText('Jakarta, Indonesia')).not.toBeInTheDocument();
  });

  it('closes suggestions dropdown on clicking outside (regression test #7)', () => {
    const suggestions = [{ placeId: '1', description: 'Jakarta, Indonesia' }];
    render(
      <div>
        <div data-testid="outside-element">Outside</div>
        <LocationPickerField {...defaultProps} suggestions={suggestions} />
      </div>
    );

    const input = screen.getByLabelText('Address');
    fireEvent.change(input, { target: { value: 'Jak' } });
    expect(screen.getByText('Jakarta, Indonesia')).toBeInTheDocument();

    fireEvent.mouseDown(screen.getByTestId('outside-element'));
    expect(screen.queryByText('Jakarta, Indonesia')).not.toBeInTheDocument();
  });

  it('re-opens suggestions dropdown on typing after dismiss', () => {
    const suggestions = [{ placeId: '1', description: 'Jakarta, Indonesia' }];
    render(<LocationPickerField {...defaultProps} suggestions={suggestions} />);

    const input = screen.getByLabelText('Address');
    fireEvent.change(input, { target: { value: 'Jak' } });
    expect(screen.getByText('Jakarta, Indonesia')).toBeInTheDocument();

    // Dismiss with Escape
    fireEvent.keyDown(input, { key: 'Escape', code: 'Escape' });
    expect(screen.queryByText('Jakarta, Indonesia')).not.toBeInTheDocument();

    // Type more
    fireEvent.change(input, { target: { value: 'Jakarta' } });
    expect(screen.getByText('Jakarta, Indonesia')).toBeInTheDocument();
  });

  it('showCurrentLocation={false} renders no "use my current location" button at all', () => {
    const rest = { ...defaultProps, onUseCurrentLocation: undefined };
    const { container } = render(<LocationPickerField {...rest} showCurrentLocation={false} />);
    expect(screen.queryByRole('button', { name: 'Use my current location' })).toBeNull();
    expect(container.querySelector('#use-current-location')).toBeNull();
    expect(screen.getByRole('button', { name: 'Pick on map' })).toBeInTheDocument();
  });

  it('shows the button by default and when showCurrentLocation is true', () => {
    const { rerender } = render(<LocationPickerField {...defaultProps} />);
    expect(screen.getByRole('button', { name: 'Use my current location' })).toBeInTheDocument();
    rerender(<LocationPickerField {...defaultProps} showCurrentLocation />);
    expect(screen.getByRole('button', { name: 'Use my current location' })).toBeInTheDocument();
  });

  it('does not open the suggestion list over a text the parent put in the field (a stored or picked place)', () => {
    const { rerender } = render(<LocationPickerField {...defaultProps} value="" />);
    rerender(<LocationPickerField {...defaultProps} value="Stored Hall, Exampletown" />);
    expect(screen.getByDisplayValue('Stored Hall, Exampletown')).toBeInTheDocument();
    expect(screen.queryByText('No addresses found.')).toBeNull();
    // The same field opens it as soon as the user types.
    fireEvent.change(screen.getByDisplayValue('Stored Hall, Exampletown'), { target: { value: 'Stored Hal' } });
    expect(screen.getByText('No addresses found.')).toBeInTheDocument();
  });

  it('a text set on mount is not a search either', () => {
    render(<LocationPickerField {...defaultProps} value="Stored Hall, Exampletown" />);
    expect(screen.queryByText('No addresses found.')).toBeNull();
  });
});
