export function SignupRequestSentView(): JSX.Element {
  return (
    <div className="auth-page">
      <section className="auth-card">
        <div className="auth-product">記事配信</div>
        <h1>新規申込み</h1>
        <p className="success-message">確認メールを送信しました</p>
        <p className="auth-description">
          メールに記載のリンクを24時間以内に開いてください
        </p>
      </section>
    </div>
  );
}
