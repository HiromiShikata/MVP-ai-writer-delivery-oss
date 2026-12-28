import { useTenantSlug } from '../../lib/useTenantSlug';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  PageHeader,
  UrlTabs,
  ErrorView,
  LoadingView,
  EmptyView,
  StatusBadge,
} from '../../components/Shared';
import { Card, CardContent, CardHeader, Table } from '../../components/ui';
import { useResource } from '../../lib/useResource';

type ArticleRow = {
  id: string;
  title: string;
  seriesTitle: string;
  sequence: number;
  status:
    | 'writing'
    | 'reviewing'
    | 'awaitingApproval'
    | 'approved'
    | 'scheduled'
    | 'onHold'
    | 'delivered';
};
type ArticleListResponse = { items: ArticleRow[]; total: number };
export default function ArticleList(): JSX.Element {
  const tenantSlug = useTenantSlug();
  const location = useLocation();
  const navigate = useNavigate();
  const query = new URLSearchParams(location.search);
  const status = query.get('status') ?? '';
  const path = `/api/tenants/${tenantSlug}/articles${status ? `?status=${status}` : ''}`;
  const resource = useResource<ArticleListResponse>(path);
  const statuses = [
    { value: '', label: 'すべて' },
    { value: 'writing', label: '執筆中' },
    { value: 'reviewing', label: '点検中' },
    { value: 'awaitingApproval', label: '承認待ち' },
    { value: 'approved', label: '承認済み' },
  ];
  return (
    <>
      <PageHeader title="記事" />
      <UrlTabs
        value={status}
        onChange={(value) =>
          navigate(`/${tenantSlug}/articles?status=${value}`)
        }
        items={statuses}
      />
      {resource.loading && <LoadingView />}
      {resource.error && (
        <ErrorView message={resource.error} onRetry={resource.reload} />
      )}
      {!resource.loading &&
        !resource.error &&
        resource.data?.items.length === 0 && (
          <EmptyView message="記事がありません" />
        )}
      {resource.data && resource.data.items.length > 0 && (
        <Card>
          <CardHeader>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <h2>記事一覧</h2>
              <strong>{resource.data.total} 件</strong>
            </div>
          </CardHeader>
          <CardContent>
            <Table
              headers={['記事', '連載', '回', '状態']}
              rows={resource.data.items.map((article) => [
                <a
                  key="title"
                  href={`/${tenantSlug}/articles/${article.id}?tab=revision`}
                >
                  <strong>{article.title}</strong>
                </a>,
                article.seriesTitle,
                `第${article.sequence}回`,
                <ArticleStatus status={article.status} />,
              ])}
            />
          </CardContent>
        </Card>
      )}
    </>
  );
}

function ArticleStatus({
  status,
}: {
  status: ArticleRow['status'];
}): JSX.Element {
  if (
    status === 'approved' ||
    status === 'scheduled' ||
    status === 'awaitingApproval' ||
    status === 'onHold'
  )
    return <StatusBadge status={status} />;
  return (
    <span className="badge">
      {status === 'writing'
        ? '執筆中'
        : status === 'reviewing'
          ? '点検中'
          : '配信済み'}
    </span>
  );
}
