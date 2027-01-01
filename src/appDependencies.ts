import type { D1Database } from '@cloudflare/workers-types';
import type { Clock } from './domain/usecase/adapter-interface/Clock';
import type { LanguageModel } from './domain/usecase/adapter-interface/LanguageModel';
import type { MailSender } from './domain/usecase/adapter-interface/MailSender';

export type AttemptLimiter = {
  limit(options: { key: string }): Promise<{ success: boolean }>;
};

export type AttemptLimiters = {
  pair?: AttemptLimiter;
  ip?: AttemptLimiter;
};

export type AppDependencies = {
  attemptLimiters?: AttemptLimiters;
  attemptLimitsDisabled?: boolean;
  database: D1Database;
  languageModel: LanguageModel;
  mailSender: MailSender;
  clock: Clock;
  httpClient: typeof fetch;
  appBaseUrl: string;
  secrets: Record<string, string>;
  articleDeliveryEnabled: boolean;
  articleCompositionEnabled: boolean;
  selfSignupEnabled: boolean;
  webOperationMenusEnabled: boolean;
};
