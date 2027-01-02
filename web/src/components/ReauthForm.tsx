import { useState } from 'react';
import type { FormEvent } from 'react';
import { FormField } from './Shared';
import { TotpCodeField } from './TotpCodeField';
import { Button, Input } from './ui';

export function ReauthForm({
  includeCode,
  submitLabel,
  onSubmit,
  error,
  submitting = false,
}: {
  includeCode: boolean;
  submitLabel: string;
  onSubmit: (values: { currentPassword: string; code: string }) => void;
  error?: string;
  submitting?: boolean;
}): JSX.Element {
  const [code, setCode] = useState('');
  return (
    <form
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        onSubmit({
          currentPassword: String(form.get('currentPassword') ?? ''),
          code,
        });
      }}
    >
      <FormField label="現在のパスワード">
        <Input
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          required
        />
      </FormField>
      {includeCode && (
        <TotpCodeField label="認証コード" value={code} onChange={setCode} />
      )}
      {error && <p className="field-error">{error}</p>}
      <Button variant="primary" type="submit" disabled={submitting}>
        {submitLabel}
      </Button>
    </form>
  );
}
