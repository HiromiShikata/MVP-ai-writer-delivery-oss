import type { AppDependencies } from '../../../appDependencies';

const unknownClientIp = 'unknown';

export const isAttemptRejected = async (
  dependencies: Pick<
    AppDependencies,
    'attemptLimiters' | 'attemptLimitRequired'
  >,
  request: Request,
  email: string | null,
): Promise<boolean> => {
  const limiters = dependencies.attemptLimiters;
  const required = dependencies.attemptLimitRequired === true;
  const pairLimiter = email === null ? undefined : limiters?.pair;
  if (required && (!limiters?.ip || (email !== null && !pairLimiter)))
    throw new Error(
      'Attempt limit binding is not configured in this environment',
    );
  if (!limiters) return false;
  const clientIp = request.headers.get('cf-connecting-ip') ?? unknownClientIp;
  const outcomes = await Promise.all([
    limiters.ip?.limit({ key: `ip:${clientIp}` }),
    pairLimiter?.limit({
      key: `pair:${clientIp}:${(email ?? '').trim().toLowerCase()}`,
    }),
  ]);
  return outcomes.some((outcome) => outcome?.success === false);
};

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
