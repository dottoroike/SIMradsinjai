# SIRadSINJAI — Paket Deploy GitHub Pages

Folder ini berisi seluruh berkas statis siap unggah langsung ke repositori GitHub untuk diaktifkan melalui **GitHub Pages**:

- `index.html` — Beranda Eksekutif SIRadSINJAI (Login default: `admin` / `admin`)
- `RadRekap_Modular_1.html` — Modul 1–4 (Rekapitulasi, Pelaporan, Kinerja Staf, Akreditasi)
- `RadRekap_Modular_2.html` — Modul 5–6 (Logistik BHP & Inventaris Alat)
- `RadRekap_Modular_3.html` — Modul 7: Jasa Pelayanan / RadJaspel 🔒 (Login: `jasa` / `radiologi`)
- `RadRekap_Modular_4_Admin.html` — Modul 8: Admin 🔒 (Login: `jasa` / `radiologi` — Google Drive, Bridging SIMRS, Pengaturan RSUD & TTD, Keamanan, Backup/Restore JSON)
- `.nojekyll` — Mencegah GitHub Pages memproses file dengan Jekyll

## Cara Deploy ke GitHub Pages
1. Buat repositori baru di GitHub (mis. `siradsinjai`).
2. Unggah **semua isi folder `github-pages/` ini** ke branch `main` (pastikan `index.html` berada di root repositori).
3. Buka **Settings → Pages → Build and deployment**:
   - Source: **Deploy from a branch**
   - Branch: **`main`** / folder **`/(root)`** → klik **Save**.
4. Tunggu ±1 menit, aplikasi langsung online di `https://<username-github-anda>.github.io/<nama-repo>/`.
