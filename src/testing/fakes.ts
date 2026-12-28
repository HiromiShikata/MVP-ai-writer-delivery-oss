import type { Clock } from '../domain/usecase/adapter-interface/Clock';
import type { LanguageModel } from '../domain/usecase/adapter-interface/LanguageModel';
import type { MailSender } from '../domain/usecase/adapter-interface/MailSender';

export class FakeClock implements Clock {
  private currentDate: Date;
  constructor(initialDate = '2026-12-24T00:00:00.000Z') {
    this.currentDate = new Date(initialDate);
  }
  now(): Date {
    return new Date(this.currentDate);
  }
  advance(minutes: number): void {
    this.currentDate = new Date(this.currentDate.getTime() + minutes * 60_000);
  }
}

export class FakeMailSender implements MailSender {
  readonly sent: Array<{ to: string; subject: string; text: string }> = [];
  async send(mail: {
    to: string;
    subject: string;
    text: string;
  }): Promise<void> {
    this.sent.push(mail);
  }
}

export class FakeLanguageModel implements LanguageModel {
  readonly requests: Array<Parameters<LanguageModel['complete']>[0]> = [];
  constructor(
    private readonly outputs: Partial<
      Record<
        'styleGuide' | 'seriesPlan' | 'article' | 'review',
        unknown | unknown[]
      >
    > = {},
  ) {}
  async complete(
    request: Parameters<LanguageModel['complete']>[0],
  ): Promise<Awaited<ReturnType<LanguageModel['complete']>>> {
    this.requests.push(request);
    const schemaName = request.schemaName as
      'styleGuide' | 'seriesPlan' | 'article' | 'review';
    const configured = this.outputs[schemaName];
    const requestCount = this.requests.filter(
      (item) => (item as { schemaName: string }).schemaName === schemaName,
    ).length;
    const output = Array.isArray(configured)
      ? (configured[Math.min(requestCount - 1, configured.length - 1)] ?? {})
      : (configured ?? {});
    return {
      output,
      model: 'fake-model',
      inputTokens: 10,
      cachedInputTokens: 0,
      outputTokens: 20,
    };
  }
}

export class RecordingHttpClient {
  readonly requests: Request[] = [];
  constructor(
    private readonly responses: Response[] = [
      new Response('{}', {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    ],
  ) {}
  fetch = async (
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> => {
    this.requests.push(new Request(input, init));
    return (
      this.responses[
        Math.min(this.requests.length - 1, this.responses.length - 1)
      ] ?? new Response('{}', { status: 200 })
    ).clone();
  };
}
