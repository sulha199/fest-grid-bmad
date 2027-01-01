# Epic 11 dan 12: rencana pemotongan ulang story (draf, belum disetujui)

Ditulis 2026-12-06 oleh sesi lokal atas permintaan pemilik. Status: **DRAF untuk `bmad-correct-course`**. Dokumen ini tidak mengubah `epics.md`, `sprint-status.yaml`, kode, atau story mana pun. Perubahan itu hanya lewat correct-course setelah pemilik menyetujui bagian yang relevan.

**Cakupan saat ini (pemilik, 2026-12-06): hanya story ekstraksi dan backend dirampingkan dulu.** Story UI dan frontend dirampingkan di tahap berikutnya; baris UI di tabel langkah 2 ditandai "ditunda".

Terkait: `epic-11-12-execution-slices.md` (pengelompokan batch dan PR; dokumen ini menambah penggabungan story), `epics.md` "Epics 11 and 12", backlog `CC-261124-vjh`, POC `_bmad-output/poc/registration-extraction/` (`STATUS.md`, `findings.md`).

## 1. Tujuan dan batasan

- Epic 11 dan 12 punya 26 story yang belum selesai (15 di Epic 11, 11 di Epic 12, termasuk 12.5 yang sedang dikerjakan). Kuota Claude mingguan hanya cukup untuk sekitar 3 sampai 4 story. Dengan laju itu epic ini memakan terlalu banyak minggu.
- Biaya terbesar per story adalah prosesnya (create-story, gerbang, review tiga lapis, supervisi), bukan pengodeannya.
- Tujuan: **lebih sedikit story, tanpa mengurangi pengaman untuk kode yang menulis data**.
- Model ekstraksi tetap **lite** (keputusan pemilik 2026-12-06: model non-lite terlalu mahal). Kita mengoptimalkan prompt, bukan mengganti model.
- Sesi lokal hanya merencanakan. Pengodean lewat sub agent atau pipeline.
- **Aturan ukuran story (pemilik, 2026-12-06): jangan terlalu kecil.** Tiap story membawa overhead tetap: ritual (create-story, gerbang, dev, review) dan, untuk story frontend, tes e2e. Story yang terlalu kecil membayar overhead itu berkali-kali. Aturan praktis: satu story harus layak membawa satu putaran penuh ritual itu; perubahan yang lebih kecil digabung ke story tetangga yang menyentuh area yang sama, atau dikerjakan lewat jalur Kecil (langkah 3).

## 2. Fakta dasar

Semua dicek 2026-12-06 kecuali disebut lain. Hitungan produksi: `readonly_2`, hanya baca, hanya agregat, pencocokan judul perkiraan, per tanggal tanpa jam.

| # | Fakta | Sumber |
|---|---|---|
| F1 | Skema Epic 11 sudah di produksi: `schedules` (`stage`, `stage_source`, `is_display`, `display_start_date`, `display_end_date`, `display_is_dummy`), `events` (`prizes`, `promos`, `inclusions`, `is_free`, `highlight`, `highlight_rules_version`, `core_event_name`, `activity_type`, `price_tiers`), tabel `registration_options`. | `information_schema` produksi |
| F2 | Dari 1046 acara aktif: 830 (79%) punya deskripsi; 0 punya hadiah, promo, inklusi, atau sorotan; 0 punya tahap jadwal selain `event`; 22 punya pilihan pendaftaran (sekitar 2%); 1036 punya minimal satu postingan sumber, 176 punya dua atau lebih. | query produksi |
| F3 | Halaman detail tidak menampilkan deskripsi (`events.description` hanya untuk meta halaman dan dialog koreksi). Poster sumber dan acara terkait sudah tampil bila ada lebih dari satu sumber (Story 3.6u, status review). | `EventDetailView.tsx` |
| F4 | Kasus D2 (acara berakhir tetapi masih ada baris pendaftaran terbuka): 0 dari 5893 acara. | query produksi |
| F5 | Story selesai: 11.1, 11.3, 11.5, 11.9, 11.19, 11.22, 12.1, 12.1a, 12.3, 12.4, 12.5b. Story 12.5 sedang dikerjakan (PR #313 draf), belum done. | `sprint-status.yaml` |
| F6 | POC sudah diuji pada data produksi: tahap jadwal, penyusun sorotan, tingkat harga, dan prompt A/B pada post nyata. | `findings.md` bagian 10 dan 11 |
| F7 | Yang POC belum ukur: model non-lite (tidak dibutuhkan), flyer yang hanya memuat jendela pendaftaran, tujuan QR, cold start Lambda dengan pustaka WASM, prompt akhir yang sudah digabung di pipeline produksi. | `STATUS.md`, `findings.md` |
| F8 | **Koreksi:** `STATUS.md` (2026-11-22) menulis 95 label draf belum Anda tinjau. `findings.md` 11.8 dan 11.16 (2026-11-23 dan 24) mencatat Anda sudah meninjau label yang berbeda antara draf dan keluaran, dan `labels-v2.json` sudah diperbarui. Label yang disepakati model dan draf diproses Claude sendiri, itu proses yang disengaja (butir R2, diverifikasi ulang). `STATUS.md` di bagian itu usang. | `findings.md` |
| F9 | Kuota konkurensi Lambda akun = 10 (FIND-261204-xky); kandidat penyebab throttle yang lebih menentukan daripada cold start. | backlog |

## 3. Langkah 1: POC menghasilkan prompt akhir (mulai dari sini)

Gagasan: arm POC yang menang dijadikan **kandidat rilis (RC)**. Prompt, skema, dan kode penyusunnya dirakit sekali lewat pembangun prompt produksi (seam Story 11.1, done), lalu diuji dengan gerbang replay (Story 11.2). Hasilnya satu story "Ekstraksi v2" yang membawa RC apa adanya, bukan tiga story yang masing-masing mengukur ulang.

Arm yang sudah dipilih POC (dasar RC):
- Penempatan instruksi baru **di akhir prompt** (G-end), bukan di tengah (`findings.md` 11.2 dan 11.5).
- Tahap per jadwal sebagai kolom wajib, bendera utama diturunkan di kode (`findings.md` 10, 11.5).
- Fakta (hadiah, promo, inklusi, gratis, pembicara) dari panggilan utama; sorotan disusun di kode dari fakta bertipe (`compose-highlight.mjs`).
- Harga: panggilan teks terpisah (varian C). Untuk post satu acara, digabung dengan kata kunci lokasi dalam satu panggilan; untuk post dua acara atau lebih, panggilan harga per acara tetap terpisah (`findings.md` 11.12: penggabungan salah menetapkan opsi pada 1 dari 7 post multi-acara).

### 3A. Yang perlu Anda tinjau (butuh keputusan atau waktu Anda)

- [x] **R1. Susunan RC disetujui pemilik, 2026-12-06.** (Teks usulan:) Setujui susunan RC: tahap + fakta di panggilan utama (satu rilis, satu gerbang, arm tahap dan arm fakta tetap dijalankan terpisah di dalam gerbang), panggilan kedua gabungan lokasi + harga + nama inti untuk post satu acara, panggilan harga terpisah untuk multi-acara. Alternatif: tetap tiga rilis terpisah (4 sampai 6 putaran gerbang, bukan satu).
- [x] **R2. Disetujui pemilik, 2026-12-06**, dan diverifikasi ulang atas permintaan pemilik (pemilik: Claude memilih data mana yang perlu dieskalasi, sisanya diproses sendiri). Hasil verifikasi, `findings.md` 11.8 (15 label yang berbeda antara label dan model diajukan ke pemilik satu per satu), 11.15 (13 label yang diadjudikasi Claude ditandai "belum ditinjau pemilik") dan 11.16 (pemilik meninjau label yang terbuka lewat popup): pemilik benar, ini proses yang disengaja, bukan celah. Hitungan: dari 100 label di `labels-v2.json`, 15 punya penanda "owner reviewed 2026-11-23" (yang berbeda dari keluaran model); 85 lainnya draf Claude. Dari 60 label set uji `labels-set3-adjudicated.json`, hanya 3 menyebut konfirmasi pemilik; sisanya draf buta yang ditulis Claude 2026-11-24. Label yang disepakati draf dan model memang diproses Claude sendiri; satu-satunya risiko yang tersisa adalah draf dan model keliru dengan cara yang sama (kecil). Catatan kejujuran angka: set yang sudah ikut menyetel aturan penyusun tidak lagi bersih (`findings.md` 11.16), jadi angka rilis memakai set caption baru di W3, dengan aturan yang sama (Claude melabeli dulu, yang meragukan dieskalasi ke pemilik). `STATUS.md` bagian "95 label draf belum ditinjau" usang dan harus dikoreksi (W6). (Teks usulan:) Konfirmasi sisa label yang belum Anda tinjau. Berkas: `_bmad-output/poc/registration-extraction/private/labels-review-top20.md` (disusun menurut jumlah ketidaksepakatan) dan `private/labels-for-review.md` (95 draf). Cukup bagian yang masih berbeda antara draf dan keluaran, bukan semua. Hasilnya masuk `labels-v2.json`.
- [x] **R3. Biaya token RC disetujui pemilik, 2026-12-06**: sekitar +770 token prompt dan +76 token keluaran per post untuk fakta + tahap (`findings.md` 11.5); arm sorotan dari fakta sekitar +19% token. Model tetap lite. **Catatan pemilik:** kuota gratis maksimal 500 permintaan per hari, jadi pekerjaan POC (W2 sampai W4) butuh **minimal 2 hari kalender**. Perkiraan sesi lokal, belum dihitung rinci: A/B interleaved dua arm x 30 post x 6 putaran saja sudah 360 permintaan, ditambah set caption baru dan panggilan harga, jadi lebih dari satu hari kuota. Rencanakan W2 sampai W4 sebagai pekerjaan dua hari atau lebih, dengan `quota-budget.mjs` (batas 440 per hari Pasifik; hari baru mulai 15:00 WIB pada musim dingin) dan satu replay pada satu waktu.
- [x] **R4. DIPUTUSKAN pemilik, 2026-12-06: gerbang menolak rilis bila penggabungan diam-diam muncul** (acara atau jadwal berkurang pada post gerbang lebih sering daripada arm produksi, kriteria A4; flyer Samsat dan post multi-acara wajib ada di set gerbang). Kegagalan keluaran yang terlihat (field `stage` kosong, batas keluaran) tetap dijaga dengan nol output-cap hit, percobaan ulang, dan pengisi bawaan di kode. Dasar pertanyaan dan jawaban: Pertanyaan pemilik 2026-12-06: apakah acara tidak terdeteksi karena ada field wajib yang tidak terpenuhi? Jawaban sesi lokal (`findings.md` 9.2, 10.1; catatan Samsat 2026-11-10): **tidak.** Ada dua jenis kegagalan yang berbeda. (1) *Penggabungan acara (diam-diam):* JSON valid, tidak ada field yang hilang; model memutuskan menggabungkan beberapa acara menjadi satu (atau sebaliknya) setelah satu aturan atau field ditambahkan; itu yang terjadi pada Samsat dan pada tiga promo Bath & Body Works. Tidak ada galat, acara hilang tanpa terlihat. (2) *Kegagalan keluaran (terlihat):* field wajib `stage` tidak diisi pada 28 dari 259 putaran (85 baris), dan 6 dari 279 panggilan (2,2%) berjalan sampai batas keluaran sehingga JSON tidak bisa diurai; ini panggilan gagal yang terlihat, bukan kehilangan diam-diam, dan ditangani dengan percobaan ulang dan pengisi bawaan di kode. Gerbang 11.2 menjaga jenis (1); jenis (2) dijaga dengan batas keluaran nol dan penjaga kode. (Teks usulan:) (a) satu regresi pengelompokan (3 acara jadi 1) yang masih ada pada arm tahap; (b) flyer Samsat yang runtuh menjadi 1 acara pada 17 sampai 50% percobaan saat satu aturan ditambahkan (catatan 2026-11-10). Pilihan: gerbang menolak rilis bila salah satunya muncul lagi (usulan), atau menerima batas tertentu.
- [x] **R5. DIPUTUSKAN pemilik, 2026-12-06: kunci ID model.** Nama model ekstraksi ditulis eksplisit dan dicatat di setiap laporan gerbang; mengganti nilainya memicu gerbang ulang. Penjelasan: produksi memakai nama model dari variabel lingkungan `GEMINI_MODEL`, bawaan `gemini-3.5-flash-lite` (`apps/backend/src/env.ts`). "Mengunci" berarti nama itu tertulis eksplisit dan dicatat di laporan gerbang (bukan alias seperti "terbaru"), dan bila nilai itu atau versi di belakangnya diganti, gerbang 11.2 diulang sebelum rilis. Tujuannya mencegah perilaku ekstraksi berubah diam-diam. Apakah Google mengubah model di balik nama yang sama belum saya verifikasi. (Usulan:) ulangi gerbang tiap versi model berganti.
- [x] **R6. Disetujui pemilik, 2026-12-06, bersyarat: tes kecil dulu, baru tes besar** karena kuota terbatas (lihat W2: asap, rintisan, penuh; hentikan dan laporkan bila asap atau rintisan menunjukkan masalah). (Teks usulan:) Beri izin sesi lokal menjalankan replay Gemini pada post nyata (kuota gratis 500 permintaan per hari per proyek dan model; skrip `quota-budget.mjs` membatasi 440; satu replay pada satu waktu). Hanya Anda yang memutuskan memakai kunci dan kuota ini.
- [x] **R7. DIPUTUSKAN pemilik, 2026-12-10: RC dengan enam nilai tahap** (gerbang formal R4 v2 lulus, `findings.md` 12.17; RC8 ditolak, 12.14). Riwayat: **DIAJUKAN 2026-12-08, pemilik memilih "pembedahan dulu"; belum lulus dan belum ditolak.** Pembedahan: RC-stage dan RC-facts pada post 1 dan dua post rapuh, 8 putaran (sekitar 48 permintaan, sekitar 62 dengan cadangan), dijalankan setelah reset kuota 2026-12-09 pukul 15.00 WIB (sisa 2026-12-08: 52). Hasilnya diajukan lagi sebagai keputusan lulus, gerbang ulang, atau tolak. Pemilik juga: butir spesifikasi 5 (kata kunci pembicara) pakai dulu dan ukur di gerbang; catat ketidakstabilan produksi di backlog (FIND-261208-ja1, dicatat); butir 1, 3, 4 (enam atau delapan nilai tahap, batas 8192, bendera utama) belum dijawab: pemilik bertanya mengapa delapan nilai diubah ke enam. (Teks lama:) Tinjau hasil gerbang (lihat 3B, W5) dan putuskan lulus atau tidak. Kriteria A4 sudah Anda setujui 2026-11-26. **Ditahan pemilik, 2026-12-08** ("tahan dulu sampai kita menyelesaikan koreksi pada epic 11 dan 12"); berlaku juga untuk gate UI Story 12.5 (G1 rencana tombol Back, G2 tinggi bar, GATE-RD). Hasil gerbang bagian A ada di W2.

### 3B. Pekerjaan Claude (sub agent atau pipeline; tidak menyentuh produksi tanpa izin)

- [x] **W1. Selesai 2026-12-06 (sub agent, offline, tanpa panggilan Gemini).** Berkas: `_bmad-output/poc/registration-extraction/arms-rc.ts`, `dump-rc.ts`, `rc-prompt-spec.md`; keluaran di `private/prompts/`.
- [x] **W1b. Prompt akhir panggilan kedua (Story 11.8), diukur kecil 2026-12-08.** Spesifikasi: `_bmad-output/poc/registration-extraction/second-call-spec.md` (tanpa data nyata); teks asli di `private/prompts/`.
- [x] **W2. Selesai 2026-12-10 (gerbang RC lulus).** Gerbang replay (Story 11.2) dijalankan bertahap dalam batas kuota harian; hasilnya di `findings.md` bagian 12.
- [x] **W3. Selesai 2026-12-08.** Penyusun sorotan dijalankan pada set caption segar; hasilnya di `findings.md` bagian 12.
- [x] **W4. Selesai 2026-12-08.** Kriteria A4 diperiksa; hasilnya di `findings.md` bagian 12, keputusan lulus atau tidak di R7.
- [x] **W5. RC lulus gerbang 2026-12-10; isi story "Ekstraksi v2" = RC (paket prompt final di `poc/registration-extraction/final-prompt-package.md`); pemotongan story tetap di langkah 2.** Teks lama: **Bila lulus**, jadikan RC sebagai isi story "Ekstraksi v2" (lihat langkah 2). Bila gagal, bagi per arm untuk mencari penyebab.
- [x] **W6. Selesai 2026-12-08 (bagian pencatatan; W5 menunggu R7).** `findings.md` bagian 12 ditulis (angka gerbang bagian A, token, komposer, panggilan kedua, harga di gambar); `STATUS.md` diperbarui dan koreksi F8 ("95 label draf belum ditinjau") dibuat. (Teks lama:) Catat hasil ke `findings.md` ... (bagian baru) dan perbarui `STATUS.md` (termasuk koreksi F8).

Selesai bila: R1 sampai R7 dijawab, W1 sampai W6 tercentang, dan angka gerbang tercatat.

## 4. Langkah 2: pemotongan ulang story (usulan, correct-course memutuskan)

Prinsip: **satu story = satu rilis ekstraksi, atau satu permukaan UI, atau satu jalur tulis**. Story data hanya mengisi data; story UI satu kali membangun tampilan dan menampilkan bagian bila datanya ada.

Tahap saat ini: baris ekstraksi, backend, data, dan backfill. Baris UI dan frontend (Badan halaman detail, Kartu grid, 12.5, 12.5a, Sheet dan harga, Aksi WhatsApp dan telepon, Moderator blocklist, bagian tampilan 11.14) **ditunda** sampai tahap perampingan UI; aturan ukuran story di bagian 1 berlaku di sana (tes e2e dan ritual per story).

| Story baru (usulan) | Menggabungkan | Alasan | Tempat |
|---|---|---|---|
| Replay gate | 11.2 (tetap) | alat rilis; dipakai semua rilis ekstraksi | lokal |
| **Ekstraksi v2 (panggilan utama)** | 11.4 + 11.6 | satu prompt, satu gerbang, satu rilis | lokal |
| Panggilan kedua gabungan | 11.8 (tetap) | kode dan panggilan terpisah; boleh diukur pada putaran gerbang yang sama | lokal |
| **Turunan di semua jalur tulis** | 11.13 + 11.7 + 11.18z | satu fungsi domain untuk bendera tampilan dan sorotan; ratchet ikut story yang menciptakan fungsinya | cloud |
| **Backfill lapisan 1 dan sapuan** | 11.11 + 11.12 | data tersimpan, satu mekanisme | lokal |
| Backfill lapisan 2 | 11.15 (tetap) | membaca ulang caption di sesi lokal | lokal |
| **Badan halaman detail** (BARU) | deskripsi + daftar sorotan + kalimat tanggal dummy (bagian detail 11.14) + lencana tahap | satu tampilan, bagian muncul bila ada data; deskripsi sudah punya data (F2) | cloud |
| Kartu grid | 11.14 (tinggal bagian kartu) | prasyarat prototipe kartu sudah ada dan tetap berlaku | cloud |
| Perbaikan pin | 11.16 + 11.21 (11.20 tetap sebagai investigasi) | sama-sama perbaikan data pada jadwal aktif | lokal |
| Race pack | 11.10 (tetap) | skor dedup, area berbeda | cloud |
| Bar aksi dan kartu samping | 12.5 (selesaikan perbaikan UI dulu) | sedang berjalan | cloud |
| Daftar dan opsi pendaftaran | 12.5a (tetap) | menunggu 12.1b | cloud |
| **Sheet dan harga** | 12.6 + 12.7 | sama-sama tampil di samping tombol pendaftaran | cloud |
| **Telepon: deteksi dan retensi** | 12.8 + 12.9 | data yang sama, satu kebijakan privasi | cloud |
| Aksi WhatsApp dan telepon | 12.10 + ratchet 12.11z | ratchet ikut story yang menambah tautan `/go/` terakhir | cloud |
| Backfill pilihan pendaftaran | 12.1b (tetap, naikkan prioritas) | hanya 2% acara punya data (F2) | lokal |
| Moderator blocklist | 12.4a (tetap) | tidak memblokir apa pun | cloud |
| Decode QR | 12.2 (tetap, paling akhir) | perlu ukuran cold start dulu | lokal |

Perkiraan: 26 story menjadi sekitar 19 sampai 20 (termasuk satu story baru). Angka ini perkiraan sesi lokal, belum diverifikasi urutan ketergantungannya.

- [x] **S1. Selesai 2026-12-12** (`sprint-change-proposal-2026-12-12-epic-11-12-reslice-and-event-groups.md` Part D: 11.4 dan 11.13 aman dalam urutan mana pun, paralel). **Cek urutan.** Urutan lama 11.4 → 11.13 → 11.6 berarti pembaca harus pindah ke kolom tampilan sebelum fakta masuk. Bila 11.4 dan 11.6 digabung, tentukan apakah "Turunan di semua jalur tulis" harus mendahului "Ekstraksi v2", atau kedua-duanya aman dikirim bersama di belakang bendera.
- [x] **S2. Selesai 2026-12-12** (proposal bagian 2). **Cek ketergantungan** setiap baris tabel terhadap `epic-readiness/epic-11-readiness.md` dan `epic-12-readiness.md`.
- [x] **S3. Selesai 2026-12-12** (CC-261212-ntt). **Jalankan `bmad-correct-course`** (model Opus, perencanaan saja) dengan dokumen ini sebagai masukan. Bukan `bmad-create-epics-and-stories` (akan membuat ulang epic dari nol).
- [x] **S4. Selesai 2026-12-12** (disetujui pemilik per bagian; berkas diperbarui). **Perbarui** `epics.md`, `sprint-status.yaml`, dan `epic-11-12-execution-slices.md` hanya setelah pemilik menyetujui hasil correct-course.

## 5. Langkah 3: tingkat proses per story

| Tingkat | Untuk | Alur |
|---|---|---|
| Penuh | kode yang menulis data, ekstraksi, auth, keamanan, migrasi | create-story, gerbang, dev, review tiga lapis |
| Ringan | tampilan murni dengan data yang sudah ada (mis. badan halaman detail) | `bmad-quick-dev` dengan spesifikasi, satu putaran review |
| Kecil | perbaikan dan catatan backlog | `bmad-quick-dev` langsung |

- [x] **P1. Disetujui pemilik, 2026-12-12**, dengan satu tambahan: story Ringan atau Kecil otomatis naik ke Penuh bila menulis ke database, mengubah skema GraphQL, atau menyentuh auth (alasan: review satu putaran pernah melewatkan cacat serius pada kode penulis data; web terdeploy sebelum API). Tabel tingkat tanpa menurunkan pengaman jalur tulis.
- [x] **P2. Selesai 2026-12-12** (tingkat tercatat di setiap story `epics.md`). Tetapkan tingkat tiap story baru di langkah 4 saat correct-course.
- [ ] **P3.** Sesi supervisi lokal dijaga pendek: satu sesi per keputusan besar, bukan satu sesi panjang per batch (audit token 2026-11-30).

## 6. Langkah 4: urutan dan prioritas (usulan)

1. [ ] Selesaikan perbaikan UI Story 12.5 (butir 2, 4, 5, 6) dan putuskan status done. PR #313 tetap draf sampai pemilik memutuskan merge.
2. [ ] **12.1b backfill pilihan pendaftaran**: tanpa ini tombol Daftar (12.5a) hampir tidak terlihat (22 dari 1046 acara).
3. [ ] Langkah 1 di atas (RC, gerbang, "Ekstraksi v2").
4. [ ] "Badan halaman detail" bagian deskripsi, karena datanya sudah ada.
5. [ ] "Turunan di semua jalur tulis", lalu backfill, lalu kartu grid.
6. [ ] Sisa Epic 12 (sheet dan harga, telepon, WhatsApp).
7. [ ] Spike cold start QR sebelum Story 12.2.

## 7. Jalur terpisah (bukan bagian epic ini)

- [ ] **Jalur baca API non-GraphQL untuk daftar dan detail acara** (gagasan pemilik di sesi cloud lain, cabang `ccr-bb211bcd-dsaocj`). Keputusan arsitektur; lewat `bmad-architecture`. Ukur dulu: durasi init Lambda di CloudWatch dan kuota konkurensi 10 (FIND-261204-xky). Jangan digabung ke Epic 11 atau 12.
- [ ] **Kuota Lambda "Concurrent executions"**: permintaan kenaikan (keputusan pemilik, FIND-261204-xky).
- [ ] Cold start WASM untuk QR hanya relevan untuk Story 12.2; cukup satu spike kecil.
- [ ] **Event Groups (seri dan program)** (deteksi dari core name dan `activityType` ditambahkan 2026-12-10, `epic-11-12-pr-alignment-2026-12-10.md` bagian 3a): rencana diekstrak dari PRD 3.20 dan AD-36/AD-38 PR 87 ke `epic-11-12-pr-alignment-2026-12-10.md` bagian 3. Keputusan pemilik 2026-12-10: cabang paralel (#3) = satu acara per cabang, dikelompokkan sebagai seri; kartu daftar menampilkan jumlah dan nama lokasi. Bukan bagian Epic 11 atau 12; epic tersendiri dengan nomor baru setelah penomoran ulang PR 87 dan PR 315. Baris backlog grup ada di cabang PR 87 (IDEA-261019-hnl, 1pm, wc7, owq, lfd).

## 8. Pertanyaan terbuka untuk pemilik

- [x] Q1. **DIJAWAB pemilik, 2026-12-12:** story terpisah di Epic 11 (menggantikan bagian detail dari 11.14), dikerjakan setelah 12.5 selesai. Alasan: isinya data Epic 11 (sorotan, tahap jadwal, tanggal semu); deskripsi sudah punya data.
- [x] Q2. **DIJAWAB pemilik, 2026-12-12:** ya; sudah terjadi (R1 disetujui 2026-12-06, RC lulus gerbang sebagai satu rilis 2026-12-10).
- [x] Q3. **DIJAWAB pemilik, 2026-12-12:** ya, dengan naik otomatis ke Penuh untuk tulis data, skema GraphQL, dan auth (lihat P1).
- [x] Q4. **DIJAWAB pemilik, 2026-12-12:** hanya di badan halaman. Kartu samping (layar `lg` ke atas; di bawahnya bar bawah) tetap berisi tombol pendaftaran, hati, kalender, bagikan; ringkasan dua baris dengan tautan "selengkapnya" boleh ditambahkan nanti, bukan sekarang.

## 9. Cara memakai dokumen ini

Masukan untuk `bmad-correct-course` (Opus). Bacaan wajib sesi itu: dokumen ini, `epics.md` "Epics 11 and 12", `epic-readiness/epic-11-readiness.md` dan `epic-12-readiness.md`, `epic-11-12-execution-slices.md`, `STATUS.md` dan `findings.md` POC, serta `project-context.md`. Hasilnya: usulan perubahan epic yang pemilik setujui bagian demi bagian.

## 10. Log perubahan

- 2026-12-13 (lanjutan 26): langkah POC selesai atau keputusan pemilik dicatat; rinciannya di `findings.md` dan `final-prompt-package.md`.
- 2026-12-12 (lanjutan 24): langkah POC selesai atau keputusan pemilik dicatat; rinciannya di `findings.md` dan `final-prompt-package.md`.
- 2026-12-12 (lanjutan 25): langkah POC selesai atau keputusan pemilik dicatat; rinciannya di `findings.md` dan `final-prompt-package.md`.
- 2026-12-09 (lanjutan 4): langkah POC selesai atau keputusan pemilik dicatat; rinciannya di `findings.md` dan `final-prompt-package.md`.
- 2026-12-09 (lanjutan 3): langkah POC selesai atau keputusan pemilik dicatat; rinciannya di `findings.md` dan `final-prompt-package.md`.
- 2026-12-09 (lanjutan 2): pemilik menyetujui pembedahan pada post 1, 2 dan 9 (RC8-stage dan RC-facts, 8 putaran, maks 62 permintaan) lalu panggilan penghitung acara (`count-call.ts`, 11 post x 8 putaran, maks 115 permintaan). Satu rantai latar belakang menunggu pergantian hari Pasifik (reset kuota 15.00 WIB), menjalankan uji asap kecil lebih dulu di setiap tahap, dan berhenti pada masalah pertama; lognya `scratchpad/chain.log`. Penilai offline: `count-call-analyze.mjs`.
- 2026-12-09 (lanjutan): penggabungan acara diselidiki offline (`findings.md` 12.7): ada dua jenis, acara yang dikelompokkan ulang sebagai jadwal (turne, rangkaian) dan acara yang hilang; putaran kedua (ambil hitungan terbesar) hanya menolong yang acak; referensi gerbang (modus A) menyembunyikan post yang selalu salah di A. Arm pembedahan `RC8-stage` ditambahkan (RC-facts sama untuk enam dan delapan), dry run lolos; belum dijalankan (kuota).
- 2026-12-09: langkah POC selesai atau keputusan pemilik dicatat; rinciannya di `findings.md` dan `final-prompt-package.md`.
- 2026-12-08 (lanjutan 3): R7 diajukan; pemilik memilih pembedahan RC-stage/RC-facts dulu (setelah reset kuota 2026-12-09). Baris backlog FIND-261208-ja1 (ekstraksi produksi tidak stabil pada post rapuh; `confidenceScore` tidak menandainya) dicatat.
- 2026-12-10 (lanjutan 3): langkah POC selesai atau keputusan pemilik dicatat; rinciannya di `findings.md` dan `final-prompt-package.md`.
- 2026-12-10 (lanjutan 4): langkah POC selesai atau keputusan pemilik dicatat; rinciannya di `findings.md` dan `final-prompt-package.md`.
- 2026-12-10 (lanjutan 5): langkah POC selesai atau keputusan pemilik dicatat; rinciannya di `findings.md` dan `final-prompt-package.md`.
- 2026-12-10 (lanjutan 6): langkah POC selesai atau keputusan pemilik dicatat; rinciannya di `findings.md` dan `final-prompt-package.md`.
- 2026-12-10 (lanjutan 7): atas permintaan pemilik, deteksi seri dan program dari core name dimasukkan ke pekerjaan Event Groups (`epic-11-12-pr-alignment-2026-12-10.md` bagian 3a). Epic: batas dan isi diputuskan sekarang, nomor dan potongan story setelah reslicing. Tidak ada perubahan pada `epics.md`, `sprint-status.yaml` atau cabang PR.
- 2026-12-10 (lanjutan 8): langkah POC selesai atau keputusan pemilik dicatat; rinciannya di `findings.md` dan `final-prompt-package.md`.
- 2026-12-10 (lanjutan 9): langkah POC selesai atau keputusan pemilik dicatat; rinciannya di `findings.md` dan `final-prompt-package.md`.
- 2026-12-10 (lanjutan 10): langkah POC selesai atau keputusan pemilik dicatat; rinciannya di `findings.md` dan `final-prompt-package.md`.
- 2026-12-10 (lanjutan 11): langkah POC selesai atau keputusan pemilik dicatat; rinciannya di `findings.md` dan `final-prompt-package.md`.
- 2026-12-10 (lanjutan 12): langkah POC selesai atau keputusan pemilik dicatat; rinciannya di `findings.md` dan `final-prompt-package.md`.
- 2026-12-10 (lanjutan 13): langkah POC selesai atau keputusan pemilik dicatat; rinciannya di `findings.md` dan `final-prompt-package.md`.
- 2026-12-10 (lanjutan 14): keputusan pemilik: Event Groups dikerjakan lewat rencana sesi ini (`event-groups-plan-2026-12-10.md`), bukan PR 87; bagian PR 87 yang sama nanti ditandai selesai atau dihapus. Mekanisme pengelompokan di prompt utama dan panggilan kedua final; logika deteksi di kode belum final untuk dibangun (bagian 5 rencana itu).
- 2026-12-11 (lanjutan 15): langkah POC selesai atau keputusan pemilik dicatat; rinciannya di `findings.md` dan `final-prompt-package.md`.
- 2026-12-11 (lanjutan 16): langkah POC selesai atau keputusan pemilik dicatat; rinciannya di `findings.md` dan `final-prompt-package.md`.
- 2026-12-11 (lanjutan 17): langkah POC selesai atau keputusan pemilik dicatat; rinciannya di `findings.md` dan `final-prompt-package.md`.
- 2026-12-11 (lanjutan 18): langkah POC selesai atau keputusan pemilik dicatat; rinciannya di `findings.md` dan `final-prompt-package.md`.
- 2026-12-11 (lanjutan 19): langkah POC selesai atau keputusan pemilik dicatat; rinciannya di `findings.md` dan `final-prompt-package.md`.
- 2026-12-11 (lanjutan 20): langkah POC selesai atau keputusan pemilik dicatat; rinciannya di `findings.md` dan `final-prompt-package.md`.
- 2026-12-12 (lanjutan 21): langkah POC selesai atau keputusan pemilik dicatat; rinciannya di `findings.md` dan `final-prompt-package.md`.
- 2026-12-12 (lanjutan 22): langkah POC selesai atau keputusan pemilik dicatat; rinciannya di `findings.md` dan `final-prompt-package.md`.
- 2026-12-12 (lanjutan 23): pemilik **mengizinkan** (1) menjalankan `bmad-correct-course` di sesi Opus baru dengan dokumen ini sebagai masukan (S3) dan (2) penomoran ulang PR 87 dan PR 315 (Event Groups menjadi epic tersendiri dengan nomor baru), serta push cabang dan membuka PR dokumen. Master tidak punya commit baru (cabang 11 di depan, 0 di belakang) saat push.
- 2026-12-10 (lanjutan 2): pemilik memutuskan R7 = gerbang ulang RC8 utuh, R4 v2 (referensi = hitungan terverifikasi), pemeriksa hitungan sebagai arm tambahan (disimulasikan offline dari 88 putaran penghitung yang sudah ada, tanpa permintaan baru) dan konsekuensi RC8 diteruskan ke langkah perencanaan. Jalur bertahap (7+ gambar) tidak dijawab: tetap 6 gambar, tidak terukur. Rencana: `rc-gate-plan.md` bagian 6; penilai: `rc8-gate-analyze.mjs`. Uji asap lolos (1 permintaan, 5 acara, tahap lengkap); gerbang penuh dimulai di latar belakang (88 permintaan, batas keras 120, kunci Gemini baru).
- 2026-12-10 (lanjutan): pemilik memutuskan #3 = 5 acara (seri cabang paralel, final) dan menyetujui dokumen penyelarasan PR 87 dan PR 315: `epic-11-12-pr-alignment-2026-12-10.md` (bentrok nomor Epic, PRD 3.19 dan FR; rencana Event Groups diekstrak; jalur Event Groups ditambahkan di bagian 7). Tidak ada berkas PR diubah.
- 2026-12-08 (lanjutan 2): langkah POC selesai atau keputusan pemilik dicatat; rinciannya di `findings.md` dan `final-prompt-package.md`.
- 2026-12-10: #3 referensi sementara = 5 (kecenderungan pemilik, belum final), #5 = 5. Angka produksi untuk lokasi paralel (`findings.md` 12.12): 64 acara punya 2+ lokasi berbeda dalam satu acara, 105 post sudah dipecah jadi acara bersaudara. PR 87 dan PR 315 diperiksa untuk penyelarasan (bentrok nomor Epic 11, PRD 3.19 dan FR131-FR140 dengan master); belum ada berkas PR yang diubah.
- 2026-12-09 (lanjutan 6): penilaian visual 5 post sisanya (hanya angka, `findings.md` 12.10): #4 = 3, #10 = 1, #11 = 1 yakin; #5 = 5 cukup yakin (gambar ke-7 tidak terkirim); #3 = 5 meragukan (satu merek membuka lima cabang). Koreksi: hitungan tersimpan #3 adalah 5, bukan 3.
- 2026-12-09 (lanjutan 5): pemilik menetapkan referensi #9 = 1 acara dan menyetujui pengukuran offline kapan item jadwal layak jadi sorotan (`findings.md` 12.11): tanda utama tidak membedakan apa pun; dari 4183 acara produksi, 232 punya 2+ baris tahap acara berjudul beda dalam 7 hari, 167 masih berbeda setelah label hari/sesi/nomor dibuang, 77 punya 3+ item. Baris backlog belum ditulis (menunggu keputusan produk).
- 2026-12-08 (lanjutan): W1b selesai (prompt akhir panggilan kedua diukur kecil, lihat `second-call-spec.md`). Gerbang bagian A GAGAL menurut R4 (tercatat di W2); R7 diajukan kembali setelah angka lengkap.
- 2026-12-06 (lanjutan 3): R4 diputuskan (gerbang menolak rilis bila penggabungan diam-diam muncul) dan R5 diputuskan (kunci ID model). Tersisa: R7 (setelah hasil gerbang) dan pekerjaan Claude W1 sampai W6.
- 2026-12-06 (lanjutan 2): R1 dan R2 disetujui; R2 diverifikasi ulang atas permintaan pemilik dan klaim "label tidak ditinjau" dikoreksi (proses eskalasi disengaja); R6 disetujui bersyarat (tes kecil dulu, W2 bertahap); R4 dijawab sebagai pertanyaan (bukan field wajib; dua jenis kegagalan) dan menunggu keputusan; R5 dijelaskan dan menunggu.
- 2026-12-06 (lanjutan): langkah POC selesai atau keputusan pemilik dicatat; rinciannya di `findings.md` dan `final-prompt-package.md`.
- 2026-12-06: draf pertama dari diskusi pemilik dan sesi lokal (kuota 3 sampai 4 story per minggu, POC sebagai kandidat rilis, model lite tetap).
