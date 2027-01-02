import { useState } from 'react';
import { Button } from './ui';
import { recoveryCodesText } from '../lib/recoveryCodeText';

async function copyText(text: string): Promise<void> {
  await navigator.clipboard.writeText(text);
}

function downloadText(fileName: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

export function RecoveryCodesPanel({
  recoveryCodes,
  onDone,
  doneLabel = '完了',
}: {
  recoveryCodes: string[];
  onDone?: () => void;
  doneLabel?: string;
}): JSX.Element {
  const text = recoveryCodesText(recoveryCodes);
  const [copyStatus, setCopyStatus] = useState('');
  return (
    <section className="recovery-codes">
      <h2>回復コード</h2>
      <p className="field-error">この回復コードは一度だけ表示されます</p>
      <ol className="recovery-codes-list">
        {recoveryCodes.map((code) => (
          <li key={code}>
            <code>{code}</code>
          </li>
        ))}
      </ol>
      <div className="recovery-codes-actions">
        <Button
          type="button"
          onClick={() => {
            copyText(text).then(
              () => setCopyStatus('コピーしました'),
              () => setCopyStatus('コピーできませんでした'),
            );
          }}
        >
          コピー
        </Button>
        <Button
          type="button"
          onClick={() => downloadText('recovery-codes.txt', text)}
        >
          テキストファイルをダウンロード
        </Button>
        {copyStatus && <span role="status">{copyStatus}</span>}
      </div>
      {onDone && (
        <Button variant="primary" type="button" onClick={onDone}>
          {doneLabel}
        </Button>
      )}
    </section>
  );
}
