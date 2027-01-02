import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type { SessionResponse } from '../../../../src/shared/apiContract';
import { RecoveryCodesPanel } from '../../components/RecoveryCodesPanel';
import { SecondFactorPrompt } from '../../components/SecondFactorPrompt';
import { TotpEnrollmentPanel } from '../../components/TotpEnrollmentPanel';
import { apiRequest } from '../../lib/api';

export type SecondFactorChallenge =
  | { kind: 'code'; challengeToken: string }
  | { kind: 'enrollment'; challengeToken: string };

export type SessionLoginResponse =
  | SessionResponse
  | { mfaRequired: true; challengeToken: string }
  | { enrollmentRequired: true; challengeToken: string };

type EnrollmentConfirmResponse = {
  user: SessionResponse['user'];
  recoveryCodes: string[];
};

function messageOf(reason: unknown, fallback: string): string {
  return reason instanceof Error ? reason.message : fallback;
}

export function LoginSecondFactor({
  challenge,
  onSignedIn,
}: {
  challenge: SecondFactorChallenge;
  onSignedIn: (session: SessionResponse) => void;
}): JSX.Element {
  return challenge.kind === 'code' ? (
    <CodePrompt
      challengeToken={challenge.challengeToken}
      onSignedIn={onSignedIn}
    />
  ) : (
    <EnrollmentStep
      challengeToken={challenge.challengeToken}
      onSignedIn={onSignedIn}
    />
  );
}

function CodePrompt({
  challengeToken,
  onSignedIn,
}: {
  challengeToken: string;
  onSignedIn: (session: SessionResponse) => void;
}): JSX.Element {
  const [mode, setMode] = useState<'code' | 'recovery'>('code');
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const session =
        mode === 'code'
          ? await apiRequest<SessionResponse>('/api/session/totp', {
              method: 'POST',
              body: JSON.stringify({ challengeToken, code: value }),
            })
          : await apiRequest<SessionResponse>('/api/session/recovery-code', {
              method: 'POST',
              body: JSON.stringify({ challengeToken, recoveryCode: value }),
            });
      onSignedIn(session);
    } catch (reason) {
      setError(messageOf(reason, '認証に失敗しました'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SecondFactorPrompt
      mode={mode}
      value={value}
      error={error}
      submitting={submitting}
      onChange={setValue}
      onSwitchMode={() => {
        setMode(mode === 'code' ? 'recovery' : 'code');
        setValue('');
        setError('');
      }}
      onSubmit={(event) => {
        void submit(event);
      }}
    />
  );
}

function EnrollmentStep({
  challengeToken,
  onSignedIn,
}: {
  challengeToken: string;
  onSignedIn: (session: SessionResponse) => void;
}): JSX.Element {
  const [qrSvg, setQrSvg] = useState<string | null>(null);
  const [loadError, setLoadError] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [finished, setFinished] = useState<{
    session: SessionResponse;
    recoveryCodes: string[];
  } | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<{ qrSvg: string }>('/api/session/totp/enrollment', {
      method: 'POST',
      body: JSON.stringify({ challengeToken }),
    })
      .then((response) => {
        if (active) setQrSvg(response.qrSvg);
      })
      .catch((reason: unknown) => {
        if (active)
          setLoadError(messageOf(reason, '登録を開始できませんでした'));
      });
    return () => {
      active = false;
    };
  }, [challengeToken]);

  async function confirm(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const response = await apiRequest<EnrollmentConfirmResponse>(
        '/api/session/totp/enrollment/confirm',
        {
          method: 'POST',
          body: JSON.stringify({ challengeToken, code }),
        },
      );
      setFinished({
        session: { user: response.user },
        recoveryCodes: response.recoveryCodes,
      });
    } catch (reason) {
      setError(messageOf(reason, '登録に失敗しました'));
    } finally {
      setSubmitting(false);
    }
  }

  if (finished)
    return (
      <RecoveryCodesPanel
        recoveryCodes={finished.recoveryCodes}
        doneLabel="次へ"
        onDone={() => onSignedIn(finished.session)}
      />
    );
  if (loadError) return <p className="field-error">{loadError}</p>;
  if (qrSvg === null) return <p className="state-view">読み込み中</p>;
  return (
    <>
      <h2>認証アプリを登録</h2>
      <TotpEnrollmentPanel
        qrSvg={qrSvg}
        code={code}
        onCodeChange={setCode}
        error={error}
        submitting={submitting}
        onSubmit={(event) => {
          void confirm(event);
        }}
      />
    </>
  );
}
