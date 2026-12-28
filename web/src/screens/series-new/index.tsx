import { useTenantSlug } from '../../lib/useTenantSlug';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageHeader, FormField } from '../../components/Shared';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  Checkbox,
  Input,
  Select,
  Textarea,
} from '../../components/ui';
import { apiRequest } from '../../lib/api';
import { useResource } from '../../lib/useResource';

type FormValues = {
  writerId: string;
  title: string;
  purpose: string;
  articleCount: string;
  deliveryChannelIds: string[];
};
export default function SeriesNew(): JSX.Element {
  const tenantSlug = useTenantSlug();
  const navigate = useNavigate();
  const writers = useResource<{ items: { id: string; name: string }[] }>(
    `/api/tenants/${tenantSlug}/writers`,
  );
  const channels = useResource<{ items: { id: string; name: string }[] }>(
    `/api/tenants/${tenantSlug}/delivery-channels`,
  );
  const [values, setValues] = useState<FormValues>({
    writerId: '',
    title: '',
    purpose: '',
    articleCount: '5',
    deliveryChannelIds: [],
  });
  const [error, setError] = useState('');
  useEffect(() => {
    setValues((current) => ({
      ...current,
      writerId: current.writerId || writers.data?.items[0]?.id || '',
      deliveryChannelIds:
        current.deliveryChannelIds.length > 0
          ? current.deliveryChannelIds
          : channels.data?.items[0]?.id
            ? [channels.data.items[0].id]
            : [],
    }));
  }, [channels.data, writers.data]);
  const set = (key: keyof FormValues, value: string) =>
    setValues((current) => ({ ...current, [key]: value }));
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const title = String(form.get('title') ?? values.title);
    const purpose = String(form.get('purpose') ?? values.purpose);
    if (!title.trim()) {
      setError('題名を入力してください');
      return;
    }
    if (!purpose.trim()) {
      setError('目的を入力してください');
      return;
    }
    try {
      const result = await apiRequest<{ id: string }>(
        `/api/tenants/${tenantSlug}/series`,
        {
          method: 'POST',
          body: JSON.stringify({
            ...values,
            title,
            purpose,
            articleCount: Number(values.articleCount),
          }),
        },
      );
      navigate(`/${tenantSlug}/series/${result.id}?tab=plan`);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : '保存に失敗しました',
      );
    }
  };
  return (
    <>
      <PageHeader title="連載の新規作成" />
      <Card>
        <CardHeader>
          <h2>連載</h2>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(event) => void submit(event)}
            className="profile-grid"
          >
            <FormField label="ライター">
              <Select
                value={values.writerId}
                onChange={(event) => set('writerId', event.target.value)}
              >
                {(writers.data?.items ?? []).map((writer) => (
                  <option key={writer.id} value={writer.id}>
                    {writer.name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="デリバリーチャネル">
              {(channels.data?.items ?? []).map((channel) => (
                  <label key={channel.id}>
                    <Checkbox
                      checked={values.deliveryChannelIds.includes(channel.id)}
                      onChange={(event) =>
                        setValues((current) => ({
                          ...current,
                          deliveryChannelIds: event.target.checked
                            ? [...current.deliveryChannelIds, channel.id].filter(
                                (id, selectedIndex, ids) =>
                                  ids.indexOf(id) === selectedIndex,
                              )
                            : current.deliveryChannelIds.filter(
                                (id) => id !== channel.id,
                              ),
                        }))
                      }
                    />{' '}
                    {channel.name}
                  </label>
                ))}
            </FormField>
            <FormField
              label="題名"
              error={error && !values.title ? error : undefined}
            >
              <Input
                name="title"
                value={values.title}
                onChange={(event) => set('title', event.target.value)}
              />
            </FormField>
            <FormField label="目的">
              <Textarea
                name="purpose"
                value={values.purpose}
                onChange={(event) => set('purpose', event.target.value)}
              />
            </FormField>
            <FormField label="記事の数">
              <Input
                type="number"
                min="1"
                max="10"
                value={values.articleCount}
                onChange={(event) => set('articleCount', event.target.value)}
              />
            </FormField>
            {error && <p className="field-error">{error}</p>}
            <Button type="submit" variant="primary">
              連載を作成
            </Button>
          </form>
        </CardContent>
      </Card>
    </>
  );
}
