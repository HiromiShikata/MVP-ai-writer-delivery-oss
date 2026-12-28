import type { AttemptLimiters } from '../../../appDependencies';

const unknownClientIp = 'unknown';

export const isAttemptRejected = async (
  limiters: AttemptLimiters | undefined,
  request: Request,
  email: string | null,
): Promise<boolean> => {
  if (!limiters) return false;
  const clientIp = request.headers.get('cf-connecting-ip') ?? unknownClientIp;
  const outcomes = await Promise.all([
    limiters.ip?.limit({ key: `ip:${clientIp}` }),
    email === null || !limiters.pair
      ? undefined
      : limiters.pair.limit({
          key: `pair:${clientIp}:${email.trim().toLowerCase()}`,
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
