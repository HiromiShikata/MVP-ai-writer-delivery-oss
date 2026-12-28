export type LanguageSchemaName =
  'styleGuide' | 'seriesPlan' | 'article' | 'review';
export interface LanguageModel {
  complete(request: {
    schemaName: LanguageSchemaName;
    systemPrompt: string;
    userPrompt: string;
    jsonSchema: Record<string, unknown>;
  }): Promise<{
    output: unknown;
    model: string;
    inputTokens: number;
    cachedInputTokens: number;
    outputTokens: number;
  }>;
}
