import { useTenantSlug } from '../../lib/useTenantSlug';
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useResource } from '../../lib/useResource';
import {
  PageHeader,
  UrlTabs,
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
  const [tab, setTab] = useState('permissions');
  if (loading) return <LoadingView />;
  if (error || !data)
    return <ErrorView message={error || 'ロールを読み込めません'} />;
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
            権限 <span className="badge">{data.permissions.length} 件</span>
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
              <Button>付与</Button>
            </div>
          ))}
        </CardContent>
      </Card>
    </>
  );
}
export function RoleDetailStory(): JSX.Element {
  return <RoleDetail />;
}
