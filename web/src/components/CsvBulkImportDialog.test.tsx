import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, inject, it, vi } from 'vitest';
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CsvBulkImportDialog } from './CsvBulkImportDialog';

const baseProps = {
  open: true,
  title: 'CSV で一括登録',
  formatDescription: '見出しを確認してください',
  errorMessage: null,
  committedMessage: null,
  busy: false,
  onFileSelect: vi.fn(),
  onCommit: vi.fn(),
  onClose: vi.fn(),
};

afterEach(cleanup);

describe('CsvBulkImportDialog', () => {
  it('shows each preview row with its status and keeps registration disabled when nothing can be registered', () => {
    render(
      <CsvBulkImportDialog
        {...baseProps}
        canCommit={false}
        previewRows={[
          {
            line: 2,
            summary: 'a@example.test',
            status: 'error',
            message: 'エラー理由',
          },
        ]}
      />,
    );
    expect(screen.getByText('a@example.test')).toBeTruthy();
    expect(screen.getByText('エラー')).toBeTruthy();
    expect(screen.getByText('エラー理由')).toBeTruthy();
    const button = screen.getByRole('button', {
      name: '登録する',
    }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
  });

  it('enables registration when at least one row can be registered', () => {
    render(
      <CsvBulkImportDialog
        {...baseProps}
        canCommit
        previewRows={[
          {
            line: 2,
            summary: 'b@example.test',
            status: 'create',
            message: '新規に招待します',
          },
        ]}
      />,
    );
    const button = screen.getByRole('button', {
      name: '登録する',
    }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
  });

  it('shows the header error as an alert', () => {
    render(
      <CsvBulkImportDialog
        {...baseProps}
        canCommit={false}
        errorMessage="1 行目が不正です"
      />,
    );
    expect(screen.getByRole('alert').textContent).toBe('1 行目が不正です');
  });

  it('keeps the window, its buttons and its result inside a 390px and a 320px screen', async () => {
    const longEmail = 'member-spmy7ogq2q1@example-corp.invalid';
    render(
      <CsvBulkImportDialog
        {...baseProps}
        canCommit={true}
        busy={false}
        previewRows={Array.from({ length: 8 }, (_, index) => ({
          line: index + 2,
          summary: `${longEmail} / Owner`,
          status: 'error' as const,
          message: 'CSV 内でメールアドレスが重複しています',
        }))}
        errorMessage={null}
        committedMessage="1 件を新規に登録し、0 件を更新しました。エラーの 2 件は登録していません"
      />,
    );
    const css = await readFile(
      join(process.cwd(), 'web/src/styles/app.css'),
      'utf8',
    );
    const markup = document.body.innerHTML;
    const browser = await chromium.connect(inject('browserWsEndpoint'));
    try {
      for (const width of [390, 320]) {
        const page = await browser.newPage({
          viewport: { width, height: 844 },
        });
        await page.setContent(
          `<style>${css}</style><div id="root"><div class="csv-bulk-import">${markup}</div></div>`,
        );
        const measured = await page.evaluate(() => {
          const dialog = document.querySelector('.dialog') as HTMLElement;
          const buttons = Array.from(
            document.querySelectorAll('.dialog-actions button'),
          ) as HTMLElement[];
          const status = document.querySelector(
            '[role="status"]',
          ) as HTMLElement;
          const before = {
            dialogOverflowX: dialog.scrollWidth > dialog.clientWidth,
            pageOverflowX:
              document.documentElement.scrollWidth > window.innerWidth,
            dialogRight: dialog.getBoundingClientRect().right,
            dialogScrollable: dialog.scrollHeight > dialog.clientHeight,
          };
          dialog.scrollTop = dialog.scrollHeight;
          const after = {
            buttonsBottom: buttons.map(
              (button) => button.getBoundingClientRect().bottom,
            ),
            statusBottom: status.getBoundingClientRect().bottom,
            viewportHeight: window.innerHeight,
            dialogRight: dialog.getBoundingClientRect().right,
            dialogTop: dialog.getBoundingClientRect().top,
          };
          return { ...before, ...after, viewportWidth: window.innerWidth };
        });
        expect(measured.dialogOverflowX).toBe(false);
        expect(measured.pageOverflowX).toBe(false);
        expect(measured.dialogRight).toBeLessThanOrEqual(width);
        expect(measured.dialogTop).toBeGreaterThanOrEqual(0);
        expect(measured.dialogScrollable).toBe(true);
        for (const bottom of measured.buttonsBottom) {
          expect(bottom).toBeLessThanOrEqual(measured.viewportHeight);
        }
        expect(measured.statusBottom).toBeLessThanOrEqual(
          measured.viewportHeight,
        );
        await page.close();
      }
    } finally {
      await browser.close();
    }
  });
});
