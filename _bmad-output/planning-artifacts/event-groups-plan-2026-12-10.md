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

Hasil pada 131 pasangan produksi: 35 dari 35 pasangan yang disebut seri benar, tidak ada program atau tak terkait disebut seri, 42 dari 50 pasangan keluarga sama tertaut, 46 dari 48 ulangan core name sama.

## 5. Apakah mekanisme grouping sudah final?

| Bagian | Status |
|---|---|
| Pengelompokan di prompt utama (aturan a sampai f, per tempat, lineup tetap satu acara) | **Final**: lulus gerbang RC pada 11 post (12.17) |
| Panggilan kedua yang menghasilkan core name dan activity type | **Final**: prompt tercatat dengan sidik jari (final-prompt-package.md) |
| Logika deteksi di kode (bagian 4) | **Desain utama sudah mantap, belum final untuk dibangun.** Alasan di bawah. |

Yang masih terbuka pada logika deteksi:
1. **Label gold hanya dibaca satu orang (Claude)** dan belum Anda periksa (`private/group-gold-sheet.txt`). 37 dari 131 pasangan meragukan dan tidak masuk skor.
2. **Fungsi normalisasi belum dibangun dan belum diukur.** Delapan dari 50 pasangan keluarga sama terlewat karena kota, nomor episode, edisi, angka Romawi dan urutan kata.
3. **Ambang dan jendela adalah asumsi:** kemiripan 0,85 lintas akun, jendela seri 120 hari (satu akun) dan 30 hari (lintas akun). Belum dibandingkan dengan jarak tanggal antar penyelenggaraan di produksi.
4. **Cakupan sampel sempit:** pasangan banyak dari tiga atau empat klaster; cabang toko dalam satu post, program tanpa judul berpola "Payung – Kegiatan", dan seri lintas akun hampir tidak tersampel.
5. **Keputusan produk belum ada:** bentuk kartu seri dan nama lokasi, halaman grup, label "bagian dari", perilaku notifikasi, serta aturan UX untuk program.
6. **Prasyarat:** sapuan duplikat selesai (80 persen), BUG-073 (push), `core_event_name` terisi untuk acara lama (backfill Epic 11).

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
