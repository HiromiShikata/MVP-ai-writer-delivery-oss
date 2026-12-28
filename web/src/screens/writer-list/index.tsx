import { Link } from 'react-router-dom';
import { Button } from '../../components/ui';
import { EntityList } from './shared';
import { useTenantSlug } from '../../lib/useTenantSlug';
import { useResource } from '../../lib/useResource';
import { LoadingView, ErrorView } from '../../components/Shared';
type Writer = { id: string; name: string; persona: string };
type WriterListResponse = { items: Writer[]; total: number };
export default function WriterList(): JSX.Element {
  const tenantSlug = useTenantSlug();
  const resource = useResource<WriterListResponse>(
    `/api/tenants/${tenantSlug}/writers`,
  );
  if (resource.loading) return <LoadingView />;
  if (resource.error)
    return <ErrorView message={resource.error} onRetry={resource.reload} />;
  const writers = resource.data?.items ?? [];
  return (
    <EntityList
      title="ライター"
      count={resource.data?.total ?? 0}
      action={`/${tenantSlug}/writers/new`}
      headers={['ライター', '人物像', 'スタイル']}
      rows={writers.map((writer) => [
        <Link key={writer.id} to={`/${tenantSlug}/writers/${writer.id}`}>
          {writer.name}
        </Link>,
        writer.persona,
        '未登録',
        <Link
          key={`${writer.id}-open`}
          to={`/${tenantSlug}/writers/${writer.id}`}
        >
          <Button>開く →</Button>
        </Link>,
      ])}
    />
  );
}
