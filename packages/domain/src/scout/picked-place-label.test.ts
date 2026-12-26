import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SCOUT_PLACE_LABEL_MAX_LENGTH } from './config.js';
import { buildPickedPlaceLabel } from './picked-place-label.js';

const at = { latitude: -6.2088, longitude: 106.8456 };

describe('buildPickedPlaceLabel', () => {
  it('uses the trimmed formatted address first', () => {
    assert.equal(
      buildPickedPlaceLabel({ formattedAddress: '  1 Example Street  ', placeName: 'Example Hall', coordinates: at }),
      '1 Example Street'
    );
  });

  it('falls back to the trimmed place name when the address is blank or missing', () => {
    assert.equal(buildPickedPlaceLabel({ formattedAddress: '   ', placeName: ' Example Hall ', coordinates: at }), 'Example Hall');
    assert.equal(buildPickedPlaceLabel({ formattedAddress: null, placeName: 'Example Hall', coordinates: at }), 'Example Hall');
    assert.equal(buildPickedPlaceLabel({ placeName: 'Example Hall', coordinates: at }), 'Example Hall');
  });

  it('falls back to the coordinates with four decimals when both are blank or missing', () => {
    assert.equal(buildPickedPlaceLabel({ formattedAddress: ' ', placeName: '', coordinates: at }), '-6.2088, 106.8456');
    assert.equal(buildPickedPlaceLabel({ coordinates: at }), '-6.2088, 106.8456');
    assert.equal(buildPickedPlaceLabel({ coordinates: { latitude: 0, longitude: -0.00004 } }), '0.0000, -0.0000');
    assert.equal(buildPickedPlaceLabel({ coordinates: { latitude: -6.20886, longitude: 106.99996 } }), '-6.2089, 107.0000');
  });

  it('keeps exactly 200 code points and cuts 201 to 200', () => {
    assert.equal(SCOUT_PLACE_LABEL_MAX_LENGTH, 200);
    const exact = 'a'.repeat(200);
    assert.equal(buildPickedPlaceLabel({ formattedAddress: exact, coordinates: at }), exact);
    assert.equal(buildPickedPlaceLabel({ formattedAddress: `${exact}b`, coordinates: at }), exact);
  });

  it('never splits a surrogate pair at the cut', () => {
    const text = `${'a'.repeat(199)}😀tail`;
    const label = buildPickedPlaceLabel({ formattedAddress: text, coordinates: at });
    assert.equal(label, `${'a'.repeat(199)}😀`);
    assert.equal([...label].length, 200);
    const early = buildPickedPlaceLabel({ formattedAddress: `${'a'.repeat(200)}😀`, coordinates: at });
    assert.equal(early, 'a'.repeat(200));
  });

  it('is never empty and drops trailing space left by the cut', () => {
    const label = buildPickedPlaceLabel({ formattedAddress: `${'a'.repeat(199)} b`, coordinates: at });
    assert.equal(label, 'a'.repeat(199));
    assert.ok(label.length > 0);
  });
});
