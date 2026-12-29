import type { AppDependencies } from '../../../appDependencies';

const unknownClientIp = 'unknown';

export class AttemptLimitUnavailableError extends Error {
  constructor() {
    super('Attempt limit bindings are not configured for this request');
  }
}

export const isAttemptRejected = async (
  dependencies: Pick<
    AppDependencies,
    'attemptLimiters' | 'attemptLimitsDisabled'
  >,
  request: Request,
  email: string | null,
): Promise<boolean> => {
  if (dependencies.attemptLimitsDisabled === true) return false;
  const limiters = dependencies.attemptLimiters;
  const pairLimiter = email === null ? undefined : limiters?.pair;
  if (!limiters?.ip || (email !== null && !pairLimiter))
    throw new AttemptLimitUnavailableError();
  const clientIp = request.headers.get('cf-connecting-ip') ?? unknownClientIp;
  const outcomes = await Promise.all([
    limiters.ip.limit({ key: `ip:${clientIp}` }),
    pairLimiter?.limit({
      key: `pair:${clientIp}:${(email ?? '').trim().toLowerCase()}`,
    }),
  ]);
  return outcomes.some((outcome) => outcome?.success === false);
};

export const attemptLimitUnavailableResponse = () =>
  new Response(
    JSON.stringify({
      error: {
        code: 'attempt_limit_unavailable',
        message: 'このリクエストは現在受け付けられません',
      },
    }),
    { status: 503, headers: { 'Content-Type': 'application/json' } },
  );

export const rateLimitedResponse = () =>
  new Response(
    JSON.stringify({
      error: {
        code: 'rate_limited',
        message: 'リクエストが多すぎます。しばらくしてから再度お試しください',
      },
    }),
    {
      status: 429,
      headers: { 'Content-Type': 'application/json', 'Retry-After': '60' },
    },
  );

const localDevelopmentHostnames = new Set(['localhost', '127.0.0.1', '[::1]']);

export const attemptLimitsDisabledFor = (
  disabledSetting: string | undefined,
  request: Request,
): boolean =>
  disabledSetting === 'true' &&
  localDevelopmentHostnames.has(new URL(request.url).hostname);
