import { DatabaseSync, type StatementSync } from 'node:sqlite';
import type { D1Database } from '@cloudflare/workers-types';

type Bindable = string | number | bigint | null | Uint8Array | ArrayBuffer;

type Meta = {
  changes: number;
  last_row_id: number;
  duration: number;
  size_after: number;
  rows_read: number;
  rows_written: number;
};

type Result<T> = {
  results: T[];
  success: true;
  meta: Meta;
};

const d1Error = (error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  return new Error(`D1_ERROR: ${message}`);
};

const toBindable = (value: unknown): Bindable => {
  if (value === undefined)
    throw new Error(
      "D1_TYPE_ERROR: Type 'undefined' not supported for value 'undefined'",
    );
  if (typeof value === 'boolean') return value ? 1 : 0;
  return value as Bindable;
};

const plainRow = (row: unknown) => ({ ...(row as Record<string, unknown>) });

const resultOf = <T>(results: T[], changes: number): Result<T> => ({
  results,
  success: true,
  meta: {
    changes,
    last_row_id: 0,
    duration: 0,
    size_after: 0,
    rows_read: results.length,
    rows_written: changes,
  },
});

class SqliteStatement {
  constructor(
    private readonly connection: DatabaseSync,
    private readonly sql: string,
    private readonly params: readonly unknown[] = [],
  ) {}

  bind(...values: unknown[]): SqliteStatement {
    return new SqliteStatement(
      this.connection,
      this.sql,
      values.map(toBindable),
    );
  }

  executeSync<T>(): Result<T> {
    try {
      const statement: StatementSync = this.connection.prepare(this.sql);
      const params = this.params.map(toBindable);
      if (statement.columns().length > 0) {
        const rows = statement.all(...params).map(plainRow) as T[];
        const changes = /\breturning\b/i.test(this.sql)
          ? (
              this.connection.prepare('SELECT changes() AS changes').get() as {
                changes: number;
              }
            ).changes
          : 0;
        return resultOf(rows, changes);
      }
      const outcome = statement.run(...params);
      return resultOf<T>([], Number(outcome.changes));
    } catch (error) {
      throw d1Error(error);
    }
  }

  all<T = Record<string, unknown>>(): Promise<Result<T>> {
    return this.settle(() => this.executeSync<T>());
  }

  run<T = Record<string, unknown>>(): Promise<Result<T>> {
    return this.settle(() => this.executeSync<T>());
  }

  first<T = Record<string, unknown>>(column?: string): Promise<T | null> {
    return this.settle(() => {
      const row = this.executeSync<Record<string, unknown>>().results[0];
      if (!row) return null;
      if (column === undefined) return row as T;
      return (row[column] ?? null) as T | null;
    });
  }

  private settle<T>(run: () => T): Promise<T> {
    try {
      return Promise.resolve(run());
    } catch (error) {
      return Promise.reject(error);
    }
  }
}

export class SqliteD1Database {
  private readonly connection: DatabaseSync;

  constructor() {
    this.connection = new DatabaseSync(':memory:', {
      enableDoubleQuotedStringLiterals: true,
    });
    this.connection.exec('PRAGMA foreign_keys = ON');
  }

  prepare(sql: string): SqliteStatement {
    return new SqliteStatement(this.connection, sql);
  }

  exec(sql: string): Promise<void> {
    try {
      this.connection.exec(sql);
      return Promise.resolve();
    } catch (error) {
      return Promise.reject(d1Error(error));
    }
  }

  batch<T = Record<string, unknown>>(
    statements: SqliteStatement[],
  ): Promise<Result<T>[]> {
    try {
      this.connection.exec('BEGIN');
    } catch (error) {
      return Promise.reject(d1Error(error));
    }
    try {
      const results = statements.map((statement) => statement.executeSync<T>());
      this.connection.exec('COMMIT');
      return Promise.resolve(results);
    } catch (error) {
      this.connection.exec('ROLLBACK');
      return Promise.reject(error);
    }
  }
}

export const createSqliteD1Database = (): D1Database =>
  new SqliteD1Database() as unknown as D1Database;
