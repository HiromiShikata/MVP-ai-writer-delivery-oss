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
}: {
  tenantSlug: string;
  writer: WriterReaderPanelWriter | null;
  styleGuide: WriterReaderPanelStyleGuide;
  channels: WriterReaderPanelChannel[];
  isCurrentSettings?: boolean;
  composition?: WriterComposition | null;
}): JSX.Element {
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
      {composition && (
        <WriterSubjectCard
          subjectCandidates={composition.subjectCandidates}
          selectedSubject={composition.selectedSubject}
          selectionReason={composition.selectionReason}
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
                headers={['項目', '方針', '本文の引用']}
                rows={styleGuide.items.map((item) => [
                  item.aspect,
                  item.policy,
                  item.quote,
                ])}
              />
            </>
          ) : (
            <p>ライタースタイルガイドはありません</p>
          )}
        </CardContent>
      </Card>
      {composition && (
        <WriterFeedbackCard readerFeedback={composition.readerFeedback} />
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
