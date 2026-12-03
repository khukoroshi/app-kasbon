# Kelayakan dan Rencana Implementasi `expo-sqlite` — Warung Kasbon

> Dokumen ini dimulai sebagai **perencanaan dan analisis kelayakan**. Task 9 menambahkan **spike SQLite terisolasi**; Task 10 memperbaiki bundling Web dan memverifikasi runtime Web.
> `expo-sqlite` sudah terpasang, tetapi **aplikasi produksi belum memakai SQLite**: `LocalDatabase` lama tetap in-memory, tidak ada skema kasbon produksi, dan sync tetap **disabled/gated**.
> Android runtime **diverifikasi manual oleh pemilik** (buka app, CRUD, self-test, data bertahan setelah reload). Web **diverifikasi dengan headless Chrome** terhadap export statis yang disajikan dengan header COOP/COEP: inisialisasi, CRUD, self-test, dan persistensi setelah reload lulus.
> Keputusan arsitektur yang sudah disetujui tetap mengacu pada [`ADR-001`](adr/ADR-001-local-storage.md) dan tidak diubah oleh dokumen ini.

## 0. Metadata Dokumen

| Field | Nilai |
|---|---|
| Status dokumen | **Proposed / perencanaan** + catatan hasil spike Task 9–10 — bukan keputusan arsitektur baru |
| Tanggal | 2026-12-03 |
| Commit verifikasi repository | `11b5236` (Task 9); hasil Task 10 diverifikasi pada working tree sebelum commit |
| Branch | `main` |
| Ruang lingkup | Aplikasi `mobile/` dan konsekuensinya untuk Web |
| Keputusan acuan | [`ADR-001`](adr/ADR-001-local-storage.md) — **Accepted** |
| Dokumen status proyek | [`docs/PROGRESS.md`](PROGRESS.md) |
| Arsitektur saat ini/target | [`docs/ARCHITECTURE.md`](ARCHITECTURE.md) |
| Requirement produk | [`docs/PRD.md`](PRD.md) — **Draft v0.1** |
| Runtime test | **Android: PASS manual pemilik.** **Web: PASS di headless Chrome** (export statis + header COOP/COEP). |
| Instalasi dependensi | `expo-sqlite@~58.0.18` (resolved `58.0.18`) |
| Perubahan database | **Tidak ada** database aplikasi/backend yang diubah; spike memakai database terpisah saat runtime |
| Sync | **Tetap disabled/gated** |
| Skema final | **Belum disetujui** — bagian skema di dokumen ini konseptual |

### Cara membaca label

| Label | Arti |
|---|---|
| **Current** | Kondisi yang ada di repository saat ini. |
| **Approved** | Sudah disetujui di `AGENTS.md`/ADR-001. Bukan berarti sudah diimplementasikan. |
| **Proposed** | Usulan dokumen ini. Belum disetujui dan tidak boleh dianggap final. |
| **Target** | Arah jangka panjang yang ingin dicapai. |
| **Verified** | Ada bukti yang bisa ditunjuk: dokumentasi resmi atau source repository. |
| **Unverified** | Belum diuji atau belum cukup bukti. Jangan diklaim berhasil. |
| **Open** | Butuh keputusan pemilik proyek. |
| **Blocked** | Ada penghalang yang harus diselesaikan lebih dulu. |

---

## 1. Ringkasan Eksekutif

### 1.1 Kesimpulan

| Platform | Status | Ringkasan |
|---|---|---|
| **Android** | **Verified (owner manual)** | `expo-sqlite@58.0.18` terpasang. Pemilik melaporkan app terbuka, database terbuka, tambah/baca/ubah/hapus dan self-test lulus, serta data bertahan setelah reload. Agent tidak memiliki device/emulator untuk mengulang pengujian. |
| **Web** | **Verified with conditions (Chrome/localhost)** | `metro.config.js` menambahkan `.wasm` ke `assetExts` dan header COOP/COEP. Web export, inisialisasi database (v0 → v2), CRUD, self-test, dan persistensi setelah reload lulus di headless Chrome. Hosting produksi, Safari, Firefox, dan browser mobile **belum diuji**. |
| **iOS** | **Di luar cakupan** | Dokumentasi mendukung iOS, tetapi iOS bukan target utama dan belum diverifikasi. Jangan diklaim didukung. |

**Kesimpulan praktis:** spike SQLite sudah berjalan di Android (verifikasi manual pemilik) dan Web (verifikasi headless Chrome). Ini membuktikan engine, migrasi dasar, CRUD, dan persistensi untuk spike, tetapi **bukan** kesiapan produksi. Langkah berikutnya adalah desain skema produksi dan strategi migrasi yang disetujui. Sebelum data nyata dimasukkan, backup/export dan prosedur restore harus ada dan diuji. Web produksi juga wajib menyajikan header COOP/COEP.

### 1.2 Yang harus diputuskan sebelum implementasi

1. Skema versi 1 final: nama tabel, kolom, tipe, constraint, index, dan konvensi tanda ledger.
2. Representasi saldo awal sebagai entri ledger.
3. Mekanisme migrasi final: `PRAGMA user_version` atau tabel migrasi.
4. Format tanggal transaksi dan penanganan zona waktu.
5. Apakah data lokal perlu enkripsi at-rest; SQLCipher tidak tersedia di Expo Go.
6. Format backup/export dan prosedur restore yang teruji.
7. Apakah Web hanya untuk demo/portofolio, dan apa fallback-nya jika OPFS/header tidak tersedia.
8. Apakah `credit_limit` ditegakkan pada versi awal.
9. Apakah tombol sync yang ada akan dinonaktifkan secara eksplisit selama sync masih gated.
10. Tooling test apa yang akan ditambahkan (belum ada test framework).

### 1.3 Batas implementasi Task 9–10

Task 9 **memasang** `expo-sqlite` dan membuat spike terisolasi. Task 10 **menambahkan** `metro.config.js` dan memverifikasi Web. Yang tetap **tidak** dilakukan:

- Tidak mengganti `mobile/src/database/sqlite.ts`; `LocalDatabase` lama tetap in-memory.
- Tidak memakai skema kasbon produksi; tabel `spike_notes` hanya untuk uji.
- Tidak mengubah alur kasbon/payment, ledger, atau sync.
- Tidak mengubah backend atau `backend/data/warung_cloud.db`.
- Tidak mengaktifkan sync.
- Tidak menambahkan dependency baru pada Task 10.
- Tidak mengubah Android runtime pada Task 10; Android diverifikasi manual oleh pemilik.
- Tidak menguji Web produksi/hosting nyata, Safari, Firefox, atau browser mobile.
- Tidak memasukkan data pelanggan atau keuangan nyata.
- Tidak menyatakan SQLite produksi siap.

---

## 2. Tujuan, Ruang Lingkup, dan Batasan

### 2.1 Tujuan

Dokumen ini menjawab pertanyaan:

1. Apakah `expo-sqlite` layak dipakai untuk menyimpan data Warung Kasbon secara lokal?
2. Apa yang sudah dijamin dokumentasi resmi, apa yang baru terlihat dari source, dan apa yang masih belum diketahui?
3. Apa dampaknya ke API `LocalDatabase` yang sekarang dipakai layar?
4. Bagaimana rancangan skema dan migrasi yang aman, tanpa mengklaim sudah final?
5. Apa langkah verifikasi dan risiko sebelum data nyata dimasukkan?

### 2.2 Di dalam ruang lingkup

- Analisis versi dan konfigurasi `mobile/`.
- Analisis `LocalDatabase` dan pemanggilnya.
- Analisis Android dan Web secara terpisah.
- Rancangan skema **konseptual** dan strategi migrasi **konseptual**.
- Rencana pengujian, risiko, pertanyaan terbuka, dan rekomendasi tugas berikutnya.

### 2.3 Di luar ruang lingkup

- Implementasi kode.
- Instalasi dependensi.
- Migrasi data nyata.
- Perubahan backend/API.
- Sync, autentikasi, dan multi-device.
- Inventory, expenses, reporting, dan fitur lain di luar kasbon/pembayaran.
- Enkripsi at-rest.
- Deployment/hosting Web.

### 2.4 Batasan dari `AGENTS.md`

Dokumen ini mengikuti aturan proyek:

- Jangan mengklaim fitur selesai tanpa verifikasi.
- Jangan memakai data pelanggan nyata dalam contoh, test, atau dokumentasi.
- Jangan mengubah keputusan arsitektur tanpa persetujuan.
- Jangan melakukan operasi Git yang merusak riwayat.
- Jangan menyentuh `backend/data/warung_cloud.db` tanpa persetujuan.

---

## 3. Metode dan Sumber Verifikasi

### 3.1 Yang diperiksa

| Sumber | Yang diverifikasi |
|---|---|
| `mobile/package.json` dan `mobile/pnpm-lock.yaml` | Versi Expo, React Native, React, TypeScript, `react-native-web`, dan `expo-sqlite` (`~58.0.18`). |
| `mobile/app.json` | Konfigurasi Expo, plugin, package Android. |
| `mobile/tsconfig.json` | `strict: true`, extends `expo/tsconfig.base`. |
| `mobile/.npmrc` dan `.npmrc` root | `node-linker=hoisted`; tidak ada workspace root. |
| `mobile/src/database/sqlite.ts` | Perilaku `LocalDatabase` saat ini. |
| `mobile/App.tsx`, `QuickDebtScreen.tsx`, `PaymentScreen.tsx`, `DashboardScreen.tsx` | Cara `LocalDatabase` dipanggil. |
| `mobile/src/services/syncEngine.ts` | Interaksi sync saat ini. |
| `mobile/src/types/index.ts` | Bentuk `Customer`, `Transaction`, `SummaryStats`. |
| `docs/adr/ADR-001-local-storage.md` | Keputusan yang harus dipertahankan. |
| `docs/ARCHITECTURE.md` | Pertanyaan arsitektur terbuka (AQ-01–AQ-18). |
| `docs/PRD.md` | Requirement dan pertanyaan produk (Q-07–Q-11). |
| Dokumentasi resmi Expo SDK 58 | Dukungan platform, instalasi, API, migrasi, Web setup, SQLCipher. |
| Registry npm | Versi dan dependency `expo-sqlite`. |
| Dokumentasi SQLite | `PRAGMA user_version`, `journal_mode`, `foreign_keys`, WAL, transaksi. |
| MDN dan browser-compat-data | OPFS, `SharedArrayBuffer`, COEP/COOP, dukungan browser. |
| Source `expo/expo` branch `sdk-58` | Implementasi Web `expo-sqlite` (worker, VFS, OPFS). |

### 3.2 Klasifikasi bukti

- **Verified from official documentation** — dinyatakan eksplisit di dokumentasi Expo/SQLite/MDN.
- **Verified from repository** — terlihat langsung di file repository ini atau source `expo/expo`.
- **Likely but not verified** — masuk akal berdasarkan source/dokumentasi, tetapi belum diuji di project ini.
- **Unknown** — belum ada bukti yang cukup.

### 3.3 Keterbatasan

- Agent tidak dapat menjalankan Android runtime; hasil Android berasal dari verifikasi manual pemilik, bukan dari pengujian ulang oleh agent.
- Web diuji di headless Chrome dengan export statis yang disajikan oleh server uji berheader COOP/COEP. Expo dev server tidak dapat dijalankan di environment ini karena batas file watcher OS (`ENOSPC`).
- Dokumentasi resmi dapat berubah setelah tanggal akses.
- Source `expo/expo` yang diperiksa adalah branch `sdk-58`; versi package terpasang adalah `58.0.18`.
- Web produksi, Safari, Firefox, dan browser mobile belum diuji.

---

## 4. Kondisi Repositori Saat Ini

### 4.1 Versi dan dependensi — **Verified from repository**

| Komponen | Versi | Catatan |
|---|---|---|
| Expo SDK | `~58.1.0` (lockfile `58.1.0`) | SDK 58. |
| React Native | `0.88.1` | Versi terkunci. |
| React | `19.3.0` | Sama untuk `react` dan `react-dom`. |
| TypeScript | `^6.0.3` (lockfile `6.0.3`) | `strict: true`. |
| `react-native-web` | `~0.21.4` | Untuk Web. |
| `@expo/metro-runtime` | `~58.0.17` | Runtime Web. |
| `@react-native-community/netinfo` | `^12.0.1` | Terpasang, tetapi **tidak dipakai** di source. |
| `expo-sqlite` | `~58.0.18` (lockfile `58.0.18`) | Terpasang untuk spike terisolasi; **belum** dipakai oleh `LocalDatabase` produksi. |
| Test/lint/format | **Tidak ada** | Tidak ada script atau konfigurasi. |

**Implikasi:** `expo-sqlite` sudah ditambahkan dengan versi yang direkomendasikan SDK 58. Dependency baru yang ikut terpasang: `await-lock@2.2.2`. Ini belum mengubah penyimpanan aplikasi karena `LocalDatabase` masih in-memory.

### 4.2 Konfigurasi Expo — **Verified from repository**

- `mobile/app.json` memakai plugin `expo-status-bar` dan `expo-sqlite`. Plugin `expo-sqlite` ditambahkan otomatis oleh `pnpm expo install` tanpa opsi tambahan.
- `mobile/metro.config.js` dibuat pada Task 10: menambahkan `wasm` ke `resolver.assetExts` dan memasang header COOP/COEP pada dev middleware.
- Tidak ada `app.config.js`, `app.config.ts`, `babel.config.js`, atau `eas.json`.
- Android package: `com.warungkasbon.app`.
- Tidak ada folder `android/` atau `ios/`; ini Expo managed workflow.
- Web didukung oleh dependency (`react-dom`, `react-native-web`, `@expo/metro-runtime`) dan konfigurasi `metro.config.js`; spike SQLite sudah diuji di Chrome/localhost.

**Implikasi Web:** dukungan `.wasm` dan header COOP/COEP sekarang ada di `mobile/metro.config.js`. Header yang sama tetap harus dikonfigurasi di hosting produksi; `metro.config.js` hanya melayani dev server.

### 4.3 `LocalDatabase` saat ini — **Verified from repository**

`mobile/src/database/sqlite.ts` **tidak menjalankan SQL apa pun**. Namanya "sqlite", tetapi isinya dua `Map` di memori:

- `customers: Map<string, Customer>`
- `transactions: Map<string, Transaction>`

Perilaku penting:

| Method | Perilaku saat ini | Catatan untuk SQLite |
|---|---|---|
| `init()` | Mencetak log dan memanggil `seedInitialData()` jika `customers` kosong. | Auto-seed **melanggar** ADR-001. Harus dihapus; demo data opt-in. |
| `getSummaryStats()` | Menghitung total dari `Map`; `totalCustomers` = **semua** customer, bukan hanya aktif. | Perlu keputusan apakah `totalCustomers` hanya aktif; jangan ubah diam-diam. |
| `getCustomers(search?)` | Filter `is_active === 1`; cari nama/telepon; urut `current_balance` menurun. | Perlu query dengan saldo turunan dan index. Pencarian `includes` saat ini literal; query SQL harus meniru perilaku itu. |
| `addCustomer(...)` | Membuat UUID, `current_balance: 0`, `sync_status: 'PENDING'`. | Insert ke tabel `customers`; kembalikan plain object. |
| `recordTransaction(...)` | Insert transaksi ke `Map`, lalu **mengubah** `customer.current_balance`. Payment di-clamp dengan `Math.max(0, ...)`. | Harus jadi ledger; saldo dihitung, bukan diubah. Overpayment harus **ditolak**, bukan di-clamp. |
| `getCustomerTransactions(id)` | Filter dan urut `created_at` menurun. | Query ledger; urutkan tanggal transaksi + waktu pembuatan. |
| `getPendingMutations()` | Filter `sync_status === 'PENDING'`. | Bisa dipertahankan untuk kompatibilitas, tetapi sync tetap gated. |
| `markMutationsSynced(...)` | Mengubah status di `Map`. | Bisa dipertahankan, tetapi jangan dipanggil selama sync disabled. |
| `mergeRemoteData(...)` | Upsert berdasarkan `updated_at`. | Berbahaya untuk saldo turunan; jangan dipakai sampai protokol sync disetujui. |

**Catatan penting:** `Map` mengembalikan referensi objek yang sama. SQLite akan mengembalikan **plain object** baru. Layar saat ini memuat ulang data setelah menulis, jadi perubahan ini kemungkinan aman, tetapi harus diuji.

### 4.4 Pemanggil `LocalDatabase` — **Verified from repository**

| File | Pemanggilan | Dampak |
|---|---|---|
| `mobile/App.tsx` | `localDb.init()`, `getCustomers()`, `getSummaryStats()`, `addCustomer()` | `init()` dipanggil setiap `loadData()`; harus idempotent dan tidak auto-seed. |
| `mobile/src/screens/QuickDebtScreen.tsx` | `recordTransaction(..., 'DEBT', ...)`, lalu `getCustomers()` untuk saldo terbaru | Saldo harus langsung benar setelah write. |
| `mobile/src/screens/PaymentScreen.tsx` | `recordTransaction(..., 'PAYMENT', ...)` | Saat ini **tidak** memeriksa overpayment; menghitung `remaining` lokal dengan `Math.max(0, ...)`. Harus disesuaikan agar menampilkan penolakan dengan jelas dan mengambil saldo dari database. |
| `mobile/src/screens/DashboardScreen.tsx` | `syncEngine.runSync()` | Tombol sync masih ada. Harus dipastikan tetap gated; jangan sampai SQLite membuat sync terasa aman. |
| `mobile/src/services/syncEngine.ts` | `getPendingMutations()`, `markMutationsSynced()`, `mergeRemoteData()` | Sync prototype; jangan diaktifkan. |

### 4.5 Tipe data saat ini — **Verified from repository**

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

**Implikasi:** `current_balance` tetap dipertahankan di TypeScript untuk kompatibilitas layar, tetapi **tidak boleh** menjadi kolom sumber kebenaran di SQLite. Nilainya dihitung dari ledger saat dibaca.

### 4.6 Perilaku sync saat ini — **Verified from repository**

- `syncEngine` memakai URL hardcoded `http://10.0.2.2:5000`.
- `runSync()` mengembalikan `success: true` meskipun push/pull tidak OK.
- `mergeRemoteData()` memakai `updated_at` sebagai aturan konflik.
- Backend tidak punya autentikasi dan memakai CORS terbuka.

**Keputusan:** sync tetap **disabled/gated**. Dokumen ini tidak merancang protokol sync. Implementasi SQLite tidak boleh mengaktifkan atau memperluas sync.

### 4.7 Temuan yang relevan untuk SQLite — **Verified from repository**

1. **Auto-seed** di `init()` harus dihapus.
2. **Overpayment di-clamp** harus diganti menjadi penolakan.
3. **Saldo mutable** harus diganti menjadi saldo turunan ledger.
4. **Tanggal UTC** (`toISOString().split('T')[0]`) berpotensi menggeser tanggal lokal; ADR-001 menandai ini sebagai masalah yang perlu diperbaiki.
5. **`generateUUID()` memakai `Math.random()`**; belum diputuskan apakah akan diganti crypto UUID (AQ-05).
6. **`getSummaryStats().totalCustomers`** menghitung semua customer, sedangkan `getCustomers()` hanya aktif. Perbedaan ini perlu keputusan.
7. **Tidak ada index** karena belum ada SQL; index perlu dirancang untuk saldo dan riwayat.
8. **Tidak ada backup/export**; SQLite saja bukan backup.
9. **Tidak ada test framework**; verifikasi saat ini manual/type-check.

### 4.8 Status type-check — **Verified from repository (resolved)**

Di commit `d2dd62e`, `pnpm exec tsc --noEmit` di `mobile/` **gagal**:

```text
App.tsx(83,42): error TS2769: No overload matches this call.
  Property 'backgroundColor' does not exist on type ... StatusBar ...
exit=2
```

Ini **bukan** error dari `expo-sqlite`; ini error yang sudah ada sebelumnya. Error ini sudah **diperbaiki pada Task 7 (`602b31b`)** dengan menghapus prop `backgroundColor` yang tidak didukung React Native 0.88.1. `barStyle="dark-content"` tetap dipertahankan, dan konfigurasi TypeScript tidak diubah.

Verifikasi ulang 2026-12-02 pada `602b31b`:

| Project | Hasil |
|---|---|
| `mobile` | **Lulus** (exit 0). |
| `backend` | **Lulus** (exit 0). |

Type-check sekarang bersih, sehingga tidak lagi menjadi penghalang untuk pekerjaan SQLite. Ini tetap verifikasi statis, bukan pengujian runtime UI di perangkat.

---

## 5. Keputusan yang Harus Dipertahankan

### 5.1 Keputusan ADR-001 — **Approved**

| Area | Keputusan | Status implementasi |
|---|---|---|
| Storage engine | `expo-sqlite` | **Approved**; spike Android/Web terverifikasi, implementasi produksi belum |
| Platform utama | Android | **Approved**; spike terverifikasi manual |
| Platform pendukung | Web untuk development/demo/portofolio | **Approved**; spike Web terverifikasi di Chrome/localhost, hosting produksi belum |
| Perilaku aplikasi | Offline-first | **Approved** |
| API | Pertahankan API `LocalDatabase` sejauh praktis | **Approved** |
| Query | Raw SQL, tanpa ORM | **Approved** |
| Skema | Migrasi berversi | **Approved** |
| Sumber saldo | Saldo diturunkan dari ledger | **Approved** |
| Uang | Integer Rupiah | **Approved** |
| Saldo awal | Entri ledger khusus | **Approved** |
| Overpayment | Ditolak untuk versi awal | **Approved** |
| Demo data | Opt-in, tidak auto-seed | **Approved** |
| Sync | Disabled/gated | **Approved** |

### 5.2 Batas dokumen ini

Dokumen ini **tidak mengubah** keputusan di atas. Jika analisis di sini tampak menyarankan perubahan, perubahan itu harus melalui ADR baru atau persetujuan eksplisit pemilik. Contoh: jika Web ternyata tidak layak, keputusan untuk mengganti model Web harus diputuskan pemilik, bukan diasumsikan.

---

## 6. Temuan Resmi `expo-sqlite` untuk SDK 58

### 6.1 Versi dan platform — **Verified from official documentation**

Dokumentasi Expo SDK 58 untuk `expo-sqlite` menyatakan:

- Platform: **Android, iOS, macOS, tvOS, Web**.
- **Included in Expo Go**.
- Versi yang direkomendasikan: **`~58.0.18`**.
- Database **persisted across restarts of your app**.
- Di Apple TV, file database berada di cache directory, bukan documents directory (tidak relevan untuk Android/Web).

Registry npm juga mencatat `expo-sqlite@58.0.18` dengan peer dependency `expo`, `react`, `react-native`, dan dependency `await-lock ^2.2.2`.

### 6.2 Instalasi — **Verified from official documentation**

Perintah resmi untuk pnpm:

```sh
pnpm expo install expo-sqlite
```

Catatan:

- Perintah ini harus dijalankan dari `mobile/`, bukan root repository.
- Perintah ini akan mengubah `mobile/package.json` dan `mobile/pnpm-lock.yaml`.
- `expo install` memilih versi yang kompatibel dengan SDK 58.
- Untuk pemakaian dasar, tidak perlu menambahkan plugin `expo-sqlite` ke `app.json`.
- Plugin/config native hanya diperlukan untuk opsi seperti `enableFTS`, `useSQLCipher`, atau `customBuildFlags`.

### 6.3 API dasar — **Verified from official documentation**

API async yang relevan:

| API | Kegunaan |
|---|---|
| `SQLite.openDatabaseAsync(name)` | Membuka/membuat database. |
| `db.execAsync(sql)` | Menjalankan beberapa statement sekaligus. **Tidak** meng-escape parameter; jangan dipakai untuk input pengguna. |
| `db.runAsync(sql, params)` | Menjalankan write dengan parameter binding. |
| `db.getFirstAsync<T>(sql, params)` | Mengambil satu baris. |
| `db.getAllAsync<T>(sql, params)` | Mengambil banyak baris. |
| `db.withTransactionAsync(task)` | Transaksi otomatis commit/rollback; **didukung Web**. |
| `db.withExclusiveTransactionAsync(task)` | Transaksi eksklusif; **tidak didukung Web**. |
| `db.serializeAsync()` | Menyerialisasi database menjadi `Uint8Array`; didukung Android/Web. |
| `SQLite.backupDatabaseAsync(...)` | Backup ke database lain; didukung Android/Web. |

**Penting:** `execAsync()` tidak melakukan escaping. Untuk semua nilai dari pengguna, gunakan `runAsync`/`getAllAsync`/`getFirstAsync` dengan parameter binding.

### 6.4 Transaksi dan foreign key — **Verified from official documentation**

Dua fungsi transaksi punya perbedaan yang sangat penting:

| Fungsi | Platform | Catatan |
|---|---|---|
| `withTransactionAsync(task)` | Android, iOS, macOS, tvOS, **Web** | Tidak eksklusif; dapat disela query async lain. |
| `withExclusiveTransactionAsync(task)` | Android, iOS, macOS, tvOS | **Tidak didukung Web.** Berjalan di koneksi database baru. |

Dokumentasi Expo secara eksplisit menyatakan:

> `withExclusiveTransactionAsync()` runs on a new database connection, so connection settings made on your original database, such as `PRAGMA foreign_keys = ON`, do not apply inside it. `PRAGMA foreign_keys` has no effect inside a transaction, so you cannot turn it back on from `txn`. Use `withTransactionAsync()` when you need foreign key enforcement.

Implikasi untuk Warung Kasbon:

- Jika foreign key ingin ditegakkan **dan** Web didukung, gunakan `withTransactionAsync()` pada koneksi utama yang sudah menjalankan `PRAGMA foreign_keys = ON`.
- Karena `withTransactionAsync()` tidak eksklusif, tulis finansial perlu **antrean/mutex di level aplikasi** agar tidak saling menyela.
- `withExclusiveTransactionAsync()` bisa dipertimbangkan hanya untuk native, tetapi itu membuat perilaku Android dan Web berbeda. Untuk versi awal, kesamaan perilaku lebih penting daripada optimasi.

### 6.5 Migrasi `PRAGMA user_version` — **Verified from official documentation**

Contoh resmi Expo memakai pola:

1. Baca `PRAGMA user_version`.
2. Jika versi saat ini kurang dari versi target, jalankan migrasi berurutan.
3. Set `PRAGMA user_version = <target>` setelah migrasi selesai.

Pola ini sederhana dan cocok untuk aplikasi kecil. Namun, `user_version` hanya menyimpan satu integer; ia tidak mencatat nama migrasi atau waktu eksekusi. Untuk versi awal, ini cukup jika migrasi dijaga berurutan dan tidak pernah diubah setelah dirilis.

### 6.6 Web setup — **Verified from official documentation**

Dokumentasi Expo menyatakan:

> To use `expo-sqlite` on web, you need to configure Metro bundler to support **wasm** files and add HTTP headers to allow `SharedArrayBuffer` usage.

Konfigurasi `metro.config.js` yang dicontohkan:

```js
// Diterapkan di mobile/metro.config.js (Task 10); bentuk aktual mempertahankan
// enhanceMiddleware bawaan jika ada.
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Add wasm asset support
config.resolver.assetExts.push('wasm');

// Add COEP and COOP headers to support SharedArrayBuffer
config.server.enhanceMiddleware = (middleware) => {
  return (req, res, next) => {
    res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    middleware(req, res, next);
  };
};

module.exports = config;
```

Untuk hosting produksi, header yang sama harus dikonfigurasi di web server/hosting. Dokumentasi Expo memberi contoh `app.json` untuk Expo Hosting dengan `expo-router`; **project ini tidak memakai `expo-router`**, jadi contoh tersebut tidak bisa disalin langsung. Header harus diatur di lapisan hosting yang benar-benar dipakai.

Dokumentasi juga menyatakan:

- Build Web memakai **prebuilt WebAssembly** SQLite **tanpa full-text search (FTS)**.
- Untuk FTS di Web, perlu build WASM sendiri dari `expo/wa-sqlite` dan memanggil `SQLite.configureWeb({ wasmURL })` sebelum membuka database.
- Opsi config plugin seperti `enableFTS` hanya berlaku untuk Android/iOS.

### 6.7 SQLCipher dan Expo Go — **Verified from official documentation**

- SQLCipher **tidak didukung di Expo Go**.
- Untuk SQLCipher, perlu config `useSQLCipher` di `app.json` dan menjalankan `npx expo prebuild`, lalu memakai development build.
- Ini adalah perubahan signifikan untuk project managed workflow dan harus menjadi keputusan terpisah (Q-09/AQ-08).

### 6.8 Backup/serialize — **Verified from official documentation**

- `serializeAsync()` menghasilkan `Uint8Array` dari database; didukung Android/Web.
- `backupDatabaseAsync()` membuat backup ke database lain; didukung Android/Web.
- Keduanya adalah building block, **bukan** solusi backup lengkap. Untuk mengekspor file ke penyimpanan pengguna atau membagikannya, kemungkinan perlu `expo-file-system`/`expo-sharing` atau mekanisme download Web. Dependensi tambahan itu belum disetujui.

### 6.9 Ringkasan bukti

| Klaim | Klasifikasi |
|---|---|
| `expo-sqlite` mendukung Android dan Web | **Verified from official documentation** |
| `expo-sqlite` termasuk di Expo Go | **Verified from official documentation** |
| Versi yang direkomendasikan `~58.0.18` | **Verified from official documentation** + registry npm |
| Database bertahan setelah restart | **Verified from official documentation** |
| Web butuh Metro `.wasm` + COEP/COOP | **Verified from official documentation** |
| Web memakai prebuilt WASM tanpa FTS | **Verified from official documentation** |
| `withExclusiveTransactionAsync` tidak didukung Web | **Verified from official documentation** |
| SQLCipher tidak didukung Expo Go | **Verified from official documentation** |
| Web memakai OPFS | **Verified from repository** (source `expo/expo`) |
| Persistensi Web di project ini | **Verified** — headless Chrome, setelah reload |
| Persistensi Android di project ini | **Verified manual oleh pemilik** — setelah reload |

---

## 7. Analisis Android

### 7.1 Status: **Verified (owner manual) — spike only**

Berdasarkan dokumentasi resmi, dependency yang terpasang, type-check, bundle Android, uji logika SQLite, dan verifikasi manual pemilik, pemakaian dasar `expo-sqlite` di Android berfungsi untuk spike: app terbuka, database terbuka, CRUD dan self-test lulus, serta data bertahan setelah reload. Ini bukan bukti kesiapan produksi.

### 7.2 Bukti

| Bukti | Klasifikasi |
|---|---|
| Dokumentasi SDK 58 mencantumkan Android sebagai platform yang didukung. | **Verified from official documentation** |
| `expo-sqlite` termasuk dalam Expo Go. | **Verified from official documentation** |
| Project memakai Expo managed workflow; tidak ada folder native. | **Verified from repository** |
| Android adalah platform operasional utama (ADR-001). | **Approved** |
| Tidak ada kebutuhan config plugin untuk pemakaian dasar. | **Verified from official documentation** |
| Database bertahan setelah restart aplikasi. | **Verified from official documentation** |

### 7.3 Kondisi dan risiko Android

| Kondisi/risiko | Dampak | Status |
|---|---|---|
| `expo-sqlite` sudah terpasang untuk spike. | Fondasi dependency tersedia; integrasi produksi belum ada. | **Current** |
| Runtime Android sudah diuji manual oleh pemilik. | Alur dasar spike terbukti berjalan. | **Verified (owner manual)** |
| Persistensi setelah reload sudah diuji pemilik. | Data spike bertahan. | **Verified (owner manual)** |
| Agent tidak dapat mengulang pengujian Android. | Bukti runtime berasal dari laporan pemilik, bukan pengujian ulang agent. | **Unverified by agent** |
| Expo Go vs development build. | Pemakaian dasar bisa di Expo Go; SQLCipher/FTS/custom build butuh development build. | **Verified from official documentation** |
| Uninstall aplikasi atau clear app data menghapus database. | Data hilang permanen tanpa backup. | **Standard platform behavior; belum diuji di project ini** |
| HP hilang/rusak. | Data hilang. | **Risk** |
| SQLCipher tidak tersedia di Expo Go. | Tidak ada enkripsi at-rest secara default. | **Verified from official documentation** |
| `Math.random()` untuk UUID. | Risiko tabrakan rendah tetapi bukan crypto-secure. | **Open (AQ-05)** |
| Tanggal UTC. | Tanggal transaksi bisa bergeser. | **Known issue** |
| Tidak ada test otomatis. | Regresi mudah lolos. | **Current** |

### 7.4 Yang harus diverifikasi di spike Android

1. `pnpm expo install expo-sqlite` berhasil dan aplikasi masih bisa start di Expo Go.
2. Database bisa dibuka, tabel uji dibuat, satu baris ditulis, dan dibaca kembali.
3. Setelah aplikasi ditutup paksa (kill) dan dibuka lagi, baris masih ada.
4. `PRAGMA user_version` terbaca dan bisa di-set.
5. `PRAGMA foreign_keys = ON` benar-benar menolak baris anak tanpa induk.
6. `withTransactionAsync` melakukan rollback saat error.
7. Tidak ada crash karena `expo-sqlite` atau konflik dependency.
8. Type-check tetap lulus: `pnpm exec tsc --noEmit` di `mobile/` dan `backend/` (error `StatusBar` sudah diperbaiki di `602b31b`).

Status per 2026-12-03: item 1–4, 7, dan 8 sudah diverifikasi (item 1, 2–4, dan 7 lewat pengujian manual pemilik). Item 5 (`PRAGMA foreign_keys`) dan 6 (rollback) belum diuji secara khusus oleh spike; keduanya tetap tugas verifikasi sebelum skema produksi. Lihat §7.5.

### 7.5 Hasil implementasi spike Task 9 — **Verified from repository, logic test, dan manual Android**

**Dependency terpasang:** `expo-sqlite@~58.0.18` (resolved `58.0.18`), ditambah `await-lock@2.2.2` sebagai transitive dependency. `pnpm expo install expo-sqlite` juga menambahkan plugin `expo-sqlite` ke `mobile/app.json` tanpa opsi tambahan.

**File spike yang dibuat:**

| File | Peran |
|---|---|
| `mobile/src/database/spike/connection.ts` | Membuka satu koneksi ke database spike secara lazy dan menangani error pembukaan. |
| `mobile/src/database/spike/migrations.ts` | Migrasi berversi dengan `PRAGMA user_version` dan transaksi. |
| `mobile/src/database/spike/notesRepository.ts` | CRUD parameterized untuk tabel `spike_notes`. |
| `mobile/src/database/spike/selfTest.ts` | Urutan insert → select → update → select → delete → select. |
| `mobile/src/database/spike/SqliteSpikeScreen.tsx` | UI uji: status koneksi, versi schema, daftar record, tombol tambah/update/delete, dan self-test. |
| `mobile/src/database/spike/errors.ts` | Format error yang aman untuk ditampilkan. |

**Entry point sementara:** tombol `DEV: SQLite Spike` di `mobile/App.tsx`, hanya tampil di dashboard. Ini bukan navigasi permanen dan mudah dihapus.

**Database dan tabel:**

- Nama database: `warung_kasbon_sqlite_spike.db` — terpisah dari database backend `warung_cloud.db`.
- Tabel: `spike_notes`, **bukan** `sqlite_spike_notes`. SQLite mencadangkan prefix `sqlite_` untuk internal, sehingga nama yang disarankan di task tidak valid. Ini ditemukan saat uji SQL dan sudah diperbaiki.
- v1: `id INTEGER PRIMARY KEY AUTOINCREMENT`, `title TEXT NOT NULL`, `created_at TEXT NOT NULL`.
- v2: menambahkan `note TEXT` (opsional).
- Nilai input memakai parameter binding (`?`), bukan interpolasi string. Satu-satunya interpolasi adalah `PRAGMA user_version = <konstanta internal>` karena PRAGMA tidak mendukung parameter binding.

**API `expo-sqlite` yang dipakai:** `openDatabaseAsync`, `execAsync`, `runAsync`, `getAllAsync`, `getFirstAsync`, dan `withTransactionAsync`. Migrasi memakai `PRAGMA user_version` dan `PRAGMA table_info`.

**Hasil verifikasi:**

| Pemeriksaan | Hasil | Bukti |
|---|---|---|
| Instalasi dependency | **PASS** | `expo-sqlite 58.0.18`; lockfile menyimpan `~58.0.18`. |
| Type-check mobile | **PASS** | `pnpm exec tsc --noEmit`, exit 0. |
| Type-check backend | **PASS** | `pnpm exec tsc --noEmit`, exit 0. |
| Bundle Android | **PASS** | `pnpm expo export --platform android`, 636 modules, exit 0. |
| Migrasi v0 → v1 → v2 | **PASS (logic test)** | Modul migrasi dijalankan terhadap SQLite nyata lewat adapter sementara. |
| Migrasi v1 → v2, data lama tetap ada | **PASS (logic test)** | Baris v1 tetap ada; kolom `note` bernilai `null`. |
| Migrasi ulang tidak dijalankan lagi | **PASS (logic test)** | `appliedVersions` kosong saat schema sudah v2. |
| Insert/select/update/delete | **PASS (logic test)** | Repository dan self-test dijalankan terhadap SQLite nyata. |
| Buka database `expo-sqlite` di Android | **PASS (owner manual)** | Pemilik melaporkan database terbuka. |
| Aplikasi start di Android | **PASS (owner manual)** | Pemilik melaporkan app terbuka normal. |
| CRUD dan self-test di Android | **PASS (owner manual)** | Pemilik melaporkan tambah/baca/ubah/hapus dan self-test lulus. |
| Persistensi Android setelah reload | **PASS (owner manual)** | Pemilik melaporkan data bertahan setelah app dibuka ulang. |
| Agent mengulang runtime Android | **NOT RUN** | Tidak ada device/emulator/`adb` di environment ini. |

**Catatan penting:** hasil "logic test" memakai modul TypeScript spike yang sama, tetapi dijalankan dengan adapter `sqlite3`, **bukan** `expo-sqlite` native. Baris Android di atas berasal dari laporan manual pemilik, bukan dari pengujian ulang agent. `PRAGMA foreign_keys` dan rollback transaksi belum diuji khusus oleh spike.

`pnpm expo install --check` tidak selesai karena request jaringan timeout. Ini bukan bukti ketidakcocokan dependency; versi yang terpasang sudah diverifikasi dari `package.json`, lockfile, dan output `expo install`.

---

## 8. Analisis Web

### 8.1 Status: **Verified with conditions (Chrome/localhost) — spike only**

Web berfungsi untuk spike setelah `metro.config.js` menambahkan dukungan `.wasm` dan header COOP/COEP. Inisialisasi, CRUD, self-test, dan persistensi setelah reload lulus di headless Chrome. Hosting produksi, Safari, Firefox, dan browser mobile belum diuji.

### 8.2 Temuan resmi — **Verified from official documentation**

| Temuan | Detail |
|---|---|
| Web didukung | `expo-sqlite` mencantumkan Web sebagai platform. |
| Butuh Metro `.wasm` | `config.resolver.assetExts.push('wasm')`. |
| Butuh header COEP/COOP | `Cross-Origin-Embedder-Policy: credentialless`, `Cross-Origin-Opener-Policy: same-origin`. |
| Butuh `SharedArrayBuffer` | Header dipakai agar `SharedArrayBuffer` tersedia. |
| Hosting produksi | Header harus diatur di web server/hosting, bukan hanya dev server. |
| FTS | Prebuilt WASM Web tidak memiliki FTS; perlu build sendiri jika dibutuhkan. |
| `configureWeb()` | Untuk WASM kustom; dipanggil sebelum membuka database. |
| `withExclusiveTransactionAsync` | Tidak didukung Web. |
| `directory` option | Tidak didukung Web. |

### 8.3 Temuan repository — **Verified from repository**

| Temuan | Implikasi |
|---|---|
| `mobile/metro.config.js` ada (Task 10). | Menambahkan `wasm` ke `assetExts` dan header COOP/COEP pada dev middleware. |
| Tidak ada `app.config.js`/`eas.json`. | Tidak ada konfigurasi hosting/header yang sudah ada. |
| Tidak ada `expo-router`. | Contoh `app.json` header untuk Expo Hosting + `expo-router` di dokumentasi tidak berlaku langsung. |
| Web memakai `expo start --web`. | Dev server Metro memakai `enhanceMiddleware`; dev server tidak dapat dijalankan di environment ini karena batas file watcher OS. |
| Tidak ada deployment/hosting configuration. | Header produksi belum direncanakan. |
| `react-native-web` dan `react-dom` terpasang. | Web berjalan di Chrome untuk spike. |
| Web export menghasilkan asset WASM 641 KB. | WASM kini dikenali Metro dan disertakan dalam build. |

### 8.4 Persistensi Web: OPFS — **Verified from repository** dan **Verified from official documentation (MDN)**

Source `expo/expo` branch `sdk-58` menunjukkan:

- `packages/expo-sqlite/web/worker.ts` memilih `AccessHandlePoolVFS` untuk database persisten dan `MemoryVFS` untuk `:memory:`.
- `AccessHandlePoolVFS` memakai `navigator.storage.getDirectory()` dan `createSyncAccessHandle()`.
- Source melempar error jika `navigator.storage` tidak tersedia: “not supported by your browser or context is not secure”.

MDN menyatakan OPFS:

- Hanya tersedia di **secure context (HTTPS)**.
- Tersedia di Web Workers.
- Didukung luas sejak Maret 2023.

**Implikasi:**

- `http://localhost` dianggap secure context oleh browser modern (MDN Secure Contexts), jadi development lokal bisa bekerja.
- `http://192.168.x.x:8081` (LAN) **bukan** secure context; OPFS bisa gagal. Ini penting jika Web diuji dari HP melalui LAN.
- Data Web terikat pada **origin** (skema + host + port). Mengganti port/host membuat database berbeda.
- Data OPFS bisa dihapus saat user membersihkan site data; bukan backup.

### 8.5 Kompatibilitas browser — **Verified from MDN browser-compat-data**

| Fitur | Chrome | Firefox | Safari | Chrome Android | Safari iOS |
|---|---|---|---|---|---|
| `FileSystemDirectoryHandle` (OPFS) | 86 | 111 | 15.2 | 109 | mirror Safari |
| `FileSystemSyncAccessHandle` | 102 | 111 | 15.2 | 109 | mirror Safari |
| `navigator.storage.getDirectory()` | 86 | 111 | 15.2 | 109 | mirror Safari |

Angka ini adalah data kompatibilitas MDN, bukan hasil uji di project ini. Browser lama atau mode private/incognito bisa berperilaku berbeda.

### 8.6 Kondisi yang harus dipenuhi Web

| Kondisi | Alasan | Status |
|---|---|---|
| Tambahkan `metro.config.js` dengan `assetExts.push('wasm')` | Agar file WASM dikenali Metro. | **Done (Task 10)** |
| Tambahkan COEP `credentialless` + COOP `same-origin` di dev server | Agar `SharedArrayBuffer` tersedia. | **Done (middleware di-unit-check)** |
| Tambahkan header yang sama di hosting produksi | Agar build produksi berfungsi. | **Wajib sebelum deploy** |
| Jalankan di `localhost` atau HTTPS | OPFS hanya di secure context. | **Verified** (localhost) |
| Pastikan `crossOriginIsolated === true` | Indikator header benar. | **PASS** |
| Pastikan `navigator.storage.getDirectory` tersedia | Indikator OPFS tersedia. | **PASS** |
| Uji persistensi setelah refresh | Data harus tetap ada. | **PASS** |
| Uji persistensi setelah browser ditutup total | Perilaku browser/eviction. | **NOT RUN** |
| Uji multi-tab | Potensi konflik/race. | **Unknown** |
| Uji browser target | Chrome/Firefox/Safari bisa berbeda. | **Chrome PASS; Firefox/Safari unverified** |
| Pastikan COEP tidak memblokir asset cross-origin | `credentialless` lebih longgar, tetapi tetap perlu diuji. | **PASS untuk asset same-origin di test** |

### 8.7 Web findings yang belum pasti

| Temuan | Klasifikasi |
|---|---|
| Web mempertahankan data setelah refresh di project ini | **Verified** — headless Chrome, reload penuh. |
| Web bekerja di Chrome desktop modern | **Verified** — Chrome 155 headless, `localhost`. |
| Web bekerja di Safari/Firefox | **Unknown** — kompatibilitas OPFS ada, tetapi kombinasi WASM/worker/header belum diuji. |
| Multi-tab aman untuk write bersamaan | **Unknown** — belum ada mekanisme lock antar-tab. |
| Data Web bertahan setelah browser ditutup total | **NOT RUN** — OPFS persisten, tetapi belum diuji. |
| Data Web aman dari penghapusan site data | **Tidak** — user/browser bisa menghapus. |
| WAL didukung penuh di Web | **Unknown** — dokumentasi Expo menyarankan WAL secara umum, tetapi VFS Web belum diuji untuk WAL. |
| COEP `credentialless` didukung semua browser target | **Unverified** — perlu uji browser. |

### 8.7.1 Hasil implementasi dan verifikasi Web Task 10

**Akar masalah:** `expo-sqlite@58.0.18` mengimpor `wa-sqlite.wasm` dari `web/worker.ts`, tetapi Expo Metro default tidak memasukkan `wasm` ke `resolver.assetExts`. Repository belum memiliki `metro.config.js` sebelum Task 10. Akibatnya Web bundling gagal dengan:

```text
Unable to resolve "./wa-sqlite/wa-sqlite.wasm"
```

**Perbaikan:** `mobile/metro.config.js` dibuat dengan `wasm` di `assetExts` dan middleware COOP/COEP. Tidak ada dependency baru dan tidak ada perubahan versi.

**Hasil:**

| Pemeriksaan | Hasil | Bukti |
|---|---|---|
| Web bundling | **PASS** | `pnpm expo export --platform web`: 295 modules, exit 0. |
| Asset WASM | **PASS** | `wa-sqlite.5e61fe84….wasm` (641 KB) disertakan di export. |
| Header isolasi | **PASS** | `crossOriginIsolated=true`, `SharedArrayBuffer` tersedia, OPFS tersedia. |
| Inisialisasi database | **PASS** | Fresh OPFS: schema v0 → v2, migrasi v1 dan v2 diterapkan. |
| Tambah data | **PASS** | Tombol `+ Tambah` membuat record; daftar bertambah. |
| Update data | **PASS** | Tombol `Update` mengubah judul record. |
| Delete data | **PASS** | Tombol `Delete` menghapus record terbaru. |
| Self-test CRUD | **PASS** | Insert, select, update, select, delete, select semuanya lulus. |
| Persistensi setelah reload | **PASS** | Reload penuh; record hasil update masih ada; migrasi menjadi no-op. |
| Error runtime | **Tidak ada** | Tidak ada `Runtime.exceptionThrown` atau `Network.loadingFailed`. |
| Android bundling | **PASS** | `pnpm expo export --platform android`: 636 modules, exit 0. |

**Metode runtime:** Web export statis disajikan oleh server uji sementara dengan header `Cross-Origin-Embedder-Policy: credentialless` dan `Cross-Origin-Opener-Policy: same-origin`, lalu diuji dengan Chrome 155 headless melalui Chrome DevTools Protocol. OPFS dibersihkan lebih dulu agar migrasi diuji dari database kosong.

**Keterbatasan pengujian:**

- Expo dev server tidak dapat dijalankan di environment ini karena batas file watcher OS (`ENOSPC`); middleware `metro.config.js` divalidasi terpisah, sedangkan runtime diuji lewat export statis + header.
- Hanya desktop Chrome di `localhost` yang diuji.
- Persistensi setelah browser ditutup total, multi-tab, Safari, Firefox, dan browser mobile belum diuji.
- Header hosting produksi belum dikonfigurasi.

### 8.8 Fallback jika Web tidak layak

ADR-001 menolak model storage terpisah (misalnya IndexedDB/AsyncStorage khusus Web) sebagai default karena menciptakan dua model data. Jika Web ternyata tidak bisa memakai `expo-sqlite`:

1. **Jangan diam-diam** membuat implementasi storage kedua.
2. Pemilik harus memutuskan: Web tetap demo dengan data in-memory (tidak untuk data nyata), Web ditunda, atau ada ADR baru untuk fallback.
3. Android tetap menjadi target operasional utama.

---

## 9. Pemetaan API `LocalDatabase`

### 9.1 Prinsip

- Pertahankan nama dan bentuk method publik sejauh praktis.
- Layar tetap memanggil method yang sama.
- Kembalikan **plain object**, bukan referensi hidup.
- `current_balance` tetap ada di objek `Customer`, tetapi dihitung dari ledger.
- Jangan mengubah perilaku bisnis diam-diam. Perubahan yang disengaja (misalnya overpayment ditolak) harus terlihat di UI dan test.

### 9.2 Tabel pemetaan

| Method | Perilaku target | Perubahan yang disengaja | Catatan |
|---|---|---|---|
| `init()` | Buka database, set pragma, jalankan migrasi, **tanpa seed**. Idempotent. | Auto-seed dihapus. | `App.tsx` memanggil `init()` setiap load; gunakan satu promise yang di-memoize. |
| `getSummaryStats()` | Query agregat dari `customers` + saldo ledger. | `totalCustomers` perlu keputusan: semua atau hanya aktif. | Saat ini semua; `getCustomers` hanya aktif. |
| `getCustomers(search?)` | Query customer aktif + saldo turunan; cari nama/telepon; urut saldo menurun. | Pencarian harus tetap substring literal; tambahkan tie-breaker `name ASC`. | Gunakan parameter binding; jangan `execAsync` untuk input. |
| `addCustomer(...)` | Insert ke `customers`; kembalikan objek dengan `current_balance: 0`. | Tidak ada perubahan besar. | Validasi nama dan `credit_limit`. |
| `recordTransaction(...)` | Validasi; hitung saldo; tolak overpayment; insert ledger; commit atomik; kembalikan transaksi. | Overpayment ditolak, bukan di-clamp. | Perlu write queue/mutex. |
| `getCustomerTransactions(id)` | Query ledger customer; urut tanggal + waktu. | Tidak ada perubahan besar. | Kembalikan plain object. |
| `getPendingMutations()` | Query `sync_status = 'PENDING'`. | Tetap ada untuk kompatibilitas. | Jangan dipanggil selama sync disabled. |
| `markMutationsSynced(...)` | Update status. | Tetap ada. | Hanya boleh dipanggil setelah acknowledgement server (belum ada). |
| `mergeRemoteData(...)` | **Jangan dipakai** sampai protokol sync disetujui. | Berpotensi merusak saldo turunan. | Sync gated. |
| `generateUUID()` | Tetap dipakai sementara. | Belum diputuskan (AQ-05). | Bisa diganti crypto UUID di tugas terpisah. |

### 9.3 Dampak ke layar

| Layar | Dampak | Tindakan yang diperlukan |
|---|---|---|
| `App.tsx` | `init()` sekarang membuka DB dan migrasi. | Pastikan error ditampilkan, bukan hanya `console.error`; `loading` tidak boleh berhenti seolah sukses jika DB gagal. |
| `QuickDebtScreen.tsx` | Sudah memuat ulang customer setelah write. | Tidak banyak berubah; pastikan error validasi ditampilkan. |
| `PaymentScreen.tsx` | Saat ini tidak memeriksa overpayment; `remaining` dihitung lokal. | Tambahkan pre-check overpayment dan ambil saldo dari DB setelah write. Tampilkan pesan yang jelas. |
| `DashboardScreen.tsx` | Tombol sync masih ada. | Pastikan sync tetap gated; jangan mengaktifkan. |
| `syncEngine.ts` | Memakai method `LocalDatabase`. | Jangan dipanggil; pertimbangkan gating eksplisit. |

### 9.4 Yang tidak boleh berubah diam-diam

- Arti `DEBT` dan `PAYMENT`.
- Arti `current_balance` di UI (tetap jumlah yang harus dibayar).
- Format Rupiah di layar.
- Perilaku pencarian nama/telepon.
- Arti `is_active`.
- Status sync tidak boleh berubah menjadi `SYNCED` tanpa acknowledgement server.

---

## 10. Rancangan Skema Konseptual v1

> **Peringatan:** Bagian ini **konseptual**. Ini bukan DDL, bukan migrasi, dan bukan skema final. Nama tabel/kolom/tipe/index harus disetujui pemilik sebelum implementasi. Jangan menyalin bagian ini menjadi file SQL tanpa keputusan eksplisit.

### 10.1 Prinsip skema

- Uang disimpan sebagai **integer Rupiah**, bukan `REAL`.
- Saldo **tidak** disimpan sebagai kolom mutable; dihitung dari ledger.
- Setiap entri ledger milik satu customer.
- `type` menentukan arah: menambah utang atau mengurangi utang.
- Semua `amount` positif; arah ditentukan oleh `type`.
- Timestamp audit dipisahkan dari tanggal transaksi.
- Demo data dapat dibedakan dari data nyata.
- Sync status dipertahankan untuk masa depan, tetapi sync belum aktif.

### 10.2 Entitas `customers` — **Proposed**

| Kolom | Tipe konseptual | Constraint/arti |
|---|---|---|
| `id` | TEXT | Primary key; UUID string. |
| `name` | TEXT | Wajib; tidak kosong setelah trim. |
| `phone` | TEXT NULL | Opsional. |
| `address` | TEXT NULL | Opsional. |
| `credit_limit` | INTEGER | Default 0; tidak negatif. Apakah ditegakkan? **Open (AQ-18)**. |
| `is_active` | INTEGER | 0/1; default 1. |
| `sync_status` | TEXT | `PENDING`/`SYNCED`/`FAILED`; default `PENDING`. |
| `is_demo` | INTEGER | 0/1; default 0. Usulan untuk membedakan demo. **Proposed.** |
| `created_at` | TEXT | ISO 8601 UTC; audit. |
| `updated_at` | TEXT | ISO 8601 UTC; audit. |

**Tidak ada kolom `current_balance`.** Nilai itu dihitung saat dibaca.

### 10.3 Entitas `transactions` — **Proposed**

| Kolom | Tipe konseptual | Constraint/arti |
|---|---|---|
| `id` | TEXT | Primary key; UUID string. |
| `customer_id` | TEXT | Wajib; foreign key ke `customers.id`. |
| `type` | TEXT | `DEBT`, `PAYMENT`, dan usulan `OPENING_BALANCE`. **Open (AQ-02/AQ-03)**. |
| `amount` | INTEGER | Wajib; > 0; integer Rupiah. |
| `notes` | TEXT NULL | Opsional. |
| `transaction_date` | TEXT | Tanggal kalender lokal `YYYY-MM-DD`. **Open (Q-07/AQ-06)**. |
| `payment_method` | TEXT NULL | `CASH`/`TRANSFER`/`QRIS`; untuk `DEBT` saat ini diisi `CASH` agar sesuai tipe `Transaction`. |
| `sync_status` | TEXT | `PENDING`/`SYNCED`/`FAILED`; default `PENDING`. |
| `is_demo` | INTEGER | 0/1; default 0. **Proposed.** |
| `created_at` | TEXT | ISO 8601 UTC; audit. |
| `updated_at` | TEXT | ISO 8601 UTC; audit. |

**Catatan:** Nama tabel `transactions` dipertahankan agar dekat dengan tipe `Transaction` yang sudah ada. Apakah akan dinamai `ledger_entries` adalah keputusan penamaan, bukan keputusan bisnis.

### 10.4 Index — **Proposed**

| Index | Kolom | Alasan |
|---|---|---|
| `idx_transactions_customer` | `(customer_id)` | Saldo dan riwayat per customer. |
| `idx_transactions_customer_date` | `(customer_id, transaction_date, created_at)` | Riwayat terurut. |
| `idx_transactions_sync_status` | `(sync_status)` | Pending mutations (sync gated). |
| `idx_customers_active_name` | `(is_active, name)` | Daftar/pencarian customer aktif. |

Index final harus diuji dengan volume data realistis; jangan menambah index spekulatif tanpa bukti.

### 10.5 Saldo turunan — **Proposed**

Secara konseptual:

```text
saldo(customer) =
    jumlah(amount untuk entri DEBT)
  + jumlah(amount untuk entri OPENING_BALANCE)
  - jumlah(amount untuk entri PAYMENT)
```

Ketentuan:

- Hanya entri milik customer tersebut.
- Semua `amount` positif; arah ditentukan `type`.
- Tidak ada kolom saldo mutable.
- Saldo negatif tidak boleh terjadi pada alur normal (overpayment ditolak). Jika terjadi, itu indikasi data tidak konsisten dan harus terdeteksi.
- Query aktual, index, dan strategi cache belum final (AQ-07).

**Catatan performa:** saldo dihitung saat dibaca. Untuk volume kecil warung, ini sederhana dan benar. Jika volume besar, cache/optimasi bisa dipertimbangkan kemudian, tetapi bukan sumber kebenaran baru.

### 10.6 Saldo awal — **Proposed, butuh keputusan**

ADR-001 menyetujui saldo awal sebagai **entri ledger khusus**. Mekanisme teknisnya belum final (AQ-03).

Opsi yang bisa dipertimbangkan:

| Opsi | Kelebihan | Kekurangan | Status |
|---|---|---|---|
| A. `type = 'OPENING_BALANCE'`, amount positif menambah utang | Eksplisit; mudah diaudit; mudah ditampilkan sebagai “Saldo awal”. | Menambah nilai baru di `TransactionType`; perlu mapping ke UI. | **Rekomendasi awal** |
| B. `type = 'DEBT'` + flag `is_opening = 1` | Tidak menambah tipe. | Kurang eksplisit; risiko salah filter/penghitungan ganda. | Alternatif |
| C. `amount` bertanda (DEBT positif, PAYMENT negatif) | Satu kolom arah. | Bertentangan dengan validasi `amount > 0`; UI saat ini menganggap nominal positif. | Tidak disarankan untuk v1 |

Rekomendasi awal: **Opsi A**, dengan batasan versi awal hanya mendukung saldo awal yang menambah utang (customer berutang ke warung). Saldo awal kredit (warung berutang ke customer) tidak didukung sampai ada keputusan bisnis. Ini harus disetujui pemilik.

### 10.7 Demo data — **Proposed**

ADR-001 mewajibkan demo data:

- opt-in,
- dapat dibedakan dari data nyata,
- dapat dihapus,
- tidak pernah auto-seed.

Usulan: kolom `is_demo` di `customers` dan `transactions`. Loader demo hanya berjalan setelah aksi eksplisit pemilik. Penghapusan demo hanya menghapus baris `is_demo = 1`, dengan konfirmasi. Data nyata tidak boleh ikut terhapus.

Alternatif: database demo terpisah. Ini lebih bersih untuk pemisahan, tetapi menambah kompleksitas koneksi/switch. Keputusan ada pada pemilik.

### 10.8 Kolom sync — **Proposed**

- `sync_status` dipertahankan untuk kompatibilitas dan masa depan.
- `updated_at` dipertahankan untuk audit.
- Jangan menambah kolom sync spekulatif (misalnya `remote_id`, `version`, `deleted_at`) sebelum protokol sync disetujui.
- `mergeRemoteData()` tidak boleh dipakai sampai aturan konflik dan acknowledgement disetujui.

### 10.9 Keputusan skema yang masih terbuka

| ID | Pertanyaan | Referensi |
|---|---|---|
| S-01 | Nama tabel final: `transactions` atau `ledger_entries`? | AQ-01 |
| S-02 | Konvensi tanda/tipe ledger final? | AQ-02 |
| S-03 | Representasi saldo awal final? | AQ-03 |
| S-04 | Mekanisme migrasi: `user_version` atau tabel migrasi? | AQ-04 |
| S-05 | Format tanggal/timestamp final? | AQ-06 |
| S-06 | Apakah saldo di-cache? Index apa yang diperlukan? | AQ-07 |
| S-07 | Apakah `is_demo` cukup, atau perlu tabel/batch demo terpisah? | ADR-001 |
| S-08 | Apakah `payment_method` boleh NULL untuk `DEBT`? | — |
| S-09 | Apakah `credit_limit` ditegakkan? | AQ-18 |
| S-10 | Apakah perlu `reversal_of` untuk koreksi? | AQ-17 |

---

## 11. Aturan Validasi dan Integritas Finansial

### 11.1 Nominal — **Approved direction**

- Harus **integer Rupiah**.
- Harus > 0 untuk transaksi.
- Harus `Number.isSafeInteger`.
- Tolak `NaN`, `Infinity`, desimal, string kosong, dan nilai negatif.
- Jangan memakai `parseFloat` untuk penyimpanan.
- Batas atas belum ditetapkan (Q-11); jangan mengarang batas.
- Tipe kolom `INTEGER` di SQLite **tidak otomatis** menolak angka desimal seperti `1.5`; validasi aplikasi wajib, dan tambahkan CHECK di database (misalnya `typeof(amount) = 'integer'`) jika ingin menolak desimal di level database.

### 11.2 Tipe entri

- `DEBT` menambah utang.
- `PAYMENT` mengurangi utang.
- `OPENING_BALANCE` (jika disetujui) menambah utang.
- Tipe lain ditolak.
- Validasi juga di level database (CHECK constraint) dan di level aplikasi; jangan hanya mengandalkan UI.

### 11.3 Overpayment — **Approved: reject**

Aturan:

- Payment tidak boleh melebihi saldo terutang.
- Payment yang sama dengan saldo diperbolehkan (lunas).
- Jika melebihi, **tolak** dan jangan menulis entri apa pun.
- Jangan clamp ke nol.
- Jangan membuat saldo negatif.
- Pesan error harus jelas: berapa saldo saat ini dan berapa yang dicoba dibayar.
- Pemeriksaan saldo harus dilakukan **di dalam transaksi yang sama** dengan penulisan, untuk menghindari race.

### 11.4 Atomicity

Operasi yang menulis lebih dari satu tabel (misalnya insert ledger + update audit customer) harus berada dalam satu transaksi database. Jika salah satu gagal, semuanya rollback.

Rekomendasi awal:

- Gunakan `withTransactionAsync()` agar kompatibel Android dan Web.
- Tambahkan antrean/mutex write di level aplikasi karena `withTransactionAsync()` tidak eksklusif.
- Jangan memakai `withExclusiveTransactionAsync()` sebagai satu-satunya mekanisme jika Web harus didukung.
- Jangan memakai `execAsync()` untuk nilai dari pengguna.

### 11.5 Foreign key — **Verified from official documentation**

- SQLite mematikan foreign key secara default.
- Jalankan `PRAGMA foreign_keys = ON` setelah membuka koneksi, **di luar transaksi**.
- `PRAGMA foreign_keys` tidak berpengaruh di dalam transaksi.
- `withExclusiveTransactionAsync()` memakai koneksi baru sehingga setting FK di koneksi utama tidak berlaku; gunakan `withTransactionAsync()` jika FK harus ditegakkan.

### 11.6 Tanggal — **Open (Q-07/AQ-06)**

- `transaction_date` sebaiknya tanggal kalender lokal `YYYY-MM-DD`, bukan hasil `toISOString()` UTC.
- `created_at`/`updated_at` sebaiknya timestamp audit UTC ISO 8601.
- Perilaku transaksi lintas tengah malam harus diputuskan.
- Jangan mengubah tanggal historis saat migrasi.

### 11.7 Koreksi dan audit — **Open (AQ-17)**

- Jangan menghapus riwayat keuangan tanpa persetujuan eksplisit.
- Untuk kesalahan, pertimbangkan entri pembalik (reversal) daripada edit/hapus.
- Mekanisme reversal belum disetujui; jangan menambahkannya diam-diam.

### 11.8 Invariant finansial yang harus selalu benar

1. `saldo = jumlah ledger` untuk setiap customer.
2. Tidak ada saldo negatif pada alur normal.
3. Semua amount integer > 0.
4. Payment tidak melebihi saldo saat ditulis.
5. Tidak ada transaksi yatim (customer tidak ada).
6. Tidak ada ID duplikat.
7. Total dashboard = jumlah saldo customer aktif.
8. Jumlah customer dengan utang = customer aktif dengan saldo > 0.
9. Tidak ada data demo yang tercampur tanpa penanda.
10. Tidak ada perubahan data tanpa `updated_at` yang sesuai.

---

## 12. Strategi Migrasi dan Versi Skema

### 12.1 Prinsip — **Approved**

- Migrasi berversi.
- Jangan mengubah migrasi yang sudah dirilis.
- Uji pada database baru dan database lama.
- Jangan membuat migrasi destruktif tanpa persetujuan.
- Backup sebelum migrasi yang menyentuh data nyata.

### 12.2 `PRAGMA user_version` — **Proposed**

Untuk versi awal, gunakan `PRAGMA user_version`:

1. Buka database.
2. Set `PRAGMA journal_mode = WAL` **di luar transaksi** (SQLite: journal mode tidak bisa diubah saat transaksi aktif).
3. Set `PRAGMA foreign_keys = ON` **di luar transaksi**.
4. Baca `PRAGMA user_version`.
5. Jika versi < target, jalankan migrasi berurutan di dalam satu transaksi.
6. Set `PRAGMA user_version = target` sebagai langkah terakhir di dalam transaksi yang sama.
7. Commit. Jika gagal, rollback dan jangan set versi.

Catatan:

- `PRAGMA journal_mode` tidak bisa diubah saat transaksi aktif (SQLite docs).
- `PRAGMA foreign_keys` adalah no-op di dalam transaksi (SQLite docs).
- `PRAGMA user_version` hanya integer; tidak mencatat nama migrasi.
- Jika VFS Web ternyata tidak mendukung WAL, jangan paksa; uji dan putuskan fallback (D-13/R-16).
- Jika kelak butuh audit migrasi, tabel `schema_migrations` bisa dipertimbangkan. Itu keputusan terpisah (AQ-04).

### 12.3 Urutan migrasi konseptual

| Versi | Isi | Status |
|---|---|---|
| 0 | Belum ada database / database kosong. | **Current** |
| 1 | Tabel `customers`, `transactions`, index, constraint dasar. | **Proposed** |
| 2+ | Perubahan aditif di masa depan (misalnya kolom baru, index baru). | **Future** |

**Penting:** nomor tahap implementasi (0–6 di bawah) **bukan** nomor versi skema. Tahap 1 (spike) tidak boleh menetapkan skema produksi. Versi skema baru ditetapkan pada Tahap 2 setelah disetujui.

### 12.4 Tahap implementasi 0–6

#### Tahap 0 — Baseline

| Aspek | Isi |
|---|---|
| Tujuan | Mencatat kondisi awal. |
| Kondisi | In-memory; belum ada persistensi aplikasi. |
| Perubahan kode | Tidak ada. |
| Data | Tidak ada data durable. |
| Exit criteria | Dokumen ini disetujui sebagai dasar spike. |

#### Tahap 1 — Spike kelayakan

| Aspek | Isi |
|---|---|
| Tujuan | Membuktikan `expo-sqlite` bisa dibuka, menulis, membaca, dan bertahan di Android dan Web. |
| Perubahan | Tambah dependency (disetujui); tambah kode spike sementara; tambah `metro.config.js` untuk Web. |
| Skema | Tabel uji sementara; **bukan** skema produksi. |
| Data | Hanya data sintetis/disposable. Jangan data nyata. |
| Exit criteria | Android: write → kill → reopen → data ada. Web: header benar, OPFS tersedia, write → refresh → data ada (atau keterbatasan Web terdokumentasi). |
| Risiko | Konfigurasi Web gagal; dependency conflict. |

#### Tahap 2 — Skema v1 dan migration runner

| Aspek | Isi |
|---|---|
| Tujuan | Menetapkan skema v1 final dan mekanisme migrasi. |
| Perubahan | Implementasi migrasi v1; tabel/index/constraint; `PRAGMA user_version`. |
| Data | Database uji; belum data nyata. |
| Exit criteria | Skema disetujui; fresh install membuat v1; migrasi diuji; type-check bersih. |
| Risiko | Skema salah; constraint kurang; migrasi tidak idempotent. |

#### Tahap 3 — Read path `LocalDatabase`

| Aspek | Isi |
|---|---|
| Tujuan | `init`, `getCustomers`, `getSummaryStats`, `getCustomerTransactions` memakai SQLite. |
| Perubahan | Query read-only; saldo turunan; empty state; hapus auto-seed. |
| Data | Data sintetis; demo belum opt-in. |
| Exit criteria | Aplikasi menampilkan data dari DB; empty state benar; total benar; tidak ada auto-seed. |
| Risiko | Query saldo salah; pencarian berubah; performa. |

#### Tahap 4 — Write path dan aturan finansial

| Aspek | Isi |
|---|---|
| Tujuan | `addCustomer`, `recordTransaction` menulis ke SQLite dengan validasi dan atomicity. |
| Perubahan | Insert customer/ledger; validasi integer; overpayment reject; write queue; perbaikan tanggal; penyesuaian `PaymentScreen`. |
| Data | Data sintetis; belum data nyata. |
| Exit criteria | Debt/payment/overpayment test lulus; saldo = ledger; restart tetap ada; UI menampilkan error dengan jelas. |
| Risiko | Race condition; overpayment tidak tertangani UI; tanggal salah. |

#### Tahap 5 — Demo data opt-in

| Aspek | Isi |
|---|---|
| Tujuan | Demo data hanya muncul setelah aksi eksplisit dan bisa dihapus. |
| Perubahan | Loader demo; penanda `is_demo`; aksi hapus demo; empty state. |
| Data | Demo sintetis, terpisah dari data nyata. |
| Exit criteria | DB kosong tetap kosong; demo load/remove bekerja; data nyata tidak terhapus. |
| Risiko | Demo tercampur data nyata; penghapusan salah sasaran. |

#### Tahap 6 — Verifikasi persistensi, backup/export, sign-off

| Aspek | Isi |
|---|---|
| Tujuan | Membuktikan data bertahan dan bisa dipulihkan; menetapkan batas platform. |
| Perubahan | Backup/export/restore; verifikasi Android dan Web; dokumentasi hasil. |
| Data | Data sintetis untuk uji restore; data nyata hanya setelah backup teruji. |
| Exit criteria | Restart/process kill/Web refresh teruji; backup dibuat dan **restore diuji**; batasan Web terdokumentasi; owner sign-off. |
| Risiko | Backup tidak bisa direstore; kehilangan data; Web tidak layak. |

**Sync tidak termasuk Tahap 0–6.** Sync tetap gated sampai prasyarat ADR-001 terpenuhi.

### 12.5 Data safety dan risiko migrasi

#### Tidak ada data lama yang bisa dimigrasikan

Data saat ini hanya ada di memori. Setelah aplikasi ditutup, data hilang. Tidak ada file database lama yang bisa dibaca atau dimigrasikan. Karena itu:

- Jangan mengklaim “migrasi data dari in-memory”.
- Jika sudah ada data nyata yang dimasukkan ke prototipe, data itu **tidak dapat diselamatkan** setelah proses berakhir. Catat ulang secara manual sebelum mengganti aplikasi.
- Implementasi SQLite dimulai dari database baru (fresh), bukan migrasi data lama.

#### Risiko saat migrasi skema di masa depan

| Risiko | Mitigasi |
|---|---|
| Migrasi gagal di tengah jalan | Jalankan dalam transaksi; rollback; jangan set `user_version`. |
| Aplikasi versi lama membuka skema baru | Deteksi `user_version` lebih tinggi; tolak membuka/menulis; jangan downgrade/destroy. |
| Dua tab Web menjalankan migrasi bersamaan | Belum ada cross-tab lock; batasi Web satu tab atau tambahkan mekanisme lock yang disetujui. |
| Data rusak karena perubahan manual | Jangan edit DB manual; gunakan aplikasi; backup sebelum perubahan. |
| Kehilangan data karena uninstall/clear data | Backup/export sebelum data nyata; uji restore. |
| Migrasi destruktif | Dilarang tanpa persetujuan; utamakan perubahan aditif. |

#### Checklist sebelum migrasi yang menyentuh data nyata

1. Backup database dibuat.
2. Backup **direstore** ke database uji dan diverifikasi.
3. Migrasi diuji pada salinan data sintetis yang menyerupai data nyata.
4. `PRAGMA integrity_check` dijalankan setelah migrasi.
5. Aplikasi menampilkan error yang jelas jika migrasi gagal.
6. Tidak ada auto-reset/auto-delete.
7. Owner menyetujui migrasi.

### 12.6 Rollback dan recovery

- Jika migrasi gagal di dalam transaksi, rollback otomatis; `user_version` tidak berubah.
- Jika aplikasi crash saat migrasi, database harus tetap pada versi lama atau versi baru yang konsisten; jangan ada skema setengah jadi.
- Jika database tidak bisa dibuka, jangan menghapusnya otomatis. Tampilkan error dan minta bantuan/restore.
- Backup harus disimpan di lokasi yang tidak ikut terhapus saat uninstall.

### 12.7 Downgrade

Belum ada kebijakan downgrade. Rekomendasi awal:

- Jika `user_version` di database **lebih tinggi** dari versi kode, aplikasi menolak menulis dan menampilkan pesan.
- Jangan melakukan “downgrade” dengan menghapus kolom/tabel.
- Pemilik harus memutuskan apakah downgrade didukung atau tidak.

---

## 13. Rencana Pengujian

### 13.1 Kondisi saat ini — **Verified from repository**

- Tidak ada `test`, `lint`, atau `format` script di `mobile/` atau `backend/`.
- Tidak ada test framework terpasang.
- Tidak ada CI configuration.
- Verifikasi yang ada: type-check manual, review source, Android/Web export, uji logika SQLite sementara, verifikasi manual Android oleh pemilik, dan uji Web headless Chrome sementara di luar repository.
- Uji Task 9–10 **bukan** test framework dan tidak menggantikan test suite permanen.

Menambahkan tooling test adalah tugas terpisah yang membutuhkan persetujuan (`AGENTS.md` §12). Dokumen ini hanya merencanakan.

### 13.2 Unit test — pure functions

Target:

| Fungsi | Kasus |
|---|---|
| `validateAmount` | 1, 1000, `Number.MAX_SAFE_INTEGER` diterima; 0, -1, 1.5, `NaN`, `Infinity`, string ditolak. |
| `calculateBalance` | DEBT menambah; PAYMENT mengurangi; OPENING_BALANCE menambah; tipe tidak dikenal ditolak; urutan tidak memengaruhi hasil. |
| `canApplyPayment` | amount < saldo diterima; amount = saldo diterima; amount > saldo ditolak. |
| `formatLocalDate` | Tanggal lokal benar; tidak bergeser karena UTC; tengah malam; akhir bulan/tahun. |
| `mapRowToCustomer` | Row SQL → objek `Customer`; `current_balance` terisi; tipe angka benar. |
| `mapRowToTransaction` | Row SQL → objek `Transaction`; `null` handling. |

Unit test tidak membutuhkan database dan bisa dijalankan cepat.

### 13.3 Database test

Target:

1. Fresh database membuat skema v1; `user_version = 1`.
2. Insert customer; baca kembali; bentuk objek benar.
3. Insert DEBT; saldo bertambah.
4. Insert PAYMENT; saldo berkurang.
5. Payment > saldo ditolak; tidak ada baris baru; saldo tidak berubah.
6. Payment = saldo; saldo menjadi 0; tidak negatif.
7. Foreign key menolak transaksi tanpa customer.
8. CHECK constraint menolak amount 0/negatif/desimal dan tipe tidak dikenal.
9. `getCustomers` mengembalikan hanya aktif; pencarian nama/telepon; urutan benar.
10. `getSummaryStats` cocok dengan data.
11. `getCustomerTransactions` urut benar.
12. Rollback: error di tengah transaksi tidak meninggalkan baris parsial.
13. `PRAGMA integrity_check` mengembalikan `ok`.

### 13.4 Integration test — `LocalDatabase`

Target:

1. `init()` idempotent; tidak auto-seed; DB kosong tetap kosong.
2. `addCustomer` → `getCustomers` → bentuk dan nilai benar.
3. `recordTransaction` DEBT → saldo di `getCustomers` benar.
4. `recordTransaction` PAYMENT → saldo benar.
5. Overpayment → error; tidak ada perubahan.
6. `getCustomerTransactions` mengembalikan riwayat yang benar.
7. Objek yang dikembalikan adalah plain object; tidak ada referensi hidup.
8. `getPendingMutations` dan `markMutationsSynced` tetap berfungsi secara lokal, tetapi tidak dipanggil oleh alur sync.
9. `mergeRemoteData` **tidak** diuji sebagai alur aktif; sync gated.

### 13.5 Platform test — Android

Manual, karena belum ada test framework/device automation:

1. Buka project di Expo Go pada perangkat Android.
2. Buka aplikasi; pastikan tidak ada demo auto-seed.
3. Tambah customer; tambah kasbon; tambah pembayaran.
4. Tutup paksa aplikasi (kill), buka lagi; data masih ada.
5. Matikan jaringan/airplane mode; aplikasi tetap bisa menulis dan membaca.
6. Uji overpayment; pastikan ditolak dan saldo tidak berubah.
7. Uji pembayaran penuh; saldo 0, bukan negatif.
8. Uji restart HP (jika praktis).
9. Uji uninstall/clear data di perangkat uji **hanya** dengan data sintetis; pahami data hilang.
10. Catat versi Android/Expo Go dan hasil.

### 13.6 Platform test — Web

1. Jalankan `pnpm web` dari `mobile/`.
2. Buka `http://localhost:<port>`; pastikan `crossOriginIsolated === true`.
3. Pastikan `navigator.storage.getDirectory` tersedia.
4. Tulis data; refresh; data masih ada.
5. Tutup tab, buka lagi; data masih ada.
6. Tutup browser total, buka lagi; data masih ada (jika browser mendukung).
7. Buka dua tab; uji tulis bersamaan; catat perilaku (kemungkinan belum aman).
8. Clear site data; pastikan data hilang (ini menunjukkan OPFS bukan backup).
9. Uji di Chrome, Firefox, Safari jika tersedia; catat versi.
10. Uji dari LAN `http://192.168.x.x`; pastikan apakah gagal karena bukan secure context.
11. Uji hosting produksi/header jika ada; jika belum ada, tandai **Unverified**.

### 13.7 Migration test

1. Fresh install: `user_version` 0 → 1; skema benar.
2. Upgrade: DB v1 dengan data sintetis → migrasi v2 (masa depan); data lama tetap.
3. Migrasi gagal: simulasikan error; pastikan rollback dan `user_version` tidak berubah.
4. Downgrade: DB v2 dibuka kode v1; pastikan aplikasi menolak dengan aman (jika kebijakan ini dipilih).
5. Backup/restore: backup → ubah data → restore → data kembali.
6. `PRAGMA integrity_check` setelah setiap migrasi.

### 13.8 Financial invariant test

Setiap skenario harus memeriksa:

- saldo = jumlah ledger;
- tidak ada saldo negatif;
- semua amount integer > 0;
- payment ≤ saldo;
- total dashboard = jumlah saldo;
- jumlah customer berutang benar;
- tidak ada transaksi yatim;
- tidak ada ID duplikat.

### 13.9 Performance test

- Buat data sintetis: 100, 1.000, 10.000 transaksi.
- Ukur waktu `getCustomers`, `getSummaryStats`, `getCustomerTransactions`.
- Periksa query plan (`EXPLAIN QUERY PLAN`) untuk memastikan index dipakai.
- Jangan mengklaim performa sebelum diukur.
- Jika lambat, pertimbangkan index/cache/pagination sebagai keputusan terpisah (AQ-07).

### 13.10 Test data

- Gunakan nama dan nomor telepon sintetis.
- Jangan memakai data pelanggan nyata.
- Jangan memakai screenshot/data nyata di dokumentasi.
- Tandai data demo dengan `is_demo` jika skema mendukung.

### 13.11 Tooling test

Belum diputuskan. Kandidat perlu persetujuan pemilik. Jangan menambahkan dependency test sekarang. Untuk test database, jangan mengandalkan modul Node `expo-sqlite` yang tidak terdokumentasi untuk testing; verifikasi utama tetap di Android/Web.

---

## 14. Risiko dan Mitigasi

| ID | Risiko | Dampak | Kemungkinan | Mitigasi | Status |
|---|---|---|---|---|---|
| R-01 | Konfigurasi Web (WASM/header) salah atau tidak ada | Web SQLite gagal total | Tinggi jika tanpa konfigurasi | `metro.config.js` + header; `crossOriginIsolated` terverifikasi di Chrome | **Resolved (Chrome/localhost)** |
| R-02 | OPFS tidak tersedia (non-secure context/browser lama) | Web tidak persisten | Sedang | Gunakan `localhost`/HTTPS; uji browser target; fallback diputuskan owner | **Mitigated (localhost); browser lain unverified** |
| R-03 | Multi-tab Web menulis bersamaan | Data konflik/race | Tidak diketahui | Batasi satu tab; pertimbangkan Web Locks; uji | **Unknown** |
| R-04 | Migrasi gagal | Data rusak/hilang | Sedang | Transaksi; backup; uji restore; jangan auto-reset | **Mitigable** |
| R-05 | Overpayment tidak ditangani UI | User bingung; transaksi ditolak tanpa penjelasan | Sedang | Pre-check di `PaymentScreen`; pesan jelas; test | **Open** |
| R-06 | Tanggal UTC menggeser tanggal lokal | Laporan salah | Tinggi | Helper tanggal lokal; test tengah malam; Q-07 | **Known issue** |
| R-07 | Saldo turunan lambat | UI lambat | Rendah–sedang | Index; ukur; cache jika perlu (AQ-07) | **Open** |
| R-08 | Tidak ada test otomatis | Regresi finansial | Tinggi | Tambah tooling test (tugas terpisah) | **Current** |
| R-09 | Tidak ada backup | Data hilang permanen | Tinggi | Backup/export + restore teruji sebelum data nyata | **P0** |
| R-10 | SQLCipher tidak tersedia di Expo Go | Data tidak terenkripsi | Sedang | Keputusan Q-09; development build jika perlu | **Open** |
| R-11 | Tombol sync masih aktif | Data terkirim ke backend tidak aman | Tinggi | Gating eksplisit; jangan panggil sync; pesan disabled | **P0** |
| R-12 | Data nyata dimasukkan sebelum backup | Kehilangan data | Tinggi | Larang data nyata sampai backup/restore teruji | **P0** |
| R-13 | `current_balance` snapshot di layar usang | Angka tidak sinkron | Sedang | Reload setelah write; jangan mengandalkan snapshot lama | **Mitigable** |
| R-14 | Web storage eviction/quota | Data hilang | Tidak diketahui | Backup/export; uji; dokumentasikan | **Unknown** |
| R-15 | COEP memblokir asset cross-origin | UI rusak | Sedang | Uji asset; `credentialless`; sesuaikan hosting | **PASS untuk asset same-origin; cross-origin unverified** |
| R-16 | WAL tidak didukung VFS Web | Perilaku berbeda/gagal | Tidak diketahui | Uji di spike; fallback journal mode jika perlu | **Unknown** |
| R-17 | `withTransactionAsync` disela query lain | Race finansial | Sedang | Write queue/mutex; uji konkurensi | **Open** |
| R-18 | `PRAGMA foreign_keys` lupa diaktifkan | Transaksi yatim | Sedang | Set saat open; test FK; jangan pakai exclusive txn untuk FK | **Mitigable** |
| R-19 | pnpm hoisting/dependency conflict | Instalasi gagal | Rendah | `pnpm expo install`; review lockfile; uji start | **Low** |
| R-20 | Type-check sempat gagal sebelum perubahan | Verifikasi baru tidak bersih | Tinggi | **Resolved** di `602b31b`; jaga `tsc --noEmit` tetap lulus | **Resolved** |
| R-21 | Spike belum dijalankan di Android | Persistensi native belum terbukti | Tinggi | Sudah diverifikasi manual pemilik: CRUD + persistensi lulus | **Resolved (owner manual)** |
| R-22 | Entry point `DEV: SQLite Spike` tertinggal | UI produksi terganggu | Rendah | Hapus setelah spike selesai | **Open** |
| R-23 | Hosting Web tidak mengirim COOP/COEP | SQLite Web gagal di produksi | Tinggi | Konfigurasi header di hosting nyata dan uji | **Open** |
| R-24 | Web hanya diuji di Chrome/localhost | Browser/host lain bisa gagal | Sedang | Uji Firefox/Safari/mobile dan host nyata | **Open** |

---

## 15. Pertanyaan Terbuka dan Keputusan Owner

Pertanyaan berikut membutuhkan keputusan **pemilik proyek**. Jangan menjawab dengan asumsi. Beberapa sudah tercatat di `docs/ARCHITECTURE.md` §P; jangan menduplikasi jawabannya di sini.

| ID | Pertanyaan | Rekomendasi awal | Alasan butuh owner | Referensi |
|---|---|---|---|---|
| D-01 | Skema v1 final: nama tabel/kolom/tipe/index/constraint? | Gunakan rancangan §10 sebagai bahan, bukan final. | Menyentuh data finansial dan migrasi. | AQ-01 |
| D-02 | Konvensi tanda ledger: amount selalu positif + type, atau amount bertanda? | Amount selalu positif; type menentukan arah. | Memengaruhi validasi, query, dan UI. | AQ-02 |
| D-03 | Saldo awal: tipe khusus, flag, atau signed amount? | `OPENING_BALANCE` positif menambah utang; kredit awal tidak didukung dulu. | Aturan bisnis dan audit. | AQ-03, Q-10 |
| D-04 | Migrasi: `PRAGMA user_version` atau tabel `schema_migrations`? | `user_version` untuk v1; tabel jika butuh audit. | Memengaruhi rollback/observability. | AQ-04 |
| D-05 | ID: tetap `Math.random()` atau crypto UUID? | Tetap sementara; pertimbangkan crypto UUID di tugas terpisah. | Risiko tabrakan/keamanan. | AQ-05 |
| D-06 | Tanggal: local calendar date + timestamp audit? Bagaimana transaksi lintas tengah malam? | `transaction_date` lokal `YYYY-MM-DD`; timestamp audit UTC. | Laporan dan audit. | Q-07, AQ-06 |
| D-07 | Saldo dihitung saat dibaca atau di-cache? Index apa? | Hitung saat dibaca untuk v1; ukur; cache hanya jika perlu. | Performa vs kesederhanaan. | AQ-07 |
| D-08 | Enkripsi at-rest? | Belum; SQLCipher butuh dev build, bukan Expo Go. | Privasi jika HP hilang. | Q-09, AQ-08 |
| D-09 | Backup/export: format, lokasi, restore? | Rancang sebelum data nyata; uji restore. | Kehilangan data. | Q-08, AQ-09 |
| D-10 | Web: syarat, batasan, fallback? | Web hanya setelah spike lulus; jika tidak, demo-only atau tunda. | Menentukan platform scope. | AQ-10 |
| D-11 | Demo data: `is_demo` atau database terpisah? | `is_demo` + aksi opt-in/remove. | Mencegah demo tercampur data nyata. | ADR-001 |
| D-12 | Transaksi lintas platform: `withTransactionAsync` + mutex? | Ya, untuk Android/Web yang sama. | Konsistensi dan FK. | Expo docs |
| D-13 | WAL di Web didukung? | Uji di spike; jangan asumsikan. | Perbedaan perilaku platform. | SQLite/Expo |
| D-14 | `credit_limit` ditegakkan? | Belum, sampai aturan disetujui. | Bisa memblokir kasbon sah. | Q-11, AQ-18 |
| D-15 | Koreksi: edit, reversal, atau keduanya? | Reversal untuk audit; jangan edit/hapus diam-diam. | Integritas riwayat. | AQ-17 |
| D-16 | Tooling test apa yang ditambahkan? | Tugas terpisah; jangan tambah sekarang. | Dependency dan biaya perawatan. | AGENTS §12 |
| D-17 | Tombol sync dinonaktifkan? | Ya, sampai prasyarat ADR terpenuhi. | Keamanan data. | ADR-001 |
| D-18 | Perbaiki error `StatusBar` sebelum spike? | **Sudah dikerjakan di `602b31b`**; mobile dan backend lulus type-check. | Verifikasi. | §4.8 |
| D-19 | Expo Go atau development build? | Expo Go untuk spike dasar; dev build hanya jika SQLCipher/FTS. | Konfigurasi native. | Expo docs |
| D-20 | Hosting Web dan header produksi? | Belum ada; putuskan sebelum deploy Web. | Web produksi butuh header. | Expo docs |

---

## 16. Rekomendasi Tugas Berikutnya

### 16.1 Task berikutnya — Desain skema produksi SQLite

> Catatan penomoran: dokumen ini sempat menyebut spike sebagai "Task 7". Task 7 dipakai untuk memperbaiki error `StatusBar` (`602b31b`), Task 9 untuk spike implementasi, dan Task 10 untuk perbaikan Web.

**Status:** spike Android dan Web sudah berjalan (§7.5 dan §8.7.1). Android diverifikasi manual oleh pemilik; Web diverifikasi dengan headless Chrome. Tidak ada bukti yang tersisa untuk pemakaian dasar engine.

**Task berikutnya:** desain skema produksi v1 dan strategi migrasi/data safety. Ini membutuhkan persetujuan pemilik sebelum implementasi.

**Prasyarat:**

- Skema ledger, integer Rupiah, opening balance, dan overpayment rejection disetujui.
- Strategi migrasi berversi dan rollback ditulis.
- Backup/export dan restore direncanakan serta diuji sebelum data nyata.
- Auto-seed demo data dihapus atau dijadikan opt-in.
- Sync tetap **disabled/gated**.

### 16.2 Status langkah

| Langkah | Status |
|---|---|
| Perbaiki type-check `StatusBar` | **Selesai** di `602b31b`; mobile dan backend lulus. |
| Instal `expo-sqlite` | **Selesai**; `58.0.18`. |
| Buat kode spike terisolasi | **Selesai**; lihat §7.5. |
| Uji migrasi dan CRUD pada level logika | **Selesai**; SQLite nyata via adapter. |
| Bundle Android | **Selesai**; `expo export --platform android` lulus. |
| Jalankan aplikasi di Android | **Selesai (owner manual)**; app dan database terbuka. |
| Write/read/update/delete + self-test di Android | **Selesai (owner manual)**. |
| Persistensi Android setelah reload | **Selesai (owner manual)**. |
| Web bundling + asset WASM | **Selesai**; Task 10. |
| Web init/CRUD/self-test/persistensi | **Selesai**; headless Chrome. |
| Header hosting produksi | **Belum**; `metro.config.js` hanya untuk dev server. |
| Uji Firefox/Safari/mobile browser | **Belum**. |
| Bersihkan entry point spike | **Belum**; tombol `DEV: SQLite Spike` masih ada sampai implementasi produksi. |

### 16.3 Acceptance criteria spike — status

| Kriteria | Status |
|---|---|
| Dependency terpasang dengan versi SDK 58 | **PASS** |
| Type-check mobile dan backend | **PASS** |
| Migration/CRUD secara logika | **PASS (logic test)** |
| Android bundle | **PASS** |
| Aplikasi start tanpa crash di Android | **PASS (owner manual)** |
| Database `expo-sqlite` terbuka di Android | **PASS (owner manual)** |
| Write/read/update/delete di Android | **PASS (owner manual)** |
| Data bertahan setelah restart di Android | **PASS (owner manual)** |
| Web bundling | **PASS** |
| Web database initialization | **PASS** (Chrome/localhost) |
| Web CRUD dan self-test | **PASS** (Chrome/localhost) |
| Web persistence setelah reload | **PASS** (Chrome/localhost) |
| Hosting Web produksi + header | **NOT RUN** |
| Web di Firefox/Safari/mobile | **NOT RUN** |
| Tidak ada data nyata | **PASS** — hanya catatan uji |
| Sync tidak diaktifkan | **PASS** — tidak diubah |

### 16.4 Setelah spike

- Lanjut ke **desain skema produksi v1** sebagai task terpisah yang disetujui.
- Jangan menganggap spike `spike_notes` sebagai skema produksi.
- Konfigurasi header COOP/COEP di hosting Web nyata sebelum deploy.
- Uji browser target dan multi-tab sebelum mengandalkan Web.
- Jika ada keraguan data safety: **stop**; jangan masukkan data nyata.

### 16.5 Yang tidak boleh dilakukan pada spike

- Jangan memakai data pelanggan nyata.
- Jangan membuat migrasi produksi.
- Jangan mengubah backend.
- Jangan mengaktifkan sync.
- Jangan menghapus/menimpa database apa pun.
- Jangan mengklaim “SQLite selesai” hanya karena spike berhasil.

---

## 17. Kriteria Go/No-Go

| Kriteria | Go | No-Go / Stop |
|---|---|---|
| Android dasar | Write/read/restart berhasil di Expo Go. | Crash, dependency conflict, atau data tidak bertahan. |
| Web dasar | Header benar, `crossOriginIsolated`, OPFS, write/refresh berhasil; atau owner menerima batasan. | Web tidak bisa dipersistenkan dan owner tidak menerima fallback. |
| Skema | Skema v1 disetujui; migrasi diuji. | Skema belum disetujui atau migrasi tidak aman. |
| Finansial | Integer, ledger, overpayment reject, saldo = ledger. | Saldo mutable/negatif, overpayment lolos, atau data parsial. |
| Data safety | Backup/export + restore teruji sebelum data nyata. | Backup belum ada; data nyata belum boleh. |
| Sync | Tetap disabled/gated. | Ada upaya mengaktifkan sync sebelum prasyarat. |
| Platform | Android prioritas; Web sesuai keputusan owner. | Web dipaksa menjadi syarat operasional tanpa verifikasi. |
| Testing | Rencana test disetujui; tooling ditambahkan terpisah. | Tidak ada cara memverifikasi invariant finansial. |

**Status Task 9–10:** kriteria Android dasar lulus lewat verifikasi manual pemilik, dan kriteria Web dasar lulus di headless Chrome/localhost. Ini adalah **Go untuk desain skema produksi**, bukan Go untuk memasukkan data nyata. Kriteria skema, finansial, backup, dan hosting Web produksi masih harus dipenuhi.

**Aturan tegas:** sampai backup/restore teruji, aplikasi **belum aman untuk data nyata**. Sampai prasyarat ADR-001 terpenuhi, sync **tetap disabled**.

---

## 18. Referensi

### 18.1 Dokumentasi resmi

| Sumber | URL | Dipakai untuk |
|---|---|---|
| Expo SDK 58 — SQLite | <https://docs.expo.dev/versions/v58.0.0/sdk/sqlite/> | Platform, versi, instalasi, API, migrasi, Web setup, SQLCipher. |
| Expo — Metro bundler | <https://docs.expo.dev/guides/customizing-metro/> | Konfigurasi Metro. |
| Expo — Using libraries | <https://docs.expo.dev/workflow/using-libraries/> | Instalasi library dengan `expo install`. |
| Expo — app.json/app.config | <https://docs.expo.dev/versions/v58.0.0/config/app/> | Konfigurasi aplikasi/plugin. |
| SQLite — PRAGMA | <https://www.sqlite.org/pragma.html#pragma_user_version> | `user_version`, `journal_mode`, `foreign_keys`. |
| SQLite — WAL | <https://www.sqlite.org/wal.html> | Write-ahead logging. |
| SQLite — Transactions | <https://www.sqlite.org/lang_transaction.html> | Semantik transaksi. |
| MDN — Secure Contexts | <https://developer.mozilla.org/en-US/docs/Web/Security/Secure_Contexts> | `https` dan `localhost` sebagai secure context. |
| MDN — OPFS | <https://developer.mozilla.org/en-US/docs/Web/API/File_System_API/Origin_private_file_system> | Secure context, OPFS, `getDirectory`. |
| MDN — SharedArrayBuffer | <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/SharedArrayBuffer> | Secure context + cross-origin isolation. |
| MDN — COEP | <https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Cross-Origin-Embedder-Policy> | Header COEP. |
| MDN — COOP | <https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Cross-Origin-Opener-Policy> | Header COOP. |
| Chrome — SharedArrayBuffer | <https://developer.chrome.com/blog/enabling-shared-array-buffer/> | Penjelasan cross-origin isolation. |
| npm — `expo-sqlite` | <https://registry.npmjs.org/expo-sqlite/58.0.18> | Versi dan dependency. |
| Expo source — `expo-sqlite` | <https://github.com/expo/expo/tree/sdk-58/packages/expo-sqlite> | Implementasi Web/worker/VFS. |
| `expo/wa-sqlite` | <https://github.com/expo/wa-sqlite> | Build WASM kustom (jika FTS dibutuhkan). |

### 18.2 Source repository yang diperiksa

| File | Relevansi |
|---|---|
| [`AGENTS.md`](../AGENTS.md) | Aturan proyek, keamanan, Git, dokumentasi. |
| [`docs/adr/ADR-001-local-storage.md`](adr/ADR-001-local-storage.md) | Keputusan storage yang harus dipertahankan. |
| [`docs/ARCHITECTURE.md`](ARCHITECTURE.md) | Arsitektur current/target dan AQ-01–AQ-18. |
| [`docs/PROGRESS.md`](PROGRESS.md) | Status proyek dan roadmap. |
| [`docs/PRD.md`](PRD.md) | Requirement Draft v0.1 dan Q-07–Q-11. |
| [`mobile/package.json`](../mobile/package.json) | Versi dependency, termasuk `expo-sqlite ~58.0.18`. |
| [`mobile/app.json`](../mobile/app.json) | Konfigurasi Expo. |
| [`mobile/tsconfig.json`](../mobile/tsconfig.json) | TypeScript strict. |
| [`mobile/src/database/sqlite.ts`](../mobile/src/database/sqlite.ts) | `LocalDatabase` in-memory. |
| [`mobile/src/types/index.ts`](../mobile/src/types/index.ts) | Tipe `Customer`, `Transaction`, `SummaryStats`. |
| [`mobile/App.tsx`](../mobile/App.tsx) | Inisialisasi dan lifecycle data. |
| [`mobile/src/screens/QuickDebtScreen.tsx`](../mobile/src/screens/QuickDebtScreen.tsx) | Penulisan DEBT. |
| [`mobile/src/screens/PaymentScreen.tsx`](../mobile/src/screens/PaymentScreen.tsx) | Penulisan PAYMENT; overpayment. |
| [`mobile/src/services/syncEngine.ts`](../mobile/src/services/syncEngine.ts) | Sync prototype. |

### 18.3 Catatan akses

- Dokumentasi dan source diakses pada **2026-12-02**.
- Dokumentasi resmi dapat berubah setelah tanggal ini.
- Source `expo/expo` yang diperiksa adalah branch `sdk-58`; bukan build yang terpasang di project.
- Angka kompatibilitas browser berasal dari MDN browser-compat-data, bukan hasil uji project.
- Tidak ada URL yang dibuat-buat; semua tautan di atas merujuk ke sumber yang diperiksa.

---

## Lampiran A — Glosarium Singkat

| Istilah | Arti sederhana |
|---|---|
| **SQLite** | Database kecil berbentuk file yang bisa dipakai tanpa server. |
| **`expo-sqlite`** | Library Expo untuk memakai SQLite di aplikasi. |
| **Ledger** | Buku catatan semua penambahan dan pengurangan utang; sumber kebenaran saldo. |
| **Saldo turunan** | Saldo yang dihitung dari ledger, bukan disimpan sebagai angka terpisah. |
| **Migrasi** | Perubahan struktur database dari versi lama ke versi baru. |
| **`PRAGMA user_version`** | Angka versi skema yang disimpan di file SQLite. |
| **WAL** | Mode journal SQLite yang biasanya lebih cepat. |
| **Foreign key** | Aturan yang memastikan transaksi hanya milik customer yang ada. |
| **OPFS** | Penyimpanan file privat browser yang dipakai `expo-sqlite` di Web. |
| **COOP/COEP** | Header HTTP yang membuat `SharedArrayBuffer` tersedia di Web. |
| **Cross-origin isolated** | Kondisi browser yang membolehkan shared memory; dicek lewat `crossOriginIsolated`. |
| **Secure context** | Konteks aman: HTTPS atau `localhost`. |
| **Spike** | Eksperimen kecil untuk membuktikan kelayakan sebelum implementasi penuh. |
| **Gated** | Sengaja dinonaktifkan sampai prasyarat terpenuhi. |

## Lampiran B — Checklist Review untuk Pemilik

Sebelum menyetujui spike `expo-sqlite`:

- [ ] Saya memahami dokumen ini mencakup perencanaan **dan hasil spike** Task 9–10, bukan implementasi produksi.
- [ ] Saya menyetujui penambahan dependency `expo-sqlite` untuk spike.
- [ ] Saya menyetujui pembuatan `metro.config.js` untuk Web.
- [ ] Saya memahami Web membutuhkan `localhost`/HTTPS dan header COOP/COEP.
- [ ] Saya memahami spike Web lulus di Chrome/localhost, tetapi hosting produksi dan browser lain belum terbukti.
- [ ] Saya memahami Android adalah target utama.
- [ ] Saya memahami tidak boleh memakai data nyata selama spike.
- [ ] Saya memahami sync tetap disabled.
- [ ] Saya memahami backup/restore harus ada sebelum data nyata.
- [ ] Saya memahami skema di §10 masih konseptual dan belum disetujui.
- [x] Error type-check `StatusBar` sudah diperbaiki di `602b31b`; mobile dan backend lulus `tsc --noEmit`.
- [ ] Saya akan meninjau diff dan hasil verifikasi sebelum commit.
