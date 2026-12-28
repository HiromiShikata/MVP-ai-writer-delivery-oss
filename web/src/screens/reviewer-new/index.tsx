import { useNavigate } from 'react-router-dom';
import { useTenantSlug } from '../../lib/useTenantSlug';
import { apiRequest } from '../../lib/api';
import { CreateForm } from '../writer-list/shared';
export default function ReviewerNew(): JSX.Element {
  const tenantSlug = useTenantSlug();
  const navigate = useNavigate();
  return (
    <CreateForm
      title="レビュアーの新規作成"
      fields={[
        { label: '名前', name: 'name' },
        { label: '観点', name: 'viewpoint' },
        { label: '点検の指示文', name: 'instruction', multiline: true },
      ]}
      onSubmit={(event) => {
        event.preventDefault();
        const data = Object.fromEntries(new FormData(event.currentTarget));
        void apiRequest(`/api/tenants/${tenantSlug}/reviewers`, {
          method: 'POST',
          body: JSON.stringify(data),
        }).then(() => navigate(`/${tenantSlug}/reviewers`));
      }}
    />
  );
}
