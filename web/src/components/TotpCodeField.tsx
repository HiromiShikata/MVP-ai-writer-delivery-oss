import { FormField } from './Shared';
import { Input } from './ui';

export function TotpCodeField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}): JSX.Element {
  return (
    <FormField label={label}>
      <Input
        name="code"
        value={value}
        inputMode="numeric"
        autoComplete="one-time-code"
        onChange={(event) =>
          onChange(event.target.value.replace(/\D/g, '').slice(0, 6))
        }
        required
      />
    </FormField>
  );
}
