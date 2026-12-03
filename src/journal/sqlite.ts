import type { SQLiteDatabase } from 'expo-sqlite';
import type { Event, JournalStorage, Row } from './survey';

export const JOURNAL_SCHEMA = `
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS survey_journal (
    revision INTEGER PRIMARY KEY CHECK (revision > 0),
    payload TEXT NOT NULL
  );
`;

export const APPEND_EVENTS = `
  INSERT INTO survey_journal (revision, payload)
  SELECT ? + CAST(entry.key AS INTEGER) + 1, entry.value
  FROM json_each(?) AS entry
  WHERE (SELECT COALESCE(MAX(revision), 0) FROM survey_journal) = ?
`;

export class SQLiteJournal implements JournalStorage {
  constructor(private readonly database: SQLiteDatabase) {}

  async initialize() {
    await this.database.execAsync(JOURNAL_SCHEMA);
  }

  async read(): Promise<Row[]> {
    const rows = await this.database.getAllAsync<{ revision: number; payload: string }>(
      'SELECT revision, payload FROM survey_journal ORDER BY revision',
    );
    return rows.map(({ revision, payload }) => ({ revision, event: JSON.parse(payload) as Event }));
  }

  async append(expectedRevision: number, events: readonly Event[]): Promise<boolean> {
    if (events.length === 0) throw new Error('An append must contain at least one entry.');
    const result = await this.database.runAsync(APPEND_EVENTS,
      expectedRevision, JSON.stringify(events), expectedRevision);
    return result.changes === events.length;
  }
}
