import { useNavigate, useSearchParams } from 'react-router-dom';
import { formatDateJst } from '../../lib/date';
import { useState } from 'react';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  DropdownMenu,
} from '../../components/ui';
import {
  PageHeader,
  LoadingView,
  ErrorView,
  ConfirmDialog,
  ResponsiveTable,
} from '../../components/Shared';
import { useTenantSlug } from '../../lib/useTenantSlug';
import { useResource } from '../../lib/useResource';
import { useSession } from '../../lib/useSession';
import { cancelDelivery } from './adapter/repository/cancelDelivery';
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
  const navigate = useNavigate();
  const view = params.get('view') ?? 'list';
  const month = params.get('month') ?? '2026-12';
  const { featureFlags } = useSession();
  const [cancelTarget, setCancelTarget] = useState<Delivery | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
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
  const confirmCancel = async () => {
    if (!cancelTarget) return;
    try {
      await cancelDelivery(tenantSlug, cancelTarget.deliveryId);
      setCancelTarget(null);
      setCancelError(null);
      resource.reload({ silent: true });
    } catch (requestError) {
      setCancelError(
        requestError instanceof Error
          ? requestError.message
          : '配信を取り消せません',
      );
    }
  };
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
              headers={
                featureFlags.webOperationMenusEnabled
                  ? ['記事', 'チャネル', '予約日時', '状態', '操作']
                  : ['記事', 'チャネル', '予約日時', '状態']
              }
              rows={deliveries.map((delivery) => [
                delivery.articleTitle ?? delivery.articleId,
                delivery.channelName ??
                  channels.data?.items.find(
                    (channel) => channel.id === delivery.deliveryChannelId,
                  )?.name ??
                  delivery.deliveryChannelId,
                formatDateJst(delivery.scheduledAt),
                deliveryStatusLabel(delivery.status),
                ...(featureFlags.webOperationMenusEnabled
                  ? [
                      delivery.status === 'scheduled' ||
                      delivery.status === 'onHold' ? (
                        <DropdownMenu
                          key={delivery.deliveryId}
                          label="⋯"
                          webOperationMenusEnabled
                        >
                          {delivery.status === 'onHold' && (
                            <Button
                              onClick={() =>
                                navigate(
                                  `/${tenantSlug}/articles/${delivery.articleId}/deliveries/new?channel=${delivery.deliveryChannelId}`,
                                )
                              }
                            >
                              送る時刻を選び直す
                            </Button>
                          )}
                          <Button
                            onClick={() => {
                              setCancelError(null);
                              setCancelTarget(delivery);
                            }}
                          >
                            取り消し
                          </Button>
                        </DropdownMenu>
                      ) : null,
                    ]
                  : []),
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
      {cancelTarget && (
        <ConfirmDialog
          title="配信を取り消す"
          message={`${cancelTarget.articleTitle ?? cancelTarget.articleId} の配信を取り消しますか？`}
          error={cancelError ?? undefined}
          confirmLabel="取り消す"
          onConfirm={() => void confirmCancel()}
          onCancel={() => setCancelTarget(null)}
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
