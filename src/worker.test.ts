import { describe, expect, it } from 'vitest';
import worker from './worker';

describe('worker', () => {
  it('extracts only delivery secrets from an environment', () => {
    expect(
      worker.deliverySecrets({
        DELIVERY_MAIN: '{"host":"delivery.example.test","token":"token"}',
        DELIVERY_NUMBER: 42,
        OPENAI_API_KEY: 'not-a-delivery-secret',
      }),
    ).toEqual({
      DELIVERY_MAIN: '{"host":"delivery.example.test","token":"token"}',
    });
  });
});
