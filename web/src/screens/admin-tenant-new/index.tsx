import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiRequest } from '../../lib/api';
import { PageHeader, FormField } from '../../components/Shared';
import {
  Button,
  Card,
  CardHeader,
  CardContent,
  Input,
} from '../../components/ui';
export default function AdminTenantNew(): JSX.Element {
  const nav = useNavigate();
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [error, setError] = useState('');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !slug) {
      setError('名前と識別子を入力してください');
      return;
    }
    try {
      await apiRequest('/api/admin/tenants', {
        method: 'POST',
        body: JSON.stringify({ name, slug }),
      });
      nav('/admin/tenants');
    } catch (err) {
      setError(err instanceof Error ? err.message : '作成に失敗しました');
    }
  };
  return (
    <>
      <PageHeader title="テナントの新規作成" />
      <form onSubmit={submit}>
        <Card>
          <CardHeader>
            <h2>テナント</h2>
          </CardHeader>
          <CardContent>
            <div className="profile-grid">
              <FormField label="名前" error={error}>
                <Input value={name} onChange={(e) => setName(e.target.value)} />
              </FormField>
              <FormField label="識別子">
                <Input
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  pattern="[a-z0-9-]+"
                />
              </FormField>
            </div>
          </CardContent>
        </Card>
        <Button variant="primary" type="submit">
          作成
        </Button>
      </form>
    </>
  );
}
export function AdminTenantNewStory(): JSX.Element {
  return <AdminTenantNew />;
}
