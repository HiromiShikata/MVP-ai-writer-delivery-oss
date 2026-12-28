import { describe, expect, it } from 'vitest';
import { createTestingApp, initialAccounts, signIn } from './testing/app';

describe('REST edge contracts', () => {
  it('keeps the unknown-route response status, content type, and body', async () => {
    const { app } = await createTestingApp();

    const response = await app.request('/api/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.headers.get('Content-Type')).toBe(
      'text/plain; charset=UTF-8',
    );
    expect(await response.text()).toBe('404 Not Found');
  });

  it('keeps malformed JSON as an internal-server-error response', async () => {
    const { app } = await createTestingApp();

    const response = await app.request('/api/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{',
    });

    expect(response.status).toBe(500);
    expect(response.headers.get('Content-Type')).toBe(
      'text/plain; charset=UTF-8',
    );
    expect(await response.text()).toBe('Internal Server Error');
  });

  it('keeps unauthenticated access as the JSON error contract', async () => {
    const { app } = await createTestingApp();

    const response = await app.request('/api/tenants/example-corp/series');

    expect(response.status).toBe(401);
    expect(response.headers.get('Content-Type')).toBe('application/json');
    expect(await response.json()).toEqual({
      error: { code: 'unauthorized', message: 'ログインが必要です' },
    });
  });

  it('keeps session cookie attributes and the invalid credential-reference error', async () => {
    const { app } = await createTestingApp();
    const signInResponse = await app.request('/api/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: initialAccounts.owner.email,
        password: initialAccounts.owner.password,
      }),
    });

    expect(signInResponse.status).toBe(200);
    expect(signInResponse.headers.get('Set-Cookie')).toMatch(
      /^session=[^;]+; HttpOnly; Secure; SameSite=Lax; Path=\/$/,
    );

    const cookie = await signIn(
      app,
      initialAccounts.owner.email,
      initialAccounts.owner.password,
    );
    const channel = await app.request(
      '/api/tenants/example-corp/delivery-channels',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookie,
        },
        body: JSON.stringify({
          name: '試験配信',
          readerDescription: '試験読者',
        }),
      },
    );
    const { id } = (await channel.json()) as { id: string };
    const invalid = await app.request(
      `/api/tenants/example-corp/delivery-channels/${id}/integration`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookie,
        },
        body: JSON.stringify({
          mode: 'push',
          endpointUrl: 'https://delivery.example.test',
          credentialReference: 'OPENAI_API_KEY',
        }),
      },
    );

    expect(invalid.status).toBe(400);
    expect(invalid.headers.get('Content-Type')).toBe('application/json');
    expect(await invalid.json()).toEqual({
      error: {
        code: 'invalidRequest',
        message: 'credentialReferenceはDELIVERY_で始める必要があります',
      },
    });
  });
});
