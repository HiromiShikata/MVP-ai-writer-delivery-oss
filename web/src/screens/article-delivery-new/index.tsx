import { useTenantSlug } from '../../lib/useTenantSlug';
import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { PageHeader, FormField } from '../../components/Shared';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  Input,
  Select,
} from '../../components/ui';
import { apiRequest } from '../../lib/api';
import { useResource } from '../../lib/useResource';

type DeliveryForm = { deliveryChannelId: string; scheduledAt: string };
export default function ArticleDeliveryNew(): JSX.Element {
  const tenantSlug = useTenantSlug();
  const { id = 'article-1' } = useParams();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const channelParam = params.get('channel') ?? '';
  const channels = useResource<{ items: { id: string; name: string }[] }>(
    `/api/tenants/${tenantSlug}/delivery-channels`,
  );
  const [form, setForm] = useState<DeliveryForm>({
    deliveryChannelId: '',
    scheduledAt: '',
  });
  const [error, setError] = useState('');
  const selectedChannelId =
    form.deliveryChannelId || channelParam || channels.data?.items[0]?.id || '';
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.scheduledAt) {
      setError('日時を入力してください');
      return;
    }
    try {
      await apiRequest(`/api/tenants/${tenantSlug}/articles/${id}/deliveries`, {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          deliveryChannelId: selectedChannelId,
          scheduledAt: new Date(`${form.scheduledAt}:00+09:00`).toISOString(),
        }),
      });
      navigate(`/${tenantSlug}/articles/${id}?tab=deliveries`);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : '予約に失敗しました',
      );
    }
  };
  return (
    <>
      <PageHeader title="配信の予約" />
      <Card>
        <CardHeader>
          <h2>配信</h2>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(event) => void submit(event)}
            className="profile-grid"
          >
            <FormField label="デリバリーチャネル">
              <Select
                value={selectedChannelId}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    deliveryChannelId: event.target.value,
                  }))
                }
              >
                {(channels.data?.items ?? []).map((channel) => (
                  <option key={channel.id} value={channel.id}>
                    {channel.name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="日時（日本時間）">
              <Input
                type="datetime-local"
                value={form.scheduledAt}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    scheduledAt: event.target.value,
                  }))
                }
              />
            </FormField>
            {error && <p className="field-error">{error}</p>}
            <Button type="submit" variant="primary">
              予約する
            </Button>
          </form>
        </CardContent>
      </Card>
    </>
  );
}
