import { useState } from 'react';
import type { ReactNode } from 'react';
import { Button, Input } from '../components/ui';
import { apiRequest } from '../lib/api';
import type {
  InvitationResponse,
  SessionResponse,
} from '../../../src/shared/apiContract';
import { FormField } from '../components/Shared';
import { useResource } from '../lib/useResource';
import { useSelfSignupSettings } from './legal-document/useSelfSignupSettings';
import {
  LoginSecondFactor,
  type SecondFactorChallenge,
  type SessionLoginResponse,
} from './login-second-factor';
function AuthCard({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}): JSX.Element {
  return (
    <div className="auth-page">
      <section className="auth-card">
        <div className="auth-product">記事配信</div>
        <h1>{title}</h1>
        {children}
      </section>
    </div>
  );
}
function routeAfterAuthentication(session: SessionResponse): string {
  const tenantSlug = session.user.tenants[0]?.slug;
  if (tenantSlug) return `/${tenantSlug}/series`;
  return session.user.isSuperAdmin ? '/admin/tenants' : '/account';
}
export function LoginScreen(): JSX.Element {
  const [error, setError] = useState('');
  const [challenge, setChallenge] = useState<SecondFactorChallenge | null>(
    null,
  );
  const selfSignup = useSelfSignupSettings();
  if (challenge)
    return (
      <AuthCard title="二要素認証">
        <LoginSecondFactor
          challenge={challenge}
          onSignedIn={(session) => {
            window.location.href = routeAfterAuthentication(session);
          }}
        />
      </AuthCard>
    );
  return (
    <AuthCard title="ログイン">
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setError('');
          const form = new FormData(event.currentTarget);
          try {
            const response = await apiRequest<SessionLoginResponse>(
              '/api/session',
              {
                method: 'POST',
                body: JSON.stringify({
                  email: form.get('email'),
                  password: form.get('password'),
                }),
              },
            );
            if ('mfaRequired' in response) {
              setChallenge({
                kind: 'code',
                challengeToken: response.challengeToken,
              });
              return;
            }
            if ('enrollmentRequired' in response) {
              setChallenge({
                kind: 'enrollment',
                challengeToken: response.challengeToken,
              });
              return;
            }
            const session = await apiRequest<SessionResponse>('/api/session');
            window.location.href = routeAfterAuthentication(session);
          } catch (reason) {
            setError(
              reason instanceof Error
                ? reason.message
                : 'ログインに失敗しました',
            );
          }
        }}
      >
        <FormField label="メールアドレス">
          <Input name="email" type="email" autoComplete="email" required />
        </FormField>
        <FormField label="パスワード">
          <Input
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </FormField>
        {error && <p className="field-error">{error}</p>}
        <Button variant="primary" type="submit">
          ログイン
        </Button>
      </form>
      <a className="auth-link" href="/password-reset">
        パスワードを再設定
      </a>
      {selfSignup.kind === 'loaded' && selfSignup.selfSignupEnabled && (
        <a className="auth-link" href="/signup">
          新規申込み
        </a>
      )}
    </AuthCard>
  );
}
export function PasswordResetScreen(): JSX.Element {
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  return (
    <AuthCard title="パスワード再設定">
      <p className="auth-description">
        登録したメールアドレスを入力してください
      </p>
      {sent ? (
        <p className="success-message">再設定メールを送信しました</p>
      ) : (
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            setError('');
            const email = new FormData(event.currentTarget).get('email');
            try {
              await apiRequest('/api/password-reset-requests', {
                method: 'POST',
                body: JSON.stringify({ email }),
              });
              setSent(true);
            } catch (reason) {
              setError(
                reason instanceof Error ? reason.message : '送信に失敗しました',
              );
            }
          }}
        >
          <FormField label="メールアドレス">
            <Input name="email" type="email" autoComplete="email" required />
          </FormField>
          {error && <p className="field-error">{error}</p>}
          <Button variant="primary" type="submit">
            再設定メールを送る
          </Button>
        </form>
      )}
      <a className="auth-link" href="/login">
        ログインに戻る
      </a>
    </AuthCard>
  );
}
export function PasswordResetConfirmScreen(): JSX.Element {
  const token = new URLSearchParams(window.location.search).get('token') ?? '';
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  return (
    <AuthCard title="新しいパスワード">
      <p className="auth-description">新しいパスワードを入力してください</p>
      {done ? (
        <p className="success-message">パスワードを変更しました</p>
      ) : (
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            const password = new FormData(event.currentTarget).get('password');
            if (typeof password !== 'string' || password.length < 12) {
              setError('パスワードは12文字以上で入力してください');
              return;
            }
            try {
              await apiRequest('/api/password-resets', {
                method: 'POST',
                body: JSON.stringify({ token, password }),
              });
              setDone(true);
            } catch (reason) {
              setError(
                reason instanceof Error ? reason.message : '変更に失敗しました',
              );
            }
          }}
        >
          <FormField label="新しいパスワード">
            <Input name="password" type="password" required minLength={12} />
          </FormField>
          {error && <p className="field-error">{error}</p>}
          <Button variant="primary" type="submit">
            パスワードを変更
          </Button>
        </form>
      )}
      <a className="auth-link" href="/login">
        ログインに戻る
      </a>
    </AuthCard>
  );
}
export type InvitationAcceptanceValues = { name: string; password: string };
export function InvitationAcceptancePresentation({
  tenantName,
  loadError,
  error,
  onAccept,
}: {
  tenantName: string | null;
  loadError: string;
  error: string;
  onAccept: (values: InvitationAcceptanceValues) => void;
}): JSX.Element {
  return (
    <AuthCard title="招待を受け入れる">
      {tenantName && (
        <p className="auth-description">{tenantName}の記事配信に参加します</p>
      )}
      {loadError && <p className="field-error">{loadError}</p>}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const values = Object.fromEntries(new FormData(event.currentTarget));
          onAccept({
            name: String(values.name),
            password: String(values.password),
          });
        }}
      >
        <FormField label="名前">
          <Input name="name" required />
        </FormField>
        <FormField label="パスワード">
          <Input name="password" type="password" minLength={12} required />
        </FormField>
        {error && <p className="field-error">{error}</p>}
        <Button variant="primary" type="submit">
          招待を受け入れる
        </Button>
      </form>
    </AuthCard>
  );
}
export function InvitationAcceptanceScreen(): JSX.Element {
  const token = window.location.pathname.split('/').pop() ?? '';
  const [error, setError] = useState('');
  const [challenge, setChallenge] = useState<SecondFactorChallenge | null>(
    null,
  );
  const invitation = useResource<InvitationResponse>(
    `/api/invitations/${token}`,
  );
  if (challenge)
    return (
      <AuthCard title="二要素認証">
        <LoginSecondFactor
          challenge={challenge}
          onSignedIn={(session) => {
            window.location.href = routeAfterAuthentication(session);
          }}
        />
      </AuthCard>
    );
  return (
    <InvitationAcceptancePresentation
      tenantName={invitation.data?.tenantName ?? null}
      loadError={invitation.error ?? ''}
      error={error}
      onAccept={async (values) => {
        if (values.password.length < 12) {
          setError('パスワードは12文字以上で入力してください');
          return;
        }
        try {
          const response = await apiRequest<
            | { id: string }
            | { enrollmentRequired: true; challengeToken: string }
          >(`/api/invitations/${token}/acceptance`, {
            method: 'POST',
            body: JSON.stringify({
              name: values.name,
              password: values.password,
            }),
          });
          if ('enrollmentRequired' in response) {
            setChallenge({
              kind: 'enrollment',
              challengeToken: response.challengeToken,
            });
            return;
          }
          const session = await apiRequest<SessionResponse>('/api/session');
          window.location.href = routeAfterAuthentication(session);
        } catch (reason) {
          setError(
            reason instanceof Error
              ? reason.message
              : '招待の受け入れに失敗しました',
          );
        }
      }}
    />
  );
}
