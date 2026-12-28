import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTenantSlug } from '../../lib/useTenantSlug';
import { apiRequest } from '../../lib/api';
import { PageHeader, FormField } from '../../components/Shared';
import {
  Button,
  Card,
  CardHeader,
  CardContent,
  Input,
  Textarea,
} from '../../components/ui';
export default function DeliveryChannelNew(): JSX.Element {
  const tenantSlug = useTenantSlug();
  const nav = useNavigate();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name) {
      setError('名前を入力してください');
      return;
    }
    try {
      await apiRequest(`/api/tenants/${tenantSlug}/delivery-channels`, {
        method: 'POST',
        body: JSON.stringify({ name, readerDescription: description }),
      });
      nav(`/${tenantSlug}/delivery-channels`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '作成に失敗しました');
    }
  };
  return (
    <>
      <PageHeader title="デリバリーチャネルの新規作成" />
      <form onSubmit={submit}>
        <Card>
          <CardHeader>
            <h2>デリバリーチャネル</h2>
          </CardHeader>
          <CardContent>
            <FormField label="名前" error={error}>
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </FormField>
            <FormField label="読者への説明">
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </FormField>
          </CardContent>
        </Card>
        <Button variant="primary" type="submit">
          作成
        </Button>
      </form>
    </>
  );
}
export function DeliveryChannelNewStory(): JSX.Element {
  return <DeliveryChannelNew />;
}
