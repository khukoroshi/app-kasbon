# PRD — Warung Kasbon

**Product Requirements Document**

| Field | Nilai |
|---|---|
| Versi | 0.1 (Draft) |
| Tanggal | 2026-12-01 |
| Status dokumen | **Draft — menunggu persetujuan pemilik produk.** Isi yang ditandai **Usulan** atau **Pertanyaan terbuka** belum disetujui. |
| Pemilik produk | Pemilik warung (sekaligus developer) |
| Platform utama | Android (aplikasi Expo React Native) |
| Referensi terverifikasi | Commit `64aa1e5` |
| Dokumen terkait | [`AGENTS.md`](../AGENTS.md), [`docs/adr/ADR-001-local-storage.md`](adr/ADR-001-local-storage.md), [`docs/PROGRESS.md`](PROGRESS.md), [`README.md`](../README.md) |

> **Penting:** aplikasi saat ini adalah prototipe awal dan **belum aman untuk pembukuan keuangan nyata**. Data mobile masih disimpan di memori dan hilang saat aplikasi dimuat ulang. Dokumen ini mendefinisikan kebutuhan produk; sebagian besar belum diimplementasikan.

---

## 0. Cara membaca dokumen ini

### 0.1 Prioritas requirement

| Prioritas | Arti |
|---|---|
| **Must** | Wajib ada agar MVP dianggap selesai. |
| **Should** | Penting, tetapi bisa menyusul setelah Must terpenuhi. |
| **Could** | Berguna, belum tentu masuk MVP. |

### 0.2 Label status implementasi

Label di bawah konsisten dengan `docs/PROGRESS.md`.

| Label | Arti |
|---|---|
| **Terimplementasi** | Ada di source dan berfungsi untuk tujuan saat ini. Belum tentu persisten atau aman. |
| **Terimplementasi (in-memory)** | Ada di source, tetapi data hilang saat aplikasi dimuat ulang. |
| **Sebagian** | Sebagian perilaku ada, tetapi bagian penting masih hilang atau tidak andal. |
| **Belum** | Belum ada implementasi di source. |
| **Perlu verifikasi** | Kode mungkin ada, tetapi perilakunya belum dikonfirmasi di proyek/lingkungan ini. |
| **Disetujui, belum diimplementasikan** | Arah sudah disetujui di `AGENTS.md`/ADR-001, implementasi belum ada. |
| **Kebijakan berlaku** | Aturan operasional wajib yang bukan merupakan fitur aplikasi. |
| **Usulan** | Belum disetujui; memerlukan keputusan pemilik. |

### 0.3 Batas dokumen

- PRD ini **tidak** mengubah keputusan arsitektur di ADR-001.
- PRD ini **tidak** menyatakan fitur yang direncanakan sudah jadi.
- Laporan audit awal **tidak tersimpan di repository**; temuan teknis di sini sudah diverifikasi ulang langsung dari source pada commit di atas.
- Angka target performa tidak dicantumkan kecuali sebagai usulan yang perlu disetujui.

---

## 1. Ringkasan Produk

**Warung Kasbon** adalah aplikasi pencatatan kasbon (utang belanja pelanggan), pembayaran, dan sisa saldo untuk warung keluarga kecil.

### Masalah yang dipecahkan

Pencatatan kasbon saat ini banyak bergantung pada ingatan dan catatan yang tidak konsisten. Ketika anggota keluarga berganti shift, status utang pelanggan bisa tidak diketahui atau berbeda versi.

### Siapa yang menggunakan

Tiga anggota keluarga yang mengoperasikan warung dalam shift berbeda, dengan Android sebagai perangkat operasional utama.

### Mengapa dibangun

1. Memperbaiki operasional harian warung.
2. Menjadi proyek belajar software development.
3. Menjadi portofolio.
4. Berpotensi dikembangkan menjadi produk.

### Tingkat kematangan saat ini

Prototipe awal (*early prototype*). Tiga layar mobile dan endpoint backend sudah ada, tetapi:

- penyimpanan lokal **belum persisten**;
- saldo masih berupa field yang diubah langsung, belum diturunkan dari ledger;
- overpayment dibatasi secara diam-diam (*clamped*), bukan ditolak;
- backend belum memiliki autentikasi dan memakai CORS terbuka;
- sinkronisasi belum aman dan harus tetap nonaktif;
- belum ada automated test.

---

## 2. Visi Produk

> **Membuat pencatatan kasbon harian warung menjadi andal, mudah dipahami, dan bisa dipercaya oleh seluruh anggota keluarga yang bekerja bergantian — tanpa bergantung pada ingatan atau penjelasan lisan.**

Visi ini sengaja dibatasi pada pencatatan kasbon dan saldo. Warung Kasbon bukan ERP, bukan POS, dan bukan platform akuntansi perusahaan.

---

## 3. Problem Statement

### 3.1 Konteks dari pemilik (belum diverifikasi secara operasional)

Pernyataan berikut berasal dari konteks yang diberikan pemilik, bukan hasil audit teknis:

- Pencatatan kasbon sangat bergantung pada ingatan.
- Transaksi bisa terlupa atau tercatat tidak konsisten.
- Tiga anggota keluarga bekerja pada shift berbeda.
- Anggota yang masuk shift berikutnya belum tentu tahu status utang pelanggan.
- Saldo pelanggan bisa sulit diverifikasi.
- Riwayat pembayaran dan kasbon seharusnya lebih mudah ditinjau.
- Data tidak boleh hilang hanya karena aplikasi di-restart.

### 3.2 Masalah teknis yang terverifikasi dari source

| # | Masalah | Bukti |
|---|---|---|
| 1 | Tidak ada penyimpanan persisten | `mobile/src/database/sqlite.ts` memakai `Map` di memori; tidak ada SQL yang dieksekusi di `mobile/src`. |
| 2 | Data hilang saat reload/refresh | Konsekuensi langsung dari penyimpanan in-memory. |
| 3 | Demo data muncul otomatis | `init()` memanggil `seedInitialData()` saat data kosong; `App.tsx` memanggil `init()` pada setiap pemuatan data. |
| 4 | Saldo tidak diturunkan dari ledger | `recordTransaction()` mengubah `customer.current_balance` secara langsung. |
| 5 | Overpayment tidak ditolak | `Math.max(0, current_balance - amount)` membuang kelebihan tanpa peringatan. |
| 6 | Riwayat transaksi belum bisa dilihat | `getCustomerTransactions()` ada, tetapi tidak dipanggil oleh layar mana pun. |
| 7 | Backend dapat menghapus saldo tanpa transaksi | Rekalkulasi backend hanya menjumlahkan `transactions`. |
| 8 | Sinkronisasi bisa melaporkan sukses palsu | `runSync()` mengembalikan `success: true` meski respons push/pull gagal. |

Rincian dampak dan bukti lengkap ada di `docs/PROGRESS.md` §6.

---

## 4. Target Pengguna

### 4.1 Pengguna utama

- **Anggota keluarga yang mengoperasikan warung** pada shift berbeda.
- **Pemilik/developer**, yang juga dapat melakukan tugas operasional.

### 4.2 Konteks penggunaan

- Tiga anggota keluarga bekerja bergantian.
- Transaksi perlu dicatat cepat saat warung melayani pembeli.
- Tingkat kenyamanan tiap anggota terhadap aplikasi **belum diketahui**.
- Alur harus meminimalkan langkah dan kebingungan.
- Pengguna harus bisa mempercayai saldo dan riwayat yang ditampilkan.

### 4.3 Yang belum diketahui (jangan diasumsikan)

- Apakah ketiga anggota memakai **satu perangkat yang sama** atau perangkat masing-masing (lihat Q-12).
- Apakah pelanggan yang sama dapat dilayani di shift berbeda dengan nama panggilan berbeda (lihat Q-01).
- Tingkat literasi digital dan preferensi bahasa tiap anggota.

> PRD ini tidak mengarang demografi, latar belakang teknis, atau perilaku pengguna di luar konteks di atas.

---

## 5. Kebutuhan Pengguna

Kebutuhan berikut adalah **kebutuhan produk yang harus divalidasi**, bukan klaim bahwa aplikasi sudah mendukungnya.

| ID | Kebutuhan | Kondisi saat ini |
|---|---|---|
| UN-01 | Mencatat kasbon pelanggan dengan cepat. | Sebagian (in-memory). |
| UN-02 | Mencatat pembayaran pelanggan. | Sebagian (in-memory). |
| UN-03 | Melihat saldo utang pelanggan saat ini. | Sebagian (saldo mutable). |
| UN-04 | Meninjau riwayat transaksi. | Belum (belum ada UI riwayat). |
| UN-05 | Menemukan pelanggan dengan mudah. | Sebagian (pencarian di daftar). |
| UN-06 | Tahu apakah transaksi benar-benar tersimpan. | Belum (belum ada penyimpanan persisten). |
| UN-07 | Tetap bisa mencatat saat internet tidak tersedia. | Sebagian (jalan di memori, data hilang saat restart). |
| UN-08 | Tidak kehilangan catatan keuangan. | Belum. |
| UN-09 | Anggota shift berikutnya memahami catatan tanpa penjelasan lisan. | Belum (riwayat belum dapat dilihat). |

---

## 6. Tujuan Produk dan Kriteria Keberhasilan

Kriteria dibuat **dapat diamati**, tanpa target angka yang belum disetujui.

| ID | Tujuan | Kriteria keberhasilan yang dapat diamati | Status saat ini |
|---|---|---|---|
| G-01 | Catatan keuangan bertahan setelah aplikasi ditutup. | Setelah aplikasi di-force close dan dibuka kembali, seluruh transaksi uji masih tampil. | Belum terpenuhi. |
| G-02 | Pencatatan tidak bergantung pada ingatan. | Satu siklus kasbon → pembayaran dapat diselesaikan hanya dengan data yang tercatat di aplikasi. | Belum terpenuhi. |
| G-03 | Saldo konsisten dengan riwayat. | Untuk setiap pelanggan uji, saldo yang ditampilkan sama dengan hasil penjumlahan ledger. | Belum terpenuhi. |
| G-04 | Transaksi tidak valid dicegah. | Nominal ≤ 0 dan pembayaran melebihi utang ditolak dengan pesan jelas; tidak ada record yang dibuat. | Belum terpenuhi. |
| G-05 | Riwayat menjelaskan saldo. | Pengguna dapat membuka daftar transaksi yang membentuk saldo pelanggan. | Belum terpenuhi. |
| G-06 | Ketiga anggota keluarga dapat memakai alur inti. | Ketiga anggota menyelesaikan skenario uji (tambah pelanggan, catat kasbon, catat pembayaran, lihat saldo) tanpa bantuan setelah demo singkat. **(Usulan cara evaluasi; perlu persetujuan.)** | Belum diverifikasi. |
| G-07 | Alur inti berjalan offline di Android. | Dalam mode pesawat, kasbon dan pembayaran dapat dicatat, lalu tetap ada setelah restart. | Belum terpenuhi (data masih in-memory). |
| G-08 | Umpan balik sesuai kenyataan. | Pesan sukses hanya muncul setelah data benar-benar tersimpan; kegagalan selalu terlihat. | Belum terpenuhi. |
| G-09 | Tidak ada data palsu di database operasional. | Memulai aplikasi dengan database kosong tidak membuat pelanggan atau transaksi contoh. | Belum terpenuhi (saat ini auto-seed). |

> README menyebut target input kasbon "< 5 detik". Angka itu **belum diverifikasi** dan tidak dijadikan kriteria MVP tanpa persetujuan pemilik (lihat Q-15).

---

## 7. Ruang Lingkup MVP

MVP adalah versi pertama yang layak dipakai untuk operasional nyata. Saat ini **MVP belum tercapai**.

### 7.1 Kapabilitas inti MVP

| Kapabilitas | Termasuk MVP | Catatan |
|---|---|---|
| Manajemen pelanggan: tambah, daftar, cari, detail | Ya | Edit/nonaktifkan masih usulan (Q-03; lihat juga Q-01). |
| Pencatatan kasbon | Ya | Nominal, tanggal, catatan opsional, umpan balik. |
| Pencatatan pembayaran | Ya | Validasi terhadap saldo; overpayment ditolak. |
| Saldo dari ledger | Ya | Disetujui di ADR-001. |
| Riwayat transaksi per pelanggan | Ya | Diperlukan untuk verifikasi saldo dan serah terima shift. |
| Saldo awal | Ya | Sebagai entri ledger; mekanisme detail belum diputuskan (Q-10). |
| Penyimpanan lokal persisten (`expo-sqlite`) | Ya | Disetujui, belum diimplementasikan. |
| Migrasi database berversi | Ya | Disetujui, belum diimplementasikan. |
| Offline-first di Android | Ya | Penyimpanan persisten menjadi prasyarat. |
| Demo data opt-in | Ya | Auto-seed harus dihapus. |
| Backup/export | Ya, sebelum data nyata | ADR-001 mewajibkan backup teruji sebelum data operasional dimasukkan. |

### 7.2 Definisi "MVP selesai" (usulan)

MVP dianggap selesai apabila:

1. Seluruh requirement berprioritas **Must** sudah **Terimplementasi** dan terverifikasi.
2. Data bertahan setelah restart pada Android.
3. Saldo dapat direproduksi dari riwayat.
4. Overpayment dan nominal tidak valid ditolak.
5. Database kosong tidak menghasilkan data demo.
6. Backup dan restore sudah diuji sebelum data nyata dimasukkan.
7. Tiga anggota keluarga dapat menyelesaikan alur inti.

Poin 7 memakai evaluasi kualitatif; tidak ada ambang angka yang ditetapkan tanpa persetujuan.

---

## 8. Functional Requirements

Kolom **Status** merujuk pada implementasi saat ini, bukan target.

### 8.1 Manajemen pelanggan

| ID | Requirement | Prioritas | Status | Kriteria penerimaan |
|---|---|---|---|---|
| FR-CUS-001 | Menambah pelanggan baru | Must | Sebagian (in-memory) | Nama wajib diisi; pelanggan baru muncul di daftar; data bertahan setelah restart (setelah penyimpanan persisten ada). |
| FR-CUS-002 | Menampilkan daftar pelanggan aktif | Must | Sebagian (in-memory) | Daftar menampilkan pelanggan aktif beserta saldo; urutan konsisten dan dapat diprediksi. |
| FR-CUS-003 | Mencari pelanggan | Should | Sebagian (in-memory) | Pencarian nama/no. HP menyaring daftar; hasil kosong menampilkan pesan yang jelas. |
| FR-CUS-004 | Melihat detail pelanggan | Must | Sebagian (in-memory) | Detail menampilkan identitas, saldo saat ini, dan akses ke riwayat transaksi. |
| FR-CUS-005 | Validasi data pelanggan | Should | Sebagian | Nama kosong ditolak; input dinormalisasi (spasi berlebih). Aturan duplikat mengikuti Q-01. |
| FR-CUS-006 | Mengubah / menonaktifkan pelanggan | Could | Usulan | Perubahan tidak menghapus riwayat; pelanggan nonaktif tidak muncul di daftar operasional. Menunggu Q-03. |
| FR-CUS-007 | Identitas pelanggan unik | Should | Usulan | Menunggu keputusan Q-01; jangan menerapkan aturan unik sebelum diputuskan. |

### 8.2 Transaksi kasbon (debt)

| ID | Requirement | Prioritas | Status | Kriteria penerimaan |
|---|---|---|---|---|
| FR-DEBT-001 | Mencatat kasbon | Must | Sebagian (in-memory) | Kasbon tersimpan sebagai transaksi `DEBT` untuk pelanggan terpilih dan menambah saldo sesuai ledger. |
| FR-DEBT-002 | Validasi nominal kasbon | Must | Sebagian | Nominal harus bilangan bulat Rupiah > 0; nilai tidak valid ditolak tanpa membuat record. Batas atas mengikuti Q-11. |
| FR-DEBT-003 | Mencatat tanggal/waktu transaksi | Must | Sebagian | Tanggal tersimpan sebagai tanggal kalender lokal, bukan bergeser karena UTC (lihat Q-07). |
| FR-DEBT-004 | Catatan transaksi opsional | Should | Sebagian (in-memory) | Catatan boleh kosong; jika diisi, tersimpan dan tampil di riwayat. |
| FR-DEBT-005 | Persistensi kasbon | Must | Belum | Setelah aplikasi ditutup dan dibuka, kasbon tetap ada. |
| FR-DEBT-006 | Umpan balik simpan | Must | Sebagian | Sukses hanya ditampilkan setelah penyimpanan berhasil; kegagalan menampilkan pesan dan tidak menampilkan sukses. |
| FR-DEBT-007 | Peringatan transaksi duplikat | Could | Usulan | Menunggu keputusan Q-06; tidak boleh memblokir transaksi sah tanpa persetujuan. |

### 8.3 Transaksi pembayaran (payment)

| ID | Requirement | Prioritas | Status | Kriteria penerimaan |
|---|---|---|---|---|
| FR-PAY-001 | Mencatat pembayaran | Must | Sebagian (in-memory) | Pembayaran tersimpan sebagai transaksi `PAYMENT` dan mengurangi saldo sesuai ledger. |
| FR-PAY-002 | Validasi nominal pembayaran | Must | Sebagian | Nominal harus bilangan bulat Rupiah > 0; nilai tidak valid ditolak tanpa membuat record. |
| FR-PAY-003 | Validasi terhadap saldo terutang | Must | Belum | Pembayaran melebihi saldo terutang ditolak; saldo tidak boleh menjadi negatif. |
| FR-PAY-004 | Menolak overpayment | Must | Disetujui, belum diimplementasikan | Tidak ada record dibuat saat nominal > saldo; pesan menjelaskan sisa saldo. |
| FR-PAY-005 | Mencatat metode pembayaran | Should | Terimplementasi (in-memory) | Metode yang dipilih (CASH/TRANSFER/QRIS) tersimpan bersama transaksi. |
| FR-PAY-006 | Persistensi pembayaran | Must | Belum | Setelah restart, pembayaran tetap ada dan saldo tetap benar. |
| FR-PAY-007 | Umpan balik simpan | Must | Sebagian | Sukses hanya setelah tersimpan; sisa saldo yang ditampilkan sesuai ledger. |

### 8.4 Saldo dan riwayat transaksi

| ID | Requirement | Prioritas | Status | Kriteria penerimaan |
|---|---|---|---|---|
| FR-BAL-001 | Saldo diturunkan dari ledger | Must | Disetujui, belum diimplementasikan | Saldo pelanggan dihitung dari entri ledger, bukan dari field yang diubah langsung. |
| FR-BAL-002 | Menampilkan saldo pelanggan | Must | Sebagian | Saldo tampil di daftar dan detail; format Rupiah terbaca. |
| FR-BAL-003 | Menampilkan riwayat transaksi | Must | Belum | Riwayat menampilkan kasbon dan pembayaran beserta tanggal, nominal, catatan, dan metode. |
| FR-BAL-004 | Saldo awal sebagai entri ledger | Must | Disetujui, belum diimplementasikan | Saldo awal pelanggan lama tercatat sebagai entri ledger khusus; mekanisme mengikuti Q-10. |
| FR-BAL-005 | Konsistensi saldo | Must | Belum | Untuk data uji, saldo yang ditampilkan selalu sama dengan penjumlahan ledger. |
| FR-BAL-006 | Pelanggan dengan saldo nol | Should | Usulan | Perilaku daftar untuk saldo nol menunggu Q-02. |
| FR-BAL-007 | Ringkasan total piutang | Should | Sebagian | Total piutang dihitung dari saldo pelanggan dan konsisten dengan ledger. |

### 8.5 Penyimpanan lokal

| ID | Requirement | Prioritas | Status | Kriteria penerimaan |
|---|---|---|---|---|
| FR-DATA-001 | Database lokal persisten | Must | Disetujui, belum diimplementasikan | `expo-sqlite` terpasang; data pelanggan dan transaksi bertahan setelah restart pada Android. |
| FR-DATA-002 | Migrasi database berversi | Must | Disetujui, belum diimplementasikan | Skema memiliki versi; upgrade dari database lama tidak menghapus data. |
| FR-DATA-003 | Operasi inti tanpa internet | Must | Sebagian | Kasbon, pembayaran, dan saldo dapat dipakai tanpa koneksi; tidak bergantung pada backend. |
| FR-DATA-004 | Tidak ada kegagalan senyap | Must | Belum | Kegagalan tulis selalu dilaporkan; tidak ada pesan sukses palsu. |
| FR-DATA-005 | Transaksi database atomik | Must | Belum | Operasi yang mengubah beberapa tabel berhasil seluruhnya atau gagal seluruhnya. |
| FR-DATA-006 | Constraint integritas data | Must | Belum | Tipe transaksi, nominal, relasi pelanggan, dan status tervalidasi di database/aplikasi. |
| FR-DATA-007 | Demo data opt-in | Must | Disetujui, belum diimplementasikan | Demo hanya dimuat lewat aksi eksplisit, ditandai jelas, dan dapat dihapus. |
| FR-DATA-008 | Tidak ada auto-seed | Must | Belum | Database kosong tetap kosong; tidak ada pelanggan/transaksi contoh otomatis. |
| FR-DATA-009 | Backup / export | Should (wajib sebelum data nyata) | Belum | Pengguna dapat membuat backup dan memulihkannya; restore teruji sebelum data nyata. |
| FR-DATA-010 | Sinkronisasi tergerbang | Must | Sebagian | Tidak ada push/pull otomatis; kontrol manual tidak boleh memberi kesan data sudah aman. |

### 8.6 Pengalaman pengguna

| ID | Requirement | Prioritas | Status | Kriteria penerimaan |
|---|---|---|---|---|
| FR-UX-001 | Loading state | Should | Terimplementasi | Saat memuat data, indikator loading tampil dan layar tidak menampilkan data setengah jadi. |
| FR-UX-002 | Umpan balik sukses yang jujur | Must | Sebagian | Pesan sukses hanya setelah penyimpanan persisten berhasil. |
| FR-UX-003 | Umpan balik error | Must | Sebagian | Error menampilkan pesan yang dapat dipahami pengguna, bukan detail teknis mentah. |
| FR-UX-004 | Empty state | Should | Sebagian | Database kosong menampilkan panduan awal, bukan data contoh otomatis. |
| FR-UX-005 | Alur cepat dan sederhana | Should | Sebagian | Kasbon dapat dicatat dalam satu layar tanpa langkah yang tidak perlu. |
| FR-UX-006 | Nominal Rupiah terbaca | Must | Terimplementasi | Nominal ditampilkan dengan format Rupiah dan tanpa desimal. |
| FR-UX-007 | Dukungan serah terima shift | Must | Belum | Anggota shift berikutnya dapat melihat saldo dan riwayat tanpa penjelasan lisan. |

### 8.7 Keamanan dan perlindungan data

| ID | Requirement | Prioritas | Status | Kriteria penerimaan |
|---|---|---|---|---|
| FR-SEC-001 | Autentikasi backend | Must sebelum backend diekspos / sync aktif | Belum | Endpoint sensitif hanya dapat diakses identitas terautentikasi. |
| FR-SEC-002 | CORS terbatas | Must sebelum backend diekspos | Belum | Hanya origin yang disetujui yang diizinkan. |
| FR-SEC-003 | Tidak memakai data pelanggan nyata di test/log/dokumentasi | Must | Kebijakan berlaku | Semua contoh memakai data fiktif. |
| FR-SEC-004 | Perlindungan data lokal | Could | Usulan | Enkripsi at-rest menunggu keputusan Q-09; jangan mengklaim data terenkripsi. |

---

## 9. Business Rules

### 9.1 Aturan yang sudah disetujui (ADR-001)

Aturan berikut **disetujui sebagai arah**, tetapi belum semuanya diimplementasikan. Kolom status merujuk kondisi source saat ini.

| ID | Aturan | Sumber | Status implementasi |
|---|---|---|---|
| BR-001 | Penyimpanan lokal memakai `expo-sqlite`. | ADR-001 | Disetujui, belum diimplementasikan. |
| BR-002 | Android adalah platform operasional utama. | ADR-001 | Berlaku sebagai arah. |
| BR-003 | Web adalah platform pendukung untuk development/demo/portofolio; dukungan SQLite Web **belum diverifikasi**. | ADR-001 | Perlu verifikasi. |
| BR-004 | Aplikasi bersifat offline-first. | ADR-001 | Disetujui; belum terpenuhi karena data belum persisten. |
| BR-005 | API `LocalDatabase` dipertahankan sejauh praktis. | ADR-001 | Berlaku saat implementasi. |
| BR-006 | Query memakai raw SQL; belum ada ORM. | ADR-001 | Disetujui, belum ada SQL di mobile. |
| BR-007 | Perubahan skema memakai migrasi berversi. | ADR-001 | Disetujui, belum ada migrasi. |
| BR-008 | Saldo pelanggan diturunkan dari entri ledger. | ADR-001 | Disetujui; saat ini masih field mutable. |
| BR-009 | Nilai Rupiah disimpan sebagai integer. | ADR-001 | Disetujui; backend masih `REAL`, mobile memakai `number`. |
| BR-010 | Saldo awal direpresentasikan sebagai entri ledger khusus. | ADR-001 | Disetujui, mekanisme belum diputuskan. |
| BR-011 | Overpayment ditolak pada versi awal. Store credit/refund di luar lingkup. | ADR-001 | Disetujui; saat ini justru di-clamp. |
| BR-012 | Demo data opt-in; tidak boleh di-seed otomatis ke database kosong; harus dapat dibedakan dan dihapus. | ADR-001 | Disetujui; saat ini auto-seed. |
| BR-013 | Sync nonaktif/tergerbang sampai seluruh prasyarat kesiapan terpenuhi. | ADR-001 | Disetujui; tombol manual masih ada dan belum memberi jaminan apa pun. |
| BR-014 | Backup/export harus ada dan teruji **sebelum** data operasional nyata dimasukkan. | ADR-001 (konsekuensi) | Disetujui sebagai prasyarat; belum diimplementasikan. |

### 9.2 Usulan aturan (belum disetujui)

Usulan di bawah **tidak boleh** dianggap aturan resmi sebelum pemilik memutuskan.

| ID | Usulan | Alasan | Keputusan terkait |
|---|---|---|---|
| BR-P-001 | Nama pelanggan tidak wajib unik secara mutlak, tetapi duplikat diberi peringatan. | Nama panggilan bisa sama; memblokir terlalu ketat dapat menghambat operasi. | Q-01 |
| BR-P-002 | Pelanggan bersaldo nol tetap tampil (dengan penanda lunas), tidak disembunyikan. | Menghindari kebingungan "pelanggan hilang" dan memudahkan pencatatan berikutnya. | Q-02 |
| BR-P-003 | Pelanggan dinonaktifkan, bukan dihapus, agar riwayat tetap utuh. | Melindungi integritas riwayat keuangan. | Q-03 |
| BR-P-004 | Catatan transaksi bersifat opsional. | Sudah menjadi perilaku saat ini; mempercepat input. | Q-04 |
| BR-P-005 | Transaksi keuangan tidak diedit/dihapus langsung; koreksi dilakukan lewat entri pembalik (*reversal*). | Menjaga auditabilitas. Sejalan dengan semangat ADR, tetapi mekanisme UI belum disetujui. | Q-05 |
| BR-P-006 | Peringatan (bukan blokir) untuk transaksi yang tampak duplikat dalam waktu singkat. | Mencegah double-entry tanpa menghalangi transaksi sah. | Q-06 |
| BR-P-007 | Tanggal transaksi disimpan sebagai tanggal kalender lokal; waktu pembuatan tetap dicatat terpisah untuk audit. | Menghindari pergeseran tanggal UTC. | Q-07 |
| BR-P-008 | Jika penyimpanan gagal, transaksi tidak dianggap tersimpan dan pengguna melihat error yang jelas. | Mencegah kehilangan data senyap. | NFR-REL-001 |
| BR-P-009 | Batas kredit pelanggan (`credit_limit`) tidak ditegakkan sampai aturannya disetujui. | Field sudah ada tetapi belum ada keputusan bisnis. | Q-11 |

### 9.3 Aturan yang sudah terlihat di kode tetapi belum diputuskan

- Nominal disimpan sebagai `number` (bukan integer terspesialisasi) dan di-parse dengan `parseInt`.
- Saldo tidak boleh negatif di mobile karena di-clamp; backend justru bisa menghasilkan saldo negatif.
- Metode pembayaran yang tersedia: CASH, TRANSFER, QRIS.
- Pelanggan memiliki `is_active`, tetapi belum ada UI untuk mengubahnya.

---

## 10. Non-Functional Requirements

### 10.1 Reliability

| ID | Requirement | Kriteria |
|---|---|---|
| NFR-REL-001 | Transaksi keuangan tidak boleh hilang secara senyap. | Setiap kegagalan tulis terlihat oleh pengguna; tidak ada sukses palsu. |
| NFR-REL-002 | Operasi yang melibatkan beberapa penulisan harus atomik. | Jika satu langkah gagal, tidak ada perubahan setengah jadi. |
| NFR-REL-003 | Data tetap konsisten setelah restart. | Saldo dan riwayat cocok setelah aplikasi dibuka ulang. |
| NFR-REL-004 | Sync tidak boleh dianggap backup. | Tidak ada klaim bahwa data aman di cloud selama sync nonaktif. |

### 10.2 Data integrity

| ID | Requirement | Kriteria |
|---|---|---|
| NFR-INT-001 | Nominal memakai integer Rupiah. | Tidak ada penyimpanan uang dalam floating point. |
| NFR-INT-002 | Saldo dapat direproduksi dari riwayat. | Perhitungan ulang ledger menghasilkan saldo yang sama. |
| NFR-INT-003 | Transaksi tidak valid ditolak. | Nominal ≤ 0, tipe tidak dikenal, atau pelanggan tidak ada ditolak. |
| NFR-INT-004 | Constraint database dipakai bila praktis. | Tipe, relasi, dan nilai wajib dijaga di level database/aplikasi. |

### 10.3 Usability

| ID | Requirement | Kriteria |
|---|---|---|
| NFR-USE-001 | Operasi inti cepat dan sederhana. | Kasbon dan pembayaran dapat diselesaikan dari satu layar masing-masing. |
| NFR-USE-002 | Status simpan dapat dipahami. | Pengguna tahu apakah operasi berhasil atau gagal tanpa menebak. |
| NFR-USE-003 | Pesan error dapat dipahami. | Pesan memakai bahasa sehari-hari, bukan stack trace. |
| NFR-USE-004 | Nominal mudah dibaca. | Format Rupiah tanpa desimal dan konsisten. |

### 10.4 Offline operation

| ID | Requirement | Kriteria |
|---|---|---|
| NFR-OFF-001 | Alur inti tidak bergantung pada internet. | Kasbon, pembayaran, saldo, dan riwayat berfungsi tanpa koneksi. |
| NFR-OFF-002 | Tidak ada klaim sync aktif. | UI tidak menyiratkan data sudah tersinkronisasi/terbackup. |

### 10.5 Maintainability

| ID | Requirement | Kriteria |
|---|---|---|
| NFR-MNT-001 | Arsitektur tetap sederhana. | Tidak menambah library/ORM tanpa persetujuan. |
| NFR-MNT-002 | Mengikuti konvensi proyek. | Struktur dan penamaan konsisten dengan kode yang ada. |
| NFR-MNT-003 | Perubahan skema lewat migrasi berversi. | Tidak ada migrasi destruktif tanpa persetujuan. |
| NFR-MNT-004 | Perubahan dapat diverifikasi. | Ada pengecekan yang dijalankan dan dilaporkan; status jujur. |

### 10.6 Security and privacy

| ID | Requirement | Kriteria |
|---|---|---|
| NFR-SEC-001 | Data pelanggan dan keuangan dilindungi. | Backend tidak diekspos tanpa autentikasi dan CORS terbatas. |
| NFR-SEC-002 | Tidak memakai data nyata di test/contoh/log/screenshot. | Semua data contoh fiktif. |
| NFR-SEC-003 | Data sensitif tidak dicatat ke log. | Log tidak memuat nama, nomor HP, atau nominal pelanggan nyata. |
| NFR-SEC-004 | Enkripsi at-rest dievaluasi. | Keputusan dan konsekuensinya didokumentasikan sebelum diklaim. |

### 10.7 Compatibility

| ID | Requirement | Kriteria |
|---|---|---|
| NFR-CMP-001 | Android adalah platform utama. | Perubahan diverifikasi di Android lebih dulu. |
| NFR-CMP-002 | Web harus diverifikasi sebelum diandalkan. | Dukungan `expo-sqlite` di Web diuji dan didokumentasikan. |
| NFR-CMP-003 | iOS di luar cakupan sampai disetujui. | Tidak ada klaim dukungan iOS. |

> Tidak ada target latency, uptime, atau kapasitas yang ditetapkan dalam dokumen ini. Jika diperlukan, target harus diusulkan dan disetujui pemilik.

---

## 11. User Stories

### 11.1 Pelanggan

**US-CUS-01** — Sebagai operator warung, saya ingin menambah pelanggan agar kasbonnya dapat dicatat.

- Diketahui saya berada di layar utama, ketika saya menambah pelanggan dengan nama valid, maka pelanggan muncul di daftar.
- Nama kosong ditolak dengan pesan yang jelas.
- Setelah aplikasi restart, pelanggan tetap ada (setelah penyimpanan persisten tersedia).

**US-CUS-02** — Sebagai operator, saya ingin mencari pelanggan agar tidak salah memilih orang.

- Ketika saya mengetik sebagian nama atau nomor HP, daftar menyempit sesuai input.
- Jika tidak ada hasil, muncul pesan kosong yang jelas, bukan daftar kosong tanpa penjelasan.

### 11.2 Kasbon

**US-DEBT-01** — Sebagai operator, saya ingin mencatat kasbon agar saldo tidak bergantung pada ingatan.

- Ketika saya menyimpan kasbon dengan nominal valid, transaksi tercatat dan saldo bertambah sesuai ledger.
- Nominal 0 atau negatif ditolak dan tidak membuat transaksi.
- Pesan sukses muncul hanya setelah data tersimpan.
- Setelah restart, transaksi dan saldo tetap ada.

### 11.3 Pembayaran

**US-PAY-01** — Sebagai operator, saya ingin mencatat pembayaran agar saldo mencerminkan yang sudah dibayar.

- Ketika saya menyimpan pembayaran ≤ saldo, transaksi tercatat dan saldo berkurang.
- Ketika nominal melebihi saldo, sistem menolak dan menjelaskan sisa saldo; tidak ada transaksi dibuat.
- Sisa saldo yang ditampilkan setelah pembayaran sesuai ledger.

### 11.4 Saldo dan riwayat

**US-BAL-01** — Sebagai operator, saya ingin melihat saldo dan riwayat agar dapat memverifikasi jumlah utang.

- Detail pelanggan menampilkan saldo saat ini.
- Riwayat menampilkan kasbon dan pembayaran secara kronologis.
- Total riwayat menjelaskan saldo yang ditampilkan.

### 11.5 Serah terima shift

**US-SHIFT-01** — Sebagai anggota keluarga yang memulai shift lain, saya ingin melihat saldo dan riwayat yang akurat agar bisa melanjutkan tanpa bertanya secara lisan.

- Saya dapat membuka pelanggan dan melihat saldo terbaru.
- Saya dapat melihat transaksi terakhir beserta tanggal dan catatan.
- Data yang saya lihat sama dengan yang dilihat anggota shift sebelumnya setelah restart.

### 11.6 Keandalan

**US-REL-01** — Sebagai operator, saya ingin catatan tetap tersedia setelah aplikasi ditutup agar tidak kehilangan informasi keuangan.

- Setelah force close dan buka kembali, seluruh transaksi uji masih ada.
- Jika penyimpanan gagal, saya melihat error dan tidak melihat pesan sukses.

### 11.7 Umpan balik

**US-UX-01** — Sebagai operator, saya ingin tahu apakah transaksi benar-benar tersimpan agar tidak mencatat ulang.

- Tombol simpan menampilkan status proses.
- Sukses hanya muncul setelah penyimpanan selesai.
- Kegagalan menampilkan pesan dan data tidak setengah tersimpan.

---

## 12. Out of Scope (bukan bagian MVP)

| Item | Alasan |
|---|---|
| POS / kasir | Di luar tujuan pencatatan kasbon. |
| Alur grosir/wholesale | Belum ada kebutuhan atau keputusan bisnis. |
| Manajemen inventori pada MVP kasbon | Fase terpisah dan belum disetujui. |
| Inventori rokok | Future scope, bukan MVP. |
| Manajemen supplier | Belum dibutuhkan untuk kasbon. |
| Barcode scanning | Tidak diperlukan untuk alur inti. |
| Multi-toko | Konteks saat ini satu warung. |
| Akuntansi lanjutan (jurnal, pajak, laporan keuangan formal) | Terlalu kompleks untuk MVP. |
| Business analytics / dashboard analitik | Belum ada kebutuhan terverifikasi. |
| Laporan lanjutan | MVP hanya butuh saldo dan riwayat. |
| Cloud sync sebelum prasyarat kesiapan terpenuhi | Dilarang oleh ADR-001. |
| Akun pelanggan online | Bukan kebutuhan operasional saat ini. |
| Aplikasi mobile untuk pelanggan | Bukan kebutuhan saat ini. |
| Integrasi payment gateway | Tidak diperlukan; pembayaran dicatat manual. |
| Permission/role kompleks | Belum ada desain keamanan yang disetujui. |
| iOS | Belum diverifikasi dan bukan target utama. |
| Auto-seed demo data | Dilarang; demo harus opt-in. |

---

## 13. Future Scope

Bagian ini **bukan komitmen implementasi**. Setiap fase memerlukan keputusan dan tugas terpisah.

### 13.1 Inventori

Kemungkinan kapabilitas:

- Katalog produk.
- Pelacakan stok.
- Penyesuaian stok (*stock adjustment*).
- Riwayat inventori.
- Rokok sebagai kategori produk awal.

### 13.2 Manajemen warung yang lebih luas

Setelah kasbon andal dan persisten, area berikut dapat dieksplorasi:

- Pengeluaran warung (expenses).
- Laporan operasional sederhana.
- Alur kerja shift.
- Fitur operasional lain yang disetujui.

POS, grosir, dan fitur di luar konteks warung tidak dimasukkan tanpa keputusan pemilik.

---

## 14. Risiko, Dependensi, dan Pertanyaan Terbuka

### 14.1 Risiko dan blocker

Detail teknis lengkap ada di `docs/PROGRESS.md` §6 dan §10; tabel ini merangkum dampaknya bagi produk.

| ID | Risiko / blocker | Dampak | Mitigasi / investigasi | Jenis |
|---|---|---|---|---|
| R-01 | Penyimpanan mobile masih in-memory. | Semua data hilang saat reload; produk tidak dapat dipakai. | Implementasi `expo-sqlite` (Phase 2). | **Blocker** |
| R-02 | Demo data auto-seed. | Data palsu dianggap data nyata; kepercayaan rusak. | Hapus auto-seed; demo opt-in. | **Blocker** |
| R-03 | Belum ada backup/restore. | Kehilangan data permanen saat uninstall/HP hilang. | Rancang dan uji backup sebelum data nyata. | **Blocker** |
| R-04 | Saldo tidak berasal dari ledger. | Saldo bisa menyimpang dari riwayat. | Terapkan ledger sebagai sumber kebenaran. | Risiko tinggi |
| R-05 | Overpayment di-clamp. | Kelebihan bayar hilang tanpa peringatan. | Tolak overpayment; pesan jelas. | Risiko tinggi |
| R-06 | Uang disimpan sebagai floating point di backend. | Kesalahan pembulatan. | Migrasi ke integer Rupiah (tugas terpisah). | Risiko tinggi |
| R-07 | Backend tanpa autentikasi dan CORS terbuka. | Data pelanggan dapat dibaca/diubah siapa pun yang menjangkau server. | Jangan ekspos; tambahkan auth + CORS terbatas sebelum sync. | **Blocker untuk sync** |
| R-08 | Sync bisa melaporkan sukses palsu. | Pengguna mengira data aman padahal tidak. | Perbaiki semantik acknowledgement sebelum sync aktif. | Risiko tinggi |
| R-09 | Dukungan SQLite Web belum diverifikasi. | Web mungkin tidak dapat dipakai sesuai rencana. | Spike verifikasi; siapkan opsi fallback untuk diputuskan owner. | Pertanyaan terbuka |
| R-10 | `backend/data/warung_cloud.db` dilacak Git. | Data nyata berisiko ter-commit. | Putuskan penanganannya bersama owner; jangan rewrite. | Risiko |
| R-11 | Type check mobile gagal (`StatusBar`). | Verifikasi statis merah; regresi tidak terdeteksi. | Perbaiki pada tugas terpisah. | Risiko |
| R-12 | Belum ada automated test. | Logika keuangan rawan regresi. | Usulkan tooling test sebagai tugas terpisah. | Risiko |
| R-13 | Kebijakan koreksi transaksi belum final. | Kesalahan sulit dikoreksi secara auditabel. | Putuskan Q-05. | Pertanyaan terbuka |
| R-14 | Audit report awal tidak ada di repo. | Detail temuan lama tidak dapat dirujuk. | Gunakan temuan yang terverifikasi di PRD/PROGRESS. | Keterbatasan informasi |

### 14.2 Dependensi

- Persetujuan pemilik untuk menambah dependency (`expo-sqlite`) sebelum implementasi.
- Expo SDK 58 sebagai baseline; versi `expo-sqlite` harus kompatibel.
- Verifikasi perangkat Android nyata (Expo Go) sebelum klaim siap operasional.
- Keputusan bisnis pada §14.3 sebelum aturan diterapkan.
- Backup/restore teruji sebelum data nyata.

### 14.3 Pertanyaan terbuka (perlu keputusan pemilik)

| ID | Pertanyaan | Mengapa penting | Dibutuhkan sebelum |
|---|---|---|---|
| Q-01 | Apakah nama pelanggan harus unik? Bagaimana menangani nama panggilan yang sama? | Mempengaruhi validasi dan risiko salah orang. | Implementasi FR-CUS-005/007 |
| Q-02 | Apakah pelanggan bersaldo nol tetap tampil di daftar? | Mempengaruhi alur pencarian dan kebingungan operator. | FR-BAL-006 |
| Q-03 | Apakah pelanggan boleh dinonaktifkan? Apakah data pelanggan pernah dihapus? | Menyangkut integritas riwayat. | FR-CUS-006 |
| Q-04 | Apakah catatan transaksi wajib, opsional, atau tidak diperlukan? | Mempengaruhi kecepatan input dan kelengkapan bukti. | Finalisasi FR-DEBT-004 |
| Q-05 | Bagaimana koreksi transaksi yang salah? Edit, reversal, atau keduanya? | Auditabilitas dan kepercayaan data. | Desain ledger (Phase 3) |
| Q-06 | Apakah perlu peringatan/penolakan untuk transaksi duplikat? Dalam rentang waktu berapa? | Mencegah double-entry tanpa menghambat. | FR-DEBT-007 |
| Q-07 | Zona waktu dan format tanggal mana yang menjadi acuan? Bagaimana transaksi lintas tengah malam? | Menghindari tanggal bergeser. | Skema database (Phase 2) |
| Q-08 | Bagaimana cakupan, format, dan waktu backup/export? Apakah wajib sebelum data nyata saja atau juga harus tersedia saat uji MVP? | ADR mewajibkan backup sebelum data nyata; cakupan teknisnya belum diputuskan. | Sebelum data operasional |
| Q-09 | Apakah data lokal perlu enkripsi at-rest? | Privasi jika HP hilang. | Sebelum data nyata |
| Q-10 | Bagaimana saldo awal pelanggan lama dimasukkan dan kapan dipakai? | Diperlukan saat migrasi dari catatan manual. | FR-BAL-004 |
| Q-11 | Apakah `credit_limit` ditegakkan? Apa yang terjadi jika terlampaui? | Bisa memblokir kasbon yang sah jika salah aturan. | FR-DEBT-002 |
| Q-12 | Apakah ketiga anggota memakai satu HP atau HP masing-masing? | Menentukan kebutuhan multi-device dan sync. | Desain sync (Phase 5) |
| Q-13 | Isi demo data apa saja dan bagaimana cara menghapusnya? | Mencegah demo bercampur data nyata. | FR-DATA-007 |
| Q-14 | Berapa lama data disimpan dan kapan boleh dihapus? | Kepatuhan dan kepercayaan pengguna. | Kebijakan data |
| Q-15 | Apakah target "input kasbon < 5 detik" (klaim README) dijadikan kriteria resmi? | Klaim saat ini belum terverifikasi. | Finalisasi kriteria MVP |
| Q-16 | Apakah `backend/data/warung_cloud.db` tetap dilacak Git? | Risiko data nyata ter-commit. | Sebelum backend dipakai lebih jauh |

---

## 15. Requirements Traceability

| Area requirement | Sumber utama | Catatan |
|---|---|---|
| Aturan pengembangan, workflow agent, Git | `AGENTS.md` | Wajib dipatuhi semua tugas. |
| Penyimpanan, ledger, uang integer, demo, sync | `docs/adr/ADR-001-local-storage.md` | Keputusan arsitektur yang disetujui. |
| Status implementasi & roadmap | `docs/PROGRESS.md` | Sumber kebenaran progres; PRD tidak mengubah status di sana. |
| G-01–G-09, FR-DATA-*, FR-BAL-* | ADR-001 + verifikasi source | Tidak ada requirement yang bertentangan dengan ADR. |
| FR-SEC-*, NFR-SEC-* | `AGENTS.md` §11 + temuan backend | Backend belum aman untuk diekspos. |
| Out of scope & future scope | `AGENTS.md` §1/§15 + `PROGRESS.md` Phase 6–7 | Fitur future bukan komitmen. |
| Visi & problem statement | Konteks pemilik + verifikasi source | Konteks pemilik ditandai terpisah di §3.1. |

### 15.1 Ringkasan kepatuhan

- PRD **tidak** mengubah keputusan ADR-001.
- PRD **tidak** mencentang item roadmap di `PROGRESS.md`.
- PRD **tidak** menyatakan fitur yang direncanakan sudah diimplementasikan.
- Requirement **Usulan** dan **Pertanyaan terbuka** harus diselesaikan pemilik sebelum dijadikan aturan.

---

## 16. Change Log

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 2026-12-01 | Draft awal: visi, problem statement, target pengguna, goals, MVP scope, functional/non-functional requirements, business rules, user stories, out-of-scope, future scope, risiko, dan pertanyaan terbuka. |
