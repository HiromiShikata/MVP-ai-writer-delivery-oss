import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  TextareaHTMLAttributes,
} from 'react';
import { useState } from 'react';
import { cn } from '../../lib/utils';
export function Button({
  variant = 'outline',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'outline' | 'primary' | 'ghost';
}): JSX.Element {
  return (
    <button
      className={cn('ui-button', `ui-button-${variant}`, className)}
      {...props}
    />
  );
}
export function Input(
  props: InputHTMLAttributes<HTMLInputElement>,
): JSX.Element {
  return <input className="ui-input" {...props} />;
}
export function Textarea(
  props: TextareaHTMLAttributes<HTMLTextAreaElement>,
): JSX.Element {
  return <textarea className="ui-input ui-textarea" {...props} />;
}
export function Label({
  children,
  ...props
}: {
  children: ReactNode;
} & React.LabelHTMLAttributes<HTMLLabelElement>): JSX.Element {
  return (
    <label className="ui-label" {...props}>
      {children}
    </label>
  );
}
export function Select({
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>): JSX.Element {
  return (
    <select className="ui-input" {...props}>
      {children}
    </select>
  );
}
export function Checkbox(
  props: React.InputHTMLAttributes<HTMLInputElement>,
): JSX.Element {
  return <input type="checkbox" className="ui-checkbox" {...props} />;
}
export function Card({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}): JSX.Element {
  return <section className={cn('ui-card', className)}>{children}</section>;
}
export function CardHeader({ children }: { children: ReactNode }): JSX.Element {
  return <div className="ui-card-header">{children}</div>;
}
export function CardContent({
  children,
}: {
  children: ReactNode;
}): JSX.Element {
  return <div className="ui-card-content">{children}</div>;
}
export function Badge({
  children,
  tone = 'default',
}: {
  children: ReactNode;
  tone?: 'default' | 'success' | 'pending' | 'scheduled';
}): JSX.Element {
  return <span className={cn('badge', tone)}>{children}</span>;
}
export function Table({
  headers,
  rows,
}: {
  headers: string[];
  rows: ReactNode[][];
}): JSX.Element {
  return (
    <table className="ui-table">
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
  );
}
export function Tabs({
  items,
  value,
  onValueChange,
}: {
  items: { value: string; label: string }[];
  value: string;
  onValueChange: (value: string) => void;
}): JSX.Element {
  return (
    <div className="url-tabs">
      {items.map((item) => (
        <button
          className={item.value === value ? 'selected' : ''}
          onClick={() => onValueChange(item.value)}
          key={item.value}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
export function Dialog({
  open,
  title,
  children,
  onClose,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  onClose: () => void;
}): JSX.Element | null {
  if (!open) return null;
  return (
    <div className="dialog-backdrop">
      <div className="dialog">
        <h2>{title}</h2>
        {children}
        <Button onClick={onClose}>閉じる</Button>
      </div>
    </div>
  );
}
export function DropdownMenu({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}): JSX.Element {
  const [open, setOpen] = useState(false);
  return (
    <div className="dropdown">
      <Button onClick={() => setOpen(!open)}>{label}</Button>
      {open && <div className="dropdown-content">{children}</div>}
    </div>
  );
}
export function Sheet({
  open,
  onClose,
  children,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}): JSX.Element | null {
  if (!open) return null;
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <aside className="sheet" onClick={(event) => event.stopPropagation()}>
        {children}
      </aside>
    </div>
  );
}
