import { useTenantSlug } from '../../lib/useTenantSlug';
import { useNavigate } from 'react-router-dom';
import {
  PageHeader,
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
import { useResource } from '../../lib/useResource';

type SeriesRow = {
  id: string;
  title: string;
  writerName?: string;
  articleCount: number;
  channelName?: string;
  planStatus: 'writing' | 'awaitingApproval' | 'approved' | 'failed';
};
type SeriesListResponse = { items: SeriesRow[]; total: number };

export default function SeriesList(): JSX.Element {
  const tenantSlug = useTenantSlug();
  const navigate = useNavigate();
  const resource = useResource<SeriesListResponse>(
    `/api/tenants/${tenantSlug}/series`,
  );
  return (
    <>
      <PageHeader
        title="連載"
        actions={
          <Button
            variant="primary"
            onClick={() => navigate(`/${tenantSlug}/series/new`)}
          >
            ＋ 連載を作成
          </Button>
        }
      />
      {resource.loading && <LoadingView />}
      {resource.error && (
        <ErrorView message={resource.error} onRetry={resource.reload} />
      )}
      {!resource.loading &&
        !resource.error &&
        resource.data?.items.length === 0 && (
          <EmptyView message="連載がありません" />
        )}
      {!resource.loading &&
        !resource.error &&
        resource.data &&
        resource.data.items.length > 0 && (
          <Card>
            <CardHeader>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <h2>連載一覧</h2>
                <strong>{resource.data.total} 件</strong>
              </div>
            </CardHeader>
            <CardContent>
              <Table
                headers={[
                  '連載',
                  'ライター',
                  '記事',
                  'デリバリーチャネル',
                  '計画',
                  '',
                ]}
                rows={resource.data.items.map((series) => [
                  <strong key="title">{series.title}</strong>,
                  series.writerName ?? '—',
                  `${series.articleCount} 回`,
                  series.channelName ?? '—',
                  <SeriesPlanStatus status={series.planStatus} />,
                  <Button
                    key="open"
                    onClick={() =>
                      navigate(`/${tenantSlug}/series/${series.id}?tab=plan`)
                    }
                  >
                    開く →
                  </Button>,
                ])}
              />
            </CardContent>
          </Card>
        )}
    </>
  );
}

function SeriesPlanStatus({
  status,
}: {
  status: SeriesRow['planStatus'];
}): JSX.Element {
  if (
    status === 'approved' ||
    status === 'awaitingApproval' ||
    status === 'failed'
  )
    return <StatusBadge status={status} />;
  return <span className="badge">執筆中</span>;
}
