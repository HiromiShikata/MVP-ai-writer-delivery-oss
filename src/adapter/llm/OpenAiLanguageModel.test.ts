import { describe, expect, it, vi } from 'vitest';
import { OpenAiLanguageModel } from './OpenAiLanguageModel';

const request = {
  schemaName: 'article' as const,
  systemPrompt: 'system',
  userPrompt: 'user',
  jsonSchema: { type: 'object' },
};

describe('OpenAI language model adapter', () => {
  it('builds the Responses request and maps output usage', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            output: [
              { content: [{ type: 'output_text', text: '{"title":"記事"}' }] },
            ],
            usage: {
              input_tokens: 11,
              output_tokens: 7,
              input_tokens_details: { cached_tokens: 3 },
            },
          }),
          { status: 200 },
        ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const result = await new OpenAiLanguageModel('key').complete(request);
    expect(result).toEqual({
      output: { title: '記事' },
      model: 'gpt-6.3-astra',
      inputTokens: 11,
      cachedInputTokens: 3,
      outputTokens: 7,
    });
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.openai.com/v1/responses');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({
      Authorization: 'Bearer key',
      'Content-Type': 'application/json',
    });
    expect(JSON.parse(String(init?.body))).toMatchObject({
      model: 'gpt-6.3-astra',
      input: [
        { role: 'system', content: 'system' },
        { role: 'user', content: 'user' },
      ],
      text: { format: { name: 'article', strict: true } },
    });
  });

  it.each([
    [500, 'failure', 'OpenAI request failed: 500: failure'],
    [200, '{}', 'OpenAI response contained no output_text'],
  ] as const)('maps response failure %s', async (status, body, message) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(body, { status })),
    );
    await expect(
      new OpenAiLanguageModel('key').complete(request),
    ).rejects.toThrow(message);
  });
});
