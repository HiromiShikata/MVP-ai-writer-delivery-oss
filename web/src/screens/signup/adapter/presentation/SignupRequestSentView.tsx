export function SignupRequestSentView({
  email,
}: {
  email: string;
}): JSX.Element {
  return (
    <div className="auth-page signup-auth-page">
      <section className="auth-card signup-auth-card">
        <h1>確認メールを送りました</h1>
        <p>{email} に届いたリンクを開くと申込みが完了します。</p>
        <p>リンクの有効期限：24時間</p>
        <a className="auth-link" href="/login">
          ログイン画面へ
        </a>
      </section>
    </div>
  );
}
