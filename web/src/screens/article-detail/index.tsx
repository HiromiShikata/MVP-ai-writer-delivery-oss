import { formatDateJst } from '../../lib/date';
import { useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  PageHeader,
  UrlTabs,
  ErrorView,
  LoadingView,
  EmptyView,
  FormField,
} from '../../components/Shared';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  Input,
  Table,
  Textarea,
} from '../../components/ui';
import { apiRequest } from '../../lib/api';
import { useResource } from '../../lib/useResource';
import { useSession } from '../../lib/useSession';
import { useTenantSlug } from '../../lib/useTenantSlug';
import type {
  ArticleRevision,
  Review,
  Delivery,
} from '../../../../src/shared/apiContract';

type ArticleDetailResponse = {
  article: {
    id: string;
    title?: string;
    status:
      | 'writing'
      | 'reviewing'
      | 'awaitingApproval'
      | 'approved'
      | 'scheduled'
      | 'onHold'
      | 'delivered';
    seriesTitle: string;
  };
  revisions: ArticleRevision[];
  reviews: Review[];
  deliveries: Delivery[];
  deliveryChannels: { id: string; name: string; readerDescription: string }[];
  reviewers: { id: string; name: string }[];
  writer?: { id: string; name: string; persona: string } | null;
  styleGuide?: {
    version: number;
    status: 'draft' | 'confirmed';
    items: { aspect: string; policy: string; quote: string }[];
  } | null;
};
type TabName = 'revision' | 'reviews' | 'deliveries' | 'writer';

export default function ArticleDetail(): JSX.Element {
  const { id = 'article-1' } = useParams();
  const tenantSlug = useTenantSlug();
  const location = useLocation();
  const navigate = useNavigate();
  const query = new URLSearchParams(location.search);
  const { featureFlags } = useSession();
  const requestedTab = (query.get('tab') as TabName | null) ?? 'revision';
  const tab =
    requestedTab === 'writer' && !featureFlags.webOperationMenusEnabled
      ? 'revision'
      : requestedTab;
  const requestedRevisionNumber = Number(query.get('revision'));
  const resource = useResource<ArticleDetailResponse>(
    `/api/tenants/${tenantSlug}/articles/${id}`,
  );
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [writerRevisionMessage, setWriterRevisionMessage] = useState('');
  const detail = resource.data;
  const revision =
    detail?.revisions.find(
      (item) => item.number === requestedRevisionNumber,
    ) ?? detail?.revisions.at(-1);
  const changeTab = (next: string) =>
    navigate(`/${tenantSlug}/articles/${id}?tab=${next}&revision=${revision?.number ?? ''}`);
  const approve = async () => {
    if (!revision) return;
    await apiRequest(`/api/tenants/${tenantSlug}/articles/${id}/approval`, {
      method: 'PUT',
      body: JSON.stringify({ revisionNumber: revision.number }),
    });
    resource.reload();
  };
  const saveEdit = async () => {
    if (!revision || !title.trim()) return;
    await apiRequest(`/api/tenants/${tenantSlug}/articles/${id}/revisions`, {
      method: 'POST',
      body: JSON.stringify({
        title,
        body,
        lineEvidences: [],
        baseRevisionNumber: revision.number,
      }),
    });
    setEditing(false);
    resource.reload();
  };
  const requestWriterRevision = async () => {
    setWriterRevisionMessage('');
    try {
      const result = await apiRequest<{ id: string }>(
        `/api/tenants/${tenantSlug}/articles/${id}/writer-revisions`,
        { method: 'POST' },
      );
      setWriterRevisionMessage(`ジョブを作成しました（${result.id}）`);
    } catch (requestError) {
      setWriterRevisionMessage(
        requestError instanceof Error
          ? requestError.message
          : '依頼に失敗しました',
      );
    }
  };
  if (resource.loading) return <LoadingView />;
  if (resource.error)
    return <ErrorView message={resource.error} onRetry={resource.reload} />;
  if (!detail) return <EmptyView message="記事がありません" />;
  if (!revision) return <EmptyView message="版がありません" />;
  return (
    <>
      <PageHeader
        title={detail.article.title ?? revision.title}
        actions={
          <>
            <strong className="badge">版 {revision.number}</strong>
            <Button
              onClick={() => {
                setTitle(revision.title);
                setBody(revision.body);
                setEditing(true);
              }}
            >
              直す
            </Button>
            <Button onClick={() => void requestWriterRevision()}>
              ライターに直させる
            </Button>
            {writerRevisionMessage && <span>{writerRevisionMessage}</span>}
            {detail.article.status === 'awaitingApproval' && (
              <Button variant="primary" onClick={() => void approve()}>
                承認
              </Button>
            )}
          </>
        }
      />
      <UrlTabs
        value={tab}
        onChange={changeTab}
        items={[
          { value: 'revision', label: `版 ${revision.number}` },
          { value: 'reviews', label: '版のレビュー' },
          { value: 'deliveries', label: '配信' },
          ...(featureFlags.webOperationMenusEnabled
            ? [{ value: 'writer', label: 'ライターと読者' }]
            : []),
        ]}
      />
      {tab === 'revision' && (
        <Card>
          <CardHeader>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <h2>{revision.title}</h2>
              <span className="badge">
                {detail.deliveryChannels[0]?.name ?? '—'}
              </span>
            </div>
          </CardHeader>
          <CardContent>
            {editing ? (
              <div style={{ display: 'grid', gap: 18 }}>
                <FormField label="題名">
                  <Input
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                  />
                </FormField>
                <FormField label="本文">
                  <Textarea
                    value={body}
                    onChange={(event) => setBody(event.target.value)}
                  />
                </FormField>
                <Button variant="primary" onClick={() => void saveEdit()}>
                  新しい版を保存
                </Button>
              </div>
            ) : (
              <div>
                {revision.body.split('\n').map((line, index) => (
                  <div
                    key={`${index}-${line}`}
                    className="article-revision-line"
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '38px 1fr 240px',
                      gap: 14,
                      padding: '7px 0',
                    }}
                  >
                    <span>{index + 1}</span>
                    <span>{line}</span>
                    <span>
                      {revision.lineEvidences.find(
                        (evidence) => evidence.lineNumber === index + 1,
                      )?.quote ?? 'なし（語り）'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}
      {tab === 'reviews' && (
        <ReviewPanel
          reviews={detail.reviews.filter(
            (review) => review.articleRevisionId === revision.id,
          )}
          reviewers={detail.reviewers}
        />
      )}
      {tab === 'writer' && (
        <WriterPanel
          tenantSlug={tenantSlug}
          writer={detail.writer ?? null}
          styleGuide={detail.styleGuide ?? null}
          channels={detail.deliveryChannels}
        />
      )}
      {tab === 'deliveries' && (
        <DeliveryPanel
          deliveries={detail.deliveries}
          channels={detail.deliveryChannels}
          id={id}
          tenantSlug={tenantSlug}
        />
      )}
    </>
  );
}
function WriterPanel({
  tenantSlug,
  writer,
  styleGuide,
  channels,
}: {
  tenantSlug: string;
  writer: { id: string; name: string; persona: string } | null;
  styleGuide: ArticleDetailResponse['styleGuide'];
  channels: { id: string; name: string; readerDescription: string }[];
}): JSX.Element {
  return (
    <>
      <Card>
        <CardHeader>
          <h2>ライター</h2>
        </CardHeader>
        <CardContent>
          {writer ? (
            <>
              <p>
                <a href={`/${tenantSlug}/writers/${writer.id}`}>
                  {writer.name}
                </a>
              </p>
              <p>{writer.persona}</p>
            </>
          ) : (
            <p>ライターはありません</p>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <h2>ライタースタイルガイド</h2>
        </CardHeader>
        <CardContent>
          {styleGuide ? (
            <h3>版 {styleGuide.version}</h3>
          ) : (
            <p>ライタースタイルガイドはありません</p>
          )}
        </CardContent>
      </Card>
      {styleGuide && (
        <Card>
          <CardContent>
            <Table
              headers={['項目', '方針', '本文の引用']}
              rows={styleGuide.items.map((item) => [
                item.aspect,
                item.policy,
                item.quote,
              ])}
            />
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader>
          <h2>読者</h2>
        </CardHeader>
        <CardContent>
          {channels.length === 0 ? (
            <p>配信先はありません</p>
          ) : (
            channels.map((channel) => (
              <div key={channel.id}>
                <h3>{channel.name}</h3>
                <p>{channel.readerDescription}</p>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </>
  );
}
function ReviewPanel({
  reviews,
  reviewers,
}: {
  reviews: Review[];
  reviewers: { id: string; name: string }[];
}): JSX.Element {
  const reviewersById = Object.fromEntries(
    reviewers.map((reviewer) => [reviewer.id, reviewer.name]),
  );
  const comments = reviews.flatMap((review) => review.lineComments);
  return (
    <Card>
      <CardHeader>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <h2>レビュー結果</h2>
          <span className="badge">
            重要度 5:{' '}
            {comments.filter((comment) => comment.severity === 5).length}
            重要度 4:{' '}
            {comments.filter((comment) => comment.severity === 4).length}
          </span>
        </div>
      </CardHeader>
      <CardContent>
        <Table
          headers={['レビュアー', '結果', '指摘']}
          rows={reviews
            .filter(
              (review, index, allReviews) =>
                allReviews.findIndex(
                  (item) => item.reviewerId === review.reviewerId,
                ) === index,
            )
            .map((review) => [
              reviewersById[review.reviewerId] ?? review.reviewerId,
              review.result === 'findings' ? '指摘あり' : '指摘なし',
              `${review.lineComments.length} 件`,
            ])}
        />
        <h2>指摘</h2>
        {comments.length === 0 ? (
          <p>指摘はありません</p>
        ) : (
          <Table
            headers={['行', '重要度', '指摘', '直し方']}
            rows={comments.map((comment) => [
              comment.lineNumber,
              comment.severity,
              comment.comment,
              comment.suggestion,
            ])}
          />
        )}
      </CardContent>
    </Card>
  );
}
function DeliveryPanel({
  deliveries,
  channels,
  id,
  tenantSlug,
}: {
  deliveries: Delivery[];
  channels: { id: string; name: string }[];
  id: string;
  tenantSlug: string;
}): JSX.Element {
  return (
    <Card>
      <CardHeader>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <h2>配信</h2>
          <Button variant="primary">
            <a
              href={`/${tenantSlug}/articles/${id}/deliveries/new`}
              style={{ color: 'inherit', textDecoration: 'none' }}
            >
              配信を予約
            </a>
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <Table
          headers={['デリバリーチャネル', '版', '予約日時', '状態']}
          rows={channels.map((channel) => {
            const delivery = deliveries.find(
              (item) => item.deliveryChannelId === channel.id,
            );
            return [
              channel.name,
              delivery?.sentArticleRevisionId ? '最新版' : '—',
              delivery ? formatDateJst(delivery.scheduledAt) : '—',
              delivery ? (
                <StateBadge key="status" status={delivery.status} />
              ) : (
                '予約なし'
              ),
            ];
          })}
        />
      </CardContent>
    </Card>
  );
}

function StateBadge({ status }: { status: string }): JSX.Element {
  const label =
    status === 'scheduled'
      ? '予約済み'
      : status === 'sent'
        ? '配信済み'
        : status === 'onHold'
          ? '保留中'
          : status === 'canceled'
            ? 'キャンセル'
            : status === 'failed'
              ? '失敗'
              : status === 'sending'
                ? '配信中'
                : status;
  return <span className="badge">{label}</span>;
}
