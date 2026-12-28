import { useSearchParams } from 'react-router-dom';
import { Button, Card, CardContent, CardHeader } from '../../components/ui';
import {
  PageHeader,
  LoadingView,
  ErrorView,
  ResponsiveTable,
} from '../../components/Shared';
import { useTenantSlug } from '../../lib/useTenantSlug';
import { useResource } from '../../lib/useResource';
type Delivery = {
  deliveryId: string;
  articleId: string;
  articleTitle?: string;
  deliveryChannelId: string;
  channelName?: string;
  scheduledAt: string;
  status: string;
};
type DeliveryListResponse = { items: Delivery[]; total: number };
export default function DeliveryList(): JSX.Element {
  const tenantSlug = useTenantSlug();
  const [params, setParams] = useSearchParams();
  const view = params.get('view') ?? 'list';
  const month = params.get('month') ?? '2026-12';
  const resource = useResource<DeliveryListResponse>(
    `/api/tenants/${tenantSlug}/deliveries`,
  );
  const channels = useResource<{ items: { id: string; name: string }[] }>(
    `/api/tenants/${tenantSlug}/delivery-channels`,
  );
  if (resource.loading) return <LoadingView />;
  if (resource.error)
    return <ErrorView message={resource.error} onRetry={resource.reload} />;
  const deliveries = resource.data?.items ?? [];
  return (
    <>
      <PageHeader
        title={view === 'calendar' ? '配信カレンダー' : '配信'}
        actions={
          <Button
            onClick={() =>
              setParams({
                view: view === 'list' ? 'calendar' : 'list',
                ...(view === 'list' ? { month } : {}),
              })
            }
          >
            {view === 'list' ? 'カレンダー' : '一覧'}
          </Button>
        }
      />
      <Card>
        <CardHeader>
          <h2>
            {view === 'calendar' ? `${month.replace('-', '年')}月` : '配信一覧'}{' '}
            <span className="badge">{resource.data?.total ?? 0}件</span>
          </h2>
        </CardHeader>
        <CardContent>
          {deliveries.length ? (
            <ResponsiveTable
              headers={['記事', 'チャネル', '予約日時', '状態']}
              rows={deliveries.map((delivery) => [
                delivery.articleTitle ?? delivery.articleId,
                delivery.channelName ??
                  channels.data?.items.find(
                    (channel) => channel.id === delivery.deliveryChannelId,
                  )?.name ??
                  delivery.deliveryChannelId,
                delivery.scheduledAt,
                deliveryStatusLabel(delivery.status),
              ])}
            />
          ) : (
            <div className="state-view">配信はありません</div>
          )}
        </CardContent>
      </Card>
      {view === 'calendar' && (
        <input
          aria-label="表示月"
          type="month"
          value={month}
          onChange={(event) =>
            setParams({ view: 'calendar', month: event.target.value })
          }
        />
      )}
    </>
  );
}

function deliveryStatusLabel(status: string): string {
  return (
    {
      scheduled: '予約済み',
      sent: '送信済み',
      failed: '失敗',
      onHold: '保留',
      sending: '送信中',
      canceled: '取り消し',
    }[status] ?? status
  );
}
