import { Link } from 'react-router-dom';
import { EntityList } from '../writer-list/shared';
import { useTenantSlug } from '../../lib/useTenantSlug';
import { useResource } from '../../lib/useResource';
import { LoadingView, ErrorView } from '../../components/Shared';
type Reviewer = {
  id: string;
  name: string;
  viewpoint: string;
  instruction: string;
};
type ReviewerListResponse = { items: Reviewer[]; total: number };
export default function ReviewerList(): JSX.Element {
  const tenantSlug = useTenantSlug();
  const resource = useResource<ReviewerListResponse>(
    `/api/tenants/${tenantSlug}/reviewers`,
  );
  if (resource.loading) return <LoadingView />;
  if (resource.error)
    return <ErrorView message={resource.error} onRetry={resource.reload} />;
  const reviewers = resource.data?.items ?? [];
  return (
    <EntityList
      title="レビュアー"
      count={resource.data?.total ?? 0}
      action={`/${tenantSlug}/reviewers/new`}
      headers={['レビュアー', '観点']}
      rows={reviewers.map((reviewer) => [
        <Link key={reviewer.id} to={`/${tenantSlug}/reviewers/${reviewer.id}`}>
          {reviewer.name}
        </Link>,
        reviewer.viewpoint,
        reviewer.instruction,
      ])}
    />
  );
}
