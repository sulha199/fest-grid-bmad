/**
 * Story 11.16 -- public geography used by the city check: the names it recognizes as a city or regency, the other spellings of those
 * names, and the area that "Jogja" covers in everyday use. The list is deliberately allowed to be incomplete: a keyword that is not on
 * it is never a reason to reject a candidate. Names are written as `normalizePlaceName` returns them (lower case, no "Kota"/"Kabupaten").
 */
export const KNOWN_CITY_NAMES: ReadonlySet<string> = new Set(
  [
    // DKI Jakarta, Jawa Barat, Banten
    'jakarta, jakarta selatan, jakarta utara, jakarta pusat, jakarta timur, jakarta barat',
    'bogor, depok, tangerang, tangerang selatan, bekasi, bandung, bandung barat, cimahi, cirebon, sukabumi, tasikmalaya, banjar, garut',
    'karawang, purwakarta, subang, sumedang, majalengka, kuningan, indramayu, cianjur, ciamis, pangandaran, serang, cilegon, lebak, pandeglang',
    // Jawa Tengah, DI Yogyakarta
    'semarang, surakarta, salatiga, magelang, pekalongan, tegal, banyumas, purwokerto, cilacap, purbalingga, banjarnegara, kebumen',
    'purworejo, wonosobo, boyolali, klaten, sukoharjo, wonogiri, karanganyar, sragen, grobogan, blora, rembang, pati, kudus, jepara',
    'demak, temanggung, kendal, batang, pemalang, brebes, yogyakarta, sleman, bantul, kulon progo, gunungkidul',
    // Jawa Timur
    'surabaya, malang, batu, kediri, blitar, madiun, mojokerto, pasuruan, probolinggo, sidoarjo, gresik, lamongan, tuban, bojonegoro',
    'ngawi, magetan, ponorogo, pacitan, trenggalek, tulungagung, nganjuk, jombang, lumajang, jember, bondowoso, situbondo, banyuwangi',
    'bangkalan, sampang, pamekasan, sumenep',
    // Bali, Nusa Tenggara
    'denpasar, badung, gianyar, tabanan, buleleng, klungkung, karangasem, bangli, jembrana, mataram, bima, kupang',
    // Sumatera
    'medan, binjai, padang, bukittinggi, pekanbaru, dumai, batam, tanjungpinang, jambi, palembang, lubuklinggau, bengkulu',
    'bandar lampung, metro, pangkalpinang, banda aceh, lhokseumawe',
    // Kalimantan, Sulawesi, Maluku, Papua
    'pontianak, singkawang, palangka raya, banjarmasin, banjarbaru, samarinda, balikpapan, bontang, tarakan',
    'makassar, parepare, palopo, manado, bitung, tomohon, gorontalo, palu, kendari, baubau, ambon, ternate, tidore',
    'jayapura, sorong, manokwari, merauke',
    // Neighbouring cities that appear in posts
    'kuala lumpur, singapore',
  ].flatMap((line) => line.split(', ')),
);

/** Other spellings and English forms, to the listed name. */
export const PLACE_NAME_ALIASES: Readonly<Record<string, string>> = {
  jogja: 'yogyakarta',
  jogjakarta: 'yogyakarta',
  yogya: 'yogyakarta',
  djogja: 'yogyakarta',
  solo: 'surakarta',
  'south jakarta': 'jakarta selatan',
  'north jakarta': 'jakarta utara',
  'central jakarta': 'jakarta pusat',
  'east jakarta': 'jakarta timur',
  'west jakarta': 'jakarta barat',
  'south tangerang': 'tangerang selatan',
  'west bandung': 'bandung barat',
  'gunung kidul': 'gunungkidul',
};

/** In posts "Jogja" means the whole special region, and the provider names a district as the city there. */
export const YOGYAKARTA_AREA_NAMES: ReadonlySet<string> = new Set(['yogyakarta', 'sleman', 'bantul', 'kulon progo', 'gunungkidul']);
