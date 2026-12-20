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
   - `setupCommands()` — memperbarui daftar perintah `/` (termasuk `/hapusfund` dan `/cekemail`).
   - `refreshDashboard()` — memperbarui header sheet menjadi `ARCA` (sheet `BINBIN FINANCE` lama tetap dikenali otomatis).

---

## Fitur v2.1.0: Auto-Baca Gmail & Rekonsiliasi Per Kantong

### 1. Rekonsiliasi Saldo Per Kantong + Snapshot
- **Mini App**: tap tombol **`Sesuaikan`** di kartu **Kas Utama** (Ringkasan). Daftar kantongmu (`wondr`, `Jago`, `BSI`, `DANA`, `GoPay`, `ShopeePay`, `Tunai`, dll.) tersimpan dengan nilai terakhir, dijumlahkan otomatis beserta selisihnya.
- **Bot Telegram**:
  - `/sesuaikan wondr 500k, jago 350k, tunai 100k` *(menjumlahkan + simpan snapshot)*
  - `/sesuaikan 500k + 300k + 125.500` *(penjumlahan cepat tanpa kalkulator)*
  - `/sesuaikan 1.500.000 alasan koreksi` *(format lama tetap didukung)*

### 2. Aktivasi Auto-Baca Email Transaksi Gmail (wondr, Jago, BSI, Flip, Deposit Pluang)
1. Buka **Editor Apps Script** → pilih fungsi **`setupGmailSync`** → klik **Run**.
2. Setujui izin **Gmail** (`GmailApp`) saat popup otorisasi Google muncul.
3. Trigger otomatis berjalan **tiap 10 menit**, menandai email yang sudah diproses dengan label `Arca/Processed`, dan mengirim **kartu konfirmasi 1-tap** ke Telegram (`Needs` / `Wants` / `Pemasukan` / `Setor Investasi` / `Abaikan`).
   - Deposit Rupiah ke Pluang (`PLUANG-KKI-DEPO`) dideteksi sebagai **Setor Investasi**.
   - Email pembelian saham/ETF USD dari Pluang diabaikan agar tidak terhitung dobel.
   - Untuk cek manual kapan saja, ketik **`/cekemail`** di chat bot.
   - Untuk mematikan trigger sementara, jalankan **`disableGmailSync()`**.

### 3. Opsional: Auto-Forward dari Gmail Ke-2
Jika ada rekening/e-wallet yang memakai akun Gmail ke-2 dan tidak ingin memindahkan emailnya:
1. Di **Gmail akun ke-2**, buka **Settings → Forwarding and POP/IMAP → Add a forwarding address** → masukkan Gmail akun ke-1 lalu konfirmasi.
2. Buat **Filter** untuk pengirim bank (`from:(jago.com OR bni.co.id OR bankbsi.co.id OR flip.id)`) → centang **Forward it to** Gmail akun ke-1 (opsional: *Skip the Inbox* + *Apply label*).
