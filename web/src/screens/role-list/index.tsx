import { useTenantSlug } from '../../lib/useTenantSlug';
import { Link } from 'react-router-dom';
import { useResource } from '../../lib/useResource';
import {
  PageHeader,
  ResponsiveTable,
  LoadingView,
  ErrorView,
} from '../../components/Shared';
import { Button, Card, CardHeader } from '../../components/ui';
import { roleSchema } from '../../../../src/shared/apiContract';
import { z } from 'zod';
type Role = z.infer<typeof roleSchema>;
type List = { items: Role[]; total: number };
export default function RoleList(): JSX.Element {
  const tenantSlug = useTenantSlug();
  const { data, loading, error, reload } = useResource<List>(
    `/api/tenants/${tenantSlug}/roles`,
  );
  if (loading) return <LoadingView />;
  if (error) return <ErrorView message={error} onRetry={reload} />;
  const rows = data?.items ?? [];
  return (
    <>
      <PageHeader
        title="ロール"
        actions={
          <Link to={`/${tenantSlug}/roles/new`}>
            <Button variant="primary">＋ロールを作成</Button>
          </Link>
        }
      />
      <Card>
        <CardHeader>
          <h2>
            ロール一覧 <span className="badge">{data?.total ?? 0} 件</span>
          </h2>
        </CardHeader>
        <ResponsiveTable
          headers={['ロール', '固定', '操作']}
          rows={rows.map((r) => [
            r.name,
            r.fixed ? '固定' : '—',
            <Link to={`/${tenantSlug}/roles/${r.id}`}>
              <Button>開く →</Button>
            </Link>,
          ])}
        />
      </Card>
    </>
  );
}
export function RoleListStory(): JSX.Element {
  return <RoleList />;
}
