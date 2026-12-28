import { useTenantSlug } from '../../lib/useTenantSlug';
import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useResource } from '../../lib/useResource';
import { apiRequest } from '../../lib/api';
import {
  PageHeader,
  UrlTabs,
  LoadingView,
  ErrorView,
} from '../../components/Shared';
import {
  Button,
  Card,
  CardHeader,
  CardContent,
  Select,
  Checkbox,
} from '../../components/ui';
import {
  userSchema,
  roleSchema,
  deliveryChannelSchema,
} from '../../../../src/shared/apiContract';
import { z } from 'zod';
type User = z.infer<typeof userSchema>;
type Role = z.infer<typeof roleSchema>;
type Channel = z.infer<typeof deliveryChannelSchema>;
type Detail = { user: User; roles: Role[]; deliveryChannels: Channel[] };
export default function UserDetail(): JSX.Element {
  const tenantSlug = useTenantSlug();
  const { id } = useParams();
  const { data, loading, error } = useResource<Detail>(
    `/api/tenants/${tenantSlug}/users/${id}`,
  );
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState(searchParams.get('tab') || 'roles');
  const [roleIds, setRoleIds] = useState<string[]>([]);
  const [deliveryChannelIds, setDeliveryChannelIds] = useState<string[]>([]);
  const [status, setStatus] = useState<'active' | 'disabled'>('active');
  const [saveError, setSaveError] = useState('');
  useEffect(() => {
    if (!data) return;
    setRoleIds(data.user.roleIds);
    setDeliveryChannelIds(data.user.deliveryChannelIds);
    setStatus(data.user.status);
  }, [data]);
  if (loading) return <LoadingView />;
  if (error || !data)
    return <ErrorView message={error || 'ユーザーを読み込めません'} />;
  const save = async () => {
    await apiRequest(`/api/tenants/${tenantSlug}/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify({
        roleIds,
        deliveryChannelIds,
        status,
      }),
    });
  };
  const saveChanges = async () => {
    setSaveError('');
    try {
      await save();
    } catch (reason) {
      setSaveError(
        reason instanceof Error ? reason.message : '保存に失敗しました',
      );
    }
  };
  return (
    <>
      <PageHeader title={data.user.name} />
      <UrlTabs
        value={tab}
        onChange={(v) => {
          setTab(v);
          history.replaceState(null, '', `?tab=${v}`);
        }}
        items={[{ value: 'roles', label: 'ロール' }]}
      />
      <Card>
        <CardHeader>
          <h2>ユーザー情報</h2>
        </CardHeader>
        <CardContent>
          <div className="profile-grid">
            <strong>メール</strong>
            <span>{data.user.email}</span>
            <strong>ロール</strong>
            <Select
              value={roleIds[0] ?? ''}
              onChange={(event) => setRoleIds([event.target.value])}
            >
              {data.roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
            <strong>見られるデリバリーチャネル</strong>
            <div>
              {data.deliveryChannels.map((c) => (
                <label key={c.id}>
                  <Checkbox
                    checked={deliveryChannelIds.includes(c.id)}
                    onChange={(event) =>
                      setDeliveryChannelIds((current) =>
                        event.target.checked
                          ? [...current, c.id]
                          : current.filter((id) => id !== c.id),
                      )
                    }
                  />{' '}
                  {c.name}
                </label>
              ))}
            </div>
            <strong>状態</strong>
            <Select
              value={status}
              onChange={(event) =>
                setStatus(event.target.value as 'active' | 'disabled')
              }
            >
              <option value="active">有効</option>
              <option value="disabled">無効</option>
            </Select>
          </div>
          {saveError && <p className="field-error">{saveError}</p>}
          <Button variant="primary" onClick={() => void saveChanges()}>
            保存
          </Button>
        </CardContent>
      </Card>
    </>
  );
}
export function UserDetailStory(): JSX.Element {
  return <UserDetail />;
}
