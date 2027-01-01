import type { SignupVerificationState } from '../../domain/signupVerificationState';

export function SignupVerificationView({
  state,
}: {
  state: SignupVerificationState;
}): JSX.Element {
  return (
    <div className="auth-page signup-auth-page">
      <section className="auth-card signup-auth-card">
        {state.kind === 'verifying' && <h1>メールアドレスの確認</h1>}
        {state.kind === 'verifying' && <p>確認しています</p>}
        {state.kind === 'completed' && (
          <>
            <h1>申込みが完了しました</h1>
            <a
              className="auth-link auth-link-start"
              href={`/${state.tenantSlug}/articles`}
            >
              記事一覧へ
            </a>
          </>
        )}
        {state.kind === 'invalid_token' && (
          <>
            <h1>無効なリンク</h1>
            <p>この確認リンクは無効、使用済み、または期限切れです。</p>
            <a className="auth-link" href="/login">
              ログイン画面へ
            </a>
          </>
        )}
        {state.kind === 'email_already_registered' && (
          <>
            <h1>登録済みのメールアドレス</h1>
            <p>このメールアドレスは登録されています。</p>
            <a className="auth-link" href="/login">
              ログイン画面へ
            </a>
          </>
        )}
        {state.kind === 'legal_document_version_changed' && (
          <>
            <h1>メールアドレスの確認</h1>
            <p>
              利用規約などが更新されたため、この確認リンクは使えません。もう一度申し込んでください
            </p>
            <a className="auth-link auth-link-start" href="/signup">
              申込み画面へ
            </a>
          </>
        )}
        {state.kind === 'failed' && (
          <>
            <h1>確認できませんでした</h1>
            <p>時間をおいて再度お試しください。</p>
          </>
        )}
      </section>
    </div>
  );
}
