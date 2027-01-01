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
import { WriterReaderPanel } from '../../components/WriterReaderPanel';
import type { WriterComposition } from '../../components/WriterCompositionCards';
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
  revisions: (ArticleRevision & { composition?: WriterComposition | null })[];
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
  revisionSettings?: {
    revisionId: string;
    writer: { id: string; name: string; persona: string };
    styleGuide: {
      version: number;
      status: 'draft' | 'confirmed';
      items: { aspect: string; policy: string; quote: string }[];
    } | null;
    channels: { name: string; readerDescription: string }[];
  }[];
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
    detail?.revisions.find((item) => item.number === requestedRevisionNumber) ??
    detail?.revisions.at(-1);
  const compositionRevision = revision
    ? detail?.revisions
        .filter(
          (item) => item.number <= revision.number && item.composition != null,
        )
        .at(-1)
    : undefined;
  const savedSetting = revision
    ? detail?.revisionSettings?.find(
        (setting) => setting.revisionId === revision.id,
      )
    : undefined;
  const changeTab = (next: string) =>
    navigate(
      `/${tenantSlug}/articles/${id}?tab=${next}&revision=${revision?.number ?? ''}`,
    );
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
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                gap: 16,
              }}
            >
              <h2 style={{ minWidth: 0 }}>{revision.title}</h2>
              <span
                className="badge"
                style={{ alignSelf: 'flex-start', flexShrink: 0 }}
              >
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
              <RevisionBody
                body={revision.body}
                previousLayout={!featureFlags.webOperationMenusEnabled}
                lineEvidences={revision.lineEvidences}
              />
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
        <WriterReaderPanel
          tenantSlug={tenantSlug}
          writer={savedSetting?.writer ?? detail.writer ?? null}
          styleGuide={
            savedSetting ? savedSetting.styleGuide : (detail.styleGuide ?? null)
          }
          channels={savedSetting?.channels ?? detail.deliveryChannels}
          isCurrentSettings={!savedSetting}
          composition={compositionRevision?.composition ?? null}
          compositionRevisionNumber={compositionRevision?.number ?? null}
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
function RevisionBody({
  body,
  lineEvidences,
  previousLayout,
}: {
  body: string;
  lineEvidences: { lineNumber: number; sourceType: string; quote: string }[];
  previousLayout: boolean;
}): JSX.Element {
  const lines = body.split('\n');
  if (previousLayout)
    return (
      <div>
        {lines.map((line, index) => (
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
              {lineEvidences.find(
                (evidence) => evidence.lineNumber === index + 1,
              )?.quote ?? 'なし（語り）'}
            </span>
          </div>
        ))}
      </div>
    );
  const hasEvidence = lineEvidences.some(
    (evidence) =>
      evidence.sourceType !== 'none' && evidence.quote.trim() !== '',
  );
  if (!hasEvidence)
    return (
      <div>
        {lines.map((line, index) =>
          line.trim() === '' ? (
            <div key={`${index}-blank`} style={{ height: 16 }} />
          ) : (
            <p key={`${index}-${line}`} style={{ margin: 0, padding: '7px 0' }}>
              {line}
            </p>
          ),
        )}
      </div>
    );
  let textLineNumber = 0;
  return (
    <div>
      {lines.map((line, index) => {
        if (line.trim() === '')
          return <div key={`${index}-blank`} style={{ height: 16 }} />;
        textLineNumber += 1;
        const evidence = lineEvidences.find(
          (item) => item.lineNumber === index + 1,
        );
        return (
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
            <span>{textLineNumber}</span>
            <span>{line}</span>
            <span>{evidence?.quote || 'なし（語り）'}</span>
          </div>
        );
      })}
    </div>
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
