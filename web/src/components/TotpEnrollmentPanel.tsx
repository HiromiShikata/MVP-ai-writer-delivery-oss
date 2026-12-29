import type { FormEvent } from 'react';
import { TotpCodeField } from './TotpCodeField';
import { Button } from './ui';

export function TotpEnrollmentPanel({
  qrSvg,
  code,
  onCodeChange,
  onSubmit,
  error,
  submitting = false,
}: {
  qrSvg: string;
  code: string;
  onCodeChange: (code: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  error?: string;
  submitting?: boolean;
}): JSX.Element {
  return (
    <form className="totp-enrollment" onSubmit={onSubmit}>
      <img
        src={`data:image/svg+xml,${encodeURIComponent(qrSvg)}`}
        alt="認証アプリ登録用のQRコード"
        width={200}
        height={200}
      />
      <TotpCodeField label="認証コード" value={code} onChange={onCodeChange} />
      {error && <p className="field-error">{error}</p>}
      <Button
        variant="primary"
        type="submit"
        disabled={submitting || code.length !== 6}
      >
        登録を完了する
      </Button>
    </form>
  );
}
