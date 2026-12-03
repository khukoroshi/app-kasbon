import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import type { SQLiteDatabase } from 'expo-sqlite';
import { getSpikeDatabase, SPIKE_DATABASE_NAME } from './connection';
import { describeError } from './errors';
import { migrateSpikeDatabase, SPIKE_SCHEMA_VERSION, type MigrationResult } from './migrations';
import {
  deleteSpikeNote,
  insertSpikeNote,
  listSpikeNotes,
  updateSpikeNote,
  type SpikeNote,
} from './notesRepository';
import { runCrudSelfTest, type SelfTestResult } from './selfTest';

interface SqliteSpikeScreenProps {
  onClose: () => void;
}

type ScreenStatus = 'opening' | 'ready' | 'error';

export const SqliteSpikeScreen: React.FC<SqliteSpikeScreenProps> = ({ onClose }) => {
  const dbRef = useRef<SQLiteDatabase | null>(null);
  const [status, setStatus] = useState<ScreenStatus>('opening');
  const [schemaVersion, setSchemaVersion] = useState<number | null>(null);
  const [migration, setMigration] = useState<MigrationResult | null>(null);
  const [notes, setNotes] = useState<SpikeNote[]>([]);
  const [message, setMessage] = useState<string>('Membuka database spike...');
  const [busy, setBusy] = useState<boolean>(false);
  const [selfTest, setSelfTest] = useState<SelfTestResult | null>(null);

  useEffect(() => {
    let cancelled = false;

    const initialize = async () => {
      try {
        const db = await getSpikeDatabase();
        const migrationResult = await migrateSpikeDatabase(db);
        const rows = await listSpikeNotes(db);

        if (cancelled) {
          return;
        }

        dbRef.current = db;
        setSchemaVersion(migrationResult.currentVersion);
        setMigration(migrationResult);
        setNotes(rows);
        setStatus('ready');
        setMessage(
          migrationResult.appliedVersions.length > 0
            ? `Migrasi diterapkan: ${migrationResult.appliedVersions
                .map((version) => `v${version}`)
                .join(', ')}`
            : 'Database siap; schema sudah versi terbaru.'
        );
      } catch (error) {
        if (cancelled) {
          return;
        }

        setStatus('error');
        setMessage(describeError(error));
      }
    };

    initialize();

    return () => {
      cancelled = true;
    };
  }, []);

  const refreshNotes = async (db: SQLiteDatabase) => {
    const rows = await listSpikeNotes(db);
    setNotes(rows);
  };

  const runOperation = async (
    label: string,
    operation: (db: SQLiteDatabase) => Promise<string>
  ) => {
    const db = dbRef.current;

    if (!db) {
      setMessage('Database belum siap.');
      return;
    }

    setBusy(true);
    try {
      const detail = await operation(db);
      await refreshNotes(db);
      setMessage(`${label}: ${detail}`);
    } catch (error) {
      setMessage(`${label} gagal: ${describeError(error)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleAdd = () => {
    void runOperation('Tambah', async (db) => {
      const title = `Catatan uji ${new Date().toISOString()}`;
      const id = await insertSpikeNote(db, title, 'Dibuat dari layar spike');
      return `id ${id} ditambahkan`;
    });
  };

  const handleUpdate = () => {
    const target = notes[0];

    if (!target) {
      setMessage('Update: belum ada catatan untuk diubah.');
      return;
    }

    void runOperation('Update', async (db) => {
      const title = `${target.title} (diubah)`;
      const changes = await updateSpikeNote(db, target.id, title);
      return changes === 1 ? `id ${target.id} diperbarui` : `id ${target.id} tidak berubah`;
    });
  };

  const handleDelete = () => {
    const target = notes[0];

    if (!target) {
      setMessage('Delete: belum ada catatan untuk dihapus.');
      return;
    }

    void runOperation('Delete', async (db) => {
      const changes = await deleteSpikeNote(db, target.id);
      return changes === 1 ? `id ${target.id} dihapus` : `id ${target.id} tidak ditemukan`;
    });
  };

  const handleSelfTest = async () => {
    const db = dbRef.current;

    if (!db) {
      setMessage('Database belum siap.');
      return;
    }

    setBusy(true);
    try {
      const result = await runCrudSelfTest(db);
      await refreshNotes(db);
      setSelfTest(result);
      setMessage(result.passed ? 'Self-test CRUD lulus.' : 'Self-test CRUD gagal; lihat rincian.');
    } catch (error) {
      setMessage(`Self-test gagal: ${describeError(error)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.title}>SQLite Spike (DEV)</Text>
          <Text style={styles.subtitle}>{SPIKE_DATABASE_NAME}</Text>
        </View>

        <TouchableOpacity style={styles.closeButton} onPress={onClose} accessibilityLabel="Tutup spike">
          <Text style={styles.closeButtonText}>✕</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.statusCard}>
        <Text style={styles.statusLine}>
          Status:{' '}
          <Text style={styles.statusValue}>
            {status === 'ready' ? 'Terhubung' : status === 'opening' ? 'Membuka...' : 'Error'}
          </Text>
        </Text>
        <Text style={styles.statusLine}>
          Schema:{' '}
          <Text style={styles.statusValue}>
            {schemaVersion === null ? '-' : `v${schemaVersion}`} / target v{SPIKE_SCHEMA_VERSION}
          </Text>
        </Text>
        <Text style={styles.statusLine}>
          Migrasi:{' '}
          <Text style={styles.statusValue}>
            {migration
              ? migration.appliedVersions.length > 0
                ? `v${migration.previousVersion} → v${migration.currentVersion}`
                : 'tidak perlu migrasi'
              : '-'}
          </Text>
        </Text>
        <Text style={styles.message}>{message}</Text>
      </View>

      {status === 'opening' && <ActivityIndicator size="large" color="#16a34a" />}

      {status === 'ready' && (
        <>
          <View style={styles.actionRow}>
            <TouchableOpacity
              style={[styles.actionButton, styles.addButton, busy && styles.disabled]}
              onPress={handleAdd}
              disabled={busy}
            >
              <Text style={styles.actionButtonText}>+ Tambah</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.actionButton, styles.updateButton, busy && styles.disabled]}
              onPress={handleUpdate}
              disabled={busy}
            >
              <Text style={styles.actionButtonText}>Update</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.actionButton, styles.deleteButton, busy && styles.disabled]}
              onPress={handleDelete}
              disabled={busy}
            >
              <Text style={styles.actionButtonText}>Delete</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={[styles.selfTestButton, busy && styles.disabled]}
            onPress={() => void handleSelfTest()}
            disabled={busy}
          >
            <Text style={styles.selfTestButtonText}>
              {busy ? 'Menjalankan...' : 'Jalankan Self-Test CRUD'}
            </Text>
          </TouchableOpacity>

          {selfTest && (
            <View style={[styles.selfTestCard, selfTest.passed ? styles.passCard : styles.failCard]}>
              <Text style={styles.selfTestTitle}>
                {selfTest.passed ? 'Self-test: LULUS' : 'Self-test: GAGAL'}
              </Text>
              {selfTest.steps.map((step) => (
                <Text key={step.name} style={styles.selfTestStep}>
                  {step.passed ? '✓' : '✗'} {step.name} — {step.detail}
                </Text>
              ))}
            </View>
          )}

          <Text style={styles.listTitle}>Catatan uji ({notes.length})</Text>

          <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
            {notes.length === 0 ? (
              <Text style={styles.emptyText}>Belum ada catatan uji.</Text>
            ) : (
              notes.map((note) => (
                <View key={note.id} style={styles.noteCard}>
                  <Text style={styles.noteTitle}>
                    #{note.id} {note.title}
                  </Text>
                  <Text style={styles.noteMeta}>{note.created_at}</Text>
                  {note.note ? <Text style={styles.noteBody}>{note.note}</Text> : null}
                </View>
              ))
            )}
          </ScrollView>
        </>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f1f5f9',
    padding: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    paddingTop: 8,
  },
  headerText: {
    flex: 1,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0f172a',
  },
  subtitle: {
    fontSize: 12,
    color: '#64748b',
    marginTop: 2,
  },
  closeButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#e2e8f0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeButtonText: {
    fontSize: 18,
    fontWeight: '700',
    color: '#334155',
  },
  statusCard: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    marginBottom: 12,
  },
  statusLine: {
    fontSize: 13,
    color: '#475569',
    marginBottom: 2,
  },
  statusValue: {
    fontWeight: '700',
    color: '#0f172a',
  },
  message: {
    marginTop: 8,
    fontSize: 12,
    color: '#334155',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  actionButton: {
    flex: 1,
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
  },
  addButton: {
    backgroundColor: '#16a34a',
  },
  updateButton: {
    backgroundColor: '#2563eb',
  },
  deleteButton: {
    backgroundColor: '#dc2626',
  },
  actionButtonText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
  disabled: {
    opacity: 0.5,
  },
  selfTestButton: {
    backgroundColor: '#0f172a',
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
    marginBottom: 8,
  },
  selfTestButtonText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
  selfTestCard: {
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    marginBottom: 10,
  },
  passCard: {
    backgroundColor: '#dcfce7',
    borderColor: '#86efac',
  },
  failCard: {
    backgroundColor: '#fee2e2',
    borderColor: '#fca5a5',
  },
  selfTestTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0f172a',
    marginBottom: 4,
  },
  selfTestStep: {
    fontSize: 11,
    color: '#334155',
    marginBottom: 2,
  },
  listTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0f172a',
    marginBottom: 6,
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingBottom: 20,
  },
  emptyText: {
    fontSize: 13,
    color: '#64748b',
    textAlign: 'center',
    marginTop: 16,
  },
  noteCard: {
    backgroundColor: '#ffffff',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    marginBottom: 8,
  },
  noteTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0f172a',
  },
  noteMeta: {
    fontSize: 10,
    color: '#94a3b8',
    marginTop: 2,
  },
  noteBody: {
    fontSize: 12,
    color: '#475569',
    marginTop: 4,
  },
});
