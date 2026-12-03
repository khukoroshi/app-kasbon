# Arsitektur Aplikasi — Warung Kasbon

## A. Document Information

| Field | Nilai |
|---|---|
| Nama project | Warung Kasbon |
| Nama dokumen | Arsitektur Aplikasi (ARCHITECTURE) |
| Status dokumen | **Draft / living document** — mendokumentasikan kondisi saat ini dan arah target; target belum diimplementasikan |
| Versi | 1.0 |
| Tanggal | 2026-12-02 |
| Commit referensi | `602b31b` (`fix(mobile): resolve StatusBar type error`) |
| Bahasa | Indonesia (istilah teknis dalam English) |
| Cakupan | `mobile/` dan `backend/` |

### Sumber dokumentasi

- [`AGENTS.md`](../AGENTS.md) — aturan pengembangan, batasan, dan workflow agent.
- [`docs/adr/ADR-001-local-storage.md`](adr/ADR-001-local-storage.md) — keputusan arsitektur penyimpanan yang **disetujui**.
- [`docs/PROGRESS.md`](PROGRESS.md) — status implementasi dan roadmap.
- [`docs/SQLITE-FEASIBILITY.md`](SQLITE-FEASIBILITY.md) — analisis kelayakan, rencana, dan hasil spike `expo-sqlite`; **spike terisolasi, bukan implementasi produksi**.
- [`docs/PRD.md`](PRD.md) — **masih berstatus Draft v0.1**; requirement di dalamnya belum final.
- Source code `mobile/` dan `backend/` — diverifikasi langsung, bukan dari nama file.

### Legenda label

Dokumen ini membedakan secara tegas:

| Label | Arti |
|---|---|
| **(Current)** | Benar-benar ada di repository saat ini. |
| **(Approved)** | Sudah disetujui di ADR-001/`AGENTS.md`, belum tentu diimplementasikan. |
| **(Target)** | Arah implementasi yang mengikuti keputusan yang disetujui. |
| **(Proposed)** | Usulan teknis yang **belum** disetujui. |
| **(Open)** | Belum diputuskan; jangan dianggap final. |

> ADR-001 adalah bukti **keputusan**, bukan bukti implementasi. PRD masih draft, sehingga requirement-nya belum final.

---

## B. Architectural Overview

### B.1 Tujuan arsitektur

Menyediakan aplikasi pencatatan kasbon yang:

1. Tetap berfungsi tanpa internet di Android.
2. Menyimpan data keuangan secara persisten dan aman dari kehilangan senyap.
3. Menghasilkan saldo yang dapat direproduksi dari riwayat transaksi.
4. Cukup sederhana untuk dipelajari oleh developer pemula dan dirawat oleh satu orang.
5. Dapat dikembangkan ke inventori dan fitur warung lain tanpa mengganti fondasi penyimpanan.

### B.2 Prinsip arsitektur

| Prinsip | Status | Konsekuensi |
|---|---|---|
| Offline-first: data operasional utama ada di perangkat | (Approved) | Backend tidak boleh menjadi syarat untuk mencatat transaksi. |
| Android adalah platform operasional utama | (Approved) | Verifikasi perilaku dilakukan di Android lebih dulu. |
| Web adalah platform pendukung (development/demo/portofolio) | (Approved) | Kompatibilitas Web belum terverifikasi dan tidak boleh diklaim. |
| Local storage sebagai sumber data operasional | (Target) | `expo-sqlite` menjadi database utama aplikasi. |
| Ledger sebagai sumber kebenaran saldo | (Approved) | Saldo dihitung dari entri ledger, bukan field mutable. |
| Uang dalam integer Rupiah | (Approved) | Tidak ada floating point untuk menyimpan uang. |
| Raw SQL, tanpa ORM | (Approved) | Query terlihat langsung; mapping row dilakukan manual. |
| Migrasi database berversi | (Approved) | Perubahan skema harus dapat di-upgrade tanpa kehilangan data. |
| Sederhana dan bertahap | (Approved) | Hindari abstraksi/pattern yang belum dibutuhkan. |
| Sync nonaktif sampai prasyarat terpenuhi | (Approved) | Backend tidak menjadi jalur data aktif saat ini. |

### B.3 Gambaran sistem

Repository berisi **dua project independen**:

- `mobile/` — aplikasi Expo React Native yang menjadi alat operasional.
- `backend/` — Express API yang saat ini berperan sebagai prototipe peer sinkronisasi.

Tidak ada root `package.json`, tidak ada lockfile bersama, dan tidak ada kode yang dibagi (shared package) antara keduanya.

### B.4 Ringkasan current vs target

| Area | (Current) | (Target / Approved) |
|---|---|---|
| Penyimpanan lokal | In-memory `Map`; data hilang saat reload | `expo-sqlite` persisten (Approved; spike ada, produksi belum) |
| Saldo | Field `current_balance` yang diubah langsung | Dihitung dari ledger (Approved, belum ada) |
| Uang | `number` di mobile; `REAL` di backend | Integer Rupiah (Approved) |
| Demo data | Auto-seed saat kosong | Opt-in saja (Approved) |
| Migrasi | Tidak ada | Berversi (Approved) |
| Sync | Tombol manual, tidak aman | Nonaktif/tergerbang (Approved) |
| Autentikasi backend | Tidak ada | Wajib sebelum eksposur/sync (Target) |
| Test | Tidak ada | Diperlukan, tooling belum disetujui (Proposed) |
| Web | Metro + spike SQLite berjalan di Chrome/localhost | Hosting produksi dan browser lain harus diverifikasi (Approved) |

> **Penting:** aplikasi belum aman untuk data keuangan nyata. Lihat §O.

---

## C. System Context

### C.1 Aktor dan komponen

| Aktor/Komponen | Peran |
|---|---|
| Anggota keluarga (3 orang, shift berbeda) | Pengguna operasional aplikasi mobile. |
| Pemilik/developer | Pengguna sekaligus pengembang dan pemilik data. |
| Mobile app (`mobile/`) | Mencatat pelanggan, kasbon, pembayaran; menampilkan saldo. |
| Local storage | Saat ini in-memory; target `expo-sqlite`. |
| Backend API (`backend/`) | Prototipe endpoint sync dan ringkasan dashboard. |
| Database backend | SQLite `backend/data/warung_cloud.db` (dilacak Git). |
| WhatsApp | Dibuka melalui `Linking` ke `wa.me`; bukan integrasi API. |
| Expo Go / Metro | Tooling development; bukan komponen produksi. |

### C.2 Diagram konteks (current)

```mermaid
flowchart LR
    U["Anggota keluarga<br/>3 orang, shift berbeda"] --> M["Mobile app<br/>Expo React Native"]
    M --> L["LocalDatabase<br/>in-memory Map"]
    M -.->|HTTP manual, belum aman| B["Backend API<br/>Express"]
    B --> D["SQLite backend<br/>warung_cloud.db"]
    M --> W["WhatsApp<br/>via Linking wa.me"]
    G["Expo Go / Metro"] -.->|development| M
```

Catatan:

- Garis putus-putus ke backend menunjukkan jalur yang ada tetapi **tidak boleh diandalkan**.
- Tidak ada cloud service, payment gateway, atau layanan eksternal lain di source.

---

## D. Current Architecture — Implementasi Saat Ini

### D.1 Mobile Application

#### D.1.1 Struktur

```text
mobile/
├── App.tsx                 # root component, state, screen switch, modal pelanggan
├── index.js                # registerRootComponent(App)
├── app.json                # konfigurasi Expo
├── package.json
├── tsconfig.json           # extends expo/tsconfig.base, strict: true
└── src/
    ├── components/
    │   ├── FastNumpad.tsx
    │   └── QuickChips.tsx
    ├── database/
    │   └── sqlite.ts       # LocalDatabase (in-memory)
    ├── screens/
    │   ├── DashboardScreen.tsx
    │   ├── QuickDebtScreen.tsx
    │   └── PaymentScreen.tsx
    ├── services/
    │   ├── syncEngine.ts
    │   └── whatsapp.ts
    └── types/
        └── index.ts
```

#### D.1.2 Entry point

- `index.js` memanggil `registerRootComponent(App)`.
- `App.tsx` memegang state aplikasi: `loading`, `customers`, `stats`, `activeScreen`, `selectedCustomerId`, `selectedPaymentCustomer`, dan state modal pelanggan.
- `loadData()` memanggil `localDb.init()`, `getCustomers()`, dan `getSummaryStats()` setiap kali data dimuat ulang.

#### D.1.3 Screen dan navigation

Navigation memakai **state-based switch**, bukan navigation library:

```tsx
const [activeScreen, setActiveScreen] =
  useState<'DASHBOARD' | 'QUICK_DEBT' | 'PAYMENT'>('DASHBOARD');
```

| Screen | Tanggung jawab (current) |
|---|---|
| `DashboardScreen` | Header toko, total piutang, tombol catat kasbon/tambah pelanggan, pencarian, daftar pelanggan, tombol bayar/tagih WA, tombol sync manual. |
| `QuickDebtScreen` | Pilih pelanggan, input nominal via numpad, catatan + quick chips, simpan kasbon, tawaran kirim nota WA. |
| `PaymentScreen` | Info saldo, pilih metode (CASH/TRANSFER/QRIS), input nominal, bayar penuh, simpan pembayaran, tawaran bukti WA. |

Tidak ada handling tombol back Android, deep link, atau navigasi berbasis URL.

#### D.1.4 Component

| Component | Perilaku |
|---|---|
| `FastNumpad` | Tombol cepat +5rb/+10rb/+20rb/+50rb/+100rb, digit 0–9, clear, delete. |
| `QuickChips` | Chip barang: Beras, Minyak, Telur, Gula, Kopi, Rokok, Gas 3kg, Galon, Mie Instan, Sabun. Hanya menambahkan teks catatan; **bukan** inventori. |

#### D.1.5 Data layer dan service

Data layer adalah singleton `localDb` dari `src/database/sqlite.ts`.

| Method | Perilaku aktual |
|---|---|
| `init()` | Mencetak log; memanggil `seedInitialData()` jika `customers` kosong. |
| `getSummaryStats()` | Menjumlahkan `current_balance` pelanggan aktif yang > 0. |
| `getCustomers(search?)` | Filter `is_active === 1`, urut saldo menurun, cari nama/no. HP. |
| `addCustomer(name, phone?, address?, creditLimit=0)` | Membuat objek dan menyimpan ke `Map`; `sync_status: 'PENDING'`. |
| `recordTransaction(customerId, type, amount, notes?, paymentMethod='CASH')` | Menyimpan transaksi ke `Map`, **mengubah** `current_balance` pelanggan, lalu menandai pelanggan `PENDING` dengan `updated_at` baru. |
| `getCustomerTransactions(customerId)` | Filter dan urutkan transaksi; **tidak dipanggil UI mana pun**. |
| `getPendingMutations()` | Mengambil pelanggan/transaksi berstatus `PENDING`. |
| `markMutationsSynced(...)` | Mengubah status menjadi `SYNCED`. |
| `mergeRemoteData(...)` | Last-write-wins berdasarkan timestamp `updated_at`; jika timestamp sama, data remote menang (`>=`). |

Perhitungan saldo saat ini:

```ts
if (type === 'DEBT') {
  customer.current_balance += amount;
} else {
  customer.current_balance = Math.max(0, customer.current_balance - amount);
}
```

Artinya saldo adalah **field mutable**, dan overpayment dipotong diam-diam ke nol.

`src/services/whatsapp.ts` menyediakan `formatRupiah`, pembuat pesan kasbon/pembayaran, dan `sendWhatsAppMessage` yang membuka `https://wa.me/<nomor>?text=<pesan>` melalui `Linking`.

`src/services/syncEngine.ts` menyediakan `SyncEngine.runSync()` (lihat §J).

#### D.1.6 Model/type

Didefinisikan di `src/types/index.ts`:

```ts
type TransactionType = 'DEBT' | 'PAYMENT';
type PaymentMethod = 'CASH' | 'TRANSFER' | 'QRIS';
type SyncStatus = 'PENDING' | 'SYNCED' | 'FAILED';

interface Customer {
  id: string;
  name: string;
  phone?: string | null;
  address?: string | null;
  credit_limit: number;
  current_balance: number;
  is_active: number;
  sync_status: SyncStatus;
  created_at: string;
  updated_at: string;
}

interface Transaction {
  id: string;
  customer_id: string;
  type: TransactionType;
  amount: number;
  notes?: string | null;
  transaction_date: string; // YYYY-MM-DD
  payment_method: PaymentMethod;
  sync_status: SyncStatus;
  created_at: string;
  updated_at: string;
}
```

Tipe backend tidak identik: backend tidak memiliki `sync_status`, dan `credit_limit`/`payment_method` bersifat opsional.

#### D.1.7 Penyimpanan data

- Dua `Map<string, ...>` di dalam instance `LocalDatabase`.
- **Tidak ada SQL** yang dieksekusi oleh `LocalDatabase`.
- `expo-sqlite@58.0.18` sudah terpasang, tetapi hanya dipakai oleh spike terisolasi di `mobile/src/database/spike/`. `LocalDatabase` tidak mereferensikannya.
- Data aplikasi masih hilang saat reload, process kill, atau refresh Web.

#### D.1.8 Demo data

- `seedInitialData()` membuat:
  - "Pak Budi (Pos Ronda)" — saldo 75.000, satu transaksi `DEBT` 75.000.
  - "Bu RT Endang" — saldo 150.000, **tanpa transaksi**.
- Dipanggil dari `init()` ketika `customers.size === 0`.
- Karena `App.tsx` memanggil `init()` pada setiap `loadData()`, data demo muncul kembali setiap kali store kosong (termasuk setiap restart).
- Perilaku ini **bertentangan** dengan keputusan opt-in di ADR-001.

#### D.1.9 Sync (current)

- Tombol pada `DashboardScreen` memanggil `syncEngine.runSync()`.
- URL server default di-hardcode: `http://10.0.2.2:5000`; `setServerUrl()` tersedia tetapi tidak dipanggil UI.
- Push data `PENDING`, lalu pull seluruh data, lalu merge.
- Status sukses tidak bergantung pada status respons server (lihat §J).

#### D.1.10 Platform configuration

- Expo managed workflow; **tidak ada** folder native `android/` atau `ios/`.
- `app.json`: nama `WarungKasbon`, slug `warung-kasbon`, versi 1.0.0, orientasi portrait, `userInterfaceStyle: light`, Android package `com.warungkasbon.app`, `plugins: ["expo-status-bar", "expo-sqlite"]`.
- `metro.config.js` ada: menambahkan `wasm` ke `resolver.assetExts` dan header COOP/COEP pada dev middleware untuk `expo-sqlite` Web.
- Tidak ada `babel.config.js`, `eas.json`, atau konfigurasi hosting Web.
- Web didukung oleh dependensi (`react-dom`, `react-native-web`, `@expo/metro-runtime`) dan telah diuji untuk spike SQLite di Chrome/localhost; hosting produksi belum dikonfigurasi.

#### D.1.11 Dependency yang relevan

| Dependency | Versi (package.json) | Catatan arsitektur |
|---|---|---|
| `expo` | `~58.1.0` | Baseline SDK. |
| `react` | `19.3.0` | — |
| `react-native` | `0.88.1` | — |
| `react-dom` | `19.3.0` | Untuk Web. |
| `react-native-web` | `~0.21.4` | Untuk Web; dashboard dan spike diuji di Chrome. |
| `@expo/metro-runtime` | `~58.0.17` | Runtime Web. |
| `expo-sqlite` | `~58.0.18` | Hanya untuk spike; Web membutuhkan konfigurasi Metro/header. |
| `@react-native-community/netinfo` | `^12.0.1` | **Tidak dipakai** di source. |
| `expo-status-bar` | `~58.0.5` | Terdaftar sebagai plugin; App memakai `StatusBar` dari `react-native`. Prop `backgroundColor` tidak didukung pada React Native 0.88.1 dan sudah dihapus di `602b31b`. |
| `typescript` (dev) | `^6.0.3` | `strict: true`. |

Tidak ada state management library, navigation library, UI kit, atau ORM. `expo-sqlite@58.0.18` terpasang, tetapi hanya untuk spike dan belum dipakai aplikasi produksi.

### D.2 Backend Application

#### D.2.1 Struktur

```text
backend/
├── .env.example
├── data/
│   └── warung_cloud.db     # SQLite, dilacak Git
├── package.json
├── pnpm-lock.yaml
├── pnpm-workspace.yaml     # hanya allowBuilds
├── tsconfig.json           # ES2022, NodeNext, strict
└── src/
    ├── server.ts
    ├── config/database.ts
    ├── controllers/
    │   ├── customerController.ts
    │   └── syncController.ts
    ├── services/syncService.ts
    └── types/index.ts
```

#### D.2.2 Server dan middleware

`src/server.ts`:

1. `dotenv.config()`.
2. `app.use(cors())` — semua origin diizinkan.
3. `app.use(express.json({ limit: '10mb' }))`.
4. Mendaftarkan routes.
5. `initDatabase()` lalu `app.listen(PORT)`.

`PORT` default `5000`. `app.listen(PORT)` tanpa host berarti Node mengikat ke semua interface yang tersedia.

Tidak ada middleware autentikasi, otorisasi, rate limit, helmet, request logging terstruktur, atau global error handler.

#### D.2.3 Routes dan API endpoints (current)

| Method | Path | Handler | Auth | Keterangan |
|---|---|---|---|---|
| GET | `/` | inline | Tidak ada | Health check: `status`, `app`, `version`, `timestamp`. |
| GET | `/api/v1/dashboard/summary` | `getDashboardSummary` | Tidak ada | Ringkasan pelanggan, total piutang, 10 debitur teratas. |
| POST | `/api/v1/sync/push` | `pushSync` | Tidak ada | Upsert pelanggan/transaksi lalu rekalkulasi saldo. |
| GET | `/api/v1/sync/pull` | `pullSync` | Tidak ada | Mengirim pelanggan/transaksi; mendukung `?since=`. |

Bentuk payload (dari `src/types/index.ts`):

```ts
interface SyncPushPayload {
  customers: Customer[];
  transactions: Transaction[];
}

interface SyncPushResponse {
  success: boolean;
  synced_customer_ids: string[];
  synced_transaction_ids: string[];
  timestamp: string;
}

interface SyncPullResponse {
  success: boolean;
  customers: Customer[];
  transactions: Transaction[];
  server_timestamp: string;
}
```

#### D.2.4 Controllers

- `pushSync`: hanya memeriksa `if (!payload)` (→ HTTP 400), lalu memanggil service; exception → HTTP 500 JSON.
- `pullSync`: membaca `req.query.since`, memanggil service; error → HTTP 500 JSON.
- `getDashboardSummary`: dua query agregat; error → HTTP 500 JSON.

Tidak ada validasi bentuk payload, tipe field, atau ukuran data selain limit JSON 10 MB.

#### D.2.5 Service dan database access

`syncService.handlePush()`:

1. Upsert pelanggan satu per satu (`ON CONFLICT ... WHERE excluded.updated_at >= customers.updated_at`). Pada konflik, `current_balance` **tidak** di-update di langkah ini.
2. Upsert transaksi satu per satu; pada konflik hanya `notes`, `amount`, dan `updated_at` yang di-update.
3. Untuk setiap pelanggan terdampak, hitung `SUM(CASE WHEN type = 'DEBT' THEN amount ELSE -amount END)` lalu **timpa** `current_balance`.

Semua ID yang dikirim tetap dimasukkan ke `synced_customer_ids`/`synced_transaction_ids` meskipun klausa `WHERE excluded.updated_at >= ...` membuat baris tidak benar-benar berubah.

`syncService.handlePull()` mengembalikan semua data, atau data dengan `updated_at > since`.

`config/database.ts`:

- Membuka `backend/data/warung_cloud.db`.
- Membuat tabel `customers` dan `transactions` dengan `CREATE TABLE IF NOT EXISTS`.
- **Semua nilai uang bertipe `REAL`**: `credit_limit`, `current_balance`, `amount`.
- Membuat index `idx_trans_cust`, `idx_cust_updated`, `idx_trans_updated`.
- Tidak ada `PRAGMA user_version`, tabel migrasi, atau mekanisme upgrade.
- `FOREIGN KEY` dideklarasikan pada `transactions.customer_id`, tetapi `PRAGMA foreign_keys = ON` tidak pernah dijalankan (SQLite mematikan FK secara default).

Setiap tulisan dijalankan sebagai `run()` terpisah; **tidak ada transaksi database** yang membungkus beberapa tulisan.

#### D.2.6 Error handling

- Setiap controller memakai `try/catch` dan mengembalikan `{ error: message }` dengan status 500.
- Tidak ada pemetaan error validasi field (400) karena validasi field tidak ada; satu-satunya 400 adalah payload kosong pada push.
- Jika `initDatabase()` gagal, server mencetak error dan `process.exit(1)`.

#### D.2.7 Security configuration (current)

- Tanpa autentikasi dan otorisasi.
- CORS terbuka (`cors()` default).
- HTTP polos; tidak ada TLS di level aplikasi.
- Tidak ada rate limiting.
- Endpoint pull dan dashboard membuka seluruh data pelanggan.
- Tidak ada konfigurasi environment untuk kredensial karena memang tidak ada autentikasi.

`.env.example` memuat `PORT`, `NODE_ENV`, dan `DATABASE_URL` (komentar menyebut PostgreSQL/Supabase), tetapi `DATABASE_URL` **tidak dipakai** oleh source. Konfigurasi ini tidak mencerminkan arsitektur yang berjalan.

---

## E. Target Architecture — Arsitektur yang Disetujui

### E.1 Keputusan yang disetujui

| Area | Keputusan (Approved) | Status implementasi |
|---|---|---|
| Local persistence | `expo-sqlite` | Spike terisolasi ada; implementasi produksi belum |
| Platform utama | Android | Arah berlaku |
| Platform pendukung | Web untuk development/demo/portofolio | Belum diverifikasi |
| Perilaku aplikasi | Offline-first | Belum terpenuhi (data in-memory) |
| API | Pertahankan `LocalDatabase` sejauh praktis | Belum relevan |
| Query | Raw SQL, tanpa ORM | Belum ada SQL |
| Skema | Migrasi berversi | Belum ada |
| Saldo | Diturunkan dari ledger | Belum (masih field mutable) |
| Uang | Integer Rupiah | Belum (backend `REAL`) |
| Saldo awal | Entri ledger khusus | Belum ada mekanisme |
| Overpayment | Ditolak pada versi awal | Belum (saat ini di-clamp) |
| Demo data | Opt-in; tidak auto-seed | Belum (saat ini auto-seed) |
| Sync | Nonaktif sampai prasyarat terpenuhi | Belum (tombol manual masih ada) |

### E.2 Bentuk target secara konseptual

```mermaid
flowchart TB
    subgraph Device["Perangkat Android (primary)"]
        UI["Presentation<br/>App.tsx, screens, components"]
        APP["Application / use cases<br/>(proposed)"]
        DOM["Domain rules<br/>validasi, saldo ledger<br/>(proposed)"]
        REPO["Data access<br/>LocalDatabase API"]
        DB[("expo-sqlite<br/>local database")]
        UI --> APP --> DOM --> REPO --> DB
    end

    subgraph Optional["Opsional, belum aktif"]
        API["Backend API"]
        SRV[("SQLite backend")]
        API --> SRV
    end

    REPO -.->|sync boundary NONAKTIF| API
```

Yang disetujui: `expo-sqlite`, raw SQL, migrasi berversi, ledger, integer Rupiah, API `LocalDatabase` dipertahankan, sync gated.

Yang **proposed** (belum disetujui): pemisahan formal menjadi layer Application/Domain, nama modul, dan struktur folder baru. Jangan menganggap pemisahan layer sebagai keputusan final; target utama adalah **local SQLite + ledger**, bukan refactor besar.

### E.3 Prinsip target yang harus dijaga

1. Database lokal adalah **sumber data operasional**; aplikasi harus tetap bisa mencatat tanpa backend.
2. Backend (jika nanti aktif) adalah **peer sinkronisasi**, bukan sumber kebenaran yang boleh menimpa data lokal secara sepihak.
3. Saldo selalu dapat dihitung ulang dari ledger.
4. Uang tidak pernah disimpan sebagai floating point.
5. Tidak ada operasi tulis yang dilaporkan sukses sebelum commit berhasil.
6. Demo data tidak pernah otomatis masuk ke database operasional.
7. Migrasi tidak boleh menghapus data tanpa persetujuan eksplisit.

### E.4 Yang belum diputuskan

Detail berikut **tidak** ditetapkan oleh ADR-001 dan tidak boleh dianggap final:

- Skema final, nama tabel/kolom, dan index.
- Konvensi tanda ledger (apakah `DEBT` positif dan `PAYMENT` negatif, atau kolom terpisah).
- Representasi teknis saldo awal.
- Mekanisme migrasi konkret.
- Format backup dan enkripsi.
- Protokol sync, konflik, dan idempotency.
- Strategi autentikasi backend.

Lihat §P.

---

## F. Component Architecture

Pembagian berikut adalah **tanggung jawab konseptual**, bukan struktur folder final.

| Layer/Component | Tanggung jawab | (Current) | (Target) |
|---|---|---|---|
| Presentation/UI | Menampilkan data, menerima input, memberi feedback. | `App.tsx`, 3 screens, 2 components. | Dipertahankan; screen tetap memakai API `LocalDatabase`. |
| Application/use case | Mengatur alur: validasi awal, panggil repository, tentukan hasil. | Tersebar di handler screen. | **Proposed**: use case tipis per aksi (catat kasbon, bayar). |
| Domain/business rules | Aturan nominal, overpayment, perhitungan saldo, tipe transaksi. | Implisit di `LocalDatabase` dan UI. | **Target**: aturan eksplisit dan dapat diuji. |
| Data access/repository | Query SQL, mapping row → object, transaksi DB. | `LocalDatabase` dengan `Map`. | **Target**: `LocalDatabase` memakai `expo-sqlite`, raw SQL. |
| Local database | Menyimpan data secara durable. | Tidak ada untuk aplikasi; spike terisolasi memakai `expo-sqlite`. | **Approved**: `expo-sqlite`. |
| Backend/API | Endpoint sync/reporting. | Express + SQLite. | **Target**: opsional, aman, bukan sumber kebenaran. |
| Sync boundary | Pertukaran data lokal ↔ server. | `syncEngine` manual. | **Approved**: nonaktif sampai prasyarat. |

### F.1 Batasan desain komponen

- Jangan memaksakan Clean Architecture/DDD penuh; itu belum disetujui dan berlebihan untuk tahap ini.
- Jangan menambah ORM; raw SQL adalah keputusan yang disetujui.
- Jangan memecah screen menjadi banyak layer sebelum ada kebutuhan nyata.
- API `LocalDatabase` dipertahankan agar perubahan terfokus pada implementasi penyimpanan.

---

## G. Data Flow

### G.1 Menambahkan pelanggan — (Current)

```mermaid
sequenceDiagram
    participant U as Pengguna
    participant A as App.tsx modal
    participant L as LocalDatabase
    participant M as Map customers

    U->>A: isi nama/HP/alamat, tekan Simpan
    A->>A: validasi nama tidak kosong (UI)
    A->>L: addCustomer(...)
    L->>M: set(customer)
    A->>L: getCustomers() + getSummaryStats()
    L-->>A: data dari Map
    A-->>U: Alert sukses + daftar diperbarui
```

Tidak ada penulisan ke disk. Setelah restart, pelanggan hilang.

### G.2 Mencatat kasbon — (Current)

```mermaid
sequenceDiagram
    participant U as Pengguna
    participant S as QuickDebtScreen
    participant L as LocalDatabase
    participant M as Map

    U->>S: pilih pelanggan, nominal, catatan
    S->>S: cek nominal > 0 (UI)
    S->>L: recordTransaction(DEBT)
    L->>M: simpan transaksi
    L->>M: current_balance += amount
    S->>L: getCustomers()
    L-->>S: saldo terbaru
    S-->>U: Alert sukses / tawaran WhatsApp
```

### G.3 Mencatat pembayaran — (Current)

Alur sama dengan kasbon, dengan perbedaan:

- `type = 'PAYMENT'`.
- Saldo diubah menjadi `Math.max(0, saldo - nominal)`.
- Nominal yang melebihi saldo **tidak ditolak**; kelebihan hilang.
- Sisa saldo untuk pesan dihitung dari objek `customer` di prop, bukan dari hasil pembacaan ulang saldo terbaru.

### G.4 Menghitung saldo — (Current)

```text
getSummaryStats()
  └─ untuk setiap customer aktif dengan current_balance > 0:
       total += current_balance
```

Saldo per pelanggan dibaca langsung dari field, bukan dihitung dari transaksi. Backend memiliki perhitungan berbeda (menjumlahkan transaksi), sehingga kedua sisi dapat menghasilkan angka berbeda.

### G.5 Membaca riwayat transaksi — (Current)

- `getCustomerTransactions()` tersedia di data layer.
- Tidak ada screen/component yang memanggilnya.
- Tidak ada UI riwayat; pengguna tidak dapat memverifikasi saldo dari transaksi.

### G.6 Validation error — (Current)

- Validasi hanya di UI: nama kosong, nominal ≤ 0, pelanggan belum dipilih.
- Ditampilkan via `Alert.alert`.
- Tidak ada validasi terpusat; aturan tidak dapat diuji ulang di luar screen.

### G.7 Database/write error — (Current)

- `QuickDebtScreen` dan `PaymentScreen` membungkus pemanggilan `localDb` dengan `try/catch` dan menampilkan `Alert`; modal tambah pelanggan di `App.tsx` **tidak** memakai `try/catch`.
- Karena penyimpanan in-memory, kegagalan tulis persisten belum ada konsepnya.
- Tidak ada rollback, retry, atau status gagal yang tersimpan.

### G.8 Sync flow — (Current)

```mermaid
sequenceDiagram
    participant U as Pengguna
    participant D as DashboardScreen
    participant E as SyncEngine
    participant L as LocalDatabase
    participant B as Backend

    U->>D: tekan badge sync
    D->>E: runSync()
    E->>L: getPendingMutations()
    E->>B: POST /api/v1/sync/push
    B-->>E: respons (mungkin error)
    E->>L: markMutationsSynced() jika pushRes.ok
    E->>B: GET /api/v1/sync/pull
    B-->>E: data
    E->>L: mergeRemoteData()
    E-->>D: success: true (meski respons push/pull tidak ok)
    D-->>U: Alert "Sinkronisasi berhasil!"
```

Detail masalah ada di §J. Sync **tidak** diaktifkan oleh dokumen ini.

### G.9 Data flow target (Approved direction)

Flow berikut adalah arah target, bukan implementasi.

**Menambah pelanggan (target):**

```text
UI → validasi → repository.addCustomer()
   → INSERT INTO customers (...) → commit → baca ulang → tampilkan
```

**Mencatat kasbon (target):**

```text
UI → validasi nominal (integer > 0)
   → BEGIN
   → INSERT ledger entry (DEBT)
   → COMMIT
   → hitung/ambil saldo dari ledger
   → tampilkan sukses
```

**Mencatat pembayaran (target):**

```text
UI → validasi nominal (integer > 0)
   → BEGIN
   → hitung saldo terutang dari ledger
   → jika nominal > saldo: ROLLBACK + tampilkan penolakan
   → INSERT ledger entry (PAYMENT)
   → COMMIT
   → tampilkan sisa saldo dari ledger
```

**Saldo (target):** dihitung dari ledger, misalnya `SUM` entri yang menambah utang dikurangi entri yang mengurangi utang. Konvensi tanda belum diputuskan (§P).

**Riwayat (target):** `SELECT` entri ledger untuk pelanggan, urut kronologis, ditampilkan di UI.

**Error tulis (target):** rollback, tidak ada pesan sukses, pengguna melihat error yang dapat dipahami.

**Sync (target):** tetap nonaktif sampai prasyarat §J terpenuhi.

---

## H. Data Architecture

### H.1 Model data saat ini

#### Customer (mobile)

| Field | Tipe | Catatan |
|---|---|---|
| `id` | string | UUID dari `Math.random()` (bukan crypto). |
| `name` | string | Wajib di UI. |
| `phone` | string/null | Opsional. |
| `address` | string/null | Opsional. |
| `credit_limit` | number | Default 0 dari UI; data seed memakai nilai contoh; tidak ditegakkan. |
| `current_balance` | number | **Field mutable**, bukan hasil ledger. |
| `is_active` | 0/1 | Tidak ada UI untuk mengubah. |
| `sync_status` | PENDING/SYNCED/FAILED | Hanya di mobile. |
| `created_at`, `updated_at` | ISO string | — |

#### Transaction (mobile)

| Field | Tipe | Catatan |
|---|---|---|
| `id` | string | UUID dari `Math.random()`. |
| `customer_id` | string | Relasi ke customer. |
| `type` | DEBT/PAYMENT | — |
| `amount` | number | Bukan integer terspesialisasi. |
| `notes` | string/null | Opsional. |
| `transaction_date` | `YYYY-MM-DD` | Diturunkan dari UTC (`toISOString().split('T')[0]`). |
| `payment_method` | CASH/TRANSFER/QRIS | — |
| `sync_status` | PENDING/SYNCED/FAILED | Hanya di mobile. |
| `created_at`, `updated_at` | ISO string | — |

#### Backend schema (current)

```sql
CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT,
  address TEXT,
  credit_limit REAL DEFAULT 0,
  current_balance REAL DEFAULT 0,
  is_active INTEGER DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL,
  type TEXT NOT NULL,
  amount REAL NOT NULL,
  notes TEXT,
  transaction_date TEXT NOT NULL,
  payment_method TEXT DEFAULT 'CASH',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (customer_id) REFERENCES customers(id)
);
```

Catatan: tidak ada `CHECK` untuk tipe transaksi atau nominal; FK tidak ditegakkan; tidak ada versi skema.

### H.2 Perbedaan current vs target

| Aspek | (Current) | (Target) |
|---|---|---|
| Sumber saldo | `current_balance` mutable | Agregasi ledger |
| Uang | `number`/`REAL` | Integer Rupiah |
| Riwayat | Tabel transaksi, tanpa UI | Ledger sebagai dasar saldo dan riwayat |
| Saldo awal | Tidak ada konsep | Entri ledger khusus |
| Overpayment | Clamp ke 0 | Ditolak |
| Demo | Auto-seed | Opt-in |
| Migrasi | Tidak ada | Berversi |
| Integritas | Minim | Constraint + transaksi DB |
| ID | `Math.random()` | **Open** (crypto UUID?) |
| Tanggal | UTC date | **Open** (local calendar date?) |

### H.3 Entitas target (konseptual, bukan schema final)

| Entitas | Tanggung jawab | Status |
|---|---|---|
| Customer | Identitas pelanggan dan status aktif. | Dipertahankan dari model saat ini. |
| Ledger entry | Mencatat setiap penambahan/pengurangan utang. | **Approved** sebagai konsep; kolom belum final. |
| Opening balance | Entri ledger khusus untuk saldo awal. | **Approved** sebagai konsep; mekanisme **Open**. |
| Payment | Entri ledger bertipe pembayaran. | **Approved** sebagai konsep. |

> Nama tabel, kolom, tipe, dan index **belum disetujui**. Jangan membuat migrasi berdasarkan tabel di atas.

### H.4 Perhitungan saldo

Arah yang disetujui: saldo pelanggan = fungsi dari entri ledger pelanggan tersebut.

Contoh konseptual (bukan query final):

```text
saldo = Σ(entri yang menambah utang) − Σ(entri yang mengurangi utang)
```

Konvensi tanda dan tipe entri belum diputuskan (§P). Yang penting: **tidak boleh** ada field saldo mutable yang menjadi sumber kebenaran.

### H.5 Integer Rupiah

- Semua nominal disimpan sebagai integer (tanpa desimal).
- Input pengguna di-parse menjadi integer; nilai pecahan harus ditolak atau dibulatkan sesuai aturan yang disetujui (belum diputuskan).
- Format tampilan memakai `Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 })`.
- Backend harus dimigrasikan dari `REAL` sebelum dianggap konsisten (tugas terpisah).

### H.6 Migration strategy

- **Approved:** migrasi berversi.
- **Proposed:** memakai `PRAGMA user_version` untuk versi skema dan menjalankan migrasi berurutan saat inisialisasi.
- **Open:** mekanisme final, penomoran, dan rollback/recovery.
- Aturan: jangan mengubah migrasi yang sudah dirilis; uji pada database baru dan database lama.

### H.7 Integritas data dan transaksi database

Target minimum:

- `amount` integer > 0 (kecuali aturan khusus yang disetujui).
- `type` dibatasi pada nilai yang dikenal.
- `customer_id` harus merujuk pelanggan yang ada (FK aktif).
- Operasi yang menulis lebih dari satu tabel harus berada dalam satu transaksi.
- Pembayaran harus divalidasi terhadap saldo di dalam transaksi yang sama untuk menghindari race condition.
- Koreksi data keuangan sebaiknya berupa entri pembalik, bukan edit/hapus langsung (**Proposed**, §P).

---

## I. Backend & API Architecture

### I.1 Peran backend saat ini

Backend adalah prototipe untuk:

- health check,
- ringkasan dashboard,
- push/pull sinkronisasi.

Backend **bukan** sumber kebenaran data operasional dan belum aman untuk diekspos.

### I.2 Endpoint (current)

| Endpoint | Request | Response | Status |
|---|---|---|---|
| `GET /` | — | `{ status, app, version, timestamp }` | Ada |
| `GET /api/v1/dashboard/summary` | — | `{ summary, top_debtors }` | Ada |
| `POST /api/v1/sync/push` | `{ customers, transactions }` | `{ success, synced_customer_ids, synced_transaction_ids, timestamp }` | Ada, tidak aman |
| `GET /api/v1/sync/pull` | `?since=` opsional | `{ success, customers, transactions, server_timestamp }` | Ada, tidak aman |

Tidak ada endpoint customer/transaction CRUD terpisah, meskipun README menyebut "Customer, Transaction" di komentar struktur.

### I.3 Komunikasi mobile → backend

- `fetch` langsung dari `syncEngine`.
- Base URL default hardcoded `http://10.0.2.2:5000` (dapat diubah lewat `setServerUrl()`, tanpa UI).
- Tanpa timeout, retry, backoff, autentikasi, atau pengecekan status respons yang benar.
- Hanya dipanggil saat pengguna menekan tombol sync.

### I.4 Status API dan database

- API belum memiliki kontrak formal (`docs/API.md` belum ada).
- Database backend adalah file SQLite yang **dilacak Git**; isinya tidak diperiksa dalam task ini.
- Tidak ada migrasi, versi skema, atau constraint uang integer.
- Penulisan tidak atomik dan tidak memakai transaksi database.

### I.5 Authentication, authorization, CORS, security

| Aspek | (Current) |
|---|---|
| Authentication | Tidak ada. |
| Authorization | Tidak ada. |
| CORS | Terbuka untuk semua origin. |
| Bind address | Semua interface (default Node). |
| TLS | Tidak ada di aplikasi. |
| Rate limiting | Tidak ada. |
| Validasi payload | Tidak ada (hanya cek objek truthy). |

### I.6 Peran backend pada target architecture

- Backend menjadi **peer sinkronisasi opsional**, bukan tempat data operasional bergantung.
- Server tidak boleh menimpa saldo lokal berdasarkan rekalkulasi yang mengabaikan entri saldo awal.
- Sebelum diaktifkan: validasi payload, penulisan atomik, autentikasi, CORS terbatas, integer Rupiah, semantik opening balance, dan acknowledgement.
- Deployment dan model autentikasi belum diputuskan (§P).

---

## J. Synchronization Architecture

### J.1 Implementasi saat ini

`SyncEngine.runSync()`:

1. Cegah pemanggilan bersamaan dengan flag `isSyncing`.
2. Ambil pelanggan/transaksi `PENDING`.
3. Jika ada, `POST /api/v1/sync/push`.
4. Jika `pushRes.ok`, tandai ID yang dikembalikan sebagai `SYNCED`.
5. `GET /api/v1/sync/pull` (tanpa `since`).
6. Merge data server ke lokal (last-write-wins berdasarkan `updated_at`).
7. Kembalikan `success: true` dengan pesan "Sinkronisasi berhasil!" meskipun push/pull mengembalikan respons tidak ok (error jaringan tetap ditangkap dan dilaporkan offline).
8. Hanya error jaringan yang ditangkap dan dilaporkan sebagai offline.

### J.2 Masalah dan keterbatasan

| # | Masalah | Dampak |
|---|---|---|
| 1 | Sukses palsu | Pengguna mengira data tersinkronisasi padahal tidak. |
| 2 | Tanpa autentikasi | Siapa pun dapat push/pull data. |
| 3 | URL default hardcoded | Hanya cocok untuk emulator tertentu; `setServerUrl()` tidak dipakai UI. |
| 4 | Tanpa validasi payload | Data rusak/tidak konsisten dapat masuk. |
| 5 | Tanpa transaksi DB di server | Push dapat tersimpan sebagian. |
| 6 | Rekalkulasi server mengabaikan saldo awal | Saldo dapat berubah menjadi 0. |
| 7 | Last-write-wins berbasis timestamp `updated_at` | Konflik dapat menimpa data tanpa terlihat. |
| 8 | Pull selalu penuh | Boros dan rawan konflik. |
| 9 | Tanpa acknowledgement yang dapat dipercaya | Penandaan `SYNCED` tidak bergantung pada penerimaan server yang sebenarnya. |
| 10 | Tanpa retry/backoff | Kegagalan sementara tidak ditangani. |
| 11 | HTTP polos | Data pelanggan tidak terenkripsi saat transit. |
| 12 | Tanpa aturan konflik/multi-device | Perilaku tidak dapat diprediksi. |
| 13 | Badge sync hanya menghitung pelanggan `PENDING` | Transaksi tertunda dapat tidak terlihat di badge. |
| 14 | Server menandai semua ID yang dikirim sebagai synced | Klien dapat menandai `SYNCED` walau tulisan dilewati klausa konflik. |

### J.3 Mengapa sync belum aman

Sync menyentuh data keuangan dan identitas pelanggan. Saat ini tidak ada jaminan:

- bahwa data benar-benar diterima server,
- bahwa server dan mobile memakai semantik uang/saldo yang sama,
- bahwa kegagalan tidak merusak sebagian data,
- bahwa hanya pengguna berwenang yang dapat mengakses data.

Karena itu, sync **harus tetap nonaktif**.

### J.4 Target sync architecture (konseptual, Proposed)

Arah konseptual yang dapat dipertimbangkan **setelah** prasyarat terpenuhi:

- Local-first: perubahan lokal dicatat sebagai outbox/pending mutation.
- ID dibuat di client agar operasi idempotent.
- Server mengembalikan acknowledgement eksplisit; client hanya menandai `SYNCED` setelahnya.
- Pull memakai cursor/`since` yang benar, bukan selalu full.
- Konflik memiliki aturan eksplisit (bukan sekadar timestamp `updated_at`).
- Retry dengan backoff dan batas percobaan.
- Autentikasi dan TLS.
- Server tidak menjadi sumber kebenaran tunggal; backup lokal tetap ada.

Semua ini **belum disetujui secara detail** dan **tidak diimplementasikan** dalam task ini.

### J.5 Prasyarat sebelum sync diaktifkan

Dari ADR-001, seluruhnya harus terpenuhi:

1. Local persistence diimplementasikan dan diverifikasi.
2. Backend memvalidasi payload dan menulis secara atomik.
3. Backend memiliki autentikasi dan CORS terbatas.
4. Client dan server menyepakati integer money dan semantik ledger.
5. Opening balance ditangani konsisten di kedua sisi.
6. Client hanya menandai `SYNCED` setelah server mengonfirmasi.
7. Perilaku failure, retry, dan conflict didefinisikan serta diuji.
8. Backup/export tersedia agar sync bukan satu-satunya pengaman.

---

## K. Platform Architecture

| Platform | Status | Bukti / catatan |
|---|---|---|
| Android | **Primary** (Approved) | `app.json` memiliki package `com.warungkasbon.app`; spike SQLite diverifikasi manual oleh pemilik (CRUD + persistensi). Agent tidak menjalankannya di environment ini. |
| Web | **Spike verified (Chrome/localhost)** | `metro.config.js` menangani WASM dan COOP/COEP; `expo-sqlite` Web lulus inisialisasi, CRUD, dan persistensi setelah reload di headless Chrome. Hosting produksi, Safari, Firefox, dan mobile browser belum diuji. |
| iOS | **Di luar cakupan** | `app.json` memiliki `ios.supportsTablet` dan script `ios`; tidak ada folder native; belum diverifikasi. |

### K.1 Build dan tooling

- Mobile: Expo managed workflow; tanpa folder native; tanpa EAS config; dijalankan via `expo start`.
- Backend: TypeScript `NodeNext` → `dist/`; `pnpm build` = `tsc`; `pnpm start` = `node dist/server.js`; `pnpm dev` = `tsx watch src/server.ts`.
- Package manager: pnpm dengan lockfile terpisah dan `node-linker=hoisted`.
- Tidak ada CI configuration di repository.

### K.2 Risiko platform

- Web SQLite membutuhkan konfigurasi WASM dan header cross-origin isolation. Konfigurasi dev sudah ada dan diuji; hosting produksi wajib mengirim header yang sama.
- Web hanya diuji di Chrome/localhost; browser dan hosting lain belum terbukti.
- Perbedaan perilaku filesystem/DB antara Android dan Web dapat memengaruhi persistensi.
- iOS tidak boleh diklaim didukung.

---

## L. Security & Privacy Architecture

### L.1 Klasifikasi data

| Data | Sensitivitas | Lokasi saat ini |
|---|---|---|
| Nama, nomor HP, alamat pelanggan | Pribadi | Memori mobile; salinan di DB backend jika sync dipakai |
| Kasbon, pembayaran, saldo | Finansial | Memori mobile; DB backend |
| `backend/data/warung_cloud.db` | Berpotensi berisi data nyata | File yang dilacak Git |

### L.2 Kondisi saat ini

- Mobile: data hanya di memori; tidak ada enkripsi atau kontrol akses tambahan.
- Backend: tanpa autentikasi/otorisasi, CORS terbuka, HTTP polos, bind semua interface.
- Database backend dilacak Git dan dapat berisi data; isinya tidak diperiksa.
- `.env` tidak dilacak (di-ignore); `.env.example` dilacak dan memuat `DATABASE_URL` yang tidak dipakai.
- Logging: `console.log`/`console.error` tersebar; belum ada kebijakan log.
- Tidak ada backup/restore.

### L.3 Kekurangan yang harus diperbaiki sebelum data nyata

1. Penyimpanan persisten dan backup teruji.
2. Autentikasi dan otorisasi backend sebelum eksposur.
3. CORS allowlist.
4. TLS jika data keluar dari perangkat.
5. Keputusan enkripsi at-rest.
6. Kebijakan logging tanpa data pribadi/finansial.
7. Penanganan file database yang dilacak Git.
8. Larangan data nyata di test, contoh, screenshot, dan log.

### L.4 Rekomendasi (belum diimplementasikan)

- Jangan ekspos backend ke jaringan publik.
- Gunakan data fiktif untuk semua pengujian.
- Tinjau apakah database backend perlu tetap dilacak.
- Rancang backup yang dapat dipulihkan dan diverifikasi.
- Dokumentasikan model ancaman sebelum fitur sync/auth dikerjakan.

---

## M. Error Handling & Reliability

| Area | (Current) | (Target) |
|---|---|---|
| Validation error | `Alert` di screen; validasi tersebar. | Validasi terpusat, pesan jelas, tidak menulis data. |
| Database error | Belum relevan (in-memory). | Rollback, error terlihat, tidak ada sukses palsu. |
| Network error | Ditangkap `try/catch`; pesan "offline". | Hanya untuk sync; alur inti tidak bergantung jaringan. |
| Sync error | Sering dilaporkan sukses. | Hanya sukses setelah acknowledgement; error eksplisit. |
| Failed writes | Tidak ada konsep persistensi. | Transaksi atomik; kegagalan tidak meninggalkan data setengah jadi. |
| Duplicate actions | Tombol disable saat submit; tanpa idempotency. | Cegah double-submit dan/atau peringatan duplikat (Proposed). |
| Data integrity | Field mutable, FK tidak aktif, `REAL`. | Ledger, integer, constraint, FK aktif. |
| Recovery | Tidak ada backup/restore. | Backup/restore teruji (Approved sebagai prasyarat). |
| User feedback | `Alert` sukses/error. | Sukses hanya setelah commit; error dapat dipahami. |

Prinsip reliability yang harus dijaga: **tidak ada kegagalan senyap** dan **tidak ada klaim sukses sebelum data benar-benar tersimpan**.

---

## N. Testing Architecture

### N.1 Kondisi saat ini

| Item | Status |
|---|---|
| Test framework | Tidak ada. |
| Test files | Tidak ada (`*.test.*` / `*.spec.*` tidak ditemukan). |
| Test script | Tidak ada di `mobile/package.json` maupun `backend/package.json`. |
| Linting | Tidak ada konfigurasi/script. |
| Formatting | Tidak ada konfigurasi/script. |
| CI | Tidak ada konfigurasi CI. |
| Type checking | Dijalankan manual dengan `pnpm exec tsc --noEmit`. |

Hasil type check pada commit referensi (dijalankan 2026-12-02 pada `602b31b`):

| Project | Hasil |
|---|---|
| `backend` | **Lulus** (exit 0). |
| `mobile` | **Lulus** (exit 0). |

Sebelumnya mobile gagal (exit 2) di `App.tsx:83` karena `StatusBar` menerima prop `backgroundColor` yang tidak ada pada tipe React Native 0.88.1. Task 7 (`602b31b`) menghapus prop tersebut tanpa mengubah konfigurasi TypeScript. Type-check sekarang hijau. Spike SQLite sudah diverifikasi manual di Android, tetapi keseluruhan UI aplikasi belum diuji menyeluruh di perangkat.

Tidak ada automated test yang dijalankan karena tidak ada test yang tersedia.

### N.2 Strategi testing yang direkomendasikan (Proposed)

1. **Unit test** untuk aturan domain: validasi nominal, penolakan overpayment, perhitungan saldo dari ledger.
2. **Integration test** untuk repository SQLite: insert/read, transaksi, rollback, constraint.
3. **Migration test**: database baru vs upgrade dari versi sebelumnya.
4. **Manual verification** di Android: catat → restart → data tetap ada.
5. **Manual verification** Web setelah konfigurasi SQLite diverifikasi. **Spike sudah diuji di Chrome/localhost; hosting dan browser lain belum.**
6. **Regression test** untuk bug saldo/overpayment.

Penambahan tooling test memerlukan persetujuan terpisah (`AGENTS.md` §12).

---

## O. Architecture Constraints & Risks

### O.1 Constraints

| Constraint | Dampak |
|---|---|
| Dua project terpisah tanpa shared package | Tipe dan aturan dapat menyimpang; sinkronisasi manual. |
| Expo managed workflow | Tidak ada kode native kustom saat ini. |
| Raw SQL, tanpa ORM | Query dan mapping manual; perlu disiplin migrasi. |
| Offline-first | Backend tidak boleh menjadi ketergantungan alur inti. |
| Android primary | Verifikasi utama di Android. |
| Web belum terverifikasi | Jangan menjadikan Web syarat operasional. |
| Tim kecil/beginner | Hindari kompleksitas dan abstraksi berlebihan. |
| PRD masih draft | Requirement dapat berubah; jangan menganggap final. |
| Sync gated | Backend belum menjadi jalur data yang aman. |

### O.2 Risks

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Data hilang karena in-memory | Kehilangan seluruh catatan | Implementasi SQLite + verifikasi restart |
| Demo data auto-seed | Data palsu dianggap nyata | Hapus auto-seed; demo opt-in |
| Saldo menyimpang | Kesalahan finansial | Ledger + integer + test |
| Overpayment di-clamp | Kelebihan bayar hilang | Tolak overpayment |
| Backend tidak aman | Kebocoran/perubahan data | Jangan ekspos; auth + CORS |
| Sync sukses palsu | Rasa aman yang salah | Perbaiki acknowledgement sebelum aktif |
| Web SQLite tidak didukung | Rencana Web gagal | Spike verifikasi + fallback |
| Migrasi gagal | Kehilangan data | Uji migrasi, backup |
| DB backend dilacak Git | Data nyata ter-commit | Keputusan owner; jangan rewrite |
| Tidak ada test | Regresi tidak terdeteksi | Tooling test (Proposed) |
| Scope creep (inventori/POS) | Fondasi belum selesai | Patuhi roadmap dan approval |

---

## P. Open Architecture Questions

Pertanyaan berikut **belum diputuskan**. Jangan menjawabnya dengan asumsi.

| ID | Pertanyaan | Area | Referensi |
|---|---|---|---|
| AQ-01 | Skema final versi 1: tabel, kolom, tipe, index, dan constraint? | Database | PRD Q-07/Q-10 |
| AQ-02 | Konvensi tanda ledger: `DEBT` positif dan `PAYMENT` negatif, atau kolom arah terpisah? | Data | — |
| AQ-03 | Bagaimana representasi teknis saldo awal (tipe entri, tanda, tanggal)? | Data | PRD Q-10 |
| AQ-04 | Mekanisme migrasi final: `PRAGMA user_version` atau tabel migrasi? Bagaimana rollback? | Database | — |
| AQ-05 | Generator ID: tetap `Math.random()` atau crypto UUID? | Data | — |
| AQ-06 | Format tanggal: local calendar date + timestamp audit? Bagaimana transaksi lintas tengah malam? | Data | PRD Q-07 |
| AQ-07 | Saldo dihitung saat dibaca atau di-cache? Index dan performa pada volume nyata? | Data | — |
| AQ-08 | Apakah data lokal perlu enkripsi at-rest (SQLCipher atau lainnya)? | Security | PRD Q-09 |
| AQ-09 | Format backup/export dan prosedur restore yang teruji? | Reliability | PRD Q-08 |
| AQ-10 | Apakah `expo-sqlite` dapat berjalan di Web pada setup ini? Apa fallback-nya? **Resolved untuk Chrome/localhost (Task 10); hosting/browser lain masih terbuka.** | Platform | ADR-001 |
| AQ-11 | Protokol sync: transport, cursor, acknowledgement, konflik, retry, idempotency? | Sync | ADR-001 |
| AQ-12 | Identitas perangkat dan model multi-device (satu HP atau banyak)? | Sync | PRD Q-12 |
| AQ-13 | Model autentikasi/otorisasi backend dan batas eksposurnya? | Security | — |
| AQ-14 | Apakah `backend/data/warung_cloud.db` tetap dilacak Git? Bagaimana menangani data yang sudah ada? | Data/Security | PRD Q-16 |
| AQ-15 | Apakah backend dipertahankan sebagai peer sync, atau diganti arsitektur lain? | Backend | — |
| AQ-16 | Apakah iOS akan didukung? | Platform | ADR-001 |
| AQ-17 | Kebijakan koreksi transaksi: edit, reversal, atau keduanya? | Domain | PRD Q-05 |
| AQ-18 | Apakah `credit_limit` ditegakkan, dan bagaimana perilakunya? | Domain | PRD Q-11 |

---

## Q. ADR References

| ADR | Status | Relevansi |
|---|---|---|
| [`ADR-001-local-storage.md`](adr/ADR-001-local-storage.md) | **Accepted** | Penyimpanan lokal, platform, ledger, integer Rupiah, opening balance, overpayment, demo data, sync gating. |

### ADR yang belum dibuat (Proposed)

Dokumen berikut **belum ada** dan tidak dibuat dalam task ini. Diperlukan ketika keputusan terkait diambil:

- ADR skema database versi 1 dan strategi migrasi.
- ADR protokol sinkronisasi dan resolusi konflik.
- ADR autentikasi/otorisasi backend.
- ADR backup, restore, dan enkripsi data lokal.

### Dokumen terkait

- [`AGENTS.md`](../AGENTS.md) — aturan dan batasan pengembangan.
- [`docs/PROGRESS.md`](PROGRESS.md) — status implementasi dan roadmap.
- [`docs/PRD.md`](PRD.md) — requirement produk (**Draft v0.1**).
- [`README.md`](../README.md) — gambaran project; sebagian bersifat aspirational.
