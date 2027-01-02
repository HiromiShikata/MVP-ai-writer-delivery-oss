import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TotpEnrollmentPanel } from './TotpEnrollmentPanel';

const qrSvg = '<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>';

afterEach(() => {
  cleanup();
});

describe('TotpEnrollmentPanel', () => {
  it('shows the QR code as an image and never as inline markup', () => {
    render(
      <TotpEnrollmentPanel
        qrSvg={qrSvg}
        code=""
        onCodeChange={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );
    const image = screen.getByRole('img', {
      name: '認証アプリ登録用のQRコード',
    });
    expect(image.getAttribute('src')).toBe(
      `data:image/svg+xml,${encodeURIComponent(qrSvg)}`,
    );
    expect(document.querySelector('svg')).toBeNull();
  });

  it('asks for the six-digit code and submits the form', () => {
    const onSubmit = vi.fn((event: { preventDefault: () => void }) =>
      event.preventDefault(),
    );
    render(
      <TotpEnrollmentPanel
        qrSvg={qrSvg}
        code="123456"
        onCodeChange={vi.fn()}
        onSubmit={onSubmit}
      />,
    );
    expect(screen.getByLabelText('認証コード')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '登録を完了する' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('shows the error and disables submission while submitting', () => {
    render(
      <TotpEnrollmentPanel
        qrSvg={qrSvg}
        code="123456"
        onCodeChange={vi.fn()}
        onSubmit={vi.fn()}
        error="認証コードが違います"
        submitting
      />,
    );
    expect(screen.getByText('認証コードが違います')).toBeTruthy();
    const button = screen.getByRole('button', { name: '登録を完了する' });
    expect((button as HTMLButtonElement).disabled).toBe(true);
  });
});
