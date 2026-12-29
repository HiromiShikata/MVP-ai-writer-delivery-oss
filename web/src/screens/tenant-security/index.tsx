import { useState } from 'react';
import { ErrorView, LoadingView } from '../../components/Shared';
import { apiRequest } from '../../lib/api';
import { useResource } from '../../lib/useResource';
import { useTenantSlug } from '../../lib/useTenantSlug';
import type { TenantTotpUser } from './domain/tenantTotpUser';
import { TenantSecurityView } from './adapter/presentation/TenantSecurityView';

type TenantSecurity = {
  requireTotp: boolean;
  notEnrolledCount: number;
  members: TenantTotpUser[];
};

function messageOf(reason: unknown): string {
  return reason instanceof Error ? reason.message : '操作に失敗しました';
}

export default function TenantSecurityScreen(): JSX.Element {
  const slug = useTenantSlug();
  const security = useResource<TenantSecurity>(`/api/tenants/${slug}/security`);
  const [draft, setDraft] = useState<boolean | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resetTarget, setResetTarget] = useState<TenantTotpUser | null>(null);

  async function run(
    operation: () => Promise<void>,
    done: string,
  ): Promise<void> {
    setError('');
    setMessage('');
    setSubmitting(true);
    try {
      await operation();
      setMessage(done);
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setSubmitting(false);
    }
  }

  if (security.loading) return <LoadingView />;
  if (security.error) return <ErrorView message={security.error} />;
  if (!security.data) return <LoadingView />;
  return (
    <TenantSecurityView
      requireTotp={draft ?? security.data.requireTotp}
      notEnrolledCount={security.data.notEnrolledCount}
      users={security.data.members}
      message={message}
      error={error}
      submitting={submitting}
      resetTarget={resetTarget}
      onRequireTotpChange={setDraft}
      onSave={() =>
        void run(async () => {
          await apiRequest<TenantSecurity>(`/api/tenants/${slug}/security`, {
            method: 'PUT',
            body: JSON.stringify({
              requireTotp: draft ?? security.data?.requireTotp,
            }),
          });
        }, '保存しました')
      }
      onRequestReset={setResetTarget}
      onCancelReset={() => setResetTarget(null)}
      onConfirmReset={() => {
        const target = resetTarget;
        if (!target) return;
        setResetTarget(null);
        void run(async () => {
          await apiRequest<{ reset: boolean }>(
            `/api/tenants/${slug}/users/${target.id}/totp-reset`,
            { method: 'POST' },
          );
        }, '二要素認証をリセットしました');
      }}
    />
  );
}
