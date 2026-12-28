import { Link } from 'react-router-dom';
import { useResource } from '../../lib/useResource';
import {
  PageHeader,
  ResponsiveTable,
  StatusBadge,
  LoadingView,
  ErrorView,
} from '../../components/Shared';
import { Button, Card, CardHeader } from '../../components/ui';
import { tenantSchema } from '../../../../src/shared/apiContract';
import { z } from 'zod';
type Tenant = z.infer<typeof tenantSchema>;
type List = { items: Tenant[]; total: number };
export default function AdminTenantList(): JSX.Element {
  const { data, loading, error, reload } =
    useResource<List>('/api/admin/tenants');
  if (loading) return <LoadingView />;
  if (error) return <ErrorView message={error} onRetry={reload} />;
  return (
    <>
      <PageHeader
        title="テナント"
        actions={
          <Link to="/admin/tenants/new">
            <Button variant="primary">＋テナントを作成</Button>
          </Link>
        }
      />
      <Card>
        <CardHeader>
          <h2>
            テナント一覧 <span className="badge">{data?.total ?? 0} 件</span>
          </h2>
        </CardHeader>
        <ResponsiveTable
          headers={['テナント', '識別子', '状態', '操作']}
          rows={(data?.items ?? []).map((t) => [
            t.name,
            t.slug,
            <StatusBadge status={t.status} />,
            <Link to={`/admin/tenants/${t.slug}`}>
              <Button>開く →</Button>
            </Link>,
          ])}
        />
      </Card>
    </>
  );
}
export function AdminTenantListStory(): JSX.Element {
  return <AdminTenantList />;
}
