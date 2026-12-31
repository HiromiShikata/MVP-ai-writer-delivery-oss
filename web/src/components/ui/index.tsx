import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  TextareaHTMLAttributes,
} from 'react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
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
  className,
}: {
  headers: string[];
  rows: ReactNode[][];
  className?: string;
}): JSX.Element {
  return (
    <table className={className ? `ui-table ${className}` : 'ui-table'}>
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
  webOperationMenusEnabled = false,
  actions,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  onClose: () => void;
  webOperationMenusEnabled?: boolean;
  actions?: ReactNode;
}): JSX.Element | null {
  if (!open) return null;
  const closeButton = (
    <Button
      onClick={onClose}
      style={webOperationMenusEnabled ? { whiteSpace: 'nowrap' } : undefined}
    >
      閉じる
    </Button>
  );
  return (
    <div className="dialog-backdrop">
      <div className="dialog">
        <h2>{title}</h2>
        {children}
        {webOperationMenusEnabled ? (
          <div className="dialog-actions" style={{ marginTop: '16px' }}>
            {closeButton}
            {actions}
          </div>
        ) : (
          closeButton
        )}
      </div>
    </div>
  );
}
export function DropdownMenu({
  label,
  children,
  webOperationMenusEnabled = false,
}: {
  label: string;
  children: ReactNode;
  webOperationMenusEnabled?: boolean;
}): JSX.Element {
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<{
    top: number;
    left: number;
    right: number;
    alignRight: boolean;
  } | null>(null);
  const [placement, setPlacement] = useState<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });
  const wrapperRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const toggle = () => {
    if (!open && webOperationMenusEnabled && wrapperRef.current) {
      const rect = wrapperRef.current.getBoundingClientRect();
      setAnchor({
        top: rect.bottom + 4,
        left: rect.left,
        right: rect.right,
        alignRight: rect.left + rect.width / 2 > window.innerWidth / 2,
      });
    }
    setOpen(!open);
  };
  useLayoutEffect(() => {
    if (!open || !webOperationMenusEnabled || !anchor || !contentRef.current) {
      return;
    }
    const width = contentRef.current.getBoundingClientRect().width;
    const aligned = anchor.alignRight ? anchor.right - width : anchor.left;
    const left = Math.max(8, Math.min(aligned, window.innerWidth - width - 8));
    setPlacement({ top: anchor.top, left });
  }, [open, anchor, webOperationMenusEnabled]);
  useEffect(() => {
    if (!open || !webOperationMenusEnabled) return;
    const close = () => setOpen(false);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open, webOperationMenusEnabled]);
  return (
    <div
      className="dropdown"
      ref={wrapperRef}
      style={
        webOperationMenusEnabled
          ? { position: 'relative', display: 'inline-block' }
          : undefined
      }
    >
      <Button onClick={toggle}>{label}</Button>
      {open && (
        <div
          className="dropdown-content"
          ref={contentRef}
          style={
            webOperationMenusEnabled
              ? {
                  position: 'fixed',
                  top: placement.top,
                  left: placement.left,
                  maxWidth: 'calc(100vw - 16px)',
                  whiteSpace: 'nowrap',
                }
              : undefined
          }
        >
          {children}
        </div>
      )}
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
