import { useParams } from 'react-router-dom';
import { useState } from 'react';
import { useResource } from '../../lib/useResource';
import {
  PageHeader,
  UrlTabs,
  ResponsiveTable,
  LoadingView,
  ErrorView,
  ConfirmDialog,
} from '../../components/Shared';
import { Button, Card, CardHeader, DropdownMenu } from '../../components/ui';
import { apiRequest } from '../../lib/api';
import { useSession } from '../../lib/useSession';
import { userSchema, tenantSchema } from '../../../../src/shared/apiContract';
import { z } from 'zod';
type User = z.infer<typeof userSchema>;
type Tenant = z.infer<typeof tenantSchema>;
type Detail = { tenant: Tenant; users: User[] };
export default function AdminTenantDetail(): JSX.Element {
  const { slug } = useParams();
  const { user, featureFlags } = useSession();
  const [confirmationOpen, setConfirmationOpen] = useState(false);
  const [confirmationStatus, setConfirmationStatus] = useState<
    'suspended' | 'active'
  >('suspended');
  const [actionError, setActionError] = useState<string | null>(null);
  const [savedStatus, setSavedStatus] = useState<Tenant['status'] | null>(null);
  const resource = useResource<Detail>(`/api/admin/tenants/${slug}`);
  const { data, loading, error } = resource;
  if (loading) return <LoadingView />;
  if (error || !data)
    return <ErrorView message={error || 'テナントを読み込めません'} />;
  const tenantStatus = savedStatus ?? data.tenant.status;
  const changeTenantStatus = async () => {
    try {
      await apiRequest(`/api/admin/tenants/${slug}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status: confirmationStatus }),
      });
      resource.reload({ silent: true });
      setSavedStatus(confirmationStatus);
      setConfirmationOpen(false);
      setActionError(null);
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : 'テナントの状態を変更できません',
      );
    }
  };
  return (
    <>
      <PageHeader
        title={data.tenant.name}
        actions={
          user?.isSuperAdmin && featureFlags.webOperationMenusEnabled ? (
            <DropdownMenu label="⋯" webOperationMenusEnabled>
              <Button
                onClick={() => {
                  setConfirmationStatus(
                    tenantStatus === 'suspended' ? 'active' : 'suspended',
                  );
                  setActionError(null);
                  setConfirmationOpen(true);
                }}
              >
                {tenantStatus === 'suspended'
                  ? 'テナントを有効化'
                  : 'テナントを停止'}
              </Button>
            </DropdownMenu>
          ) : undefined
        }
      />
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
      {confirmationOpen && (
        <ConfirmDialog
          title={
            confirmationStatus === 'active'
              ? 'テナントを有効化'
              : 'テナントを停止'
          }
          message={`${confirmationStatus === 'active' ? 'テナントを有効化' : 'テナントを停止'}しますか？`}
          error={actionError ?? undefined}
          onConfirm={() => void changeTenantStatus()}
          onCancel={() => setConfirmationOpen(false)}
        />
      )}
    </>
  );
}
export function AdminTenantDetailStory(): JSX.Element {
  return <AdminTenantDetail />;
}
