# Temuan POC lokal Epic 13 (Event Groups)

Shortened.

## Izin baca produksi

Pemilik, 2026-12-27: "tidak perlu minta ijin lagi untuk readonly data di produksi". Berlaku untuk baca saja; semua yang menulis tetap perlu izin sendiri.

## Status

| Langkah | Status |
|---|---|
| 0 Persiapan | selesai 2026-12-27 |
| 1 Penormal nama | selesai 2026-12-27 |
| 2 Cakupan negara | selesai 2026-12-27 |
| 3 Jendela seri | selesai 2026-12-27 |
| 4 Jendela acara induk | selesai 2026-12-28 |
| 5 Ambang lintas akun | selesai 2026-12-28 |
| 6 Detektor dan nama grup | selesai 2026-12-28: batas harian 20 |
| 7 Event multi-tempat | selesai 2026-12-28 |
| 8 Pasangan duplikat terjangkau | selesai 2026-12-28 |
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

### Perbaikan tanda hubung (2026-12-27, izin pemilik; diterapkan sesudah melihat hasil)

## Langkah 2: cakupan negara event aktif, Q2 (2026-12-27T13:02Z, produksi, baca saja)

## Langkah 3: jendela seri (2026-12-27T13:05Z, produksi, baca saja)

### Label pemilik (2026-12-27)

### Kunci dengan nama venue dipertahankan (diukur sesudah label, baca saja, data yang sama)

### Di luar Epic 13 (mutu data, terlihat saat melabeli)

### Promo satu merek di banyak venue (permintaan pemilik, 2026-12-27, produksi, baca saja)

### Keputusan pemilik (2026-12-27), menutup langkah 3

## Langkah 4: jendela acara induk (2026-12-27T16:25Z, produksi, baca saja)

### Label dan keputusan pemilik (2026-12-28), menutup langkah 4

### Di luar Epic 13 (mutu data, terlihat di langkah 4)

## Langkah 5: ambang kemiripan lintas akun (2026-12-28, produksi baca saja, skor di Postgres lokal)

### Penyelenggara (`events.organizer_name`) dan keputusan pemilik (2026-12-28), menutup langkah 5

## Langkah 6: detektor dan nama grup (2026-12-28, produksi baca saja, skor di Postgres lokal)

### Label pemilik (2026-12-28)

### Keputusan lanjutan (2026-12-28)

- Batas grup baru per hari: **20** (disetujui).

### Koreksi label (2026-12-28)

### Keputusan nama grup (2026-12-28), menutup langkah 6

- Nama grup yang kurang layak diganti moderator lewat "rename".

### Keputusan tampilan program dan koreksi langkah 6 (2026-12-28, sesudah ilustrasi B dan C)

### Koreksi kedua langkah 6 (2026-12-28)

## Langkah 7: event multi-tempat (2026-12-28, produksi baca saja)

### Keputusan pemilik (2026-12-28, sebagian)

### Temuan samping langkah 7 (2026-12-28)

### Hasil akhir langkah 7 (2026-12-28)

## Langkah 8: pasangan duplikat terjangkau, angka awal (2026-12-28, produksi baca saja)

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
