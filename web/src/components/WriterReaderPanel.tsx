import { Card, CardContent, CardHeader, Table } from './ui';
import {
  WriterFeedbackCard,
  WriterSubjectCard,
  type WriterComposition,
} from './WriterCompositionCards';

export type WriterReaderPanelWriter = {
  id: string;
  name: string;
  persona: string;
};

export type WriterReaderPanelStyleGuide = {
  version: number;
  status: 'draft' | 'confirmed';
  items: { aspect: string; policy: string; quote: string }[];
} | null;

export type WriterReaderPanelChannel = {
  name: string;
  readerDescription: string;
};

export function WriterReaderPanel({
  tenantSlug,
  writer,
  styleGuide,
  channels,
  isCurrentSettings = false,
  composition = null,
  compositionRevisionNumber = null,
}: {
  tenantSlug: string;
  writer: WriterReaderPanelWriter | null;
  styleGuide: WriterReaderPanelStyleGuide;
  channels: WriterReaderPanelChannel[];
  isCurrentSettings?: boolean;
  composition?: WriterComposition | null;
  compositionRevisionNumber?: number | null;
}): JSX.Element {
  const styleGuideHasQuote =
    styleGuide?.items.some((item) => item.quote.trim() !== '') ?? false;
  const styleGuideHeaders = styleGuideHasQuote
    ? ['項目', '方針', '本文の引用']
    : ['項目', '方針'];
  return (
    <>
      {isCurrentSettings && <p>今の設定（この版の設定は保存されていません）</p>}
      <Card>
        <CardHeader>
          <h2>ライター</h2>
        </CardHeader>
        <CardContent>
          {writer ? (
            <>
              <p>
                <a href={`/${tenantSlug}/writers/${writer.id}`}>
                  {writer.name}
                </a>
              </p>
              <p style={{ whiteSpace: 'pre-line' }}>{writer.persona}</p>
            </>
          ) : (
            <p>ライターはありません</p>
          )}
        </CardContent>
      </Card>
      {composition && compositionRevisionNumber !== null && (
        <WriterSubjectCard
          subjectCandidates={composition.subjectCandidates}
          selectedSubject={composition.selectedSubject}
          finishedSubject={composition.finishedSubject ?? null}
          selectionReason={composition.selectionReason}
          revisionNumber={compositionRevisionNumber}
        />
      )}
      <Card className="writer-reader-style-guide">
        <CardHeader>
          <h2>ライタースタイルガイド</h2>
        </CardHeader>
        <CardContent>
          {styleGuide ? (
            <>
              <h3>版 {styleGuide.version}</h3>
              <Table
                className="style-guide-table"
                headers={styleGuideHeaders}
                rows={styleGuide.items.map((item) =>
                  styleGuideHasQuote
                    ? [item.aspect, item.policy, item.quote]
                    : [item.aspect, item.policy],
                )}
              />
            </>
          ) : (
            <p>ライタースタイルガイドはありません</p>
          )}
        </CardContent>
      </Card>
      {composition && compositionRevisionNumber !== null && (
        <WriterFeedbackCard
          readerFeedback={composition.readerFeedback}
          revisionNumber={compositionRevisionNumber}
        />
      )}
      <Card>
        <CardHeader>
          <h2>読者</h2>
        </CardHeader>
        <CardContent>
          {channels.length === 0 ? (
            <p>配信先はありません</p>
          ) : (
            channels.map((channel, index) => (
              <div key={`${channel.name}-${index}`}>
                <h3>{channel.name}</h3>
                <p>{channel.readerDescription}</p>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </>
  );
}
