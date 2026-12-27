# SIRadSINJAI — Sistem Informasi Instalasi Radiologi RSUD Sinjai

Aplikasi web modular ringan berbasis **Light Liquid Glass Effect + NumberFlow** untuk Instalasi Radiologi RSUD Sinjai, berjalan 100% di GitHub Pages (PWA Offline + Multi-PC Google Sheets & Drive Sync).

🌐 **Live URL:** `https://dottoroike.github.io/SIMradsinjai/`

## Struktur Modul Ringan (Terpisah)
- `index.html` — **Beranda Eksekutif** (fokus khusus data **Bulan Ini**, **Minggu Ini**, **Hari Ini**, & **Jaga Hari Ini**, Light Liquid Glass, NumberFlow, Mode TV Wallboard, Command Palette `Ctrl+K`)
- `RadRekap_Modular_1.html` — **Modul 1 (Rekapitulasi SIMRS & RL 3.8)** & **Modul 2 (Pelaporan & Grafik Dinamis)** *(terpisah dari Modul 3–4 agar cepat & ringan)*
- `RadRekap_Modular_34.html` — **Modul 3 (Kinerja Staf, Absensi & Jadwal Jaga)** & **Modul 4 (Akreditasi STARKES / KARS & Vault PDF)**
- `RadRekap_Modular_2.html` — **Modul 5 (Logistik BHP, Inventaris Alat ASPAK & Generator QR Label Offline)**
- `RadRekap_Modular_3.html` — **Modul 6 (Jasa Pelayanan / RadJaspel Zero-Sum 3P 🔒)** *(tersembunyi pada login biasa)*
- `RadRekap_Modular_4_Admin.html` — **Modul 7 (Admin: Google Drive, Bridging SIMRS, Sync Multi-PC & Manajemen Seluruh Password 🔒)** *(tersembunyi pada login biasa)*
- `sirad-liquid-glass.css` & `sirad-ui.js` — Tema dasar **Light Liquid Glass**, **NumberFlow** lintas modul, transisi halaman halus (`View Transitions` + progress bar), & role visibility guard

## Akses Login & Hak Akses
- **Login Operasional (Default):** `admin` / `admin` → menampilkan 5 modul operasional (Modul Jasa & Admin disembunyikan di Beranda, navbar, dan pencarian `Ctrl+K`).
- **Login Superadmin (Default):** `admin` / `superadmin` → memunculkan **Modul 6 Jasa 🔒** dan **Modul 7 Admin 🔒** di seluruh web.
- Seluruh username & password (Beranda Operasional, Superadmin, Jasa, dan Admin) dapat diubah langsung melalui **Modul 7 Admin → Tab 4 (Keamanan & Sandi)**.
