import { useSearchParams, useParams } from 'react-router-dom';
import { Button, Card, CardContent, CardHeader } from '../../components/ui';
import { DetailCard, DetailLayout } from '../writer-list/shared';
import { useTenantSlug } from '../../lib/useTenantSlug';
import { useResource } from '../../lib/useResource';
import { LoadingView, ErrorView } from '../../components/Shared';
type Writer = { id: string; name: string; persona: string };
type Detail = {
  writer: Writer;
  styleReferenceArticles: {
    id: string;
    author: string;
    title: string;
    source: string;
    body: string;
  }[];
  styleGuides: { version: number; items: string; status: string }[];
};
type StyleGuideItem = { aspect: string; policy: string; quote: string };
export default function WriterDetail(): JSX.Element {
  const tenantSlug = useTenantSlug();
  const { id } = useParams();
  const resource = useResource<Detail>(
    `/api/tenants/${tenantSlug}/writers/${id}`,
  );
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') ?? 'style-reference-articles';
  if (resource.loading) return <LoadingView />;
  if (resource.error || !resource.data)
    return <ErrorView message={resource.error ?? 'ライターを読み込めません'} />;
  const { writer, styleReferenceArticles, styleGuides } = resource.data;
  return (
    <DetailLayout title={writer.name} badge="ライター">
      <div className="url-tabs">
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
        <DetailCard title="文体ガイド">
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
            <p>文体ガイドはありません</p>
          )}
          <Button variant="primary">文体ガイドを生成</Button>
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
