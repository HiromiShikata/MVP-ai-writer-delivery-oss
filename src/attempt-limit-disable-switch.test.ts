import { describe, expect, it } from 'vitest';
import { attemptLimitsDisabledFor } from './adapter/endpoint/rest/attemptLimit';

describe('attempt limit disable switch', () => {
  it('is honoured for a local development host', () => {
    expect(
      attemptLimitsDisabledFor(
        'true',
        new Request('http://localhost:8787/api/login'),
      ),
    ).toBe(true);
    expect(
      attemptLimitsDisabledFor(
        'true',
        new Request('http://127.0.0.1:8787/api/login'),
      ),
    ).toBe(true);
  });

  it('is ignored for a deployed host even when the variable is true', () => {
    expect(
      attemptLimitsDisabledFor(
        'true',
        new Request('https://writer.example.test/api/login'),
      ),
    ).toBe(false);
  });

  it('is off unless the variable is exactly true', () => {
    expect(
      attemptLimitsDisabledFor(
        undefined,
        new Request('http://localhost:8787/'),
      ),
    ).toBe(false);
    expect(
      attemptLimitsDisabledFor('false', new Request('http://localhost:8787/')),
    ).toBe(false);
  });
});
