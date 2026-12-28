import { useNavigate } from 'react-router-dom';
import { useTenantSlug } from '../../lib/useTenantSlug';
import { apiRequest } from '../../lib/api';
import { CreateForm } from '../writer-list/shared';
export default function SourceMaterialNew(): JSX.Element {
  const tenantSlug = useTenantSlug();
  const navigate = useNavigate();
  return (
    <CreateForm
      title="素材の新規作成"
      fields={[
        { label: '種類', name: 'kind' },
        { label: '題', name: 'title' },
        { label: '出典', name: 'source' },
        { label: '内容', name: 'body', multiline: true },
      ]}
      onSubmit={(event) => {
        event.preventDefault();
        const data = Object.fromEntries(new FormData(event.currentTarget));
        void apiRequest(`/api/tenants/${tenantSlug}/source-materials`, {
          method: 'POST',
          body: JSON.stringify(data),
        }).then(() => navigate(`/${tenantSlug}/source-materials`));
      }}
    />
  );
}
