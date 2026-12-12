# Arca

Aplikasi pencatatan keuangan pribadi berbasis 3 layer:
1. **Google Sheets + Apps Script (`apps-script/Code.gs`)** — ledger *append-only* (`Transactions`), proyeksi saldo/budget/fund/utang, tutup buku otomatis tanggal 2, serta webhook Telegram Bot dan API Mini App.
2. **Telegram Bot** — input transaksi cepat dengan bahasa natural (`makan 15k`, `gajian 2jt`, `hapus fund kursi`, `/edit kopi 20k`).
3. **Telegram Mini App (`miniapp/index.html`)** — dashboard interaktif *dark mode* (font Urbanist) yang di-host di GitHub Pages.

---

## Pengembangan Lokal & Testing

- **Jalankan unit test Apps Script**:
  ```bash
  npm test
  ```
- **Pratinjau Mini App secara lokal (tanpa Telegram)**:
  Jalankan static server di folder `miniapp/` lalu buka `?demo=1`:
  ```bash
  npx serve miniapp
  # buka http://localhost:3000/?demo=1
  ```

---

## Panduan Setup GitHub + `clasp` + GitHub Actions

Agar setiap `git push` ke branch `main` otomatis:
1. Menjalankan `npm test`
2. Deploy `miniapp/` ke **GitHub Pages**
3. Push & update deployment **Google Apps Script** secara remote (URL `/exec` tetap sama)

Ikuti langkah berikut sekali saja:

### 1. Buat Repository GitHub Baru (`arca`)
Disarankan **Private** jika kamu menyimpan monorepo di satu tempat (atau Public jika ingin GitHub Pages gratis pada akun Free — tidak ada secret di repo ini karena semua secret disimpan di Script Properties Google dan GitHub Secrets).

```bash
git remote add origin https://github.com/<USERNAME>/arca.git
git push -u origin main
```

### 2. Aktifkan GitHub Pages
1. Buka repo di GitHub → **Settings** → **Pages**.
2. Pada **Build and deployment → Source**, pilih **GitHub Actions**.

### 3. Hubungkan `clasp` ke Apps Script yang Sudah Ada
1. Aktifkan **Google Apps Script API** di: <https://script.google.com/home/usersettings>.
2. Login `clasp` dari terminal:
   ```bash
   npx @google/clasp login
   ```
   Perintah ini akan membuat file `~/.clasprc.json`.
3. Ambil **Script ID** dari URL/Settings proyek Apps Script milikmu, lalu buat `.clasp.json` lokal (sudah masuk `.gitignore`):
   ```bash
   cp .clasp.json.example .clasp.json
   # isi scriptId dengan Script ID milikmu
   ```
4. Ambil **Deployment ID** Web App yang sedang aktif (agar URL `/exec` tidak berubah saat update):
   ```bash
   npx @google/clasp deployments
   ```
   Catat ID deployment Web App yang berakhiran `/exec` (biasanya diawali `AKfycb...`, bukan `@HEAD`).

### 4. Tambahkan GitHub Actions Secrets
Buka repo GitHub → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**, lalu isi 3 secret berikut:
- `SCRIPT_ID`: Script ID Apps Script kamu.
- `DEPLOYMENT_ID`: Deployment ID Web App yang sedang dipakai (dari `clasp deployments`).
- `CLASP_RC_JSON`: seluruh isi file `~/.clasprc.json` (copy-paste mentah dalam bentuk JSON).

### 5. Update URL Mini App & Command Bot (Sekali Setelah Deploy Pertama)
Setelah workflow `Deploy Arca` selesai hijau:
1. Cek URL GitHub Pages baru (mis. `https://<username>.github.io/arca/`).
2. Di **Google Apps Script → Project Settings → Script Properties**, ubah `MINIAPP_URL` ke URL GitHub Pages baru tersebut (tanpa `?` atau `#`).
3. Jalankan fungsi berikut sekali dari editor Apps Script:
   - `activateMiniApp()` — memperbarui tombol **Dashboard** di bot Telegram.
   - `setupCommands()` — memperbarui daftar perintah `/` (termasuk `/hapusfund`).
   - `refreshDashboard()` — memperbarui header sheet menjadi `ARCA` (sheet `BINBIN FINANCE` lama tetap dikenali otomatis).
