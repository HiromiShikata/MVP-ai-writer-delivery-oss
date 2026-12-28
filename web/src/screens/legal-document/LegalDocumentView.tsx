import type { LegalDocumentState } from './legalDocumentState';

const utcDate = (effectiveFrom: string): string => {
  const date = new Date(effectiveFrom);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
};

export function LegalDocumentView({
  title,
  state,
}: {
  title: string;
  state: LegalDocumentState;
}): JSX.Element {
  return (
    <div className="auth-page">
      <section className="auth-card">
        <h1
          style={{
            color: '#8358ce',
            borderBottom: '2px solid #8358ce',
            paddingBottom: 12,
            fontSize: 26,
          }}
        >
          {title}
        </h1>
        {state.kind === 'published' ? (
          <>
            <span style={{ whiteSpace: 'pre-wrap', lineHeight: 1.8 }}>
              {state.document.body}
            </span>
            <p>施行日 {utcDate(state.document.effectiveFrom)}</p>
          </>
        ) : state.kind === 'not-published' ? (
          <p>この文書はまだ公開されていません</p>
        ) : state.kind === 'failed' ? (
          <p>読み込めませんでした</p>
        ) : null}
      </section>
    </div>
  );
}
