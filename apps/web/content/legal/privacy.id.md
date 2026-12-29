---
title: Kebijakan Privasi
lastUpdated: 2026-12-28
---

Kebijakan ini menjelaskan data pribadi apa yang dikumpulkan FestDaily ("kami"), untuk apa, siapa yang menerimanya, dan pilihan apa yang Anda miliki. Kebijakan ini disusun dengan memperhatikan Undang-Undang Nomor 27 Tahun 2022 tentang Pelindungan Data Pribadi. [Syarat Layanan](/terms) kami berlaku atas penggunaan FestDaily.

## 1. Data yang Anda berikan

- **Akun.** Saat Anda masuk dengan Google, kami menerima nama, alamat email, dan tautan foto profil Anda. Kami tidak pernah menerima kata sandi Google Anda.
- **Pilihan dan aktivitas Anda.** Favorit, acara yang ditambahkan ke kalender, akun yang diikuti (khusus moderator), suara (vote) untuk akun, lokasi tersimpan (nama, koordinat, dan radius), laporan, koreksi, tautan unggahan yang Anda kirim untuk koreksi berbantuan AI, widget beserta domainnya, pengaturan, serta filter AI yang Anda simpan sebelumnya, termasuk teks yang Anda ketik (pembuatan filter baru sedang dijeda). Saat Anda meminta dikabari ketika fitur yang diumumkan sudah jadi, kami menyimpan fitur mana itu dan kapan Anda memintanya.
- **Riwayat dilihat.** Selama "Simpan riwayat dilihat" menyala (menyala secara bawaan), kami mencatat acara mana yang Anda buka dan tingkat baca untuk tiap acara (0 saat Anda membukanya, 1 setelah acara terbuka di layar minimal 5 detik, 2 setelah 10 detik di layar; bukan waktu persisnya), supaya Anda bisa menemukannya lagi di halaman Riwayat dilihat. Pengguna lain tidak dapat melihatnya, dan halaman Riwayat dilihat dikecualikan dari rekaman sesi, tetapi analitik penggunaan pada bagian 2 tetap dapat mencatat bahwa Anda membuka halaman sebuah acara. Anda bisa mematikannya di halaman Pengaturan privasi dan menghapusnya di sana atau di halaman Riwayat dilihat.
- **Zona waktu.** Diambil dari peramban Anda saat Anda masuk.
- **Kunci API Gemini (khusus moderator).** Disimpan dalam keadaan terenkripsi. Kami hanya menampilkan empat karakter terakhirnya.

## 2. Data yang dikumpulkan secara otomatis

- **Analitik penggunaan.** Kami menggunakan PostHog, termasuk saat Anda belum masuk. PostHog merekam halaman yang dikunjungi, klik, detail perangkat dan peramban, alamat IP beserta perkiraan lokasi yang diturunkan darinya, serta tindakan seperti menerapkan filter, termasuk kata yang Anda cari. PostHog dapat merekam tayangan ulang sesi Anda. Nomor kontak yang Anda tampilkan dikecualikan dari analitik dan tayangan ulang. Setelah Anda masuk, data ini dikaitkan dengan pengenal akun Anda. Kaitan itu dapat tetap ada di peramban tersebut setelah Anda keluar, sampai Anda menghapus penyimpanan peramban. Analitik yang sama juga berjalan di dalam widget FestDaily yang disematkan di situs web lain.
- **Perlindungan dari penyalahgunaan dan log.** Server kami menyimpan log teknis. Untuk membatasi penyalahgunaan, kami menyimpan bentuk acak (keyed hash) dari alamat IP Anda selama beberapa hari.
- **Lokasi Anda saat ini.** Hanya jika Anda mengizinkan peramban membagikannya. Lokasi dipakai di perangkat Anda untuk menampilkan jarak. Lokasi dikirim ke server kami saat Anda memfilter acara di sekitar posisi Anda, dan dalam hal ini tidak kami simpan, serta saat Anda memakainya untuk membuat lokasi tersimpan atau lokasi bawaan: kami mencari alamatnya lewat Geoapify, menyimpan hasil pencarian itu dalam cache, dan, jika Anda menyimpannya, menyimpan lokasi tersebut di akun Anda.
- **Notifikasi (khusus moderator).** Jika Anda mengaktifkan notifikasi push, kami menyimpan token notifikasi perangkat Anda.

## 3. Data dari unggahan publik di media sosial

Kami mengumpulkan unggahan publik dari akun publik yang diikuti moderator kami, termasuk nama akun, bio, teks unggahan, gambar, dan tautan. Kami juga mengambil satu unggahan publik saat moderator mengirim tautannya kepada kami. Kami mengambil informasi acara dengan Google Gemini, dan memakainya untuk memeriksa jenis suatu akun serta dari mana akun itu biasanya mengunggah. Tim kami juga memeriksa ulang dan mengoreksi acara dengan Claude dari Anthropic, memakainya untuk mengambil informasi acara yang tidak berhasil diselesaikan pemrosesan otomatis kami, serta memakainya untuk membantu memutuskan hal moderasi seperti laporan, jenis akun, dan lokasi bawaan. Data ini dapat memuat data pribadi penyelenggara serta orang yang tampak atau disebut dalam unggahan. Kami membatasinya sebagai berikut:

- Secara bawaan, wajah yang terdeteksi dalam gambar diburamkan sebelum gambar dikirim ke Gemini pada pemrosesan otomatis dan sebelum kami menyimpan gambar mini (thumbnail). Deteksi bisa melewatkan sebagian wajah. Saat tim kami memeriksa ulang suatu acara, atau memakai Claude untuk membaca unggahan yang tidak berhasil diselesaikan pemrosesan otomatis kami, gambar asli dapat dipakai. Jika moderator kami mengaktifkan penyimpanan gambar untuk suatu akun, gambar asli dari unggahan yang dikumpulkan lewat akun itu disimpan tanpa diburamkan.
- Nomor telepon atau WhatsApp yang dipublikasikan penyelenggara untuk pendaftaran dijadikan entri kontak yang hanya dipakai untuk tujuan itu, dan entri tersebut dihapus satu hari setelah acara berakhir. Nomor yang sama masih dapat ada di teks unggahan yang tersimpan, lihat butir berikutnya. Kami berupaya menghapus nomor seluler pribadi lainnya.
- Teks unggahan yang tersimpan dan tertaut ke acara dihapus 30 hari setelah acara terakhir di antaranya berakhir. Teks unggahan tanpa acara tertaut atau tanpa tanggal acara, salinan mentah dari proses pengumpulan, dan salinan unggahan yang gagal diproses saat ini belum punya masa penghapusan otomatis.

Jika unggahan, nomor, nama, atau gambar Anda tampil dan Anda ingin menghapusnya, kirim email ke <festdailyapps@gmail.com>.

## 4. Untuk apa data digunakan

- Menyediakan Layanan yang Anda minta: masuk, daftar dan pengaturan Anda, serta menampilkan dan memfilter acara, dan riwayat dilihat Anda.
- Mengabari Anda ketika fitur yang Anda tanyakan sudah jadi.
- Mengirim kepada moderator notifikasi push tentang acara baru dari akun yang mereka ikuti dan tentang pekerjaan ekstraksi yang mereka jalankan, serta email tentang kuota kunci API mereka.
- Menjaga keamanan Layanan dan mencegah penyalahgunaan.
- Memahami cara Layanan digunakan dan meningkatkannya.
- Memenuhi kewajiban hukum.

Kami mendasarkan pemrosesan pada pelaksanaan perjanjian dengan Anda, kepentingan yang sah, kewajiban hukum, dan, jika Anda memberikannya (misalnya untuk lokasi atau notifikasi push), persetujuan Anda.

## 5. Siapa yang menerima data

Kami tidak menjual data pribadi Anda. Penyedia berikut memproses data untuk menjalankan Layanan:

- **Google** untuk masuk akun, AI Gemini, dan pengiriman notifikasi push (Firebase). Permintaan ke Gemini dibuat dengan kunci API moderator, atau dengan kunci kami jika tidak ada kunci tersebut yang tersedia.
- **Anthropic**: tim kami memakai Claude untuk memeriksa ulang dan mengoreksi acara, untuk mengambil informasi acara yang tidak berhasil diselesaikan pemrosesan otomatis kami, serta untuk membantu memutuskan, atau memutuskan, hal moderasi. Teks dan gambar unggahan, informasi akun publik, serta alasan dan teks laporan (bukan siapa pengirimnya) dikirim kepadanya.
- **Supabase** untuk basis data dan autentikasi.
- **GitHub** untuk menjalankan pencadangan basis data dan uji pemulihannya, serta tugas moderasi. Data moderasi dienkripsi di log tugas tersebut.
- **Amazon Web Services** untuk server, penyimpanan berkas, email, dan enkripsi kunci.
- **Vercel** untuk hosting situs web.
- **PostHog** untuk analitik dan tayangan ulang sesi.
- **Geoapify** untuk peta dan pencarian alamat. Alamat dan posisi peta yang Anda cari dikirim ke Geoapify, dan hasilnya disimpan sementara (cache).
- **Apify** dan **Bright Data** untuk mengumpulkan unggahan publik. Mereka tidak menerima data akun Anda.

Sebagian konten dimuat dari atau dibuka di layanan lain yang memiliki kebijakannya sendiri: unggahan Instagram yang disematkan, Google Maps, Google atau Outlook Calendar, dan WhatsApp. Menambahkan acara ke kalender tidak memberi kami akses ke kalender Anda.

Moderator, dan alat AI yang mereka jalankan, dapat melihat laporan, koreksi, dan informasi terkait untuk meninjaunya. Kami dapat mengungkapkan data jika diwajibkan hukum.

## 6. Cookie dan penyimpanan di perangkat Anda

- Cookie yang menjaga Anda tetap masuk, dan cookie berumur pendek yang dipakai selama proses masuk.
- Cookie yang mengingat pilihan bahasa Anda.
- Cookie dan penyimpanan lokal analitik PostHog.
- Penyimpanan lokal untuk preferensi seperti keadaan bilah sisi dan jawaban Anda atas ajakan pemasangan aplikasi dan izin lokasi.
- Service worker untuk notifikasi push dan untuk menyimpan sementara skrip sematan Instagram.

Anda dapat memblokir atau menghapusnya lewat peramban. Akibatnya, fitur masuk mungkin tidak berfungsi.

## 7. Berapa lama data disimpan

- Data akun disimpan selama Anda memiliki akun.
- Item yang Anda hapus, seperti favorit, akun yang diikuti, lokasi tersimpan, atau kunci API, dinonaktifkan dan dapat tetap berada di basis data kami sampai Anda meminta kami menghapusnya.
- Permintaan untuk dikabari ketika fitur yang diumumkan sudah jadi disimpan sampai Anda mematikan sakelarnya, yang menghapusnya, atau sampai akun Anda dihapus.
- Entri riwayat dilihat dihapus 90 hari setelah Anda terakhir membuka acaranya, beserta tingkat bacanya. "Hapus semua" menghapus entri yang tersimpan seketika. Mematikan riwayat menghentikan entri baru. Ini tidak bergantung pada pengaturan lain.
- Entri kontak pendaftaran dihapus satu hari setelah acara berakhir.
- Teks unggahan yang tertaut ke acara dihapus 30 hari setelah acara terakhir di antaranya berakhir. Bagian 3 menyebut teks yang belum punya masa penghapusan otomatis.
- Cadangan basis data dihapus setelah 30 hari.
- Gambar acara yang tersimpan dan log server saat ini belum punya masa penghapusan otomatis.

## 8. Keamanan

Data dikirim melalui koneksi terenkripsi, kunci API dienkripsi saat disimpan, dan akses dibatasi. Tidak ada sistem yang sepenuhnya aman. Jika terjadi kebocoran yang memengaruhi data Anda, kami akan memberi tahu Anda sesuai ketentuan hukum.

## 9. Pemrosesan di luar Indonesia

Penyedia kami memproses data di luar Indonesia, termasuk di Amerika Serikat.

## 10. Hak Anda

Anda dapat meminta akses, perbaikan, penghapusan, atau salinan data pribadi Anda, membatasi atau mengajukan keberatan atas pemrosesannya, dan menarik persetujuan. Anda dapat menghapus riwayat dilihat Anda sendiri kapan saja (halaman Pengaturan privasi atau halaman Riwayat dilihat). Saat ini belum ada fitur hapus akun atau ekspor data mandiri, jadi kirim permintaan Anda ke <festdailyapps@gmail.com> dari alamat email akun Anda. Kami akan menjawab dalam jangka waktu yang diwajibkan hukum.

Anda juga dapat mengadu kepada lembaga pelindungan data pribadi yang berwenang. Hukum lain yang berlaku bagi Anda, seperti GDPR, dapat memberi Anda hak tambahan.

## 11. Anak-anak

Jika Anda berusia di bawah 18 tahun, gunakan FestDaily hanya dengan izin orang tua atau wali. Orang tua atau wali dapat meminta kami menghapus data anak.

## 12. Perubahan kebijakan

Jika kami mengubah kebijakan ini, kami memperbarui tanggal di bagian atas halaman ini. Kebijakan ini tersedia dalam bahasa Inggris dan bahasa Indonesia. Jika kedua versi berbeda, versi bahasa Indonesia yang berlaku.

## 13. Kontak

Pertanyaan dan permintaan terkait privasi: <festdailyapps@gmail.com>.
