import type { SQLiteDatabase } from 'expo-sqlite';

/**
 * Versi skema spike. Ini BUKAN skema kasbon produksi.
 * v1: tabel catatan uji.
 * v2: kolom opsional `note`.
 */
export const SPIKE_SCHEMA_VERSION = 2;

interface SpikeMigration {
  version: number;
  description: string;
  up: (db: SQLiteDatabase) => Promise<void>;
}

const migrations: SpikeMigration[] = [
  {
    version: 1,
    description: 'Membuat tabel spike_notes',
    up: async (db) => {
      // Nama tidak boleh diawali `sqlite_` karena prefix itu dicadangkan SQLite.
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS spike_notes (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          title TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
      `);
    },
  },
  {
    version: 2,
    description: 'Menambahkan kolom opsional note',
    up: async (db) => {
      const columns = await db.getAllAsync<{ name: string }>(
        'PRAGMA table_info(spike_notes)'
      );

      // Aman jika kolom sudah ada (misalnya migrasi sebelumnya terputus).
      if (!columns.some((column) => column.name === 'note')) {
        await db.execAsync('ALTER TABLE spike_notes ADD COLUMN note TEXT;');
      }
    },
  },
];

export interface MigrationResult {
  previousVersion: number;
  currentVersion: number;
  appliedVersions: number[];
}

export async function migrateSpikeDatabase(db: SQLiteDatabase): Promise<MigrationResult> {
  const versionRow = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const previousVersion = versionRow?.user_version ?? 0;

  if (!Number.isInteger(previousVersion) || previousVersion < 0) {
    throw new Error(`Versi schema spike tidak valid: ${String(previousVersion)}`);
  }

  if (previousVersion > SPIKE_SCHEMA_VERSION) {
    throw new Error(
      `Database spike berada di versi ${previousVersion}, lebih baru dari yang didukung (${SPIKE_SCHEMA_VERSION}).`
    );
  }

  const appliedVersions: number[] = [];

  for (const migration of migrations) {
    if (migration.version <= previousVersion) {
      continue;
    }

    await db.withTransactionAsync(async () => {
      await migration.up(db);

      // PRAGMA tidak mendukung parameter binding. Nilainya berasal dari konstanta
      // internal di file ini, bukan dari input pengguna.
      await db.execAsync(`PRAGMA user_version = ${migration.version}`);
    });

    appliedVersions.push(migration.version);
  }

  const finalRow = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const currentVersion = finalRow?.user_version ?? 0;

  if (currentVersion !== SPIKE_SCHEMA_VERSION) {
    throw new Error(
      `Migrasi spike berhenti di versi ${currentVersion}; seharusnya ${SPIKE_SCHEMA_VERSION}.`
    );
  }

  return { previousVersion, currentVersion, appliedVersions };
}
