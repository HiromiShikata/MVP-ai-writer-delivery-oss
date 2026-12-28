import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTenantSlug } from '../../lib/useTenantSlug';
import { apiRequest } from '../../lib/api';
import { PageHeader, FormField } from '../../components/Shared';
import {
  Button,
  Card,
  CardHeader,
  CardContent,
  Input,
  Select,
  Checkbox,
} from '../../components/ui';
export default function UserNew(): JSX.Element {
  const tenantSlug = useTenantSlug();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [roles, setRoles] = useState<{ id: string; name: string }[]>([]);
  const [channels, setChannels] = useState<{ id: string; name: string }[]>([]);
  const [roleId, setRoleId] = useState('');
  const [channelIds, setChannelIds] = useState<string[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    void Promise.all([
      apiRequest<{ items: { id: string; name: string; fixed: boolean }[] }>(
        `/api/tenants/${tenantSlug}/roles`,
      ),
      apiRequest<{ items: { id: string; name: string }[] }>(
        `/api/tenants/${tenantSlug}/delivery-channels`,
      ),
    ])
      .then(([roleResponse, channelResponse]) => {
        setRoles(roleResponse.items);
        setChannels(channelResponse.items);
        setRoleId(
          (current) =>
            current || roleResponse.items.find((role) => !role.fixed)?.id || '',
        );
        setChannelIds((current) =>
          current.length
            ? current
            : channelResponse.items.slice(0, 1).map((channel) => channel.id),
        );
      })
      .catch((reason) =>
        setError(
          reason instanceof Error ? reason.message : '招待先を読み込めません',
        ),
      );
  }, [tenantSlug]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.includes('@')) {
      setError('メールアドレスを入力してください');
      return;
    }
    try {
      if (!roleId) throw new Error('招待先のロールが見つかりません');
      const r = await apiRequest<{ invitationUrl: string }>(
        `/api/tenants/${tenantSlug}/user-invitations`,
        {
          method: 'POST',
          body: JSON.stringify({
            email,
            roleId,
            deliveryChannelIds: channelIds,
          }),
        },
      );
      alert(`招待URL: ${r.invitationUrl}`);
      navigate(`/${tenantSlug}/users`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '招待に失敗しました');
    }
  };
  return (
    <>
      <PageHeader title="ユーザーの招待" />
      <form onSubmit={submit}>
        <Card>
          <CardHeader>
            <h2>ユーザー情報</h2>
          </CardHeader>
          <CardContent>
            <div className="profile-grid">
              <FormField label="メール" error={error}>
                <Input
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  type="email"
                />
              </FormField>
              <FormField label="ロール">
                <Select
                  value={roleId}
                  onChange={(e) => setRoleId(e.target.value)}
                >
                  <option value="" />
                  {roles.map((role) => (
                    <option key={role.id} value={role.id}>
                      {role.name}
                    </option>
                  ))}
                </Select>
              </FormField>
            </div>
            <h3>見られるデリバリーチャネル</h3>
            <div>
              {channels.map((channel) => (
                <label key={channel.id}>
                  <Checkbox
                    checked={channelIds.includes(channel.id)}
                    onChange={(event) =>
                      setChannelIds((current) =>
                        event.target.checked
                          ? [...current, channel.id]
                          : current.filter((id) => id !== channel.id),
                      )
                    }
                  />{' '}
                  {channel.name}
                </label>
              ))}
            </div>
          </CardContent>
        </Card>
        <Button variant="primary" type="submit">
          招待を送る
        </Button>
      </form>
    </>
  );
}
export function UserNewStory(): JSX.Element {
  return <UserNew />;
}
