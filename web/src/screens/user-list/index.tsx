import { useTenantSlug } from '../../lib/useTenantSlug';
import { useResource } from '../../lib/useResource';
import {
  PageHeader,
  ResponsiveTable,
  StatusBadge,
  LoadingView,
  ErrorView,
} from '../../components/Shared';
import { Button, Card, CardHeader } from '../../components/ui';
import { userSchema } from '../../../../src/shared/apiContract';
import { z } from 'zod';
import { Link } from 'react-router-dom';
type User = z.infer<typeof userSchema>;
type List = { items: User[]; total: number };
export default function UserList(): JSX.Element {
  const tenantSlug = useTenantSlug();
  const { data, loading, error, reload } = useResource<List>(
    `/api/tenants/${tenantSlug}/users`,
  );
  if (loading) return <LoadingView />;
  if (error) return <ErrorView message={error} onRetry={reload} />;
  const users = data?.items ?? [];
  return (
    <>
      <PageHeader
        title="ユーザー"
        actions={
          <Link to={`/${tenantSlug}/users/new`}>
            <Button variant="primary">＋ユーザーを招待</Button>
          </Link>
        }
      />
      <Card>
        <CardHeader>
          <h2>
            ユーザー一覧 <span className="badge">{data?.total ?? 0} 件</span>
          </h2>
        </CardHeader>
        <ResponsiveTable
          headers={['ユーザー', 'メール', 'ロール', '状態', '操作']}
          rows={users.map((user) => [
            user.name,
            user.email,
            user.roleNames?.join('、') || '未割り当て',
            <StatusBadge
              status={user.status === 'active' ? 'active' : 'suspended'}
            />,
            <Link to={`/${tenantSlug}/users/${user.id}`}>
              <Button>開く →</Button>
            </Link>,
          ])}
        />
      </Card>
    </>
  );
}
export function UserListStory(): JSX.Element {
  return <UserList />;
}
