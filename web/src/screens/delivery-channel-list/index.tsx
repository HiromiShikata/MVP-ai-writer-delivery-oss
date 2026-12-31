import { useTenantSlug } from '../../lib/useTenantSlug';
import { Link } from 'react-router-dom';
import { useResource } from '../../lib/useResource';
import {
  PageHeader,
  ResponsiveTable,
  LoadingView,
  ErrorView,
} from '../../components/Shared';
import { Button, Card, CardHeader } from '../../components/ui';
import { deliveryChannelSchema } from '../../../../src/shared/apiContract';
import { z } from 'zod';
type Channel = z.infer<typeof deliveryChannelSchema> & {
  hasIntegration: boolean;
};
type List = { items: Channel[]; total: number };
export default function DeliveryChannelList(): JSX.Element {
  const tenantSlug = useTenantSlug();
  const { data, loading, error, reload } = useResource<List>(
    `/api/tenants/${tenantSlug}/delivery-channels`,
  );
  if (loading) return <LoadingView />;
  if (error) return <ErrorView message={error} onRetry={reload} />;
  return (
    <>
      <PageHeader
        title="デリバリーチャネル"
        actions={
          <Link to={`/${tenantSlug}/delivery-channels/new`}>
            <Button variant="primary">＋デリバリーチャネルを作成</Button>
          </Link>
        }
      />
      <Card>
        <CardHeader>
          <h2>
            デリバリーチャネル一覧{' '}
            <span className="badge">{data?.total ?? 0} 件</span>
          </h2>
        </CardHeader>
        <ResponsiveTable
          headers={[
            'デリバリーチャネル',
            'デリバリーチャネルインテグレーション',
            '操作',
          ]}
          rows={(data?.items ?? []).map((c) => [
            c.name,
            c.hasIntegration ? '設定済み' : '未設定',
            <Link to={`/${tenantSlug}/delivery-channels/${c.id}`}>
              <Button>開く →</Button>
            </Link>,
          ])}
        />
      </Card>
    </>
  );
}
export function DeliveryChannelListStory(): JSX.Element {
  return <DeliveryChannelList />;
}
