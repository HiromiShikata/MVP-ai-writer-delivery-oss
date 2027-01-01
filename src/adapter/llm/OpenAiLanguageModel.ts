import type { LanguageModel } from '../../domain/usecase/adapter-interface/LanguageModel';

export class OpenAiLanguageModel implements LanguageModel {
  public constructor(
    private readonly apiKey: string,
    private readonly timeoutMilliseconds = 300_000,
  ) {}

  async complete(
    request: Parameters<LanguageModel['complete']>[0],
  ): Promise<Awaited<ReturnType<LanguageModel['complete']>>> {
    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(this.timeoutMilliseconds),
      body: JSON.stringify({
        model: 'gpt-6.3-astra',
        input: [
          { role: 'system', content: request.systemPrompt },
          { role: 'user', content: request.userPrompt },
        ],
        reasoning: { effort: request.reasoningEffort ?? 'low' },
        text: {
          format: {
            type: 'json_schema',
            name: request.schemaName,
            schema: request.jsonSchema,
            strict: true,
          },
        },
      }),
    });
    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(
        `OpenAI request failed: ${response.status}: ${errorBody}`,
      );
    }
    const body = (await response.json()) as {
      output?: Array<{
        content?: Array<{ type?: string; text?: string }>;
      }>;
      usage?: {
        input_tokens?: number;
        output_tokens?: number;
        input_tokens_details?: { cached_tokens?: number };
      };
    };
    const outputText = body.output
      ?.flatMap((item) => item.content ?? [])
      .find((item) => item.type === 'output_text')?.text;
    if (!outputText)
      throw new Error('OpenAI response contained no output_text');
    return {
      output: JSON.parse(outputText),
      model: 'gpt-6.3-astra',
      inputTokens: body.usage?.input_tokens ?? 0,
      cachedInputTokens: body.usage?.input_tokens_details?.cached_tokens ?? 0,
      outputTokens: body.usage?.output_tokens ?? 0,
    };
  }
}
