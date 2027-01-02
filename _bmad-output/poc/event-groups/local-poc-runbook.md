# Prompt: POC lokal Epic 13 (Event Groups), dijalankan berurutan

Shortened.

## Aturan tetap (semua langkah)

- **Produksi hanya baca.** `DATABASE_URL=<URL role backup_ro>` hanya untuk satu perintah itu. Jangan baca `.env.local`, jangan cetak URL-nya. Pakai `runInReadOnlyTransaction` dan `assertRoleBypassesRls` (`apps/backend/src/lib/events/dedup-review-export.ts`).
- **Izin per langkah.** Sebelum menyentuh produksi, jelaskan apa yang dibaca dan apa yang dicetak, lalu tunggu "ya" dari pemilik.
- **Tidak ada tulisan ke produksi**, kecuali di langkah 11, 12 dan 13 yang punya dry run, `--apply` dan izin sendiri.
- **Tidak ada panggilan Gemini.** Tidak ada langkah di sini yang memerlukannya.
- **Repo ini publik.** Nama event, nama akun, caption dan URL post hanya boleh ada di chat dan folder `private/` (gitignored). File yang di-commit hanya berisi angka.
- **Pelabelan.** Saat meminta pemilik melabeli, selalu tampilkan **indeks dan URL post** (CLAUDE.md bagian 5). Label disimpan di `private/`, dan sha256-nya dicatat **sebelum** skor atau keputusan kode dibuka.
- **Skrip.** Taruh di `apps/backend/scripts/` (pola Story 11.32 dan 11.36), dengan tes data fiktif di Postgres lokal yang lulus sebelum dijalankan ke produksi.
- **Hasil.** Setelah tiap langkah, tambahkan ke `_bmad-output/poc/event-groups/findings.md`: nomor langkah, tanggal, angka, keputusan pemilik, sha256 label. Commit di branch `claude/e13-poc`. Jangan buat pull request tanpa diminta (kecuali alur story di langkah 11 dan 12, yang mengikuti CLAUDE.md bagian 6).
