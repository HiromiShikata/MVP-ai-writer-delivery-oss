import { useTenantSlug } from '../../lib/useTenantSlug';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  PageHeader,
  UrlTabs,
  ErrorView,
  LoadingView,
  EmptyView,
  StatusBadge,
} from '../../components/Shared';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  Table,
} from '../../components/ui';
import { apiRequest } from '../../lib/api';
import { useResource } from '../../lib/useResource';

type Episode = { sequence: number; aim: string; status: string };
type SeriesDetailResponse = {
  series: {
    id: string;
    title: string;
    purpose: string;
    articleCount: number;
    planStatus: 'writing' | 'awaitingApproval' | 'approved' | 'failed';
  };
  writer: { name: string };
  deliveryChannels: { name: string }[];
  episodes: Episode[];
  articles: {
    id: string;
    sequence: number;
    aim: string;
    status:
      | 'writing'
      | 'reviewing'
      | 'awaitingApproval'
      | 'approved'
      | 'scheduled'
      | 'onHold'
      | 'delivered';
    title?: string;
  }[];
};
export default function SeriesDetail(): JSX.Element {
  const tenantSlug = useTenantSlug();
  const { id = 'series-1' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const query = new URLSearchParams(location.search);
  const tab = query.get('tab') === 'articles' ? 'articles' : 'plan';
  const resource = useResource<SeriesDetailResponse>(
    `/api/tenants/${tenantSlug}/series/${id}`,
  );
  const changeTab = (next: string) =>
    navigate(`/${tenantSlug}/series/${id}?tab=${next}`);
  const approve = async () => {
    await apiRequest(`/api/tenants/${tenantSlug}/series/${id}/plan-approval`, {
      method: 'PUT',
    });
    resource.reload();
  };
  const detail = resource.data;
  return (
    <>
      {resource.loading && <LoadingView />}
      {resource.error && (
        <ErrorView message={resource.error} onRetry={resource.reload} />
      )}
      {detail && (
        <>
          <PageHeader
            title={detail.series.title}
            actions={<SeriesPlanStatus status={detail.series.planStatus} />}
          />
          <UrlTabs
            value={tab}
            onChange={changeTab}
            items={[
              { value: 'plan', label: '計画' },
              { value: 'articles', label: '記事' },
            ]}
          />
          {tab === 'plan' && (
            <Card>
              <CardHeader>
                <div
                  style={{ display: 'flex', justifyContent: 'space-between' }}
                >
                  <h2>計画</h2>
                  <strong>{detail.series.articleCount} 回</strong>
                </div>
              </CardHeader>
              <CardContent>
                <div className="profile-grid">
                  <div>
                    <strong>ライター</strong>
                    <p>{detail.writer.name}</p>
                  </div>
                  <div>
                    <strong>デリバリーチャネル</strong>
                    <p>
                      {detail.deliveryChannels
                        .map((channel) => channel.name)
                        .join('、')}
                    </p>
                  </div>
                </div>
                <Table
                  headers={['回', '狙い', '状態']}
                  rows={detail.episodes.map((episode) => [
                    <span key="sequence">第{episode.sequence}回</span>,
                    episode.aim,
                    <StateBadge key="status" status={episode.status} />,
                  ])}
                />
                {(detail.series.planStatus === 'awaitingApproval' ||
                  detail.series.planStatus === 'writing') && (
                  <Button variant="primary" onClick={() => void approve()}>
                    計画を承認
                  </Button>
                )}
              </CardContent>
            </Card>
          )}
          {tab === 'articles' && (
            <Card>
              <CardHeader>
                <div
                  style={{ display: 'flex', justifyContent: 'space-between' }}
                >
                  <h2>記事</h2>
                  <strong>{detail.articles.length} 回</strong>
                </div>
              </CardHeader>
              <CardContent>
                <Table
                  headers={['回', '題', '配信予定', '状態']}
                  rows={detail.articles.map((article) => [
                    <span key="sequence">第{article.sequence}回</span>,
                    <a
                      key="title"
                      href={`/${tenantSlug}/articles/${article.id}?tab=revision`}
                    >
                      {article.title ?? article.aim}
                    </a>,
                    '—',
                    <StateBadge key="status" status={article.status} />,
                  ])}
                />
              </CardContent>
            </Card>
          )}
          {detail.episodes.length === 0 && (
            <EmptyView message="計画がありません" />
          )}
        </>
      )}
    </>
  );
}

function SeriesPlanStatus({
  status,
}: {
  status: SeriesDetailResponse['series']['planStatus'];
}): JSX.Element {
  if (
    status === 'approved' ||
    status === 'awaitingApproval' ||
    status === 'failed'
  )
    return <StatusBadge status={status} />;
  return <span className="badge">執筆中</span>;
}

function StateBadge({ status }: { status: string }): JSX.Element {
  const label =
    status === 'writing'
      ? '執筆中'
      : status === 'reviewing'
        ? '点検中'
        : status === 'awaitingApproval'
          ? '承認待ち'
          : status === 'approved'
            ? '承認済み'
            : status === 'scheduled'
              ? '予約済み'
              : status === 'onHold'
                ? '保留中'
                : status === 'delivered'
                  ? '配信済み'
                  : status;
  return <span className="badge">{label}</span>;
}
