import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTenantSlug } from '../../lib/useTenantSlug';
import { apiRequest } from '../../lib/api';
import { permissionCodes } from '../../../../src/shared/apiContract';
import { PageHeader, FormField } from '../../components/Shared';
import {
  Button,
  Card,
  CardHeader,
  CardContent,
  Input,
  Checkbox,
} from '../../components/ui';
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
export default function RoleNew(): JSX.Element {
  const tenantSlug = useTenantSlug();
  const nav = useNavigate();
  const [name, setName] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState('');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name) {
      setError('名前を入力してください');
      return;
    }
    try {
      await apiRequest(`/api/tenants/${tenantSlug}/roles`, {
        method: 'POST',
        body: JSON.stringify({ name, permissions: selected }),
      });
      nav(`/${tenantSlug}/roles`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '作成に失敗しました');
    }
  };
  return (
    <>
      <PageHeader title="ロールの新規作成" />
      <form onSubmit={submit}>
        <Card>
          <CardHeader>
            <h2>ロール</h2>
          </CardHeader>
          <CardContent>
            <FormField label="名前" error={error}>
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </FormField>
            <h3>権限</h3>
            {permissionCodes.map((p) => (
              <label key={p} style={{ display: 'block', margin: '14px 0' }}>
                <Checkbox
                  checked={selected.includes(p)}
                  onChange={(e) =>
                    setSelected(
                      e.target.checked
                        ? [...selected, p]
                        : selected.filter((v) => v !== p),
                    )
                  }
                />{' '}
                {labels[p]}
              </label>
            ))}
          </CardContent>
        </Card>
        <Button variant="primary" type="submit">
          作成
        </Button>
      </form>
    </>
  );
}
export function RoleNewStory(): JSX.Element {
  return <RoleNew />;
}
