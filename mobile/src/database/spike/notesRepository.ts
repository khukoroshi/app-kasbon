import type { SQLiteDatabase } from 'expo-sqlite';

export interface SpikeNote {
  id: number;
  title: string;
  created_at: string;
  note: string | null;
}

const NOTE_COLUMNS = 'id, title, created_at, note';

export async function listSpikeNotes(db: SQLiteDatabase): Promise<SpikeNote[]> {
  return db.getAllAsync<SpikeNote>(
    `SELECT ${NOTE_COLUMNS} FROM spike_notes ORDER BY id DESC`
  );
}

export async function insertSpikeNote(
  db: SQLiteDatabase,
  title: string,
  note?: string
): Promise<number> {
  const normalizedTitle = title.trim();

  if (!normalizedTitle) {
    throw new Error('Judul catatan uji tidak boleh kosong.');
  }

  const result = await db.runAsync(
    'INSERT INTO spike_notes (title, created_at, note) VALUES (?, ?, ?)',
    normalizedTitle,
    new Date().toISOString(),
    note?.trim() || null
  );

  return result.lastInsertRowId;
}

export async function updateSpikeNote(
  db: SQLiteDatabase,
  id: number,
  title: string
): Promise<number> {
  const normalizedTitle = title.trim();

  if (!normalizedTitle) {
    throw new Error('Judul catatan uji tidak boleh kosong.');
  }

  const result = await db.runAsync(
    'UPDATE spike_notes SET title = ? WHERE id = ?',
    normalizedTitle,
    id
  );

  return result.changes;
}

export async function deleteSpikeNote(db: SQLiteDatabase, id: number): Promise<number> {
  const result = await db.runAsync('DELETE FROM spike_notes WHERE id = ?', id);
  return result.changes;
}
