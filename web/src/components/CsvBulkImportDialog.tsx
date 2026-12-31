import type { ChangeEvent } from 'react';
import { Button } from './ui';

export type CsvImportPreviewRow = {
  line: number;
  summary: string;
  status: 'create' | 'update' | 'error';
  message: string;
};

export type CsvBulkImportDialogProps = {
  open: boolean;
  title: string;
  formatDescription: string;
  previewRows: CsvImportPreviewRow[] | null;
  errorMessage: string | null;
  committedMessage: string | null;
  canCommit: boolean;
  busy: boolean;
  onFileSelect: (file: File) => void;
  onCommit: () => void;
  onClose: () => void;
};

const statusLabels: Record<CsvImportPreviewRow['status'], string> = {
  create: '新規',
  update: '更新',
  error: 'エラー',
};

export function CsvBulkImportDialog({
  open,
  title,
  formatDescription,
  previewRows,
  errorMessage,
  committedMessage,
  canCommit,
  busy,
  onFileSelect,
  onCommit,
  onClose,
}: CsvBulkImportDialogProps): JSX.Element | null {
  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) onFileSelect(file);
  };
  if (!open) return null;
  return (
    <div className="dialog-backdrop">
      <div className="dialog">
        <h2>{title}</h2>
        <div className="dialog-content">
          <p>{formatDescription}</p>
          <input
            type="file"
            accept=".csv,text/csv"
            aria-label="CSV ファイル"
            disabled={busy}
            onChange={handleChange}
          />
          {errorMessage && <p role="alert">{errorMessage}</p>}
          {previewRows && (
            <table>
              <thead>
                <tr>
                  <th>行</th>
                  <th>内容</th>
                  <th>結果</th>
                </tr>
              </thead>
              <tbody>
                {previewRows.map((row) => (
                  <tr key={row.line}>
                    <td>{row.line}</td>
                    <td>{row.summary}</td>
                    <td>
                      <span className={`badge badge-${row.status}`}>
                        {statusLabels[row.status]}
                      </span>{' '}
                      {row.message}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {committedMessage && <p role="status">{committedMessage}</p>}
          <div className="dialog-actions">
            <Button onClick={onClose}>閉じる</Button>
            <Button
              variant="primary"
              disabled={!canCommit || busy}
              onClick={onCommit}
            >
              登録する
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
