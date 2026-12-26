/** A stand-in for the WebGL map panel of the Scout location suites (Story 16.7): same props, plain buttons. Fictional data only. */
import React from 'react';

export function withMockMapPanel<T extends object>(actual: T): T {
  return {
    ...actual,
    LocationPickerMapPanel: (props: any) => (
      <div data-testid="mock-map" data-marker={JSON.stringify(props.marker)}>
        <button type="button" onClick={() => props.onMarkerChange({ latitude: -6.3, longitude: 106.9 })}>Tap the map</button>
        <button type="button" onClick={props.onCancel}>{props.labels.mapCancelLabel}</button>
        <button type="button" disabled={props.isConfirmDisabled} onClick={props.onConfirm}>{props.labels.mapConfirmLabel}</button>
      </div>
    ),
  };
}
