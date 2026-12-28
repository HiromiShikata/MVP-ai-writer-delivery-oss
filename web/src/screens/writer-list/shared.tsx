import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  Input,
  Textarea,
} from '../../components/ui';
import {
  FormField,
  PageHeader,
  ResponsiveTable,
} from '../../components/Shared';

export function EntityList({
  title,
  count,
  action,
  headers,
  rows,
}: {
  title: string;
  count: number;
  action: string;
  headers: string[];
  rows: ReactNode[][];
}): JSX.Element {
  return (
    <>
      <PageHeader
        title={title}
        actions={
          <Link to={action}>
            <Button variant="primary">＋ 新規作成</Button>
          </Link>
        }
      />
      <Card>
        <CardHeader>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <h2>{title}一覧</h2>
            <span className="badge">{count}件</span>
          </div>
        </CardHeader>
        <CardContent>
          <ResponsiveTable headers={headers} rows={rows} />
        </CardContent>
      </Card>
    </>
  );
}

export function CreateForm({
  title,
  fields,
  onSubmit,
}: {
  title: string;
  fields: { label: string; name: string; multiline?: boolean }[];
  onSubmit?: (event: React.FormEvent<HTMLFormElement>) => void;
}): JSX.Element {
  return (
    <>
      <PageHeader title={title} />
      <Card>
        <CardContent>
          <form onSubmit={onSubmit} className="profile-grid">
            {fields.map((field) => (
              <FormField label={field.label} key={field.name}>
                {field.multiline ? (
                  <Textarea name={field.name} required />
                ) : (
                  <Input name={field.name} required />
                )}
              </FormField>
            ))}
            <div
              style={{
                gridColumn: '1 / -1',
                display: 'flex',
                justifyContent: 'flex-end',
                gap: 12,
                marginTop: 16,
              }}
            >
              <Link to="..">
                <Button type="button">キャンセル</Button>
              </Link>
              <Button type="submit" variant="primary">
                作成
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </>
  );
}

export function DetailLayout({
  title,
  badge,
  children,
}: {
  title: string;
  badge: string;
  children: ReactNode;
}): JSX.Element {
  return (
    <>
      <PageHeader
        title={title}
        actions={<span className="badge">{badge}</span>}
      />
      {children}
    </>
  );
}

export function DetailCard({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}): JSX.Element {
  return (
    <Card>
      <CardHeader>
        <h2>{title}</h2>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}
