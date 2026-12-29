import type { FormEvent } from 'react';
import { FormField } from './Shared';
import { TotpCodeField } from './TotpCodeField';
import { Button, Input } from './ui';

export function SecondFactorPrompt({
  mode,
  value,
  onChange,
  onSubmit,
  onSwitchMode,
  error,
  submitting = false,
}: {
  mode: 'code' | 'recovery';
  value: string;
  onChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onSwitchMode: () => void;
  error?: string;
  submitting?: boolean;
}): JSX.Element {
  return (
    <form onSubmit={onSubmit}>
      {mode === 'code' ? (
        <TotpCodeField label="認証コード" value={value} onChange={onChange} />
      ) : (
        <FormField label="回復コード">
          <Input
            name="recoveryCode"
            value={value}
            autoComplete="off"
            onChange={(event) => onChange(event.target.value)}
            required
          />
        </FormField>
      )}
      {error && <p className="field-error">{error}</p>}
      <Button variant="primary" type="submit" disabled={submitting}>
        確認
      </Button>
      <Button variant="ghost" type="button" onClick={onSwitchMode}>
        {mode === 'code' ? '回復コードを使う' : '認証コードを使う'}
      </Button>
    </form>
  );
}
