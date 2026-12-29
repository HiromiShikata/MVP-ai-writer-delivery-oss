import { describe, expect, it } from 'vitest';
import { deliveryLateCutoff } from './Delivery';

describe('deliveryLateCutoff', () => {
  it.each([
    ['2026-12-28T10:00:00.000Z', '2026-12-28T09:00:00.000Z'],
    ['2026-12-28T00:30:00.000Z', '2026-12-27T23:30:00.000Z'],
    ['2026-01-01T00:00:00.000Z', '2025-12-31T23:00:00.000Z'],
  ])(
    'returns the instant 60 minutes before %s as %s',
    (now, expectedCutoff) => {
      expect(deliveryLateCutoff(new Date(now))).toBe(expectedCutoff);
    },
  );
});
