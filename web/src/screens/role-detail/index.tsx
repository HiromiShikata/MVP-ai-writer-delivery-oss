import { useTenantSlug } from '../../lib/useTenantSlug';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useResource } from '../../lib/useResource';
import { useSession } from '../../lib/useSession';
import { apiRequest } from '../../lib/api';
import {
  PageHeader,
  UrlTabs,
  ResponsiveTable,
  LoadingView,
  ErrorView,
} from '../../components/Shared';
import { Button, Card, CardHeader, CardContent } from '../../components/ui';
import {
  roleSchema,
  permissionCodes,
} from '../../../../src/shared/apiContract';
import { z } from 'zod';
type Role = z.infer<typeof roleSchema>;
const labels: Record<string, string> = {
  userManagement:
    'ユーザー管理（招待、ロールと見られるデリバリーチャネルの割り当て、無効化）',
  roleManagement: 'ロール管理（ロールの作成、権限の割り当て）',
  deliveryChannelManagement:
    'デリバリーチャネル管理（デリバリーチャネルとデリバリーチャネルインテグレーションの設定）',
  writerManagement:
    'ライター管理（ライター、ライタースタイルリファレンスアーティクル、ライタースタイルガイド）',
  reviewerManagement: 'レビュアー管理',
  sourceMaterialManagement: '素材管理（取り込みと削除）',
  seriesArticleView: '連載と記事の閲覧',
  seriesArticleEdit:
    '連載と記事の作成と編集（連載の作成、計画の承認、版の直し）',
  articleApproval: '記事の承認',
  deliveryScheduling: '配信の予約と取り消し',
};
export default function RoleDetail(): JSX.Element {
  const tenantSlug = useTenantSlug();
  const { id } = useParams();
  const { data, loading, error } = useResource<Role>(
    `/api/tenants/${tenantSlug}/roles/${id}`,
  );
  const { featureFlags } = useSession();
  const [tab, setTab] = useState('permissions');
  const [actionError, setActionError] = useState<string | null>(null);
  const [grantedPermissions, setGrantedPermissions] = useState<string[] | null>(
    null,
  );
  useEffect(() => {
    if (data) setGrantedPermissions(data.permissions);
  }, [data]);
  if (loading) return <LoadingView />;
  if (error || !data)
    return <ErrorView message={error || 'ロールを読み込めません'} />;
  if (!featureFlags.webOperationMenusEnabled) {
    return (
      <>
        <PageHeader
          title={data.name}
          actions={data.fixed ? <span className="badge">固定</span> : undefined}
        />
        <UrlTabs
          value={tab}
          onChange={setTab}
          items={[{ value: 'permissions', label: '権限' }]}
        />
        <Card>
          <CardHeader>
            <h2>
              権限{' '}<span className="badge">付与中 {data.permissions.length} / {permissionCodes.length} 件</span>
            </h2>
          </CardHeader>
          <CardContent>
            {permissionCodes.map((p) => (
              <div
                key={p}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '18px 0',
                  borderBottom: '1px solid #ddd',
                }}
              >
                <span>{labels[p]}</span>
                <span>{data.permissions.includes(p) ? '付与中' : '未付与'}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </>
    );
  }
  return (
    <>
      <PageHeader
        title={data.name}
        actions={data.fixed ? <span className="badge">固定</span> : undefined}
      />
      <UrlTabs
        value={tab}
        onChange={setTab}
        items={[{ value: 'permissions', label: '権限' }]}
      />
      {actionError && <p className="field-error">{actionError}</p>}
      <Card>
        <CardHeader>
          <div className="card-header-row">
            <h2>権限</h2>
            <span className="badge">
              付与中 {(grantedPermissions ?? data.permissions).length} / {permissionCodes.length} 件
            </span>
          </div>
        </CardHeader>
        <CardContent>
          <ResponsiveTable
            className="permission-table"
            headers={['権限', '付与']}
            rows={permissionCodes.map((permissionCode) => {
              const currentPermissions = grantedPermissions ?? data.permissions;
              const granted = currentPermissions.includes(permissionCode);
              const togglePermission = async () => {
                const permissions = granted
                  ? currentPermissions.filter(
                      (permission) => permission !== permissionCode,
                    )
                  : [...currentPermissions, permissionCode];
                setActionError(null);
                try {
                  await apiRequest(`/api/tenants/${tenantSlug}/roles/${id}`, {
                    method: 'PUT',
                    body: JSON.stringify({ name: data.name, permissions }),
                  });
                  setGrantedPermissions(permissions);
                } catch (requestError) {
                  setActionError(
                    requestError instanceof Error
                      ? requestError.message
                      : '権限を変更できません',
                  );
                }
              };
              return [
                labels[permissionCode],
                data.fixed ? (
                  <span>{granted ? '付与中' : '未付与'}</span>
                ) : featureFlags.webOperationMenusEnabled ? (
                  <Button
                    variant={granted ? 'primary' : 'outline'}
                    aria-pressed={granted}
                    onClick={togglePermission}
                  >
                    {granted ? '外す' : '付ける'}
                  </Button>
                ) : (
                  <span>{granted ? '付与中' : '未付与'}</span>
                ),
              ];
            })}
          />
        </CardContent>
      </Card>
    </>
  );
}
export function RoleDetailStory(): JSX.Element {
  return <RoleDetail />;
}
