import { join } from 'node:path';
import { experimental_readRawConfig } from 'wrangler';
import { describe, expect, it } from 'vitest';
import { createTestingApp, initialAccounts } from './testing/app';
import worker from './worker';

const executionContext = {
  waitUntil: () => undefined,
  passThroughOnException: () => undefined,
} as unknown as ExecutionContext;

const loginRequest = (origin = 'https://writer.example.test') =>
  new Request(`${origin}/api/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: initialAccounts.owner.email,
      password: 'wrong-password-for-configuration-test',
    }),
  });

describe('attempt limit configuration of the deployed Worker', () => {
  it('refuses attempt-limited entry points with 503 when the bindings are not configured', async () => {
    const context = await createTestingApp();

    const response = await worker.fetch(
      loginRequest(),
      {
        DB: context.dependencies.database,
        ARTICLE_DELIVERY_ENABLED: 'true',
        APP_BASE_URL: 'https://writer.example.test',
      },
      executionContext,
    );

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      error: { code: 'attempt_limit_unavailable' },
    });
  });

  it('runs without attempt limits only when the local development setting is given', async () => {
    const context = await createTestingApp();

    const response = await worker.fetch(
      loginRequest('http://localhost:8787'),
      {
        DB: context.dependencies.database,
        ARTICLE_DELIVERY_ENABLED: 'true',
        APP_BASE_URL: 'https://writer.example.test',
        ATTEMPT_LIMITS_DISABLED: 'true',
      },
      executionContext,
    );

    expect(response.status).toBe(401);
  });

  it('declares both rate limit bindings in the production configuration, and no local disable setting', async () => {
    const { rawConfig: config } = experimental_readRawConfig({
      config: join(process.cwd(), 'wrangler.toml'),
    });

    expect(config.ratelimits).toEqual([
      {
        name: 'ATTEMPT_PAIR_RATE_LIMITER',
        namespace_id: '9400101',
        simple: { limit: 10, period: 60 },
      },
      {
        name: 'ATTEMPT_IP_RATE_LIMITER',
        namespace_id: '9400102',
        simple: { limit: 60, period: 60 },
      },
    ]);
    expect(config.vars?.ATTEMPT_LIMITS_DISABLED).toBeUndefined();
  });
});
