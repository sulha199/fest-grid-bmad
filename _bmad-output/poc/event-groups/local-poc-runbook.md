# Prompt: POC lokal Epic 13 (Event Groups), dijalankan berurutan

Ditulis 2026-12-27. Untuk sesi Claude Code di mesin pemilik. Isi file ini adalah instruksi untuk sesi itu.

## Peranmu

Kamu menjalankan semua pengukuran dan pengecekan lokal Epic 13 **satu per satu, sesuai urutan di bawah**. Jangan mulai langkah berikutnya sebelum hasil langkah sebelumnya ditunjukkan kepada pemilik dan dicatat. Bicara dengan pemilik dalam bahasa Indonesia.

Sesi ini bisa dijalankan ulang kapan saja: baca `_bmad-output/poc/event-groups/findings.md` (ada di branch `claude/e13-poc`), lewati langkah yang sudah selesai, lanjutkan dari langkah pertama yang belum. Kalau syarat sebuah langkah belum terpenuhi (tanggal atau dependensi), tulis "menunggu: <syarat>" di findings, laporkan, lalu berhenti. Jangan melompatinya tanpa izin pemilik.

## Baca dulu

1. `CLAUDE.md`, `_bmad-output/project-context.md`, `_bmad-output/project-rules/backend-database.md` dan `security.md`.
2. AD-63 di `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` (keputusan pemilik 2026-12-27 sudah tertulis di sana).
3. `_bmad-output/planning-artifacts/epic-readiness/epic-13-readiness.md`, termasuk "Owner answers".
4. `_bmad-output/planning-artifacts/epics.md`: Epic 13, Story 11.31 dan 11.37.
5. `_bmad-output/poc/registration-extraction/findings.md` bagian 12.16.
6. Contoh skrip baca-saja beserta tesnya: `apps/backend/scripts/measure-core-name-dedup.ts`.

## Aturan tetap (semua langkah)

- **Produksi hanya baca.** `DATABASE_URL=<URL role backup_ro>` hanya untuk satu perintah itu. Jangan baca `.env.local`, jangan cetak URL-nya. Pakai `runInReadOnlyTransaction` dan `assertRoleBypassesRls` (`apps/backend/src/lib/events/dedup-review-export.ts`).
- **Izin per langkah.** Sebelum menyentuh produksi, jelaskan apa yang dibaca dan apa yang dicetak, lalu tunggu "ya" dari pemilik.
- **Tidak ada tulisan ke produksi**, kecuali di langkah 11, 12 dan 13 yang punya dry run, `--apply` dan izin sendiri.
- **Tidak ada panggilan Gemini.** Tidak ada langkah di sini yang memerlukannya.
- **Repo ini publik.** Nama event, nama akun, caption dan URL post hanya boleh ada di chat dan folder `private/` (gitignored). File yang di-commit hanya berisi angka.
- **Pelabelan.** Saat meminta pemilik melabeli, selalu tampilkan **indeks dan URL post** (CLAUDE.md bagian 5). Label disimpan di `private/`, dan sha256-nya dicatat **sebelum** skor atau keputusan kode dibuka.
- **Skrip.** Taruh di `apps/backend/scripts/` (pola Story 11.32 dan 11.36), dengan tes data fiktif di Postgres lokal yang lulus sebelum dijalankan ke produksi.
- **Hasil.** Setelah tiap langkah, tambahkan ke `_bmad-output/poc/event-groups/findings.md`: nomor langkah, tanggal, angka, keputusan pemilik, sha256 label. Commit di branch `claude/e13-poc`. Jangan buat pull request tanpa diminta (kecuali alur story di langkah 11 dan 12, yang mengikuti CLAUDE.md bagian 6).

## Langkah 0: persiapan

- Kalau branch `claude/e13-poc` sudah ada (sesi ulang), pakai itu dan gabungkan `origin/master` (merge, bukan rebase). Kalau belum, buat dari `origin/master`; kalau keputusan 2026-12-27 belum ada di `master` (cek AD-63), buat dari `origin/claude/youthful-einstein-6y0hkt`.
- Pastikan file privat POC 12.16 ada di `_bmad-output/poc/registration-extraction/private/`: `core-name-group-set.jsonl`, `group-core-runs.jsonl`, `core-name-group-gold.mjs`, `core-name-group-pairs.json`.
- Pastikan pemilik punya URL `backup_ro` (`docs/infrastructure/3-database.md`) dan login AWS untuk langkah 9.

## Bagian A: bisa dijalankan sekarang (syarat sebelum story 13.1 dibuat)

### Langkah 1: fungsi penormal nama, diuji pada set 12.16 (offline, tanpa database)

- Tulis fungsi murni sesuai AD-63 Rule 3: huruf kecil, tanpa aksen dan tanda baca, tanpa tahun, tanpa nama venue event itu, tanpa nomor episode dan edisi, angka Romawi sama dengan digit. Tambah uji "containment" (satu nama memuat nama lain, minimal dua kata).
- Nilai terhadap gold 12.16. Laporkan: pasangan satu keluarga yang tertaut, pasangan program yang tertaut, pasangan tak terkait yang tertaut. Pembanding 12.16 (nama inti, uji containment): 42/50, 6/9, 0/35.
- Lulus: pasangan tak terkait tetap **0**. Gold ditulis asisten, bukan pemilik; tunjukkan setiap yang meleset agar pemilik bisa mengoreksi.
- Fungsi ini dipakai langkah 3 sampai 7, dan nanti dipindahkan ke `packages/domain` oleh Story 13.1.

### Langkah 2: cakupan negara event aktif (Q2)

- Hitung saja: event aktif (`selectActiveEventIds`), yang jadwal utamanya punya `location_details.countryCode`, dengan `location_resolution` bukan `online` atau `account_default`.
- Keluaran: persentase "negara pasti", dan sisanya per alasan.

### Langkah 3: jendela seri (awal: 120 hari satu akun, 30 hari lintas akun)

- Semua event yang tidak dihapus dan tidak di-merge, termasuk yang sudah lewat. Kelompokkan per akun dan kunci seri (langkah 1), hitung jarak antar tanggal mulai yang berurutan. Ulangi untuk lintas akun.
- Keluaran: sebaran jarak (0–7, 8–30, 31–60, 61–120, di atas 120 hari) dan rentang tanggal data. Jarak yang lebih panjang dari rentang data tidak bisa teramati: katakan itu, jangan simpulkan.
- Pemilik melabeli sampai 10 pasangan di sekitar batas (seri yang sama atau bukan). Usulkan angkanya, pemilik memutuskan.

### Langkah 4: jendela acara induk (kegiatan logistik)

- Event dengan `activity_type` `RACE_PACK_COLLECTION`, `TECHNICAL_MEETING`, `AWARDING`, `REGISTRATION` atau `ANNOUNCEMENT`, termasuk yang sudah lewat. Calon induk: akun sama, lolos containment, `activity_type` kosong atau `NONE`.
- Ukur jarak hari antara tanggal kegiatan dan tanggal induk. Pemilik melabeli tiap pasangan (benar kegiatan acara itu atau bukan).
- Data tipis (9 event aktif pada 24 Des). Kalau pasangan yang benar kurang dari 10, katakan datanya tidak cukup, usulkan angka, dan minta pemilik memutuskan. PRD tidak memberi angka awal.

### Langkah 5: ambang kemiripan lintas akun (awal: 0,85)

- Pasangan event dari akun berbeda, tempat berbeda, tanggal tumpang tindih atau berjarak paling banyak 30 hari. AD-63 menulis "weighted name similarity" tanpa menyebut fungsinya: ukur dengan `similarity()` pg_trgm yang dipakai dedup (`apps/backend/src/lib/events/match-event-to-existing.ts`) pada kunci seri dari langkah 1, dan catat fungsi itu di AD-63 (langkah 10).
- Sampel sampai 30 pasangan pada rentang skor 0,75–0,95 dengan seed tetap. Pemilik melabeli **sebelum** melihat skor.
- Keluaran: ambang terendah tanpa satu pun pasangan salah di sampel; kalau tidak ada, tetap 0,85.

### Langkah 6: detektor dan nama grup pada nama inti yang tersimpan

- Jalankan detektor (seri, program, kegiatan, pola judul "Payung - Kegiatan") pada event aktif, dengan angka dari langkah 3–5. Nama inti event lama dibuat aturan kode (sekitar 73% benar).
- Hitung: grup per jenis, anggota per grup, sebaran jumlah lokasi dan tanggal per seri (berguna untuk kartu C2), perkiraan grup baru per hari (untuk batas harian).
- Sampel sampai 30 grup. Pemilik melabeli: jenis benar atau salah, ada anggota salah atau tidak, dan apakah **nama grup dari nama inti** layak tampil (keputusan Q7).
- Keluaran: presisi per detektor, persentase nama yang layak, usulan batas harian.

### Langkah 7: event multi-tempat (Q9, untuk Story 13.3)

- Event aktif mendatang yang jadwalnya memuat beberapa tempat. "Beberapa" ditentukan `venueTextsSamePlace` dan negara hasil geocoding.
- Hitung jumlahnya. Sampel sampai 20, pemilik melabeli "memang tempat berbeda?".

### Langkah 8: pasangan duplikat terjangkau (angka awal, Q8)

- `git fetch origin claude/ecstatic-shannon-e8eh9h` (PR 87), ambil `recall-classes.sql` dari `_bmad-output/planning-artifacts/event-insight-poc/results/prod-findings-review-2026-10-19-queries/`, dan tulis ulang untuk skema sekarang. Definisi gerbangnya ada di laporan kesiapan, bagian "Duplicate sweep". Query lama membuang event yang sudah di-merge; pasangan yang sudah di-merge harus dihitung sebagai "tertangani" (lihat `event_merges`). Pasangkan hanya presisi tanggal yang sama (`day` dengan `day`, `month` dengan `month`).
- Keluaran: persentase pasangan kelas 4 yang sudah di-merge, ditolak, atau punya saran berumur paling lama 7 hari; jumlah kelas lama (legacy); jumlah dan umur saran `pending`.
- Ini hanya angka awal. Angka penentu untuk Story 13.3 diukur lagi di langkah 13.

### Langkah 9: push benar-benar sampai di perangkat (BUG-073, untuk Story 13.5)

- Perbaikan kode BUG-073 sudah merge (2026-10-22, PR 93); yang belum dibuktikan adalah notifikasinya benar-benar sampai. Pemilik menyalakan push di akunnya sendiri (tercatat mati untuk kedua akun pada 2026-10-21) dan mengikuti akun yang akan memposting. Buktinya adalah notifikasi di perangkat. Kamu hanya membaca log CloudWatch Lambda Ingestor; log hanya menunjukkan kegagalan (`[sendEventNotifications]`, `[notifyNewEvent]`). Jangan ubah konfigurasi AWS.
- Keluaran: sampai atau tidak, dan kalau tidak, di titik mana gagal. Kalau belum ada post baru, catat "menunggu" dan lanjutkan ke langkah 10.

### Langkah 10: tulis angka ke AD-63

- Perbarui konstanta AD-63 (jendela seri, jendela kegiatan, ambang 0,85, batas harian) dengan hasil langkah 1–8. Tunjukkan diff kepada pemilik sebelum commit.
- Setelah ini Story 13.1 boleh dibuat (`bmad-create-story 13.1`, bisa dari cloud).

## Bagian B: bergantung tanggal (syarat sebelum Story 13.3)

### Langkah 11: Story 11.31, saklar nama inti

- Syarat: log shadow Story 11.30 sudah berjalan 1–2 minggu sejak 2026-12-24. **Paling cepat 2026-12-31, lebih baik 2027-01-07.**
- Ikuti acceptance criteria di `epics.md` dan alur story biasa (CLAUDE.md bagian 6). Label sebelum skor; saklar dan scan pasangan lama, masing-masing dengan izin.
- Pelabelan Story 11.24 boleh digabung di sesi yang sama kalau pemilik mau (bukan bagian Epic 13).

### Langkah 12: Story 11.37, saklar aturan tanggal bulanan

- Syarat: langkah 11 selesai, dan log shadow dengan item bulanan sudah 2–4 minggu sejak rilis Story 11.34 (2026-12-26). **Paling cepat 2027-01-09, lebih baik 2027-01-23.**
- Ikuti acceptance criteria dan alur story seperti langkah 11.

### Langkah 13: bersihkan duplikat sampai sekitar 80%, lalu ukur ulang

- Alat yang sudah ada: `apps/backend/src/drain-event-match-backlog.ts` (mulai dengan `--evaluate-only` dan `--scan-stubs --evaluate-only`) dan skill `moderator-dedup-review`. Setiap apply dengan izin pemilik.
- Ukur ulang dengan skrip langkah 8. Catat hasilnya; Story 13.3 boleh jalan hanya kalau sudah sekitar 80% **dan** kelas lama sudah disapu.

## Bagian C: setelah story-nya dibangun (jangan dikerjakan sebelum itu)

### Langkah 14: uji buta penyembunyian logistik (setelah Story 13.2 merge dan deploy)

- Sebelum saklar dinyalakan: sampel event yang **akan** disembunyikan, pemilik menilai tanpa tahu keputusan kode. Syarat menyalakan: **nol** event yang salah disembunyikan.

### Langkah 15: dry run pemecahan dan backfill (setelah Story 13.3 dibangun)

- Bagian dari story itu: dry run, `--apply`, salinan rollback, izin pemilik, hanya event aktif.

## Laporan akhir tiap sesi

Tulis: langkah yang selesai, angka utamanya, keputusan yang diambil pemilik, langkah yang menunggu beserta tanggal atau syaratnya, dan satu kalimat tentang apa yang dikerjakan sesi berikutnya.
