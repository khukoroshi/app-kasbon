import type { SQLiteDatabase } from 'expo-sqlite';
import { describeError } from './errors';
import {
  deleteSpikeNote,
  insertSpikeNote,
  updateSpikeNote,
  type SpikeNote,
} from './notesRepository';

export interface SelfTestStep {
  name: string;
  passed: boolean;
  detail: string;
}

export interface SelfTestResult {
  passed: boolean;
  steps: SelfTestStep[];
}

const SELECT_NOTE_BY_ID = 'SELECT id, title, created_at, note FROM spike_notes WHERE id = ?';

/**
 * Menjalankan urutan insert → select → update → select → delete → select.
 * Baris uji selalu dibersihkan, termasuk saat ada error.
 */
export async function runCrudSelfTest(db: SQLiteDatabase): Promise<SelfTestResult> {
  const steps: SelfTestStep[] = [];
  const marker = `spike-${Date.now()}`;
  let cleanupId: number | null = null;

  try {
    const insertedId = await insertSpikeNote(db, marker, 'baris self-test');
    cleanupId = insertedId;
    steps.push({
      name: 'Insert',
      passed: insertedId > 0,
      detail: `lastInsertRowId=${insertedId}`,
    });

    const afterInsert = await db.getFirstAsync<SpikeNote>(SELECT_NOTE_BY_ID, insertedId);
    steps.push({
      name: 'Select setelah insert',
      passed: afterInsert?.title === marker,
      detail: afterInsert ? `title=${afterInsert.title}` : 'baris tidak ditemukan',
    });

    const updatedTitle = `${marker}-updated`;
    const updateChanges = await updateSpikeNote(db, insertedId, updatedTitle);
    steps.push({
      name: 'Update',
      passed: updateChanges === 1,
      detail: `changes=${updateChanges}`,
    });

    const afterUpdate = await db.getFirstAsync<SpikeNote>(SELECT_NOTE_BY_ID, insertedId);
    steps.push({
      name: 'Select setelah update',
      passed: afterUpdate?.title === updatedTitle,
      detail: afterUpdate ? `title=${afterUpdate.title}` : 'baris tidak ditemukan',
    });

    const deleteChanges = await deleteSpikeNote(db, insertedId);
    cleanupId = null;
    steps.push({
      name: 'Delete',
      passed: deleteChanges === 1,
      detail: `changes=${deleteChanges}`,
    });

    const afterDelete = await db.getFirstAsync<SpikeNote>(SELECT_NOTE_BY_ID, insertedId);
    steps.push({
      name: 'Select setelah delete',
      passed: afterDelete === null,
      detail: afterDelete ? 'baris masih ada' : 'baris sudah tidak ada',
    });
  } catch (error) {
    steps.push({
      name: 'Error',
      passed: false,
      detail: describeError(error),
    });

    if (cleanupId !== null) {
      try {
        await deleteSpikeNote(db, cleanupId);
        steps.push({
          name: 'Cleanup',
          passed: true,
          detail: 'baris uji dibersihkan',
        });
      } catch (cleanupError) {
        steps.push({
          name: 'Cleanup',
          passed: false,
          detail: describeError(cleanupError),
        });
      }
    }
  }

  return {
    passed: steps.length > 0 && steps.every((step) => step.passed),
    steps,
  };
}
