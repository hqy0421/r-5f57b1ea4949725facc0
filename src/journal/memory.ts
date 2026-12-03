import type { Event, JournalStorage, Row } from './survey';

export class MemoryJournal implements JournalStorage {
  private rows: Row[] = [];

  async read(): Promise<Row[]> {
    return copyJson(this.rows);
  }

  async append(expectedRevision: number, events: readonly Event[]): Promise<boolean> {
    if (events.length === 0) throw new Error('An append must contain at least one entry.');
    if (expectedRevision !== this.rows.length) return false;
    const copies = copyJson(events);
    this.rows.push(...copies.map((event, index) => ({ revision: expectedRevision + index + 1, event })));
    return true;
  }
}

// The in-memory implementation uses the same JSON value boundary as the production journal.
function copyJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
