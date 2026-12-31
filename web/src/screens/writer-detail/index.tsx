import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  Dialog,
  DropdownMenu,
  Input,
  Textarea,
  Table,
} from '../../components/ui';
import { ConfirmDialog, FormField, PageHeader } from '../../components/Shared';
import { DetailCard, DetailLayout } from '../writer-list/shared';
import { useTenantSlug } from '../../lib/useTenantSlug';
import { apiRequest } from '../../lib/api';
import { useResource } from '../../lib/useResource';
import { useSession } from '../../lib/useSession';
import { ErrorView, LoadingView } from '../../components/Shared';

type Writer = { id: string; name: string; persona: string };
type StyleGuideItem = { aspect: string; policy: string; quote: string };
type StyleGuide = {
  id: string;
  version: number;
  items: string;
  status: 'draft' | 'confirmed';
  styleGuideJob: { status: string } | null;
};
type Detail = {
  writer: Writer;
  styleReferenceArticles: {
    id: string;
    author: string;
    title: string;
    source: string;
    body: string;
  }[];
  styleGuides: StyleGuide[];
};
export default function WriterDetail(): JSX.Element {
  const tenantSlug = useTenantSlug();
  const { id } = useParams();
  const path = `/api/tenants/${tenantSlug}/writers/${id}`;
  const resource = useResource<Detail>(path);
  const { featureFlags } = useSession();
  const [params, setParams] = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [articleDialogOpen, setArticleDialogOpen] = useState(false);
  const [guideConfirmationVersion, setGuideConfirmationVersion] = useState<
    number | null
  >(null);
  const [articleForm, setArticleForm] = useState({
    author: '',
    title: '',
    source: '',
    body: '',
  });
  const [writerDialogOpen, setWriterDialogOpen] = useState(false);
  const [writerForm, setWriterForm] = useState({ name: '', persona: '' });
  const [writerError, setWriterError] = useState<string | null>(null);
  const tab = params.get('tab') ?? 'style-reference-articles';
  const guides = resource.data?.styleGuides ?? [];
  const newestGuide = guides[0];
  const newestItems = newestGuide
    ? (JSON.parse(newestGuide.items) as StyleGuideItem[])
    : [];
  const newestJobStatus = newestGuide?.styleGuideJob?.status ?? null;
  const newestGuideIsCreating =
    newestItems.length === 0 &&
    (newestJobStatus === null ||
      newestJobStatus === 'pending' ||
      newestJobStatus === 'running');

  useEffect(() => {
    if (
      !featureFlags.webOperationMenusEnabled ||
      tab !== 'style-guide' ||
      !newestGuide ||
      !newestGuideIsCreating
    )
      return;
    const timer = window.setInterval(
      () => resource.reload({ silent: true }),
      5000,
    );
    return () => window.clearInterval(timer);
  }, [
    featureFlags.webOperationMenusEnabled,
    newestGuide,
    newestGuideIsCreating,
    resource.reload,
    tab,
  ]);
  const generateGuide = async () => {
    setError(null);
    try {
      await apiRequest(
        `/api/tenants/${tenantSlug}/writers/${id}/style-guides`,
        { method: 'POST' },
      );
      resource.reload({ silent: true });
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'ライタースタイルガイドを生成できません',
      );
    }
  };
  const registerArticle = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    try {
      await apiRequest(
        `/api/tenants/${tenantSlug}/writers/${id}/style-reference-articles`,
        {
          method: 'POST',
          body: JSON.stringify(articleForm),
        },
      );
      setArticleDialogOpen(false);
      setArticleForm({ author: '', title: '', source: '', body: '' });
      resource.reload({ silent: true });
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : '記事を登録できません',
      );
    }
  };
  const openWriterEdit = () => {
    setWriterForm({
      name: resource.data?.writer.name ?? '',
      persona: resource.data?.writer.persona ?? '',
    });
    setWriterError(null);
    setWriterDialogOpen(true);
  };
  const saveWriter = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setWriterError(null);
    try {
      await apiRequest(`/api/tenants/${tenantSlug}/writers/${id}`, {
        method: 'PUT',
        body: JSON.stringify(writerForm),
      });
      setWriterDialogOpen(false);
      resource.reload({ silent: true });
    } catch (requestError) {
      setWriterError(
        requestError instanceof Error
          ? requestError.message
          : 'ライターを保存できません',
      );
    }
  };
  const confirmGuide = async () => {
    if (guideConfirmationVersion === null) return;
    setError(null);
    try {
      await apiRequest(
        `/api/tenants/${tenantSlug}/writers/${id}/style-guides/${guideConfirmationVersion}/status`,
        { method: 'PUT', body: JSON.stringify({ status: 'confirmed' }) },
      );
      setGuideConfirmationVersion(null);
      resource.reload({ silent: true });
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'ライタースタイルガイドを確定できません',
      );
    }
  };
  if (resource.loading) return <LoadingView />;
  if (resource.error || !resource.data)
    return <ErrorView message={resource.error ?? 'ライターを読み込めません'} />;
  const { writer, styleReferenceArticles } = resource.data;
  if (!featureFlags.webOperationMenusEnabled) {
    const { styleGuides } = resource.data;
    return (
      <DetailLayout title={writer.name} badge="ライター">
        <div className="url-tabs" style={{ overflowX: 'auto' }}>
          <button
            className={tab === 'style-reference-articles' ? 'selected' : ''}
            onClick={() => setParams({ tab: 'style-reference-articles' })}
          >
            ライタースタイルリファレンスアーティクル
          </button>
          <button
            className={tab === 'style-guide' ? 'selected' : ''}
            onClick={() => setParams({ tab: 'style-guide', version: '1' })}
          >
            ライタースタイルガイド
          </button>
        </div>
        {tab === 'style-guide' ? (
          <DetailCard title="ライタースタイルガイド">
            {styleGuides.length ? (
              styleGuides.map((guide) => {
                const items = JSON.parse(guide.items) as StyleGuideItem[];
                return items.map((item) => (
                  <div
                    key={`${guide.version}-${item.aspect}`}
                    className="profile-grid"
                  >
                    <strong>{item.aspect}</strong>
                    <span>{item.policy}</span>
                    <strong>引用</strong>
                    <span>{item.quote}</span>
                  </div>
                ));
              })
            ) : (
              <p>ライタースタイルガイドはありません</p>
            )}
          </DetailCard>
        ) : styleReferenceArticles.length ? (
          styleReferenceArticles.map((article) => (
            <DetailCard key={article.id} title={article.title}>
              <p>
                <strong>著者</strong> {article.author}
              </p>
              <p>
                <strong>出典</strong> {article.source}
              </p>
              <p>{article.body}</p>
            </DetailCard>
          ))
        ) : (
          <DetailCard title="ライタースタイルリファレンスアーティクル">
            <p>リファレンスアーティクルはありません</p>
          </DetailCard>
        )}
        <Card>
          <CardHeader>
            <h2>ライター情報</h2>
          </CardHeader>
          <CardContent>
            <p>{writer.persona}</p>
          </CardContent>
        </Card>
      </DetailLayout>
    );
  }
  return (
    <>
      <PageHeader
        title={writer.name}
        actions={
          <>
            <span className="badge">ライター</span>
            <DropdownMenu label="⋯" webOperationMenusEnabled>
              {tab === 'style-reference-articles' ? (
                <Button onClick={() => setArticleDialogOpen(true)}>
                  記事を登録
                </Button>
              ) : newestGuide &&
                newestGuide.status === 'draft' &&
                newestItems.length > 0 ? (
                <Button
                  onClick={() =>
                    setGuideConfirmationVersion(newestGuide.version)
                  }
                >
                  版 {newestGuide.version} を確定
                </Button>
              ) : null}
              <Button onClick={openWriterEdit}>ライターを直す</Button>
            </DropdownMenu>
          </>
        }
      />
      <div className="url-tabs url-tabs-wrap" style={{ overflowX: 'auto' }}>
        <button
          className={tab === 'style-reference-articles' ? 'selected' : ''}
          onClick={() => setParams({ tab: 'style-reference-articles' })}
        >
          ライタースタイルリファレンスアーティクル
        </button>
        <button
          className={tab === 'style-guide' ? 'selected' : ''}
          onClick={() => setParams({ tab: 'style-guide' })}
        >
          ライタースタイルガイド
        </button>
      </div>
      {error && guideConfirmationVersion === null && (
        <p className="field-error">{error}</p>
      )}
      {tab === 'style-guide' ? (
        <DetailCard title="ライタースタイルガイド">
          {guides.length === 0 && <p>ライタースタイルガイドはありません</p>}
          {guides.map((guide) => {
            const items = JSON.parse(guide.items) as StyleGuideItem[];
            const confirmed = guide.status === 'confirmed';
            return (
              <Card key={guide.version}>
                <CardHeader>
                  <h3>
                    版 {guide.version}{' '}
                    <span className="badge">
                      {confirmed ? '確定' : '下書き'}
                    </span>
                  </h3>
                </CardHeader>
                <CardContent>
                  {items.length === 0 ? (
                    <p>
                      {guide.styleGuideJob?.status === 'failed' ||
                      guide.styleGuideJob?.status === 'done'
                        ? '作成に失敗しました'
                        : '作成中'}
                    </p>
                  ) : (
                    <Table
                      headers={['項目', '方針', '本文の引用']}
                      rows={items.map((item) => [
                        item.aspect,
                        item.policy,
                        item.quote,
                      ])}
                    />
                  )}
                </CardContent>
              </Card>
            );
          })}
          {featureFlags.webOperationMenusEnabled && (
            <Button variant="primary" onClick={generateGuide}>
              ライタースタイルガイドを生成
            </Button>
          )}
        </DetailCard>
      ) : (
        <>
          {styleReferenceArticles.length === 0 && (
            <p>リファレンスアーティクルはありません</p>
          )}
          {styleReferenceArticles.map((article) => (
            <DetailCard key={article.id} title={article.title}>
              <p>
                <strong>著者</strong> {article.author}
              </p>
              <p>
                <strong>出典</strong> {article.source}
              </p>
              <p>{article.body}</p>
            </DetailCard>
          ))}
        </>
      )}
      <Card>
        <CardHeader>
          <h2>ライター情報</h2>
        </CardHeader>
        <CardContent>
          <p>{writer.persona}</p>
        </CardContent>
      </Card>
      <Dialog
        open={articleDialogOpen}
        title="記事を登録"
        onClose={() => setArticleDialogOpen(false)}
        webOperationMenusEnabled
        actions={
          <Button
            type="submit"
            form="article-form"
            variant="primary"
            style={{ whiteSpace: 'nowrap' }}
          >
            登録
          </Button>
        }
      >
        <form
          id="article-form"
          onSubmit={registerArticle}
          className="profile-grid"
          style={
            featureFlags.webOperationMenusEnabled
              ? { alignItems: 'start' }
              : undefined
          }
        >
          <FormField label="著者">
            <Input
              value={articleForm.author}
              onChange={(event) =>
                setArticleForm({ ...articleForm, author: event.target.value })
              }
              required
            />
          </FormField>
          <FormField label="題名">
            <Input
              value={articleForm.title}
              onChange={(event) =>
                setArticleForm({ ...articleForm, title: event.target.value })
              }
              required
            />
          </FormField>
          <FormField label="出典">
            <Input
              value={articleForm.source}
              onChange={(event) =>
                setArticleForm({ ...articleForm, source: event.target.value })
              }
              required
            />
          </FormField>
          <FormField label="本文">
            <Textarea
              value={articleForm.body}
              onChange={(event) =>
                setArticleForm({ ...articleForm, body: event.target.value })
              }
              required
            />
          </FormField>
        </form>
      </Dialog>
      <Dialog
        open={writerDialogOpen}
        title="ライターを直す"
        onClose={() => setWriterDialogOpen(false)}
        webOperationMenusEnabled
        actions={
          <Button
            type="submit"
            form="writer-form"
            variant="primary"
            style={{ whiteSpace: 'nowrap' }}
            disabled={!writerForm.name.trim() || !writerForm.persona.trim()}
          >
            保存
          </Button>
        }
      >
        <form
          id="writer-form"
          onSubmit={saveWriter}
          className="profile-grid"
          style={{ alignItems: 'start' }}
        >
          <FormField label="名前">
            <Input
              value={writerForm.name}
              onChange={(event) =>
                setWriterForm({ ...writerForm, name: event.target.value })
              }
              required
            />
          </FormField>
          <FormField label="人物像">
            <Textarea
              value={writerForm.persona}
              onChange={(event) =>
                setWriterForm({ ...writerForm, persona: event.target.value })
              }
              required
            />
          </FormField>
        </form>
        {writerError && <p className="field-error">{writerError}</p>}
      </Dialog>
      {guideConfirmationVersion !== null && (
        <ConfirmDialog
          title={`版 ${guideConfirmationVersion} を確定`}
          message="ライタースタイルガイドを確定しますか？"
          error={error ?? undefined}
          onConfirm={() => void confirmGuide()}
          onCancel={() => setGuideConfirmationVersion(null)}
        />
      )}
    </>
  );
}
