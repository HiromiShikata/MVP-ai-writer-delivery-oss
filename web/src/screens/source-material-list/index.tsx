import { Link } from 'react-router-dom';
import { Button, Card, CardContent, CardHeader } from '../../components/ui';
import {
  PageHeader,
  ResponsiveTable,
  LoadingView,
  ErrorView,
} from '../../components/Shared';
import { useTenantSlug } from '../../lib/useTenantSlug';
import { useResource } from '../../lib/useResource';
import { formatDateJst } from '../../lib/date';
type SourceMaterial = {
  id: string;
  kind: string;
  title: string;
  importedAt: string;
};
type SourceMaterialListResponse = { items: SourceMaterial[]; total: number };
export default function SourceMaterialList(): JSX.Element {
  const tenantSlug = useTenantSlug();
  const resource = useResource<SourceMaterialListResponse>(
    `/api/tenants/${tenantSlug}/source-materials`,
  );
  if (resource.loading) return <LoadingView />;
  if (resource.error)
    return <ErrorView message={resource.error} onRetry={resource.reload} />;
  const materials = resource.data?.items ?? [];
  return (
    <>
      <PageHeader
        title="素材"
        actions={
          <Link to={`/${tenantSlug}/source-materials/new`}>
            <Button variant="primary">＋ 新規作成</Button>
          </Link>
        }
      />
      <Card>
        <CardHeader>
          <h2>
            素材一覧{' '}
            <span className="badge">{resource.data?.total ?? 0}件</span>
          </h2>
        </CardHeader>
        <CardContent>
          <ResponsiveTable
            headers={['題', '種類', '取り込み日時']}
            rows={materials.map((material) => [
              <Link
                key={material.id}
                to={`/${tenantSlug}/source-materials/${material.id}`}
              >
                {material.title}
              </Link>,
              material.kind,
              formatDateJst(material.importedAt),
              <Link
                key={`${material.id}-open`}
                to={`/${tenantSlug}/source-materials/${material.id}`}
              >
                <Button>開く →</Button>
              </Link>,
            ])}
          />
        </CardContent>
      </Card>
    </>
  );
}
