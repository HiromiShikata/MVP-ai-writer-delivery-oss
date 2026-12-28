import { useParams } from 'react-router-dom';
import { DetailCard, DetailLayout } from '../writer-list/shared';
import { useTenantSlug } from '../../lib/useTenantSlug';
import { useResource } from '../../lib/useResource';
import { LoadingView, ErrorView } from '../../components/Shared';
type Reviewer = {
  id: string;
  name: string;
  viewpoint: string;
  instruction: string;
};
export default function ReviewerDetail(): JSX.Element {
  const tenantSlug = useTenantSlug();
  const { id } = useParams();
  const resource = useResource<Reviewer>(
    `/api/tenants/${tenantSlug}/reviewers/${id}`,
  );
  if (resource.loading) return <LoadingView />;
  if (resource.error || !resource.data)
    return (
      <ErrorView message={resource.error ?? 'レビュアーを読み込めません'} />
    );
  return (
    <DetailLayout title={resource.data.name} badge="レビュアー">
      <DetailCard title="観点">
        <p>{resource.data.viewpoint}</p>
        <p>{resource.data.instruction}</p>
      </DetailCard>
    </DetailLayout>
  );
}
