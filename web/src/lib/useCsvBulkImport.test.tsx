import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCsvBulkImport } from './useCsvBulkImport';
import { waitRendered } from '../testing/waitRendered';

type ImportRow = {
  line: number;
  value: string;
  outcome: { kind: 'create' | 'update' | 'error'; message?: string };
};

const response = (rows: ImportRow[], committed = false) =>
  new Response(
    JSON.stringify({
      committed,
      rows,
      createdCount: committed ? 1 : 0,
      updatedCount: 0,
      errorCount: 0,
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useCsvBulkImport', () => {
  it('previews and commits CSV text with the corresponding commit flag', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        response([{ line: 2, value: 'first', outcome: { kind: 'create' } }]),
      )
      .mockResolvedValueOnce(response([], true));
    vi.stubGlobal('fetch', fetchMock);
    const onRegistered = vi.fn();
    const { result } = renderHook(() =>
      useCsvBulkImport<ImportRow>(
        '/api/tenants/example-corp/items/csv-import',
        (row) => ({
          line: row.line,
          summary: row.value,
          status: row.outcome.kind,
          message: row.outcome.message ?? '',
        }),
        onRegistered,
      ),
    );

    await act(async () => {
      await result.current.selectFile(new File(['value\nfirst'], 'items.csv'));
    });
    expect(result.current.previewRows).toEqual([
      { line: 2, summary: 'first', status: 'create', message: '' },
    ]);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toEqual({
      csvText: 'value\nfirst',
      commit: false,
    });

    await act(async () => {
      await result.current.commit();
    });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body as string)).toEqual({
      csvText: 'value\nfirst',
      commit: true,
    });
    expect(onRegistered).toHaveBeenCalledOnce();
  });

  it.each([
    [
      'server error',
      new Response(JSON.stringify({ error: { message: 'CSV が不正です' } }), {
        status: 400,
      }),
      'CSV が不正です',
    ],
  ])(
    'exposes an error instead of rows when %s',
    async (_caseName, failedResponse, message) => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(failedResponse));
      const { result } = renderHook(() =>
        useCsvBulkImport<ImportRow>(
          '/api/items/csv-import',
          (row) => ({
            line: row.line,
            summary: row.value,
            status: row.outcome.kind,
            message: row.outcome.message ?? '',
          }),
          vi.fn(),
        ),
      );

      await act(async () => {
        await result.current.selectFile(new File(['broken'], 'items.csv'));
      });
      await waitRendered(() =>
        expect(result.current.errorMessage).toBe(message),
      );
      expect(result.current.previewRows).toBeNull();
    },
  );
});
