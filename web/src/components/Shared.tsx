import type { ReactNode } from 'react';
import { Button, Card, CardContent, CardHeader, Badge } from './ui';
export function PageHeader({
  title,
  actions,
}: {
  title: string;
  actions?: ReactNode;
}): JSX.Element {
  return (
    <div className="page-header">
      <h1>{title}</h1>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}
export function ResponsiveTable({
  headers,
  rows,
  className,
}: {
  headers: string[];
  rows: ReactNode[][];
  className?: string;
}): JSX.Element {
  return (
    <div
      className={
        className ? `responsive-table ${className}` : 'responsive-table'
      }
    >
      <table>
        <thead>
          <tr>
            {headers.map((header) => (
              <th key={header}>{header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell, cellIndex) => (
                <td data-label={headers[cellIndex]} key={cellIndex}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function StatusBadge({
  status,
}: {
  status:
    | 'active'
    | 'suspended'
    | 'approved'
    | 'awaitingApproval'
    | 'scheduled'
    | 'sent'
    | 'onHold'
    | 'failed'
    | 'canceled';
}): JSX.Element {
  const labels = {
    active: '有効',
    suspended: '停止中',
    approved: '承認済み',
    awaitingApproval: '承認待ち',
    scheduled: '予約済み',
    sent: '配信済み',
    onHold: '保留中',
    failed: '失敗',
    canceled: 'キャンセル',
  } as const;
  const tone =
    status === 'approved' || status === 'sent' || status === 'active'
      ? 'success'
      : status === 'scheduled'
        ? 'scheduled'
        : status === 'awaitingApproval' || status === 'onHold'
          ? 'pending'
          : 'default';
  return <Badge tone={tone}>{labels[status]}</Badge>;
}
export function UrlTabs({
  items,
  value,
  onChange,
}: {
  items: { label: string; value: string }[];
  value: string;
  onChange: (value: string) => void;
}): JSX.Element {
  return (
    <div className="url-tabs">
      {items.map((item) => (
        <button
          className={item.value === value ? 'selected' : ''}
          onClick={() => onChange(item.value)}
          key={item.value}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
export function FormField({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: ReactNode;
}): JSX.Element {
  return (
    <label className="form-field">
      <span>{label}</span>
      {children}
      {error && <small className="field-error">{error}</small>}
    </label>
  );
}
export function ConfirmDialog({
  title,
  message,
  error,
  confirmLabel = '確認',
  onConfirm,
  onCancel,
}: {
  title: string;
  message: string;
  error?: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}): JSX.Element {
  return (
    <div className="dialog-backdrop">
      <div className="dialog">
        <h2>{title}</h2>
        <p>{message}</p>
        {error && <p className="field-error">{error}</p>}
        <div className="dialog-actions">
          <Button onClick={onCancel}>キャンセル</Button>
          <Button variant="primary" onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
export function LoadingView(): JSX.Element {
  return (
    <Card>
      <CardContent>
        <div className="state-view">読み込み中</div>
      </CardContent>
    </Card>
  );
}
export function EmptyView({ message }: { message: string }): JSX.Element {
  return (
    <Card>
      <CardContent>
        <div className="state-view">{message}</div>
      </CardContent>
    </Card>
  );
}
export function ErrorView({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}): JSX.Element {
  return (
    <Card>
      <CardHeader>
        <strong className="field-error">{message}</strong>
      </CardHeader>
      {onRetry && (
        <CardContent>
          <Button onClick={onRetry}>再読み込み</Button>
        </CardContent>
      )}
    </Card>
  );
}
export function NumberedLines({ lines }: { lines: string[] }): JSX.Element {
  return (
    <div className="numbered-lines">
      {lines.map((line, index) => (
        <div key={`${index}-${line}`}>
          <span>{index + 1}</span>
          <p>{line}</p>
        </div>
      ))}
    </div>
  );
}
