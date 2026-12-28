import { useParams } from 'react-router-dom';
import { useResource } from '../../lib/useResource';
import {
  PageHeader,
  UrlTabs,
  ResponsiveTable,
  LoadingView,
  ErrorView,
} from '../../components/Shared';
import { Card, CardHeader } from '../../components/ui';
import { userSchema, tenantSchema } from '../../../../src/shared/apiContract';
import { z } from 'zod';
type User = z.infer<typeof userSchema>;
type Tenant = z.infer<typeof tenantSchema>;
type Detail = { tenant: Tenant; users: User[] };
export default function AdminTenantDetail(): JSX.Element {
  const { slug } = useParams();
  const { data, loading, error } = useResource<Detail>(
    `/api/admin/tenants/${slug}`,
  );
  if (loading) return <LoadingView />;
  if (error || !data)
    return <ErrorView message={error || 'テナントを読み込めません'} />;
  return (
    <>
      <PageHeader title={data.tenant.name} />
      <UrlTabs
        value="users"
        onChange={() => undefined}
        items={[{ value: 'users', label: 'ユーザー' }]}
      />
      <Card>
        <CardHeader>
          <h2>
            ユーザー <span className="badge">{data.users.length} 件</span>
          </h2>
        </CardHeader>
        <ResponsiveTable
          headers={['ユーザー', 'メール', 'ロール', '状態']}
          rows={data.users.map((u) => [
            u.name,
            u.email,
            u.roleNames?.join('、') || '未割り当て',
            u.status === 'active' ? '有効' : '無効',
          ])}
        />
      </Card>
    </>
  );
}
export function AdminTenantDetailStory(): JSX.Element {
  return <AdminTenantDetail />;
}
