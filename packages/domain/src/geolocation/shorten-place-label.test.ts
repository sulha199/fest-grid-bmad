import test from 'node:test';
import assert from 'node:assert/strict';
import { PLACE_LABEL_BUDGET, shortenPlaceLabel } from './shorten-place-label.js';

// Every name and address below is fictional (the repository is public).
const CASES: ReadonlyArray<readonly [string, string, string]> = [
  // [name, input, output]
  ['long address: country, region, postal tail and a long second segment go', 'Balai Contoh Yogyakarta, Jalan Contoh No. 1, Kecamatan Contoh 55000, Daerah Istimewa Yogyakarta, Indonesia', 'Balai Contoh Yogyakarta'],
  ['brand and mall (26 characters) stay together', 'Kedai Contoh, Plaza Contoh', 'Kedai Contoh, Plaza Contoh'],
  ['brand, mall and street: the mall fits the budget exactly (32), the street does not', 'Kedai Contoh, Plaza Contoh Jogja, Jalan Contoh No. 157, Kota Contoh 55281, Indonesia', 'Kedai Contoh, Plaza Contoh Jogja'],
  ['English region name and a postal code in the tail', 'Pusat Contoh Mall, Jalan Lingkar Utara, Depok 55283, Special Region of Yogyakarta, Indonesia', 'Pusat Contoh Mall'],
  ['a first segment that is only a number: the budget keeps the street', 'No. 5, Jalan Contoh', 'No. 5, Jalan Contoh'],
  ['a comma inside parentheses is not a separator; the next segment is over the budget', 'Gedung A (Lantai 2, Sayap Barat), Jalan Contoh', 'Gedung A (Lantai 2, Sayap Barat)'],
  ['a comma inside square brackets is not a separator', 'Gedung A [Lantai 2, Sayap Barat], Jalan Contoh', 'Gedung A [Lantai 2, Sayap Barat]'],
  ['city and country: the country goes', 'Yogyakarta, Indonesia', 'Yogyakarta'],
  ['the country alone is kept (the first segment is never dropped)', 'Indonesia', 'Indonesia'],
  ['one-word online label', 'Online', 'Online'],
  ['a 60-character first segment is kept whole (CSS truncates it)', 'Gedung Serbaguna Contoh Nusantara Raya Sentosa Makmur Abadi', 'Gedung Serbaguna Contoh Nusantara Raya Sentosa Makmur Abadi'],
  ['leading and trailing commas and empty segments', ', Balai Contoh,', 'Balai Contoh'],
  ['repeated commas', ',, Balai Contoh,, Jalan Contoh', 'Balai Contoh, Jalan Contoh'],
  ['no comma', 'Balai Contoh', 'Balai Contoh'],
  ['full-width comma', 'Kedai Contoh，Plaza Contoh，Jalan Contoh No. 157', 'Kedai Contoh, Plaza Contoh'],
  ['ideographic comma', '東京タワー、港区、東京都', '東京タワー, 港区, 東京都'],
  ['full-width brackets protect a comma', 'Gedung A（Lantai 2，Sayap Barat），Jalan Contoh', 'Gedung A（Lantai 2，Sayap Barat）'],
  ['an unclosed bracket keeps the whole label', 'Gedung A (Lantai 2, Jalan Contoh', 'Gedung A (Lantai 2, Jalan Contoh'],
  ['a stray closing bracket is ignored', 'Gedung A), Jalan Contoh', 'Gedung A), Jalan Contoh'],
  ['only commas fall back to the whole label', ',,', ',,'],
  ['repeated whitespace and newlines are normalised', '  Kedai \n  Contoh\t ,\n Plaza   Contoh ', 'Kedai Contoh, Plaza Contoh'],
  ['a non-breaking space is whitespace', 'Balai\u00A0Contoh', 'Balai Contoh'],
  ['a province tail with "Provinsi" and "DKI"', 'Menara Contoh, Jalan Contoh Raya, DKI Jakarta, Indonesia', 'Menara Contoh, Jalan Contoh Raya'],
  ['a kept prefix that ends in a postal-code segment is trimmed (so a second pass changes nothing)', 'Aula Contoh, Kota Contoh 55281, Jalan Contoh', 'Aula Contoh'],
  ['a name with digits that are not a postal code is not a tail', 'Studio 21, Jalan Contoh', 'Studio 21, Jalan Contoh'],
  ['the whole label is tail words: the first segment stays', 'Kota Contoh 55281, Indonesia', 'Kota Contoh 55281'],
  ['commas without spaces are joined with ", "', 'Balai Contoh,Jalan Contoh', 'Balai Contoh, Jalan Contoh'],
];

for (const [name, input, output] of CASES) {
  test(`${name}`, () => {
    assert.equal(shortenPlaceLabel(input), output);
  });
}

test('the budget is 32, measured in the browser at a 320 px viewport (see the header comment)', () => {
  assert.equal(PLACE_LABEL_BUDGET, 32);
});

test('a prefix of exactly the budget is kept, one more character is not', () => {
  const first = 'A'.repeat(10);
  const fits = 'B'.repeat(PLACE_LABEL_BUDGET - 12);
  assert.equal(shortenPlaceLabel(`${first}, ${fits}, Jalan`), `${first}, ${fits}`);
  assert.equal(shortenPlaceLabel(`${first}, ${fits}B, Jalan`), first);
});

test('empty, whitespace-only, null and undefined: empty (no pill)', () => {
  assert.equal(shortenPlaceLabel(''), '');
  assert.equal(shortenPlaceLabel('  \n\t '), '');
  assert.equal(shortenPlaceLabel(null), '');
  assert.equal(shortenPlaceLabel(undefined), '');
});

test('idempotent: shortening twice changes nothing, for every case', () => {
  for (const [, input] of CASES) {
    const once = shortenPlaceLabel(input);
    assert.equal(shortenPlaceLabel(once), once, input);
  }
});
