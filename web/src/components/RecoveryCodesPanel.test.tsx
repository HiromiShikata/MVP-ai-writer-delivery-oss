import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RecoveryCodesPanel } from './RecoveryCodesPanel';
import { waitRendered } from '../testing/waitRendered';

const codes = ['AAAA-BBBB-CCCC-DDDD', 'EEEE-FFFF-GGGG-HHHH'];

beforeEach(() => {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn(async () => undefined) },
  });
  URL.createObjectURL = vi.fn(() => 'blob:recovery-codes');
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('RecoveryCodesPanel', () => {
  it('lists every code and says the codes are shown only once', () => {
    render(<RecoveryCodesPanel recoveryCodes={codes} />);
    for (const code of codes) expect(screen.getByText(code)).toBeTruthy();
    expect(screen.getByText(/一度だけ表示/)).toBeTruthy();
  });

  it('copies the codes, one per line, to the clipboard', async () => {
    render(<RecoveryCodesPanel recoveryCodes={codes} />);
    fireEvent.click(screen.getByRole('button', { name: 'コピー' }));
    await waitRendered(() =>
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
        `${codes.join('\n')}\n`,
      ),
    );
  });

  it('downloads the codes as a text file', async () => {
    render(<RecoveryCodesPanel recoveryCodes={codes} />);
    fireEvent.click(
      screen.getByRole('button', { name: 'テキストファイルをダウンロード' }),
    );
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    const blob = vi.mocked(URL.createObjectURL).mock.calls[0]?.[0] as Blob;
    expect(await blob.text()).toBe(`${codes.join('\n')}\n`);
  });

  it('calls onDone from the completion button', () => {
    const onDone = vi.fn();
    render(
      <RecoveryCodesPanel
        recoveryCodes={codes}
        onDone={onDone}
        doneLabel="次へ"
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '次へ' }));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('says the copy failed when the clipboard is unavailable', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: undefined,
    });
    render(<RecoveryCodesPanel recoveryCodes={codes} />);
    fireEvent.click(screen.getByRole('button', { name: 'コピー' }));
    expect(
      await waitRendered(() => screen.getByRole('status')),
    ).toHaveTextContent('コピーできませんでした');
  });
});
