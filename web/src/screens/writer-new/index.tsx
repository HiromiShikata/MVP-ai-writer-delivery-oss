import { useNavigate } from 'react-router-dom';
import { useTenantSlug } from '../../lib/useTenantSlug';
import { apiRequest } from '../../lib/api';
import { CreateForm } from '../writer-list/shared';
export default function WriterNew(): JSX.Element {
  const tenantSlug = useTenantSlug();
  const navigate = useNavigate();
  return (
    <CreateForm
      title="ライターの新規作成"
      fields={[
        { label: '名前', name: 'name' },
        { label: '人物像', name: 'persona' },
      ]}
      onSubmit={(event) => {
        event.preventDefault();
        const data = Object.fromEntries(new FormData(event.currentTarget));
        void apiRequest(`/api/tenants/${tenantSlug}/writers`, {
          method: 'POST',
          body: JSON.stringify(data),
        }).then(() => navigate(`/${tenantSlug}/writers`));
      }}
    />
  );
}
