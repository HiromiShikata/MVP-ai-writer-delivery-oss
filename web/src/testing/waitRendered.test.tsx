import { describe, expect, it } from 'vitest';
import { maxRenderTurns, pendingRequests, waitRendered } from './waitRendered';

describe('waitRendered', () => {
  it('returns the value once the query stops failing', async () => {
    let attempts = 0;
    const value = await waitRendered(() => {
      attempts += 1;
      if (attempts < 5) throw new Error('not rendered yet');
      return 'rendered';
    });
    expect(value).toBe('rendered');
    expect(attempts).toBe(5);
  });

  it('fails with the last error after the turn limit', async () => {
    let attempts = 0;
    await expect(
      waitRendered(() => {
        attempts += 1;
        throw new Error(`still missing ${attempts}`);
      }),
    ).rejects.toThrow(`still missing ${maxRenderTurns + 1}`);
    expect(attempts).toBe(maxRenderTurns + 1);
  });

  it('does not count turns while a request is in flight', async () => {
    let attempts = 0;
    pendingRequests.count = 1;
    const value = await waitRendered(() => {
      attempts += 1;
      if (attempts === maxRenderTurns + 50) pendingRequests.count = 0;
      if (attempts <= maxRenderTurns + 50) throw new Error('pending');
      return 'after the request finished';
    });
    expect(value).toBe('after the request finished');
    expect(attempts).toBe(maxRenderTurns + 51);
  });

  it('awaits an async query', async () => {
    const value = await waitRendered(async () => 'async value');
    expect(value).toBe('async value');
  });
});
