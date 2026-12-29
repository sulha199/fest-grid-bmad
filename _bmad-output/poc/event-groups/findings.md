# Temuan POC lokal Epic 13 (Event Groups)

Urutan dan aturan: `local-poc-runbook.md`. File ini hanya berisi angka; nama, caption dan URL tetap di chat dan folder `private/`.

## Izin baca produksi

Pemilik, 2026-12-27: "tidak perlu minta ijin lagi untuk readonly data di produksi". Berlaku untuk baca saja; semua yang menulis tetap perlu izin sendiri.

## Status

| Langkah | Status |
|---|---|
| 0 Persiapan | selesai 2026-12-27 |
| 1 Penormal nama | selesai 2026-12-27, lulus syarat (45/50 dan 45/56, tak terkait 0); koreksi gold dari pemilik masih bisa masuk |
| 2 Cakupan negara | selesai 2026-12-27: 68,5% event aktif berstatus negara pasti |
| 3 Jendela seri | selesai 2026-12-27: 120 hari (satu akun), 30 hari (lintas akun) |
| 4 Jendela acara induk | selesai 2026-12-28: 28 hari sebelum acara sampai hari terakhir acara (data tipis) |
| 5 Ambang lintas akun | selesai 2026-12-28: skor ≥ 0,80, atau ≥ 0,75 dengan penyelenggara sama |
| 6 Detektor dan nama grup | selesai 2026-12-28: batas harian 20; nama grup pola judul = bagian sebelum tanda pisah |
| 7 Event multi-tempat | selesai 2026-12-28: 12 event; 10 layak dipecah, 2 tidak |
| 8 Pasangan duplikat terjangkau | selesai 2026-12-28: angka awal; gerbang 80% belum tercapai |
| 9 Push (BUG-073) | menunggu: push sudah diaktifkan pemilik, belum ada notifikasi yang diterima; dilewati dulu |
| 10 | selesai 2026-12-28: AD-63, PRD, dan epics diperbarui; disetujui pemilik |
| 11 | menunggu: paling cepat 2026-12-31 (lebih baik 2027-01-07) |
| 12 | menunggu: langkah 11, paling cepat 2027-01-09 (lebih baik 2027-01-23) |
| 13 | belum |
| 14, 15 | menunggu: Story 13.2 dan 13.3 dibangun |

## Langkah 0: persiapan (2026-12-27)

- Branch `claude/e13-poc` dibuat dari `origin/master` (`45ce8576`), yang sudah memuat keputusan 2026-12-27 di AD-63.
- Keempat file privat POC 12.16 ada.
- URL `backup_ro` ada di folder `private/` (gitignored). Belum dicek: login AWS (langkah 9).
- Postgres lokal tidak merespons; tes skrip memakai cluster sementara.

## Langkah 1: fungsi penormal nama pada set 12.16 (2026-12-27, offline)

Kode: `apps/backend/scripts/event-group-series-key.ts` (tes dengan nama fiktif, lulus) dan `eval-event-group-series-key.ts`. Aturan pertama ditulis dari AD-63 Rule 3 sebelum daftar pasangan yang meleset dibuka. Satu aturan ditambahkan sesudah melihat hasil (tanda hubung, di bawah).

sha256, dicatat sebelum skor dibuka:

| File | sha256 |
|---|---|
| gold sebelum triage | `a211d4d8b91e086db52e67c3ea0ad0ec9cfe0961ff9f533d4ded1ace64f6aeb2` |
| gold sesudah triage dan jawaban pemilik 2026-12-10 | `ba5eafc97559e73b8dd6a903615cecbff22fdc73b5c25a6cf0c3997740f408d7` |
| set (146 event) | `c371fe5ef48622ebb040ee09fdade19e74daaa7277c1f63030d585a878365501` |
| core name model | `eda3b08fe24d7538491e80789f7250e4c123f449de6590aca72481fe5c63f81e` |

Pasangan tertaut, "satu keluarga / program / tak terkait". Kolom pertama adalah gold pembanding runbook.

| Varian | Gold sebelum triage | Gold sesudah triage |
|---|---|---|
| Pembanding 12.16, core name | 42/50, 6/9, 0/35 | 42/56, 7/36, 0/37 |
| **Fungsi baru, core name** | **44/50, 6/9, 0/35** | **44/56, 7/36, 0/37** |
| Fungsi baru, tanpa penghapusan venue | 44/50, 6/9, 0/35 | 44/56, 7/36, 0/37 |
| Fungsi baru, kata harus berurutan | 39/50, 6/9, 0/35 | 39/56, 7/36, 0/37 |
| Fungsi baru, nama mentah event | 40/50, 0/9, 0/35 | 40/56, 0/36, 0/37 |

- **Lulus:** pasangan tak terkait tertaut 0.
- Yang meleset (gold sesudah triage): 12 pasangan satu keluarga tidak tertaut (6 di antaranya satu post promo dengan nama unit di depan nama promo, kelas yang sudah dicatat di 12.16) dan 7 pasangan program tertaut. Daftar lengkap: `private/series-key-misses.json` di folder POC registration-extraction.
- "Containment" dibaca sebagai himpunan kata (seperti 12.16), bukan kata berurutan: versi berurutan kehilangan 5 pasangan. Perlu ditulis di AD-63 (langkah 10).
- Penghapusan venue tidak mengubah hasil pada set ini.

### Perbaikan tanda hubung (2026-12-27, izin pemilik; diterapkan sesudah melihat hasil)

"x-99" sekarang sama dengan "x99" (contoh karangan) (juga angka lalu huruf); tahun sesudah tanda hubung dan aturan "ke-N" tetap berlaku. Tabel di atas adalah angka sebelum perbaikan.

| Varian sesudah perbaikan | Gold sebelum triage | Gold sesudah triage |
|---|---|---|
| **Fungsi, core name** | **45/50, 6/9, 0/35** | **45/56, 7/36, 0/37** |
| Fungsi, kata harus berurutan | 40/50, 6/9, 0/35 | 40/56, 7/36, 0/37 |
| Fungsi, nama mentah event | 41/50, 0/9, 0/35 | 41/56, 0/36, 0/37 |

Sisa yang meleset (gold sesudah triage): 11 pasangan satu keluarga dan 7 pasangan program. URL 18 post-nya dibaca dari produksi (baca saja, `posts.id` dan `post_url`) dan ditunjukkan kepada pemilik. Koreksi gold dari pemilik: belum ada.

## Langkah 2: cakupan negara event aktif, Q2 (2026-12-27T13:02Z, produksi, baca saja)

Kode: `apps/backend/scripts/measure-event-group-country.ts` (tes data fiktif lulus di Postgres sementara). Event aktif: `selectActiveEventIds`. Yang dinilai: jadwal utama.

| Alasan | Event | % |
|---|---|---|
| **Negara pasti** | **1010** | **68,5** |
| Jadwal utama tanpa teks lokasi | 394 | 26,7 |
| `location_resolution = online` | 28 | 1,9 |
| Geocoding tidak menemukan (`none`) | 23 | 1,6 |
| Belum pernah di-geocode | 10 | 0,7 |
| `location_resolution = account_default` | 9 | 0,6 |
| Ada detail, tanpa kode negara | 1 | 0,1 |
| Total | 1475 | 100 |

- Menurut AD-63 Rule 4, 465 event aktif (31,5%) tidak akan masuk grup mana pun dengan data sekarang.
- Stub (diukur 13:05Z, izin pemilik): 1001 dari 1475 event aktif adalah stub, dan 381 dari 394 yang tanpa teks lokasi adalah stub.
- Event aktif bukan stub (yang bisa ikut grup): 474, negara pasti 431 (90,9%). Sisanya 43: tanpa teks lokasi 13, `none` 12, account_default 9, online 4, belum di-geocode 4, tanpa kode negara 1.

## Langkah 3: jendela seri (2026-12-27T13:05Z, produksi, baca saja)

Kode: `apps/backend/scripts/measure-event-group-series-gaps.ts` (tes data fiktif lulus di Postgres sementara). Kunci: `seriesKey` atas core name (atau nama event), per akun dari post utama. Tanggal: tanggal pertama presisi `day` (baris stage `event` didahulukan). Jarak antar tanggal yang berurutan dalam satu kunci yang sama persis.

- 8193 event (tidak dihapus, tidak di-merge), 3365 stub; 111 tanpa tanggal presisi hari.
- Event dibuat 2026-08-30 sampai 2026-12-27. Tanggal mulai 2012-05-02 sampai 2029-11-25; 90% di tengah 2026-09-23 sampai 2027-01-22 (sekitar 4 bulan). **Jarak di atas sekitar 120 hari hampir tidak bisa teramati, jadi data ini tidak membuktikan atau membantah angka 120.**

| Kelompok (tanpa stub) | Pasangan | 0-7 | 8-30 | 31-60 | 61-120 | >120 | Hari sama (post sama) |
|---|---|---|---|---|---|---|---|
| Satu akun | 579 | 405 | 119 | 33 | 14 | 8 | 158 (40) |
| Lintas akun | 224 | 168 | 32 | 12 | 10 | 2 | 103 (0) |
| Lintas akun, kunci 2 kata atau lebih | 215 | 160 | 31 | 12 | 10 | 2 | 99 (0) |

| Kelompok (semua, termasuk stub) | Pasangan | 0-7 | 8-30 | 31-60 | 61-120 | >120 | Hari sama (post sama) |
|---|---|---|---|---|---|---|---|
| Satu akun | 1109 | 842 | 166 | 53 | 21 | 27 | 457 (120) |
| Lintas akun | 680 | 519 | 83 | 34 | 25 | 19 | 374 (0) |

- 10 pasangan di sekitar batas (5 satu akun, 5 lintas akun) di `private/series-gap-pairs.json`, sha256 `630639d862c3db1cf6ed952d0bc22189f07238a462998da3a8ddd3cc0e109721`, ditunjukkan kepada pemilik dengan URL.
- Terlihat pada pasangan itu (belum dihitung, belum dilabeli): kunci yang hanya berisi kata umum promo menaut penyelenggara yang berbeda, dan penghapusan nama venue ikut membentuk kunci umum itu ketika venue adalah nama toko. Di set 12.16 penghapusan venue tidak mengubah hasil.

### Label pemilik (2026-12-27)

Disimpan di `private/series-gap-labels.json`, sha256 `1cecac6df414f8a14d35d849acd42c1154673d2a080e2b0edaa6a19c00db73e5`.

- Satu akun (pasangan 1 sampai 5): 4 seri yang sama (jarak 106, 98, 91, 84 hari), 1 pisah (82 hari: venue dan judul sama, tenant berbeda).
- Lintas akun (6 sampai 10): 2 pisah (tenant atau tempat berbeda), 1 sebenarnya satu event (tanggal lebih awal adalah tanggal registrasi), 2 tidak bisa dinilai. **Tidak ada pasangan seri lintas akun yang terbukti di sekitar 30 hari.**
- Aturan pemilik: satu venue atau mall, judul sama, tenant berbeda berarti pisah.

### Kunci dengan nama venue dipertahankan (diukur sesudah label, baca saja, data yang sama)

Kode: skrip sekali pakai, dihapus sesudah keputusan pemilik (ada di commit `1247d7c42`).

| Pasangan berlabel | Venue dibuang | Venue dipertahankan |
|---|---|---|
| 4 seri yang sama, tertaut | 4 | 4 |
| 3 pisah, tertaut | 3 | **0** |

| Tanpa stub | Pasangan | 0-7 | 8-30 | 31-60 | 61-120 | >120 | Hari sama (post sama) |
|---|---|---|---|---|---|---|---|
| Satu akun | 506 | 345 | 110 | 32 | 12 | 7 | 111 (4) |
| Lintas akun | 199 | 162 | 21 | 8 | 6 | 2 | 100 (0) |

- Dengan venue dipertahankan hilang 73 pasangan satu akun dan 25 lintas akun (tanpa stub). Berapa di antaranya sebenarnya benar: **belum diukur**.
- Dari 2 pasangan yang tidak dinilai, keduanya tetap tertaut lewat containment.

### Di luar Epic 13 (mutu data, terlihat saat melabeli)

- Tanggal registrasi tersimpan sebagai tanggal event, sehingga satu kegiatan menjadi dua event.
- Post dokumentasi terekstrak sebagai event.
- Satu event bukan stub punya tanggal yang tidak terlihat di post-nya.

### Promo satu merek di banyak venue (permintaan pemilik, 2026-12-27, produksi, baca saja)

Kode: `apps/backend/scripts/search-event-group-promos.ts`. Baris berisi nama, akun dan URL ada di `private/promo-search.json`.

- Satu merek (istilah cari dari pemilik): 7 event, 4 akun, 6 tempat. Varian "buy 1 get 1": 91 event, 12 akun, 65 tempat, 4 stub.
- Kelompok tertaut (sama persis atau containment, himpunan kata):

| Kunci | Kelompok terbesar | Catatan |
|---|---|---|
| Venue dibuang | **59 event, 11 akun, puluhan merek** | kunci berisi kata penawaran saja, lalu termuat di hampir semua nama |
| Venue dipertahankan | 5 event, 5 akun, satu merek | 17 kelompok; 16 satu merek, 1 salah (nama tanpa merek termuat di nama bermerek) |

- Angka ditulis dengan kata ("one") dan dengan digit ("1") belum dianggap sama, sehingga satu merek terpecah menjadi dua kelompok.
- Satu event tahun mulainya salah baca (tiga tahun ke depan).

### Keputusan pemilik (2026-12-27), menutup langkah 3

1. Promo satu merek di venue berbeda digabung jadi satu seri.
2. Nama venue dipertahankan di kunci (mengubah AD-63 Rule 3; ditulis di langkah 10).
3. "one" sama dengan "1". Diterapkan sebagai kamus 1 sampai 10, Inggris (one..ten) dan Indonesia (satu..sepuluh). pgvector tidak dipakai: AD-63 menetapkan deteksi tanpa panggilan model.
4. Jendela 120 hari (satu akun) dan 30 hari (lintas akun). Batas atas 120 tidak bisa dibuktikan dengan data sekarang.

Sesudah perubahan 2 dan 3 (diukur offline):

| Set 12.16 (gold sebelum / sesudah triage, satu keluarga) | Venue dibuang | Venue dipertahankan |
|---|---|---|
| Core name | 45/50, 45/56 | 45/50, 45/56 |
| Nama mentah event | 41/50, 41/56 | **26/50, 26/56** |

- Pasangan tak terkait tetap 0.
- **Harga keputusan 2:** pada nama mentah, pembuangan venue dulu menambah 15 pasangan benar. Core name event lama dibuat aturan kode dan bisa masih memuat venue, jadi tautan yang terlewat di event lama mungkin lebih banyak. Diukur di langkah 6.
- Promo (data tersimpan): 16 kelompok; dua ejaan angka sekarang menyatu; 1 salah taut (nama tanpa merek) masih ada.
- Tidak ditangani kamus: singkatan ("B1G1") dan sinonim ("Get 1" dengan "Free 1", bahasa Inggris dengan Indonesia).
- Hitungan jarak langkah 3 tidak diulang sesudah kamus angka.

## Langkah 4: jendela acara induk (2026-12-27T16:25Z, produksi, baca saja)

Kode: `apps/backend/scripts/measure-event-group-activity-window.ts` (tes data fiktif lulus). Calon induk: akun sama, containment, tanpa tipe kegiatan, bukan stub. Jarak dihitung ke rentang tanggal induk.

**Menurut definisi runbook (`activity_type`):** hanya 9 event (REGISTRATION 7, 4 stub; ANNOUNCEMENT 2, 1 stub; race pack, technical meeting, awarding 0). **Tidak ada satu pun pasangan. Datanya tidak cukup.**

Tipe kegiatan terisi pada 1665 dari 8193 event (129 selain `NONE`).

**Tambahan di luar definisi runbook: logistik dicari lewat nama** (race pack, RPC, technical meeting, awarding, pengumuman, announcement, pendaftaran, registrasi, registration):

- 34 event (8 stub, 1 bertipe); 14 pasangan dengan calon induk terdekat; 11 punya lebih dari satu calon (sampai 15).
- Ke-14 kegiatan itu tidak bertipe dan dibuat sebelum 2026-12-16.

| Jarak ke acara induk | 31-60 hari sebelum | 1-7 sebelum | di dalam rentang | 1-7 sesudah | lainnya |
|---|---|---|---|---|---|
| Pasangan | 1 | 7 | 4 | 2 | 0 |

- Pasangan di `private/activity-pairs-by-name.json`, sha256 `679146290133addf450c796e4c1d1a93c01aa3d79d1f3c3d88404b3d13958cd4`, ditunjukkan kepada pemilik dengan URL sebelum dilabeli.

### Label dan keputusan pemilik (2026-12-28), menutup langkah 4

Label di `private/activity-labels.json`, sha256 `c88a9d1e8c14dfc28c957dc2809895ee62dbe0738728937c3aae2ebef972c841`. Pemilik sudah melihat jarak hari ketika memutuskan.

- 11 pasangan benar (boleh disembunyikan), dari 6 acara. 2 pasangan jangan disembunyikan (satu pertunjukan untuk umum yang digabung dengan malam penghargaan, satu lomba konten yang memakai kata "race pack"). 1 belum dinilai.
- Dari 11 itu: 6 dilabeli atau dikoreksi pemilik, 5 tidak diragukan dan tidak dibantah.
- **Tanggal induk di tabel atas banyak yang salah.** Untuk dua acara, tanggal induk dikoreksi dari post lain tentang acara yang sama. Banyak event acara itu bertanggal sama dengan tanggal posting, sebagian sesudah acaranya lewat. Skrip memilih calon induk yang tanggalnya terdekat, jadi jarak di tabel atas lebih kecil dari sebenarnya.

| Hari sebelum hari pertama acara (11 pasangan benar) | 0 | 1 | 3 | 5 | 13 | 20 |
|---|---|---|---|---|---|---|
| Pasangan | 3 | 4 | 1 | 1 | 1 | 1 |

- **Keputusan: jendela ACTIVITY = 28 hari sebelum hari pertama acara induk sampai hari terakhirnya** (ditulis di AD-63 pada langkah 10). Jarak terjauh yang teramati 20 hari; 28 adalah kelonggaran pilihan pemilik. Sesudah hari terakhir: 0 hari, karena tidak ada pasangan benar yang jatuh sesudah acara.
- 9 event bertipe logistik (definisi runbook) tidak memberi pasangan, jadi angka ini hanya bersandar pada pencarian lewat nama.

### Di luar Epic 13 (mutu data, terlihat di langkah 4)

- Event yang post-nya tidak menunjukkan tanggal mendapat tanggal posting.
- Satu post kolaborasi (shortcode sama) tersimpan sebagai dua post dan dua event dengan tanggal berbeda.

## Langkah 5: ambang kemiripan lintas akun (2026-12-28, produksi baca saja, skor di Postgres lokal)

Kode: `apps/backend/scripts/measure-event-group-cross-similarity.ts` (tes data fiktif lulus). Fungsi: `similarity()` pg_trgm atas kunci seri. Calon: dua akun, dua nama tempat yang tidak cocok (`venueTextsSamePlace`), tanggal tumpang tindih atau berjarak paling banyak 30 hari, tanpa stub.

- 4828 event bukan stub; 3285 punya nama tempat. 23 pasangan calon pada skor 0,75-0,95, 19 pasangan kunci berbeda. Semua 19 masuk sampel (seed tetap, urutan diacak, skor tidak ditampilkan).
- Sampel: sha256 `dd9818995a66ebaebf5f511f8aee46311e04e6a9b2b7be26696858793289c469`. Label (`private/cross-labels.json`), sha256 `b76b98c93146b9b0d7c7d8422de6d72d8731230fb993b2d514977220650e85b4`, disimpan sebelum skor per pasangan dibuka.
- Label pemilik: 12 seri, 3 sebenarnya satu event, 3 salah, 1 tidak bisa dinilai.

| Ambang | Seri | Satu event | Salah | Tak dinilai |
|---|---|---|---|---|
| 0,75 | 12 | 3 | 3 | 1 |
| 0,80 | 8 | 1 | 0 | 1 |
| 0,85 (awal) | 3 | 1 | 0 | 1 |
| 0,90 | 2 | 0 | 0 | 0 |

- Skor tertinggi pasangan salah: 0,7826. Skor pasangan benar tepat di atasnya: 0,7857. Ambang antara 0,79 dan 0,82 memberi hasil yang sama pada sampel ini.
- **Ketiga pasangan salah tertaut lewat containment** (nama umum). Dari 14 pasangan sampel yang containment: 9 seri, 2 satu event, 3 salah.
- Di luar rentang sampel: 82 pasangan event lintas akun berkunci sama persis (43 kunci). Belum dilabeli; masuk sampel langkah 6.

### Penyelenggara (`events.organizer_name`) dan keputusan pemilik (2026-12-28), menutup langkah 5

- `organizer_name` terisi pada 3982 dari 4828 event bukan stub (82%) dan 2233 dari 3365 stub (66%). Tidak ada field brand.
- "Penyelenggara sama": semua kata salah satu nama ada di nama lain, tanpa tanda baca (atau sama setelah spasi dibuang). Berbagi satu kata saja tidak dihitung.

| Aturan pada 19 pasangan sampel | Seri tertaut (dari 12) | Salah tertaut (dari 3) |
|---|---|---|
| skor ≥ 0,85 | 3 | 0 |
| skor ≥ 0,80 | 8 | 0 |
| skor ≥ 0,80, atau ≥ 0,75 dengan penyelenggara sama | 11 | 0 |

- Aturan ketiga disusun sesudah melihat label pada sampel yang sama, jadi 11 itu optimistis.
- Menolak tautan karena penyelenggara berbeda: tidak dipakai. Dari 82 pasangan bernama sama persis, penyelenggaranya sama 24, salah satu kosong 28, berbeda 30 (20 nama). Menurut bacaan nama dan tempat (belum dilabeli pemilik), ke-20 nama itu tetap berkaitan.
- **Keputusan lintas akun:** (1) skor ≥ 0,80 ditautkan; (2) skor 0,75-0,80 ditautkan hanya kalau penyelenggaranya sama; (3) selain itu tidak, walaupun satu nama termuat di nama lain. Ditulis di AD-63 pada langkah 10.
- Untuk langkah 10: `venueTextsSamePlace` menganggap nama tempat yang sama dengan dan tanpa nama kota sebagai dua tempat.

## Langkah 6: detektor dan nama grup (2026-12-28, produksi baca saja, skor di Postgres lokal)

Kode: `apps/backend/scripts/measure-event-group-detectors.ts` (tes data fiktif lulus). Penulis grup disimulasikan: event datang menurut waktu dibuat, satu grup per event, grup tidak pernah digabung, acara induk bukan anggota. Syarat ikut: bukan stub, negara pasti, punya tanggal presisi hari.

Pilihan skrip yang tidak ditulis di AD-63 (perlu dibaca bersama angkanya): pola "Payung - Kegiatan" hanya tanda pisah, payung 2 kata atau lebih, tanggal tumpang tindih; duplikat (judul sama, tanggal dan tempat sama) tidak dikelompokkan; acara induk dipilih yang tanggalnya terdekat.

| Detektor | Grup (event aktif) | Anggota | Terbesar | Grup (semua event) | Anggota | Terbesar |
|---|---|---|---|---|---|---|
| Kegiatan (tipe kegiatan) | 3 | 3 | 1 | 7 | 8 | 2 |
| Program, pola judul | 2 | 8 | 6 | 22 | 90 | 19 |
| Program, tanggal dan tempat sama | 8 | 20 | 5 | 86 | 222 | 10 |
| Seri, satu akun | 7 | 17 | 4 | 238 | 784 | 45 |
| Seri, lintas akun | 4 | 9 | 3 | 26 | 66 | 7 |
| Total | 24 | 57 | | 379 | 1170 | |

- Event yang memenuhi syarat: 365 aktif, 4083 semua. Tautan duplikat yang dibuang: 3 aktif, 78 semua.
- Seri pada event aktif (11 grup): tempat berbeda per grup 1: 1, 2: 9, 3-5: 1; tanggal berbeda per grup 1: 3, 2: 7, 3-5: 1.
- Grup baru per hari, 30 hari penuh terakhir (semua event): rata-rata 5,1, median 5, p95 9, maksimum 13.
- Sampel 30: 24 grup event aktif, 3 grup terbesar, 3 grup lintas akun berkunci sama; paling banyak 5 anggota ditunjukkan per grup. `private/detector-groups.json`, sha256 `d9859b94714608755527a7d0b6edf1fdb4905ad04825fe8b1cdaee192102fb69`.

### Label pemilik (2026-12-28)

`private/detector-labels.json`, sha256 `7f68f60520b5805cd9610e4406cfb0acdeea113f4063cc8afdba35ed659ea544`. Grup yang tidak disebut pemilik dicatat benar dan namanya layak (pilihan bawaan yang ditawarkan).

| Detektor | Benar | Satu event | Jenis salah | Ada anggota tak berkaitan | Tak dinilai |
|---|---|---|---|---|---|
| Kegiatan | 1 | 0 | 2 | 0 | 0 |
| Program, pola judul | 3 | 0 | 0 | 0 | 0 |
| Program, tanggal dan tempat sama | 5 | 3 | 0 | 0 | 0 |
| Seri, satu akun | 4 | 3 | 0 | 1 | 1 |
| Seri, lintas akun | 7 | 0 | 0 | 0 | 0 |
| Total | 20 | 6 | 2 | 1 | 1 |

### Keputusan lanjutan (2026-12-28)

- Batas grup baru per hari: **20** (disetujui).
- Tiga grup "program, tanggal dan tempat sama" yang dicatat benar secara bawaan dikonfirmasi pemilik sebagai program. Satu grup bawaan lain belum dikonfirmasi.
- **Program bertingkat (contoh dari pemilik):** payung, di dalamnya satu acara, yang punya acara anak sendiri. AD-63 Rule 2 menampung dua tingkat (acara utama boleh menjadi anggota program, sekaligus acuan grup kegiatan), tidak tiga. Pada contoh itu, post payung hanya terekstrak sebagai butir-butirnya (tidak ada event payung maupun nama payung), dan sebagian besar acara anak berupa baris jadwal atau event tanpa tipe kegiatan, jadi detektor tidak menemukannya.

### Koreksi label (2026-12-28)

Satu grup "program, tanggal dan tempat sama" menjadi tak dinilai (post tidak bisa dibuka); satu grup kegiatan yang tadinya "jenis salah" menjadi benar. `private/detector-labels.json`, sha256 baru `e6ad85fb5b81b074e22fc8dbfe5d42fda3d63275fb9a17d17ecb5410a4da6feb`. Total: 20 benar, 6 satu event, 1 jenis salah, 1 ada anggota tak berkaitan, 2 tak dinilai.

| Detektor | Benar dari yang dinilai |
|---|---|
| Seri, lintas akun | 7 dari 7 |
| Program, pola judul | 3 dari 3 |
| Program, tanggal dan tempat sama | 4 dari 7 |
| Seri, satu akun | 4 dari 8 |
| Kegiatan | 2 dari 3 |

### Keputusan nama grup (2026-12-28), menutup langkah 6

- Grup dari pola judul "Payung - Kegiatan": nama grup = bagian sebelum tanda pisah (mengubah Q7 untuk kasus ini; ditulis di AD-63 pada langkah 10).
- Grup lain: nama dari nama inti seperti Q7; yang kurang layak diganti moderator lewat "rename".
- Desain kartu seri, kotak grup di detail dan halaman grup sudah ada (`design-artifacts/UX-festgrid-run-1/`, "Planned: Epic 13"); catatan "belum ada UX" di dokumen perencanaan lama sudah tidak berlaku.


### Keputusan tampilan program dan koreksi langkah 6 (2026-12-28, sesudah ilustrasi B dan C)

- **Pemilik memilih B:** semua grup program digabung jadi satu kartu di daftar Discovery. Ini mengubah AD-63 Rule 7, PRD FR144 dan AC Story 13.4 (semuanya sekarang: program tidak pernah digabung). Kartu program belum didesain. Grup kegiatan tetap tidak digabung.
- **Koreksi label:** satu grup "program, tanggal dan tempat sama" yang berisi 5 anggota adalah satu acara yang diposting berulang, bukan program. Label "program" sebelumnya diberikan atas penyajian yang keliru: detektor hanya menganggap duplikat bila judulnya sama persis, sehingga variasi judul dari satu acara menjadi "program". Koreksi ini dibuat sesudah skor dibuka. `private/detector-labels.json`, sha256 baru `a7159db10a91fe059f6a3206b60baa5aa85dc5919df3829383e2fbfbd7daaa0c`. Total: 19 benar, 7 satu event, 1 jenis salah, 1 ada anggota tak berkaitan, 2 tak dinilai. Program tanggal dan tempat sama: 3 dari 7.
- Saran dedup untuk pasangan-pasangan acara itu sudah ada dan masih menunggu tinjauan (skor 0,61 sampai 0,75).

### Koreksi kedua langkah 6 (2026-12-28)

- Dari dua grup "program" bawaan lainnya: satu menjadi tak dinilai (post pertama tidak bisa dibuka), satu menjadi satu acara (butir di post jadwal mall dan reel tentang butir itu). `private/detector-labels.json`, sha256 baru `cffb006e37ccb4fe9b722fe1fe51138fe6d9204a967cc8b67861fc3943ad6f1e`. Total: 17 benar, 8 satu event, 1 jenis salah, 1 ada anggota tak berkaitan, 3 tak dinilai. Program tanggal dan tempat sama: **1 dari 6** yang dinilai.
- **Pemilik:** acara di dalam post jadwal yang memuat beberapa acara berbeda tetap punya kartu sendiri. Jadi "berasal dari satu post" tidak boleh menjadi aturan program.
- **Usul untuk langkah 10 (menunggu persetujuan):** hapus detektor "program karena tanggal dan tempat sama"; program hanya dari pola judul "Payung - Kegiatan"; sisanya urusan dedup.
- Catatan untuk langkah 10: dari 22 grup pola judul (semua event), 18 berasal dari satu post. Sebagian bagian sesudah tanda pisah adalah nama cabang atau hari, sehingga jenisnya lebih tepat seri daripada program.

## Langkah 7: event multi-tempat (2026-12-28, produksi baca saja)

Kode: `apps/backend/scripts/measure-event-group-multi-place.ts` (tes data fiktif lulus). Yang dihitung: baris jadwal yang masih aktif dan punya teks tempat; baris `online` bukan tempat; dua teks satu tempat bila `venueTextsSamePlace` dan negaranya tidak berbeda.

- Event aktif: 1344.
- Beberapa tempat, semua tahap jadwal: 13.
- Beberapa tempat, jadwal tahap `event` saja (yang akan dipecah Story 13.3): **12**, di antaranya 8 stub. Tempat per event: 2: 6, 3 sampai 5: 2, 6 atau lebih: 4.
- Sampel = seluruh 12, `private/multi-place-sample.json`, sha256 `45ce34c87cdecb6a11fb9bd27bc1ce0abf37f86beb06046ef46fa0b52113b7bc`.
- Menunggu: label pemilik "memang tempat berbeda?".

### Keputusan pemilik (2026-12-28, sebagian)

- Dua event yang berupa kalender pentas (tiap tanggal penampil lain, tempat bergantian) **tidak dipecah** per tempat. Untuk Story 13.3: "beberapa tempat" saja tidak cukup untuk memecah.
- Label 10 event lainnya belum dikonfirmasi.

- **Keputusan terbaru (2026-12-28, menggantikan "tidak dipecah" di atas):** dua kalender pentas itu **dipecah per tempat dan tampil sebagai kartu seri** (tanggal dan tempat tiap pentas di kartu). Syarat urutan untuk Story 13.3: dedup lebih dulu, dan penggabungan kartu seri sudah menyala sebelum pemecahan. Sesuai AD-63 Rule 7 dan 13 yang sudah ada.

### Temuan samping langkah 7 (2026-12-28)

- Lima event stub dari satu post memakai lokasi di negara lain (hasil geocoding keliru), sementara lima kembarannya dari post lain bernegara benar. Akibatnya untuk AD-63 Rule 4: negara "pasti" bisa pasti tetapi salah, sehingga kembarannya tidak pernah satu grup. Dicatat untuk langkah 10.

### Hasil akhir langkah 7 (2026-12-28)

- `private/multi-place-labels.json`, sha256 `2f5366eb9e1ab32812570d5cc624624418afe9f703244ef3aeb4629c7fec289f`. Dari 12: **10 layak dipecah** (3 penuh, 7 stub), **2 tidak** (satu venue ditulis dua cara; satu lomba dengan babak di tempat berbeda, bukan pilihan tempat). Lima label diputuskan pemilik; tujuh lainnya bacaan yang diusulkan dan tidak dibantah.
- **Keputusan pemilik:** event hasil pecahan tampil sebagai **kartu seri**, termasuk stub. Ini pengecualian baru untuk AD-63 Rule 4 (stub tidak membentuk atau masuk grup): pecahan dari satu event langsung satu seri, tautannya pasti dan tidak dideteksi.
- Terbuka untuk langkah 10: tiga tur lintas negara bertentangan dengan "satu grup satu negara" (Rule 4); "tempat berbeda" saja tidak cukup untuk memecah (babak satu lomba); persetujuan usul "program hanya dari pola judul".

## Langkah 8: pasangan duplikat terjangkau, angka awal (2026-12-28, produksi baca saja)

Kode: `apps/backend/scripts/measure-event-group-duplicate-pairs.ts` (tes data fiktif lulus). Pengganti `recall-classes.sql` PR 87: pasangan = akun sumber sama dan nama ternormalisasi sama; event yang sudah di-merge dihitung; hanya presisi tanggal yang sama; pasangan bertempat berbeda dikeluarkan (AD-38 Rule 6). "Tertangani" = di-merge, ditolak, atau punya saran berumur paling lama 7 hari.

| Kelas | Pasangan | Tertangani |
|---|---|---|
| 1 post sama | 14 | 0 |
| 2 legacy (dibuat sebelum saran pertama) | 160 | 0 |
| 3 tanggal berjarak lebih dari 2 hari | 1013 | 1 |
| 3b tempat berbeda | 107 | 5 |
| 4 terjangkau | 1018 | 548 (**53,8%**): merge 544, saran baru 4, ditolak 0 |

- Kelompok merge besar (20, 16, 12 dan 9 event) menggelembungkan hitungan per pasangan. Kalau satu kelompok dihitung sekali per event yang di-merge: **117 dari 587 (19,9%)**. Total event yang di-merge: 170, ke dalam 99 pemenang.
- Terjangkau belum tertangani: 470 pasangan, hanya **20** yang kedua eventnya aktif (400 tanpa saran sama sekali, 50 saran lama, 20 saran kedaluwarsa, dari semua 470).
- Saran `pending`: **998** (68 antara dua event aktif). Umur: 0 sampai 7 hari 116, 8 sampai 30 hari 347, lebih dari 30 hari 535, tertua 73 hari. Pernah diputuskan: diterima 72, ditolak 18; kedaluwarsa 200.
- Usul untuk langkah 10: gerbang Story 13.3 dihitung pada event aktif saja, karena 13.3 hanya mengolah event aktif.

## Langkah 9: cek push (2026-12-28): menunggu

- Pemilik sudah mengaktifkan push. Keterangan pemilik: sebelumnya notifikasi push tidak pernah terkirim.
- Dilewati atas permintaan pemilik; log Ingestor belum diperiksa. Story 13.5 tetap bergantung pada bukti ini (BUG-073).

## Langkah 10: perbarui AD-63 (2026-12-28)

- Konstanta dan aturan AD-63 diperbarui dengan hasil langkah 1 sampai 8, di spine, PRD, dan epics (3 file, 30 baris masuk, 29 baris keluar). Diff disetujui pemilik, commit `425d9a48e`.
- Belum dirancang: kartu program di daftar Discovery.
- Belum diputuskan: apakah penulis grup Story 13.1 boleh menarik event yang lebih lama ke dalam grup.
- Story 13.1 boleh dibuat.

## Keputusan tambahan pemilik (2026-12-28)

- Kartu daftar untuk satu event menampilkan baris jadwalnya bila ada 2 tanggal berbeda atau lebih yang belum lewat (pilihan B; bentuk seperti layout C, ilustrasi 3 baris paling banyak). Ini bukan grup: AD-63 tidak berubah.
- Terkena sekarang: 255 dari 1.337 event aktif (150 punya 3 tanggal atau lebih). Perlu desain dan story sendiri; belum dibuat. Saran: dipisah dari Epic 13.
- Satu kelompok duplikat digabung manual di produksi dengan izin pemilik: 10 event menjadi 1 (dry run, lalu apply; tercatat di `event_merges`; salinan sebelum digabung di `private/`). Hasil: 9 baris jadwal, 2 belum lewat; sesi kedua pada tanggal yang sama tidak ikut tersalin.

## Masuk master (2026-12-28, atas permintaan pemilik)

- Kartu banyak jadwal dicatat di backlog: `IDEA-261228-fnh` (PR #544).
- Perubahan langkah 10 (spine, PRD, epics) digabung ke master (PR #545). Story 13.1 dibuat dari master.
- Skrip pengukuran di `apps/backend/scripts/` dan commit yang disebut di atas masih ada di branch lokal `claude/e13-poc`, belum di master.
