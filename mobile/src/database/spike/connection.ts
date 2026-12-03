import * as SQLite from 'expo-sqlite';

/**
 * Database khusus spike. Jangan diganti menjadi database produksi.
 * Nama ini sengaja berbeda dari database backend (`warung_cloud.db`).
 */
export const SPIKE_DATABASE_NAME = 'warung_kasbon_sqlite_spike.db';

/**
 * Satu koneksi dipakai bersama agar layar spike tidak membuka koneksi berulang.
 * Jika pembukaan gagal, promise di-reset supaya percobaan berikutnya bisa mencoba lagi.
 */
let databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;

export function getSpikeDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!databasePromise) {
    databasePromise = SQLite.openDatabaseAsync(SPIKE_DATABASE_NAME).catch((error: unknown) => {
      databasePromise = null;
      throw error;
    });
  }

  return databasePromise;
}
