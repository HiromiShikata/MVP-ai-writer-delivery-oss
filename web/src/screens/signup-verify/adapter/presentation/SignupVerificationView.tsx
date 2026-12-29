import type { SignupVerificationState } from '../../domain/signupVerificationState';

export function SignupVerificationView({
  state,
}: {
  state: SignupVerificationState;
}): JSX.Element {
  return (
    <div className="auth-page">
      <section className="auth-card">
        <div className="auth-product">記事配信</div>
        <h1>メールアドレスの確認</h1>
        {state.kind === 'verifying' && <p>確認しています</p>}
        {state.kind === 'completed' && (
          <>
            <p className="success-message">申込みが完了しました</p>
            <a className="auth-link" href={`/${state.tenantSlug}/articles`}>
              記事一覧へ
            </a>
          </>
        )}
        {state.kind === 'invalid_token' && (
          <p className="field-error">この確認リンクは無効または期限切れです</p>
        )}
        {state.kind === 'email_already_registered' && (
          <p className="field-error">
            このメールアドレスは既に登録されています
          </p>
        )}
        {state.kind === 'legal_document_version_changed' && (
          <>
            <p className="field-error">
              利用規約などが更新されたため、この確認リンクは使えません。もう一度申し込んでください
            </p>
            <a className="auth-link" href="/signup">
              申込み画面へ
            </a>
          </>
        )}
        {state.kind === 'failed' && (
          <p className="field-error">
            確認できませんでした。時間をおいて再度お試しください
          </p>
        )}
      </section>
    </div>
  );
}
