export type LanguageSchemaName =
  | 'styleGuide'
  | 'seriesPlan'
  | 'article'
  | 'review'
  | 'compositionPlan'
  | 'compositionVote'
  | 'compositionSubjects'
  | 'compositionDraft'
  | 'compositionReading'
  | 'compositionFinish'
  | 'compositionGrounding';
export type LanguageReasoningEffort = 'low' | 'medium' | 'high';
export interface LanguageModel {
  complete(request: {
    schemaName: LanguageSchemaName;
    systemPrompt: string;
    userPrompt: string;
    jsonSchema: Record<string, unknown>;
    reasoningEffort?: LanguageReasoningEffort;
  }): Promise<{
    output: unknown;
    model: string;
    inputTokens: number;
    cachedInputTokens: number;
    outputTokens: number;
  }>;
}
