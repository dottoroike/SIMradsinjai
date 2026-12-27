# SIRadSINJAI — Sistem Informasi Instalasi Radiologi RSUD Sinjai

Aplikasi web terpadu Instalasi Radiologi **RSUD Sinjai** siap pakai (Static Web App + PWA + Sinkronisasi Multi-PC Google Sheets & Drive).

🌐 **Live GitHub Pages:** `https://dottoroike.github.io/SIMradsinjai/`

## Daftar Modul & Fitur
- **Beranda (`index.html`)** — Desain *Glassmorphism* + *NumberFlow* + 10 Tema Ambient Mood, Jam & Shift Aktif *Real-Time*, Mini Grafik Tren 7 Hari & Komposisi Modalitas, **Command Palette (`Ctrl+K`)**, **Mode TV / Wallboard Ruang Radiologi**, **PWA** (bisa di-install ke HP/Desktop & berjalan *offline*), dan Radar Operasional Harian.
- **Modul 1–4 (`RadRekap_Modular_1.html`)** — Rekapitulasi SIMRS & RL 3.8, Pelaporan Grafik & PDF Kop, Kinerja Staf & Jadwal Jaga, dan Akreditasi STARKES.
- **Modul 5–6 (`RadRekap_Modular_2.html`)** — Logistik BHP/Kontras (FEFO) dan Inventaris Alat Medis ASPAK (PM & Downtime).
- **Modul 7 (`RadRekap_Modular_3.html`)** — Jasa Pelayanan (*RadJaspel Zero-Sum 3P*) 🔒.
- **Modul 8 Admin (`RadRekap_Modular_4_Admin.html`)** — Pusat Google Drive & Vault, Bridging SIMRS, Profil RSUD & Penandatangan PDF, Keamanan, Backup/Restore JSON, dan **Tab 6: Sync Multi-PC (Google Apps Script → Google Sheets & Drive)** 🔒.
- **Modul 9 Klinis & Proteksi Radiasi (`RadRekap_Modular_5_Klinis.html`)**:
  1. **QR Code Label Alat Medis & BHP** (generator QR 100% *offline*, cetak stiker A4, & tampilan inspeksi mobile saat di-scan)
  2. **Kalkulator eGFR (CKD-EPI 2021 / Cockcroft-Gault) & Dosis Media Kontras IV** + *checklist* skrining keselamatan pasien
  3. **Monitoring Dosis Radiasi TLD & NBD BAPETEN** (grafik ambang investigasi 6 mSv & NBD 20 mSv/tahun + export CSV/laporan PPR)
  4. **Generator Surat Dinas Berkepala Kop RSUD Sinjai** (Berita Acara Downtime Alat, Surat Usulan BHP/Kontras, Ringkasan Eksekutif Bulanan)

## Sinkronisasi Multi-PC Gratis (Google Apps Script)
Lihat file `google-apps-script/Code.gs` atau buka **Modul 8 Admin 🔒 → Tab 6 (`Sync Multi-PC`)** untuk menyalin skrip dan menghubungkan komputer loket, ruang operator, ruang dokter, dan HP kepala instalasi ke 1 Google Sheets & folder Google Drive RSUD Sinjai secara gratis.

## Kredensial Default
- **Beranda:** `admin` / `admin`
- **Modul 7 Jasa 🔒 & Modul 8 Admin 🔒:** `jasa` / `radiologi`
