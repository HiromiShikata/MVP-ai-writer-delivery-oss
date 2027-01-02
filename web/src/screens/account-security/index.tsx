import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ErrorView, LoadingView, PageHeader } from '../../components/Shared';
import { apiRequest } from '../../lib/api';
import { useResource } from '../../lib/useResource';
import { AccountSecurityView } from './adapter/presentation/AccountSecurityView';
import type {
  AccountSecurityPanel,
  AccountTotpStatus,
} from './domain/accountTotpStatus';

function messageOf(reason: unknown): string {
  return reason instanceof Error ? reason.message : '操作に失敗しました';
}

export default function AccountSecurityScreen(): JSX.Element {
  const navigate = useNavigate();
  const status = useResource<AccountTotpStatus>('/api/me/totp');
  const [panel, setPanel] = useState<AccountSecurityPanel>({ kind: 'none' });
  const [enrollCode, setEnrollCode] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function run(operation: () => Promise<void>): Promise<void> {
    setError('');
    setSubmitting(true);
    try {
      await operation();
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setSubmitting(false);
    }
  }

  const close = () => {
    setPanel({ kind: 'none' });
    setEnrollCode('');
    setError('');
  };

  return (
    <>
      <PageHeader title="セキュリティ" />
      {status.loading && <LoadingView />}
      {status.error && (
        <ErrorView message={status.error} onRetry={status.reload} />
      )}
      {status.data && (
        <AccountSecurityView
          status={status.data}
          panel={panel}
          enrollCode={enrollCode}
          error={error}
          submitting={submitting}
          actions={{
            onStartEnroll: () => setPanel({ kind: 'enroll-password' }),
            onStartRegenerate: () => setPanel({ kind: 'regenerate' }),
            onStartDisable: () => setPanel({ kind: 'disable' }),
            onCancel: close,
            onEnrollPassword: (currentPassword) =>
              void run(async () => {
                const response = await apiRequest<{ qrSvg: string }>(
                  '/api/me/totp/enrollment',
                  {
                    method: 'POST',
                    body: JSON.stringify({ currentPassword }),
                  },
                );
                setPanel({ kind: 'enroll-code', qrSvg: response.qrSvg });
              }),
            onEnrollCodeChange: setEnrollCode,
            onEnrollCode: (code) =>
              void run(async () => {
                const response = await apiRequest<{
                  recoveryCodes: string[];
                }>('/api/me/totp/enrollment/confirm', {
                  method: 'POST',
                  body: JSON.stringify({ code }),
                });
                setPanel({
                  kind: 'recovery-codes',
                  recoveryCodes: response.recoveryCodes,
                });
                setEnrollCode('');
              }),
            onRegenerate: (values) =>
              void run(async () => {
                const response = await apiRequest<{ recoveryCodes: string[] }>(
                  '/api/me/totp/recovery-codes',
                  { method: 'POST', body: JSON.stringify(values) },
                );
                setPanel({
                  kind: 'recovery-codes',
                  recoveryCodes: response.recoveryCodes,
                });
              }),
            onDisable: (values) =>
              void run(async () => {
                await apiRequest<null>('/api/me/totp', {
                  method: 'DELETE',
                  body: JSON.stringify(values),
                });
                navigate('/login', { replace: true });
              }),
            onRecoveryCodesDone: () => {
              close();
              status.reload();
            },
          }}
        />
      )}
    </>
  );
}
