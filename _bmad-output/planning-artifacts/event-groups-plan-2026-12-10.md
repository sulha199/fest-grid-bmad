# Event Groups: rencana kerja dari sesi ini (draf, belum disetujui sebagai epic)

Tanggal: 2026-12-10. Ditulis untuk: agen perencanaan yang menjalankan `bmad-correct-course` dan `bmad-architecture` berikutnya, dan pemilik.

## 1. Keputusan pemilik (2026-12-10)

- Event Groups (seri dan program) dikerjakan **lewat rencana ini**, bukan lewat PR 87. Bagian PR 87 yang sama (PRD 3.20, AD-36, AD-38, baris backlog IDEA-261019-hnl, -1pm, -wc7, -owq) ditandai selesai atau dihapus dari PR 87 setelah rencana ini dikirim. Cabang PR 87 tidak disentuh sekarang.
- Program lineup: satu acara plus daftar sorotan (IDEA-261209-pgh). Item lineup **tidak** menjadi acara terpisah dalam program. Butir "program-lineup menjadi acara terpisah" di PR 87 (AD-36 aturan 6, IDEA-261019-owq Activity split) dibatalkan.
- Cabang paralel (satu kegiatan di beberapa tempat): satu acara per tempat, dikelompokkan sebagai seri; kartu menampilkan jumlah dan nama lokasi. Prompt utama (RC) sudah menghasilkan ini (post #3: 8 dari 8 persis).
- Deteksi seri dan program memakai `coreEventName` dan `activityType` dari panggilan kedua (AD-60), dihitung di kode, tanpa field baru di panggilan utama (`findings.md` 12.16).
- Nomor epic dan potongan story diputuskan setelah reslicing (langkah 2 rencana pemotongan ulang) dan penomoran ulang PR 87 dan PR 315.

## 2. Sumber bahan (PR 87, cabang `claude/ecstatic-shannon-e8eh9h`, belum digabung)

PRD 3.20 (FR132 sampai FR135), AD-36 (Event Groups) dan AD-38 (Event Identity). Penomoran di cabang itu bentrok dengan master (lihat `epic-11-12-pr-alignment-2026-12-10.md` bagian 2); di master AD-36, AD-38, AD-39, AD-42 dan AD-43 masih bebas. Ringkasan isi ada di dokumen penyelarasan bagian 3 dan 3a. Rencana ini membawa aturan yang dipakai; teks arsitektur lengkap dipindahkan ke master lewat `bmad-architecture` dengan nomor baru, bukan disalin di sini.

## 3. Disposisi aturan PR 87 (bawa, ubah, buang)

| Aturan PR 87 | Isi singkat | Disposisi |
|---|---|---|
| AD-36 aturan 1, 2 | Skema `event_groups` dan `events.group_id`; keanggotaan lintas akun | Bawa |
| AD-36 aturan 3 | Deteksi jangkar tiga tingkat (judul berpola, kata kunci dan penyelenggara, kolom ekstraksi) | **Ubah:** tambah jangkar core name (12.16). Tingkat 3 "kolom ekstraksi" diganti `coreEventName` dan `activityType` yang sudah direncanakan di Epic 11. Tingkat 2 presisinya belum terukur. |
| AD-36 aturan 4, 5 | Terapkan langsung tanpa gerbang moderator; suntingan dapat dibalik | Bawa |
| AD-36 aturan 6 | Reshape `program-lineup` menjadi acara dalam program | **Buang** (keputusan A) |
| AD-36 aturan 7, 8 | Interaksi dengan merge; berbeda dari Related Events | Bawa |
| AD-36 aturan 9 | Pewarisan lokasi dari grup, dikunci di belakang BUG-261019-ud2 | Tinjau: master sudah punya FR139 (pewarisan hanya dari akun terkonfirmasi); jangan bawa pewarisan dari grup sampai diputuskan |
| AD-36 aturan 10 | Deduplikasi dulu (sapuan 80 persen pasangan terjangkau) | Bawa (prasyarat keras) |
| AD-36 aturan 11 | Apa yang terukur | Digantikan `findings.md` 12.16 |
| AD-36 aturan 12, 13 | Jenis grup dan identitas; Discovery (sampul dihitung, tidak disimpan) | Bawa; ciutkan hanya pada core name yang sama persis (12.16) |
| AD-36 aturan 14 | Notifikasi per (grup, post sumber) | Bawa; bergantung BUG-073 |
| AD-36 aturan 15, 16 | Favorit dan permukaan grup; integritas (satu penulis, penguncian, saklar) | Bawa |
| AD-36 aturan 17 | Koreksi review R4 (kunci ciut di anggota, kunci negara, serialisasi, urutan detektor, notifikasi lintas akun) | Bawa; periksa ulang kunci ciut terhadap core name ternormalisasi |
| AD-38 aturan 1 | Acara = satu kegiatan di satu set tempat | Bawa (sudah dihasilkan RC) |
| AD-38 aturan 2, 3 | Normalizer tempat deterministik setelah ekstraksi; urutan jalur tulis | Bawa sebagai jaminan di kode; perlu diukur terhadap output RC |
| AD-38 aturan 4, 5 | Pemecahan acara lama; backfill hanya acara mendatang | Bawa |
| AD-38 aturan 6 | Kunci duplikat dan pasangan yang bukan duplikat | Bawa |
| IDEA-261019-hnl, 1pm, wc7 | Event groups, Event identity core, Split existing multi-place events | Bawa ke rencana ini |
| IDEA-261019-owq | Activity split (lineup menjadi acara) | **Buang** |
| IDEA-261019-lfd | Place model | Terpisah (FR139 master sudah ada) |

## 4. Mekanisme deteksi dari core name (terukur, `findings.md` 12.16)

1. Normalisasi di kode: huruf kecil, tanpa aksen dan tanda baca, tanpa tahun, tanpa nama tempat acara itu, nomor episode dan edisi; angka Romawi sama dengan digit.
2. Tautan "bagian dari": satu core name berisi yang lain (minimal dua kata).
3. Jenis: `activityType` bukan NONE berarti aktivitas dari acara utama; tanggal dan tempat sama berarti program atau duplikat; selain itu seri.
4. Ciut di Discovery (FR133) hanya pada core name sama persis dan jenis seri.
5. Program: core name payung sama, tanggal dan tempat sama, tanpa aktivitas.
6. Cabang paralel dalam satu post: core name sama, tempat berbeda: seri.

Hasil pada 131 pasangan produksi: 35 dari 35 pasangan yang disebut seri benar, tidak ada program atau tak terkait disebut seri, 42 dari 56 pasangan keluarga sama tertaut (setelah triage dan jawaban pemilik), 46 dari 48 ulangan core name sama.

## 5. Apakah mekanisme grouping sudah final?

| Bagian | Status |
|---|---|
| Pengelompokan di prompt utama (aturan a sampai f, per tempat, lineup tetap satu acara) | **Final**: lulus gerbang RC pada 11 post (12.17) |
| Panggilan kedua yang menghasilkan core name dan activity type | **Final**: prompt tercatat dengan sidik jari (final-prompt-package.md) |
| Logika deteksi di kode (bagian 4) | **Desain utama sudah mantap, belum final untuk dibangun.** Alasan di bawah. |

Yang masih terbuka pada logika deteksi:
1. **Label gold dibaca satu orang (Claude).** Triage 2026-12-10 menyelesaikan 32 dari 37 pasangan meragukan dengan bukti caption; pemilik menjawab sisanya: P05 dan P13 = program, X42 dikeluarkan (dua reel tren, bukan acara bertanggal). Dua pasangan (X03, X42) tetap di luar skor.
2. **Fungsi normalisasi belum dibangun dan belum diukur.** Empat belas dari 56 pasangan keluarga sama terlewat karena kota, nomor episode, edisi, angka Romawi dan urutan kata.
3. **Ambang dan jendela adalah asumsi:** kemiripan 0,85 lintas akun, jendela seri 120 hari (satu akun) dan 30 hari (lintas akun). Belum dibandingkan dengan jarak tanggal antar penyelenggaraan di produksi.
4. **Cakupan sampel sempit:** pasangan banyak dari tiga atau empat klaster; cabang toko dalam satu post, program tanpa judul berpola "Payung – Kegiatan", dan seri lintas akun hampir tidak tersampel.
5. **Keputusan produk belum ada:** bentuk kartu seri dan nama lokasi, halaman grup, label "bagian dari", perilaku notifikasi, serta aturan UX untuk program.
6. **Prasyarat:** sapuan duplikat selesai (80 persen), BUG-073 (push), `core_event_name` terisi untuk acara lama (backfill Epic 11).

7. **Keputusan pemilik P06 (2026-12-10): promo yang sama di tempat dan tanggal yang sama menjadi satu kartu.** Contoh: promo tahun baru yang sama untuk empat unit satu resor. Konsekuensi untuk kode: uji "satu nama di dalam nama lain" tidak menangkapnya (nama unit di depan nama promo bersama), jadi perlu uji bagian promo bersama (dua kata atau lebih). **Benturan yang harus diputuskan sebelum dibangun:** saudara program dengan payung, tempat dan tanggal yang sama ("Payung – Kegiatan", P04, P10, P15, P16) tidak boleh ikut menjadi satu kartu. Pembedanya yang diusulkan: bagian bersama adalah nama promo atau penawaran (tanpa daya tarik sendiri) lawan nama payung atau tempat (setiap butir punya daya tarik sendiri). Kode tidak bisa membedakan ini hanya dari kata; perlu diukur pada set yang sama sebelum aturan dikunci. **Ukuran pola (findings 12.19, 2026-12-11, offline, nama saja):** pola "satu penawaran dipecah per kategori atau unit" sekitar 20 post (0,3 persen dari post berisi acara), dan pola promo seperti P06 hanya 4 post (0,06 persen). Yang dominan adalah kategori lomba lari dan turnamen (jarak, kelas), bukan promo produk; prompt memecahnya dengan sengaja (aturan a dan d). Keputusan menggabungkan atau tidak masih milik pemilik.

Pengukuran offline yang bisa menutup butir 2, 3 dan 4 tanpa mengubah prompt: kalibrasi jarak tanggal seri pada produksi (tanpa Gemini), fungsi normalisasi diuji pada set yang sama, dan set core name lebih besar (kira-kira 300 permintaan teks ringan setelah reset kuota berikutnya, jam 15:00 WIB).

## 6. Usulan potongan (tingkat garis besar, correct-course memutuskan)

1. Skema grup dan integritas (tabel, kunci, penulis tunggal, saklar, kunci ciut, kunci negara).
2. Deteksi: normalisasi, jangkar core name, tingkat judul berpola, jenis seri atau program, di belakang saklar per detektor.
3. Rekonsiliasi dengan merge dan dedup (grup bukan merge, saudara satu post tidak digabung).
4. Pemecahan acara lama per tempat dan backfill grup (setelah sapuan duplikat).
5. Discovery: ciut seri dengan hitungan, kartu "(N lokasi)", halaman grup (menunggu UX dan urutan berperingkat).
6. Notifikasi per grup (menunggu BUG-073).
7. Aksi moderator "review group" (lepas anggota, ganti nama, ubah jenis, bubarkan).

## 7. Yang tidak berubah dari sesi ini

`epics.md`, `sprint-status.yaml`, `epic-11-12-execution-slices.md`, kode aplikasi dan cabang PR 87 dan PR 315 tidak diubah. `bmad-correct-course` belum dijalankan.

## 8. Tier, kategori lomba dan audiens (keputusan pemilik 2026-12-11)

- **Tier** = kegiatan yang sama dengan jarak, paket, ukuran atau jendela waktu berbeda (3K dan 5K): **satu acara**, daftar tier jadi sorotan kartu. **Jenis yang dilombakan** (band, pantomim, menari) tetap **acara terpisah**. **Kelas turnamen bulu tangkis tetap terpisah.**
- `PriceTier` (PRD 4.23, FR137) diganti nama menjadi `EventTier`; `kind` `VARIANT` (bukan `CATEGORY`, karena `EventCategory` sudah ada), `TIME_WINDOW`, `OTHER`; `price` opsional; ditulis kalau ada dua tier atau lebih (bukan hanya dua nominal berbeda); `audience` ditambah `VENDOR` dan `SPONSOR`. Perubahan PRD, FR137 dan Story 11.3, 11.8, 12.7 dikerjakan lewat bmad-correct-course (belum dijalankan).
- **Pendaftaran vendor dan sponsor tidak memberi tanggal kartu publik** (celah di FR136 butir 5 ditutup oleh aturan ini).
- Penggabungan tier dikerjakan **di kode setelah panggilan kedua**, bukan di prompt utama yang dibekukan. Uji struktural offline (findings 12.20): 6 dari 6 post tier tertangkap, 0 salah gabung, pada 239 post multi-acara. Belum tertangkap: unit atau paket promo tanpa token tertutup (P06). Daftar token ditulis setelah melihat data, jadi perlu uji buta pada set baru.
- `participationMode` (mood atau tujuan hadirin: compete, move, enjoy, learn, spend, ...) masih ide yang digali, bukan keputusan; vendor atau sponsor bukan nilainya (itu `audience` tier).

### Keputusan pemilik 2026-12-11 (lanjutan): participationMode menentukan gabung atau pisah

- **Promo beberapa unit** di tempat dan tanggal sama (kasus P06): **digabung** menjadi satu acara, unit menjadi tier. Ini mengganti saran lama "tetap terpisah, digrupkan".
- **Lomba yang kompetitif tetap terpisah** (jenis yang dilombakan, kelas turnamen, kelas gender dan usia di turnamen). **Lari, gowes dan acara bergerak ("move")** menjadi tier, termasuk kelas gender dan usia di dalam satu lari. Jadi pembedanya adalah `participationMode`: `compete` = terpisah; `move` dan `spend` = tier. Ini mengubah Q9 sebelumnya (kelas gender dan usia di dalam lari bukan lagi acara terpisah).
- **"Activity of an event"** (ambil kit, technical meeting, aktivitas samping) menjadi **jenis grup ketiga** (`ACTIVITY`) dengan halaman grup sendiri; PRD 3.20 dan 4.24 perlu diubah (ini membalik keputusan sub-agent bahwa aktivitas hanya tautan).
- **Akibat:** `participationMode` harus ada di panggilan kedua (bidang baru, enum final, nilai awal: compete, move, enjoy, learn, spend, other), jadi panggilan kedua berubah lagi (v4) dan perlu gerbang. Aturan penggabungan tier tidak lagi hanya token tertutup. Belum diukur: apakah model memberi nama inti yang sama pada unit promo (kasus P06) dan seberapa stabil `participationMode`.
