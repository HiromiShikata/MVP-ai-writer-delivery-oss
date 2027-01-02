import { createApp } from './createApp';
import type { AttemptLimiter } from './appDependencies';
import { runScheduledTasksAndNotifyErrors } from './runScheduledTasks';
import { OpenAiLanguageModel } from './adapter/llm/OpenAiLanguageModel';
import { AwsSesMailSender } from './adapter/mail/AwsSesMailSender';
import { attemptLimitsDisabledFor } from './adapter/endpoint/rest/attemptLimit';
import { D1SignupRequestRepository } from './adapter/repository/D1SignupRequestRepository';
const worker = {
  totpEncryptionKey: (env: Record<string, unknown>): string | null =>
    typeof env.TOTP_ENCRYPTION_KEY === 'string' &&
    env.TOTP_ENCRYPTION_KEY !== ''
      ? env.TOTP_ENCRYPTION_KEY
      : null,
  deliverySecrets: (env: Record<string, unknown>) =>
    Object.fromEntries(
      Object.entries(env).filter(
        ([name, value]) =>
          name.startsWith('DELIVERY_') && typeof value === 'string',
      ),
    ) as Record<string, string>,
  async fetch(
    request: Request,
    env: Record<string, unknown>,
    ctx: ExecutionContext,
  ) {
    const app = createApp({
      database: env.DB as D1Database,
      attemptLimiters: {
        pair: env.ATTEMPT_PAIR_RATE_LIMITER as AttemptLimiter | undefined,
        ip: env.ATTEMPT_IP_RATE_LIMITER as AttemptLimiter | undefined,
      },
      attemptLimitsDisabled: attemptLimitsDisabledFor(
        typeof env.ATTEMPT_LIMITS_DISABLED === 'string'
          ? env.ATTEMPT_LIMITS_DISABLED
          : undefined,
        request,
      ),
      languageModel: new OpenAiLanguageModel(String(env.OPENAI_API_KEY)),
      mailSender: new AwsSesMailSender(
        String(env.SES_REGION),
        String(env.SES_ACCESS_KEY_ID),
        String(env.SES_SECRET_ACCESS_KEY),
        String(env.MAIL_FROM),
      ),
      clock: { now: () => new Date() },
      httpClient: (input, init) => fetch(input, init),
      appBaseUrl: String(env.APP_BASE_URL),
      secrets: worker.deliverySecrets(env),
      articleDeliveryEnabled: env.ARTICLE_DELIVERY_ENABLED === 'true',
      selfSignupEnabled: env.SELF_SIGNUP_ENABLED === 'true',
      accountSecurityEnabled: env.ACCOUNT_SECURITY_ENABLED === 'true',
      totpEncryptionKey: worker.totpEncryptionKey(env),
      operatorNotificationEmail: String(env.OPERATOR_NOTIFICATION_EMAIL ?? ''),
    });
    return app.fetch(request, env, ctx);
  },
  async scheduled(
    event: ScheduledEvent,
    env: Record<string, unknown>,
    ctx: ExecutionContext,
  ) {
    void ctx;
    await runScheduledTasksAndNotifyErrors(
      {
        database: env.DB as D1Database,
        languageModel: new OpenAiLanguageModel(String(env.OPENAI_API_KEY)),
        mailSender: new AwsSesMailSender(
          String(env.SES_REGION),
          String(env.SES_ACCESS_KEY_ID),
          String(env.SES_SECRET_ACCESS_KEY),
          String(env.MAIL_FROM),
        ),
        clock: { now: () => new Date() },
        httpClient: (input, init) => fetch(input, init),
        appBaseUrl: String(env.APP_BASE_URL),
        secrets: worker.deliverySecrets(env),
        articleDeliveryEnabled: env.ARTICLE_DELIVERY_ENABLED === 'true',
        selfSignupEnabled: env.SELF_SIGNUP_ENABLED === 'true',
        accountSecurityEnabled: env.ACCOUNT_SECURITY_ENABLED === 'true',
        totpEncryptionKey: worker.totpEncryptionKey(env),
        signupRequestRepository: new D1SignupRequestRepository(
          env.DB as D1Database,
        ),
        operatorNotificationEmail: String(
          env.OPERATOR_NOTIFICATION_EMAIL ?? '',
        ),
      },
      new Date(event.scheduledTime),
    );
  },
};
export default worker;
