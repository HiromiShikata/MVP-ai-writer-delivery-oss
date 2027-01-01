import { Card, CardContent, CardHeader } from './ui';

export type WriterCompositionSubjectCandidate = {
  rank: number;
  subject: string;
  impression: string;
};

export type WriterCompositionReaderFeedback = {
  stoppedAt: string | null;
  likedLines: string[];
  unneededLines: string[];
  takeaway: string;
  interestScore: number;
  learningScore: number;
};

export type WriterComposition = {
  subjectCandidates: WriterCompositionSubjectCandidate[];
  selectedSubject: string;
  finishedSubject?: string | null;
  selectionReason: string;
  readerFeedback: WriterCompositionReaderFeedback;
};

export const WRITER_SUBJECT_INITIAL_COUNT = 5;

const wrapAnywhere = { overflowWrap: 'anywhere' } as const;
const mutedTextColor = '#555';

export function WriterSubjectCard({
  subjectCandidates,
  selectedSubject,
  finishedSubject = null,
  selectionReason,
  revisionNumber,
}: {
  subjectCandidates: WriterCompositionSubjectCandidate[];
  selectedSubject: string;
  finishedSubject?: string | null;
  selectionReason: string;
  revisionNumber: number;
}): JSX.Element {
  const initialCandidates = subjectCandidates.slice(
    0,
    WRITER_SUBJECT_INITIAL_COUNT,
  );
  const hiddenCandidates = subjectCandidates.slice(
    WRITER_SUBJECT_INITIAL_COUNT,
  );
  const renderCandidate = (candidate: WriterCompositionSubjectCandidate) => {
    const isSelected = candidate.subject === selectedSubject;
    return (
      <li
        key={`${candidate.rank}-${candidate.subject}`}
        value={candidate.rank}
        className={isSelected ? 'writer-subject-selected' : undefined}
        style={{ textAlign: 'left', marginBottom: 16, ...wrapAnywhere }}
      >
        <span style={{ fontWeight: 500 }}>{candidate.subject}</span>
        {isSelected && (
          <strong
            className="badge"
            style={{ marginLeft: 8, whiteSpace: 'nowrap' }}
          >
            選んだ件名
          </strong>
        )}
        <div style={{ color: mutedTextColor }}>{candidate.impression}</div>
      </li>
    );
  };
  return (
    <Card className="writer-subject-card">
      <CardHeader>
        <h2>件名の選び方</h2>
        <p className="writer-composition-source">
          版 {revisionNumber} を書いたときの記録
        </p>
      </CardHeader>
      <CardContent>
        <p
          style={{ textAlign: 'left', whiteSpace: 'pre-line', ...wrapAnywhere }}
        >
          {selectionReason}
        </p>
        {finishedSubject !== null && (
          <p
            className="writer-finished-subject"
            style={{ textAlign: 'left', ...wrapAnywhere }}
          >
            仕上げた後の件名: {finishedSubject}
          </p>
        )}
        <ol className="writer-subject-list" style={{ paddingLeft: '1.5rem' }}>
          {initialCandidates.map(renderCandidate)}
        </ol>
        {hiddenCandidates.length > 0 && (
          <details>
            <summary>残り {hiddenCandidates.length} 件を見る</summary>
            <ol style={{ paddingLeft: '1.5rem' }}>
              {hiddenCandidates.map(renderCandidate)}
            </ol>
          </details>
        )}
      </CardContent>
    </Card>
  );
}

export function WriterFeedbackCard({
  readerFeedback,
  revisionNumber,
}: {
  readerFeedback: WriterCompositionReaderFeedback;
  revisionNumber: number;
}): JSX.Element {
  const renderLines = (lines: string[]) =>
    lines.length === 0 ? (
      <p>なし</p>
    ) : (
      <ul style={{ paddingLeft: '1.5rem', ...wrapAnywhere }}>
        {lines.map((line, index) => (
          <li key={`${index}-${line}`}>{line}</li>
        ))}
      </ul>
    );
  return (
    <Card className="writer-reader-feedback">
      <CardHeader>
        <h2>読者役の感想</h2>
        <p className="writer-composition-source">
          版 {revisionNumber} を書いたときの記録
        </p>
      </CardHeader>
      <CardContent>
        <h3>読むのをやめた文</h3>
        <p style={{ textAlign: 'left', ...wrapAnywhere }}>
          {readerFeedback.stoppedAt ?? '最後まで読んだ'}
        </p>
        <h3>良かった文</h3>
        {renderLines(readerFeedback.likedLines)}
        <h3>要らない文</h3>
        {renderLines(readerFeedback.unneededLines)}
        <h3>持ち帰った学び</h3>
        <p style={{ textAlign: 'left', ...wrapAnywhere }}>
          {readerFeedback.takeaway}
        </p>
        <p>
          面白さ {readerFeedback.interestScore} / 10 ｜ 学び{' '}
          {readerFeedback.learningScore} / 10
        </p>
      </CardContent>
    </Card>
  );
}
