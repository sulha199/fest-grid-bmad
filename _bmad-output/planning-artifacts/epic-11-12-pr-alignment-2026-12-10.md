# Epic 11 dan 12: penyelarasan dengan PR 87 dan PR 315 (draf, belum disetujui)

Tanggal: 2026-12-10. Hanya membaca PR; tidak ada cabang PR, `epics.md`, `sprint-status.yaml` atau kode aplikasi yang diubah. Tujuannya: daftar bentrok dan usulan urutan, supaya `bmad-correct-course` dan perbaikan PR bisa memakainya. Tidak berisi data pribadi (hanya angka dan ID).

Sumber: PR 87 "audience-insight extraction POC and personalized-discovery proposal" (cabang `claude/ecstatic-shannon-e8eh9h`, 100 commit, status CONFLICTING/DIRTY, pembaruan terakhir 2026-11-16) dan PR 315 "AI dedup autonomy" (cabang `claude/quirky-dirac-tz254l`, 14 berkas, CONFLICTING/DIRTY).

## 1. Keputusan pemilik yang mendasari (2026-12-10)

- Cabang paralel satu merek, tanggal sama, tempat berbeda (referensi gerbang #3): **satu acara per cabang**, dikelompokkan sebagai seri. Kartu daftar akan menampilkan jumlah dan nama lokasi (tugas tampilan, bukan ekstraksi).
- Satu hari dengan beberapa mata acara berbagi tiket dan tempat (referensi gerbang #9): **tetap 1 acara**; nama item tampil sebagai daftar sorotan (IDEA-261209-pgh, Tampilkan nama item program sebagai daftar sorotan).

## 2. Bentrok penomoran (master adalah acuan)

| Hal | PR 315 | PR 87 | Master |
|---|---|---|---|
| Nomor Epic | Epic 11 (AI dedup) | tidak ada | Epic 11 = ekstraksi dan tanggal jujur, Epic 12 = pendaftaran |
| Bagian PRD | 3.19 | 3.19 sampai 3.22 | 3.19 = Pendaftaran dan CTA (Epic 12) |
| Nomor FR | tidak ada | FR131 sampai FR140 | FR131 sampai FR142 sudah dipakai Epic 11 dan 12 |
| ID baris backlog | IDEA-121 sampai 127, FIND-129 (format lama, check 17 gagal) | sebagian format lama (di-mint ulang 2026-11-16), baris baru sudah format baru | format baru wajib (`scripts/backlog-new-id.py`) |
| Nomor AD | memakai AD yang ada | AD-36 sampai 39, 42, 43 (tidak ada di master) | AD-36 sampai 39, 42, 43 kosong; AD-53 sampai 61 terpakai |

Usulan: PR 315 dan PR 87 dinomori ulang ke nomor bebas berikutnya (Epic 13 atau berikutnya, bagian PRD 3.20 dan seterusnya, FR143 dan seterusnya). AD-36 sampai 39, 42 dan 43 dapat tetap dipakai PR 87. Master tidak diubah untuk mengakomodasi PR.

## 3. Rencana Event Groups (PRD 3.20 PR 87 dan AD-36/AD-38), diekstrak

> **Pembaruan 2026-12-10:** atas keputusan pemilik, Event Groups dikerjakan lewat `event-groups-plan-2026-12-10.md` (disposisi aturan, mekanisme deteksi, status kematangan, usulan potongan), bukan lewat PR 87. Bagian PR 87 yang sama ditandai selesai atau dihapus setelah rencana itu dikirim; cabang PR 87 tidak disentuh sekarang.

Satu event group mengikat acara-acara yang *berbeda* tetapi berkaitan. Dua jenis:
- **Seri:** kegiatan yang sama di tempat berbeda atau di satu tempat pada tanggal berbeda (promo yang sama di beberapa cabang mal; lari mingguan di tiga tempat).
- **Program:** kegiatan berbeda di bawah satu payung bernama, masing-masing dengan penontonnya sendiri (pekan ulang tahun mal). Setiap acara dalam program dipromosikan sendiri.

Model data (AD-36): tabel `event_groups` (nama, `kind` seri atau program, `anchor_event_id` boleh kosong, jendela tanggal, tingkat keyakinan, sumber, status aktif atau dibubarkan) dan `events.group_id` (satu grup per acara, kunci asing boleh kosong). Grup bukan merge dan bukan jadwal: tiga mekanisme terpisah.

Deteksi, tanpa panggilan model, berlaku langsung tanpa gerbang moderator (FR132):
- Tingkat 1: judul berpola "Payung – Kegiatan".
- Aturan batang seri: nama promo yang sama.
- Kata kunci dan penyelenggara (tingkat 2, presisi belum terukur).
- Kolom hasil ekstraksi (`extraction_field`) dan moderator.
- Seri bergulir: acara baru bergabung bila tanggal pertamanya dalam 120 hari (satu akun) atau 30 hari (lintas akun) dari tanggal terakhir seri; di luar itu seri baru. Program dibatasi waktu.
- Lintas akun: kemiripan nama tertimbang minimal 0,85, tempat berbeda, tanggal beririsan.
- Hanya satu negara tempat yang sudah pasti; stub dari rangkuman atau kurator tidak membuat atau bergabung ke seri sampai dipromosikan.

Tampilan dan dampak:
- Discovery menampilkan seri **sekali** dengan jumlah acara lain (FR133, direncanakan setelah urutan berperingkat); program tidak pernah diciutkan.
- Halaman grup "bagian dari …"; favorit tetap per acara; kalender tetap per jadwal (FR135).
- Notifikasi per grup dan per post sumber (FR134, bergantung pada BUG-073, Push pipeline tidak punya kredensial di tempat pengirimannya).
- Jaring pengaman: tiap jalur pembuatan grup punya saklar, batas harian, dan daftar malam untuk dibaca pemilik; membubarkan grup mengembalikan anggota menjadi acara biasa.

### 3a. Deteksi seri dan program dari core name (ditambahkan 2026-12-10, POC `findings.md` 12.16)

PRD 3.20 PR 87 membangun seri dari "nama promo yang sama" dan program dari judul berpola "Payung – Kegiatan", tanpa panggilan model. Rencana Epic 11 sudah menambah `coreEventName` dan `activityType` per acara dari panggilan kedua teks saja (AD-60; `events.core_event_name`, `events.activity_type`; tidak pernah ditampilkan). Keduanya menjadi masukan deteksi grup di kode; tidak ada panggilan model baru dan tidak ada field baru di panggilan utama.

Aturan yang terukur (146 acara produksi, 131 pasangan, label gold ditulis sebelum keluaran; hasil: tautan 42 dari 56 pasangan keluarga sama, 0 dari 37 pasangan tak terkait (setelah triage label 2026-12-10), 35 dari 35 pasangan yang disebut seri benar):
1. **Normalisasi di kode** sebelum membandingkan: huruf kecil, tanpa aksen dan tanda baca, tanpa tahun, tanpa nama tempat acara itu, nomor episode dan edisi (angka Romawi sama dengan digit). Model kadang mempertahankan kota, episode atau edisi di core name; itu delapan dari lima puluh luputan.
2. **Tautan "bagian dari":** satu core name berada di dalam yang lain (minimal dua kata), akun sama atau lintas akun (lintas akun tetap syarat PRD 3.20: tempat berbeda, tanggal beririsan atau dalam jendela, negara sama). Hanya menampilkan "bagian dari ...", tidak pernah menyembunyikan acara.
3. **Jenis tautan:** `activityType` bukan NONE pada salah satunya = *aktivitas dari acara utama* (dedup atau pencocok race pack, bukan seri). Tanggal dan tempat sama = *program atau duplikat* (core name payung yang sama). Selain itu = *seri*.
4. **Ciutkan di Discovery (FR133) hanya** bila core name sama persis setelah normalisasi dan jenisnya seri (13 dari 13 benar). Tautan longgar tidak menciutkan.
5. **Program:** acara satu akun dengan core name payung sama, tanggal dan tempat sama, `activityType` NONE. Tingkat 1 "Payung – Kegiatan" tetap ada; core name menambah kasus tanpa tanda pisah. Program tanpa pola jelas tetap dibuat moderator.
6. **Cabang paralel (#3):** satu post, banyak acara, core name sama, tempat berbeda = seri, tanpa model tambahan.

Belum terukur: cabang toko dalam satu post (hanya satu post roadshow), program tanpa pola "Payung – Kegiatan", seri lintas akun pada set besar. Gold dibuat satu pembaca; diperiksa pemilik lewat `private/group-gold-sheet.txt`.

Identitas acara (AD-38 dan IDEA-261019-1pm, Event identity core): satu kegiatan di satu set tempat. Satu post dengan satu kegiatan di beberapa tempat direncanakan menjadi satu acara per tempat, dikelompokkan sebagai seri; acara lama dipecah hanya bila jadwalnya sudah membawa tempat (IDEA-261019-wc7, Split existing multi-place events). Program lineup direncanakan menjadi acara terpisah dalam program (IDEA-261019-owq, Activity split), dan sampai itu dikirim "tetap satu acara dengan beberapa jadwal".

Baris backlog yang ada **hanya di cabang PR 87** (format ID sudah baru; tidak disalin ke master supaya tidak bentrok saat PR digabung): IDEA-261019-hnl (Event groups), IDEA-261019-1pm (Event identity core), IDEA-261019-wc7 (Split existing multi-place events), IDEA-261019-owq (Activity split), IDEA-261019-lfd (Place model).

Urutan ketergantungan menurut PR 87: grup butuh pemecahan sapu duplikat selesai (cakupan 80 persen pasangan terjangkau) sebelum acara lama dikelompokkan; Discovery menunggu urutan berperingkat; notifikasi menunggu BUG-073; label dan tata letak menunggu UX.

## 4. Titik temu dan bentrok dengan Epic 11 dan 12

| Topik | Keadaan | Usulan |
|---|---|---|
| Cabang paralel (#3) | Aturan a2 produksi sudah memecah jadi acara terpisah. Di produksi ada 64 acara dengan 2+ lokasi dalam satu acara dan 105 post sudah dipecah jadi acara bersaudara (findings 12.12). | Referensi gerbang 5. Grup seri adalah lapisan tautan, bukan syarat gerbang Epic 11. |
| Kartu "(5 pin) nama lokasi" | Setara dengan "seri sekali dengan jumlah" PR 87 (FR133). | Cerita tampilan setelah grup ada; jangan dimasukkan ke Epic 11. |
| Program lineup (#9) | PR 87 merencanakan acara terpisah dalam program; **pemilik memutuskan A (2026-12-10): satu acara plus daftar sorotan (IDEA-261209-pgh).** | Item lineup tidak menjadi acara terpisah dalam program; butir "lineup menjadi acara dalam program" di PRD 3.20 PR 87 (FR132, AD-38) perlu diamandemen saat PR 87 dinomori ulang. Prompt utama tidak berubah untuk ini. Posisi daftar kegiatan di tangga sorotan tipe program (naik ke pertama agar tampil di kartu) belum diputuskan. |
| Filter dekat | Hanya membaca jadwal utama (`mainSchedulesOnly`, `resolvers.ts`). BUG-261018-nyt (Online and multi-venue events) masih berlaku. Dengan AD-58 lebih banyak baris ditandai utama. | Cek efeknya pada gabungan baris utama dan urutan; lokasi per acara mengurangi masalah. |
| Kolom audiens (IDEA-261018-i9a, Personalized Discovery) | Menambah kolom ke respons ekstraksi; wajib melewati gerbang replay AD-61. Menambah field ke panggilan utama pernah meruntuhkan satu poster menjadi 1 acara. | Masukkan ke panggilan kedua AD-60 yang hanya teks (pola `coreEventName`), setelah gerbang Epic 11. |
| Place model (IDEA-261019-lfd) dan Story 11.19 | FR139 master (pewarisan lokasi hanya dari akun terkonfirmasi, BUILT) tumpang tindih dengan FR137 PR 87. | Tinjau saat penomoran ulang; Story 11.19 sudah selesai. |
| Core name untuk grup (panggilan kedua AD-60) | `coreEventName` dan `activityType` sudah direncanakan di Epic 11 untuk race pack; POC 12.16 menunjukkan keduanya cukup sebagai dasar deteksi seri dan program di kode. | Masuk ke epic Event Groups sebagai masukan deteksi (bagian 3a). Backfill `core_event_name` untuk acara lama ikut backfill Epic 11. |
| Dedup kelas C (PR 315) | Menggabung berdasarkan penalaran di luar pemeriksaan tetap. Pencocok ingestion sudah menolak saudara dari satu post (`match-event-to-existing.ts`). | Kelas C dan loop attended mengecualikan saudara satu post dan anggota seri. |

## 5. Urutan usulan

1. Gerbang R7 dan keputusan RC (berkas rencana, langkah 1).
2. Penomoran ulang PR 315 dan PR 87 (bagian 2) setelah izin pemilik; ini menyentuh cabang PR dan di luar sesi ini.
3. Epic 11 dan 12 jalan seperti rencana; grup, kolom audiens dan place model menyusul sebagai epic berikutnya dengan nomor baru.
4. Sorotan item program (IDEA-261209-pgh) dan tampilan kartu seri dibicarakan bersama saat epic grup dipotong.

## 6. Belum diputuskan

- ~~Program lineup: tetap satu acara atau menjadi acara dalam program~~ **Diputuskan A pada 2026-12-10:** satu acara plus daftar sorotan. Masih terbuka: apakah daftar kegiatan naik ke posisi pertama tangga sorotan untuk acara tipe program (agar tampil di kartu), dan amandemen PRD 3.20 PR 87.
- Apakah baris backlog grup PR 87 dibawa ke master lebih awal atau menunggu PR digabung.
- Nomor epic dan bagian PRD final untuk PR 315 dan PR 87.
- Kapan epic Event Groups diputuskan: batas dan isi sekarang, nomor dan potongan story setelah reslicing (bagian 7). Prasyarat sebelum memotong story: R7 selesai (enam nilai tahap dan gerbang RC formal), kebijakan program lineup (#9), `core_event_name` terisi untuk acara lama, penomoran ulang PR 87 dan PR 315, sapuan duplikat selesai (80 persen).
