# SIRadSINJAI — Sistem Informasi Instalasi Radiologi RSUD Sinjai

Aplikasi web terpadu Instalasi Radiologi **RSUD Sinjai** siap pakai (Static Web App + PWA + Sinkronisasi Multi-PC Google Sheets & Drive).

🌐 **Live GitHub Pages:** `https://dottoroike.github.io/SIMradsinjai/`

## Daftar 7 Modul Terintegrasi
- **Beranda (`index.html`)** — Desain *Glassmorphism* + *NumberFlow* + 10 Tema Ambient Mood, Jam & Shift Aktif *Real-Time*, Mini Grafik Tren (**Per Tanggal** | **Per Bulan**) & Komposisi Modalitas tersinkron dari Modul 1, **Command Palette (`Ctrl+K`)**, **Mode TV / Wallboard Eksekutif**, **PWA**, dan Radar Operasional Harian.
- **Modul 1–4 (`RadRekap_Modular_1.html`)** — Rekapitulasi SIMRS & RL 3.8, Pelaporan Grafik & PDF Kop, Kinerja Staf & Jadwal Jaga, dan Akreditasi STARKES.
- **Modul 5 — Logistik & Inventaris Terpadu (`RadRekap_Modular_2.html`)** — Logistik BHP/Kontras (FEFO & Suhu B3), Inventaris Alat Medis ASPAK (PM & Downtime), serta **Generator QR Label Alat & BHP** (*offline* ISO-18004, buat QR kustom, unduh PNG, cetak stiker A4, & tampilan inspeksi *scan* HP).
- **Modul 6 — Jasa Pelayanan (`RadRekap_Modular_3.html`)** — RadJaspel Zero-Sum 3P 🔒.
- **Modul 7 — Admin (`RadRekap_Modular_4_Admin.html`)** — Google Drive & Vault, Bridging SIMRS, Profil RSUD & TTD PDF, **Pusat Manajemen Seluruh Password Web (Beranda, Jasa & Admin)**, Backup/Restore JSON, dan **Sync Multi-PC (Google Apps Script → Sheets & Drive)** 🔒.

## Kredensial Default (Semua Dapat Diubah di Modul Admin → Tab 4 Keamanan & Sandi)
- **Beranda:** `admin` / `admin`
- **Modul 6 Jasa 🔒 & Modul 7 Admin 🔒:** `jasa` / `radiologi`
