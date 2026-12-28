import { useTenantSlug } from '../../lib/useTenantSlug';
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useResource } from '../../lib/useResource';
import { apiRequest } from '../../lib/api';
import {
  PageHeader,
  UrlTabs,
  LoadingView,
  ErrorView,
  FormField,
} from '../../components/Shared';
import {
  Button,
  Card,
  CardHeader,
  CardContent,
  Input,
  Select,
} from '../../components/ui';
import {
  deliveryChannelSchema,
  integrationSchema,
} from '../../../../src/shared/apiContract';
import { z } from 'zod';
type Channel = z.infer<typeof deliveryChannelSchema>;
type Integration = z.infer<typeof integrationSchema>;
type Detail = { deliveryChannel: Channel; integration: Integration | null };

type DeliveryChannelIntegrationFormProps = {
  tenantSlug: string;
  channelId: string | undefined;
  integration: Integration | null;
};

function DeliveryChannelIntegrationForm({
  tenantSlug,
  channelId,
  integration,
}: DeliveryChannelIntegrationFormProps): JSX.Element {
  const [mode, setMode] = useState<'push' | 'pull'>(
    integration?.mode || 'push',
  );
  const [url, setUrl] = useState(integration?.endpointUrl || '');
  const [credential, setCredential] = useState(
    integration?.credentialReference || '',
  );
  const issueApiToken = async () => {
    try {
      const issued = await apiRequest<{ apiToken: string }>(
        `/api/tenants/${tenantSlug}/delivery-channels/${channelId}/integration/api-token`,
        { method: 'POST' },
      );
      alert(`APIトークン: ${issued.apiToken}`);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'APIトークンを発行できません');
    }
  };
  const save = async () => {
    try {
      await apiRequest(
        `/api/tenants/${tenantSlug}/delivery-channels/${channelId}/integration`,
        {
          method: 'PUT',
          body: JSON.stringify({
            mode,
            endpointUrl: url || null,
            credentialReference: credential || null,
          }),
        },
      );
    } catch (err) {
      alert(err instanceof Error ? err.message : '保存に失敗しました');
    }
  };
  return (
    <>
      <div className="profile-grid">
        <FormField label="方式">
          <Select
            value={mode}
            onChange={(e) => setMode(e.target.value as 'push' | 'pull')}
          >
            <option value="push">当システムから送る</option>
            <option value="pull">外部システムから取得する</option>
          </Select>
        </FormField>
        <FormField label="エンドポイント URL">
          <Input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://example.test/webhook"
          />
        </FormField>
        <FormField label="認証情報の保存先">
          <Input
            value={credential}
            onChange={(e) => setCredential(e.target.value)}
          />
        </FormField>
      </div>
      <Button variant="primary" onClick={() => void save()}>
        保存
      </Button>
      <Button onClick={() => void issueApiToken()}>
        APIトークンを発行
      </Button>
    </>
  );
}

export default function DeliveryChannelDetail(): JSX.Element {
  const tenantSlug = useTenantSlug();
  const { id } = useParams();
  const { data, loading, error } = useResource<Detail>(
    `/api/tenants/${tenantSlug}/delivery-channels/${id}`,
  );
  if (loading) return <LoadingView />;
  if (error || !data)
    return <ErrorView message={error || 'チャネルを読み込めません'} />;
  return (
    <>
      <PageHeader title={data.deliveryChannel.name} />
      <UrlTabs
        value="delivery-channel-integration"
        onChange={() => undefined}
        items={[
          {
            value: 'delivery-channel-integration',
            label: 'デリバリーチャネルインテグレーション',
          },
        ]}
      />
      <Card>
        <CardHeader>
          <h2>
            デリバリーチャネルインテグレーション{' '}
            <span className="badge">
              {data.integration ? '設定済み' : '未設定'}
            </span>
          </h2>
        </CardHeader>
        <CardContent>
          <DeliveryChannelIntegrationForm
            tenantSlug={tenantSlug}
            channelId={id}
            integration={data.integration}
          />
        </CardContent>
      </Card>
    </>
  );
}
export function DeliveryChannelDetailStory(): JSX.Element {
  return <DeliveryChannelDetail />;
}
