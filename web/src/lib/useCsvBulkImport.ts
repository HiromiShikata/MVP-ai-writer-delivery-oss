import { useState } from 'react';
import { apiRequest } from './api';
import type { CsvImportPreviewRow } from '../components/CsvBulkImportDialog';

type CsvImportRowBase = {
  line: number;
  outcome: { kind: 'create' | 'update' | 'error'; message?: string };
};

type CsvImportResponse<Row> = {
  committed: boolean;
  rows: Row[];
  createdCount: number;
  updatedCount?: number;
  errorCount: number;
};

export type CsvCommitCounts = {
  createdCount: number;
  updatedCount: number;
  errorCount: number;
};

const defaultCommittedMessage = ({
  createdCount,
  updatedCount,
  errorCount,
}: CsvCommitCounts) =>
  `${createdCount} 件を新規に登録し、${updatedCount} 件を更新しました。エラーの ${errorCount} 件は登録していません`;

const messageOf = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

export function useCsvBulkImport<Row extends CsvImportRowBase>(
  endpointPath: string,
  toPreviewRow: (row: Row) => CsvImportPreviewRow,
  onRegistered: () => void,
  formatCommittedMessage: (
    result: CsvCommitCounts,
  ) => string = defaultCommittedMessage,
) {
  const [csvText, setCsvText] = useState<string | null>(null);
  const [previewRows, setPreviewRows] = useState<CsvImportPreviewRow[] | null>(
    null,
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [committedMessage, setCommittedMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const send = (text: string, commit: boolean) =>
    apiRequest<CsvImportResponse<Row>>(endpointPath, {
      method: 'POST',
      body: JSON.stringify({ csvText: text, commit }),
    });
  const selectFile = async (file: File) => {
    setBusy(true);
    setErrorMessage(null);
    setCommittedMessage(null);
    try {
      const text = await file.text();
      const result = await send(text, false);
      setCsvText(text);
      setPreviewRows(result.rows.map(toPreviewRow));
    } catch (error) {
      setCsvText(null);
      setPreviewRows(null);
      setErrorMessage(messageOf(error, 'CSV を読み込めませんでした'));
    } finally {
      setBusy(false);
    }
  };
  const commit = async () => {
    if (csvText === null) return;
    setBusy(true);
    try {
      const result = await send(csvText, true);
      setPreviewRows(result.rows.map(toPreviewRow));
      setCsvText(null);
      setCommittedMessage(
        formatCommittedMessage({
          createdCount: result.createdCount,
          updatedCount: result.updatedCount ?? 0,
          errorCount: result.errorCount,
        }),
      );
      onRegistered();
    } catch (error) {
      setErrorMessage(messageOf(error, '登録に失敗しました'));
    } finally {
      setBusy(false);
    }
  };
  const reset = () => {
    setCsvText(null);
    setPreviewRows(null);
    setErrorMessage(null);
    setCommittedMessage(null);
  };
  return {
    previewRows,
    errorMessage,
    committedMessage,
    busy,
    canCommit:
      csvText !== null &&
      (previewRows?.some((row) => row.status !== 'error') ?? false),
    selectFile,
    commit,
    reset,
  };
}
