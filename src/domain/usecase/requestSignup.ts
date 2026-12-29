import {
  legalDocumentKinds,
  type LegalDocumentKind,
} from '../entity/LegalDocument';
import type {
  SignupConsentVersions,
  SignupRequest,
} from '../entity/SignupRequest';
import type { Clock } from './adapter-interface/Clock';
import type { LegalDocumentRepository } from './adapter-interface/repository/LegalDocumentRepository';
import type { SignupRequestRepository } from './adapter-interface/repository/SignupRequestRepository';
import type { MailSender } from './adapter-interface/MailSender';
import { getCurrentLegalDocument } from './getCurrentLegalDocument';

export type SignupRequestInput = {
  email: string;
  ownerName: string;
  tenantName: string;
  password: string;
  consent: SignupConsentVersions;
};

export type RequestSignupRateLimitReason =
  'repeat_interval' | 'daily_limit' | 'client_limit';

export type RequestSignupResult =
  | { kind: 'accepted' }
  | { kind: 'invalid_request' }
  | { kind: 'legal_document_version_changed' }
  | {
      kind: 'rate_limited';
      reason: RequestSignupRateLimitReason;
      dailyLimitRetryAt?: string;
    };

export const signupLinkValidityMilliseconds = 24 * 60 * 60 * 1000;
export const signupPasswordMinimumLength = 12;
export const signupRequestRepeatIntervalMilliseconds = 10 * 60 * 1000;
export const signupRequestDailyLimitWindowMilliseconds = 24 * 60 * 60 * 1000;
export const signupRequestDailyLimitPerEmail = 5;
export const signupLimitWindowMilliseconds = 60 * 60 * 1000;
export const signupRequestLimitPerClientIp = 10;

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const consentVersionKeys: Record<
  LegalDocumentKind,
  keyof SignupConsentVersions
> = {
  terms_of_service: 'termsOfServiceVersion',
  privacy_policy: 'privacyPolicyVersion',
  specified_commercial_transactions: 'specifiedCommercialTransactionsVersion',
};

const isNonEmptyText = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

const isPositiveInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0;

export const parseSignupRequestInput = (
  body: Record<string, unknown>,
): SignupRequestInput | null => {
  const consent = body.consent;
  if (
    typeof consent !== 'object' ||
    consent === null ||
    !isNonEmptyText(body.email) ||
    !emailPattern.test(body.email.trim()) ||
    !isNonEmptyText(body.ownerName) ||
    !isNonEmptyText(body.tenantName) ||
    typeof body.password !== 'string' ||
    body.password.length < signupPasswordMinimumLength
  )
    return null;
  const versions = consent as Record<string, unknown>;
  const { termsOfServiceVersion, privacyPolicyVersion } = versions;
  const specifiedCommercialTransactionsVersion =
    versions.specifiedCommercialTransactionsVersion;
  if (
    !isPositiveInteger(termsOfServiceVersion) ||
    !isPositiveInteger(privacyPolicyVersion) ||
    !isPositiveInteger(specifiedCommercialTransactionsVersion)
  )
    return null;
  return {
    email: body.email.trim(),
    ownerName: body.ownerName.trim(),
    tenantName: body.tenantName.trim(),
    password: body.password,
    consent: {
      termsOfServiceVersion,
      privacyPolicyVersion,
      specifiedCommercialTransactionsVersion,
    },
  };
};

const countSignupRequestsSince = (
  repository: SignupRequestRepository,
  email: string,
  windowMilliseconds: number,
  now: Date,
): Promise<number> =>
  repository.countSignupRequestsByEmailRequestedAfter(
    email,
    new Date(now.getTime() - windowMilliseconds).toISOString(),
  );

const saveSignupRequestWithAdmission = async (
  repository: SignupRequestRepository,
  request: SignupRequest,
  now: Date,
): Promise<RequestSignupRateLimitReason | null> => {
  if (repository.admitSignupRequest) {
    const result = await repository.admitSignupRequest(request, {
      repeatRequestedAfter: new Date(
        now.getTime() - signupRequestRepeatIntervalMilliseconds,
      ).toISOString(),
      dailyRequestedAfter: new Date(
        now.getTime() - signupRequestDailyLimitWindowMilliseconds,
      ).toISOString(),
      clientRequestedAfter: new Date(
        now.getTime() - signupLimitWindowMilliseconds,
      ).toISOString(),
    });
    return result === 'admitted' ? null : result;
  }

  const repeatCount = await countSignupRequestsSince(
    repository,
    request.email,
    signupRequestRepeatIntervalMilliseconds,
    now,
  );
  if (repeatCount > 0) return 'repeat_interval';
  const dailyCount = await countSignupRequestsSince(
    repository,
    request.email,
    signupRequestDailyLimitWindowMilliseconds,
    now,
  );
  if (dailyCount >= signupRequestDailyLimitPerEmail) return 'daily_limit';
  const clientRequestCount =
    await repository.countSignupRequestsByClientIpRequestedAfter(
      request.clientIp,
      new Date(now.getTime() - signupLimitWindowMilliseconds).toISOString(),
    );
  if (clientRequestCount >= signupRequestLimitPerClientIp)
    return 'client_limit';
  await repository.saveSignupRequest(request);
  return null;
};

const rateLimitedResult = async (
  repository: SignupRequestRepository,
  reason: RequestSignupRateLimitReason,
  email: string,
  now: Date,
): Promise<RequestSignupResult> => {
  if (
    reason !== 'daily_limit' ||
    !repository.findEarliestSignupRequestRequestedAfter
  )
    return { kind: 'rate_limited', reason };
  const earliestRequestedAt =
    await repository.findEarliestSignupRequestRequestedAfter(
      email,
      new Date(
        now.getTime() - signupRequestDailyLimitWindowMilliseconds,
      ).toISOString(),
    );
  if (earliestRequestedAt === null)
    throw new Error(
      'Daily signup limit was rejected without an earliest request',
    );
  return {
    kind: 'rate_limited',
    reason,
    dailyLimitRetryAt: new Date(
      new Date(earliestRequestedAt).getTime() +
        signupRequestDailyLimitWindowMilliseconds,
    ).toISOString(),
  };
};

const removeSignupRequestAfterMailFailure = async (
  repository: SignupRequestRepository,
  tokenHash: string,
): Promise<void> => {
  if (!repository.removeSignupRequest) return;
  try {
    await repository.removeSignupRequest(tokenHash);
  } catch (cleanupError) {
    console.error('Failed to remove signup request after mail failure', {
      tokenHash,
      cleanupError,
    });
  }
};

const sendSignupMail = async (
  repository: SignupRequestRepository,
  mailSender: MailSender,
  request: SignupRequest,
  mail: Parameters<MailSender['send']>[0],
): Promise<void> => {
  try {
    await mailSender.send(mail);
  } catch (error) {
    await removeSignupRequestAfterMailFailure(repository, request.tokenHash);
    throw error;
  }
};

const consentMatchesCurrentDocuments = async (
  deps: {
    legalDocumentRepository: LegalDocumentRepository;
    clock: Clock;
  },
  consent: SignupConsentVersions,
): Promise<boolean> => {
  for (const kind of legalDocumentKinds) {
    const current = await getCurrentLegalDocument(deps, kind);
    if (
      current === null ||
      current.version !== consent[consentVersionKeys[kind]]
    )
      return false;
  }
  return true;
};

export const signupVerificationMailText = (link: string): string =>
  [
    '以下のリンクを開いてメールアドレスの確認を完了してください。',
    link,
    '',
    'このリンクは24時間有効です。',
    '心当たりがない場合は、このメールを無視してください。',
  ].join('\n');

export const signupRegisteredMailText = (appBaseUrl: string): string =>
  [
    'このメールアドレスでは、すでにアカウントが登録されています。',
    'ログインする場合は次のリンクを開いてください。',
    `${appBaseUrl}/login`,
    '',
    'パスワードを忘れた場合は次のリンクからパスワードを再設定してください。',
    `${appBaseUrl}/password-reset`,
    '',
    '心当たりがない場合は、このメールを無視してください。',
  ].join('\n');

export type RequestSignupCommand = {
  body: Record<string, unknown>;
  clientIp: string;
};

export const requestSignup = async (
  deps: {
    signupRequestRepository: SignupRequestRepository;
    legalDocumentRepository: LegalDocumentRepository;
    mailSender: MailSender;
    clock: Clock;
    appBaseUrl: string;
    hashSecret: (value: string) => Promise<string>;
    digestSignupToken: (token: string) => Promise<string>;
    createToken: () => string;
  },
  command: RequestSignupCommand,
): Promise<RequestSignupResult> => {
  const input = parseSignupRequestInput(command.body);
  if (input === null) return { kind: 'invalid_request' };

  if (!(await consentMatchesCurrentDocuments(deps, input.consent)))
    return { kind: 'legal_document_version_changed' };

  const now = deps.clock.now();
  if (await deps.signupRequestRepository.isEmailRegistered(input.email)) {
    const request: SignupRequest = {
      tokenHash: await deps.digestSignupToken(deps.createToken()),
      email: input.email,
      ownerName: input.ownerName,
      tenantName: input.tenantName,
      passwordHash: '',
      consent: input.consent,
      requestedAt: now.toISOString(),
      clientIp: command.clientIp,
      consentedAt: now.toISOString(),
      expiresAt: now.toISOString(),
      status: 'registered',
      verifiedAt: null,
    };
    const limitReason = await saveSignupRequestWithAdmission(
      deps.signupRequestRepository,
      request,
      now,
    );
    if (limitReason !== null)
      return rateLimitedResult(
        deps.signupRequestRepository,
        limitReason,
        input.email,
        now,
      );
    await sendSignupMail(
      deps.signupRequestRepository,
      deps.mailSender,
      request,
      {
        to: input.email,
        subject: 'アカウントの案内',
        text: signupRegisteredMailText(deps.appBaseUrl),
      },
    );
    return { kind: 'accepted' };
  }

  const token = deps.createToken();
  const request: SignupRequest = {
    tokenHash: await deps.digestSignupToken(token),
    email: input.email,
    ownerName: input.ownerName,
    tenantName: input.tenantName,
    passwordHash: await deps.hashSecret(input.password),
    consent: input.consent,
    requestedAt: now.toISOString(),
    clientIp: command.clientIp,
    consentedAt: now.toISOString(),
    expiresAt: new Date(
      now.getTime() + signupLinkValidityMilliseconds,
    ).toISOString(),
    status: 'pending',
    verifiedAt: null,
  };
  const limitReason = await saveSignupRequestWithAdmission(
    deps.signupRequestRepository,
    request,
    now,
  );
  if (limitReason !== null)
    return rateLimitedResult(
      deps.signupRequestRepository,
      limitReason,
      input.email,
      now,
    );
  await sendSignupMail(deps.signupRequestRepository, deps.mailSender, request, {
    to: input.email,
    subject: 'メールアドレスの確認',
    text: signupVerificationMailText(
      `${deps.appBaseUrl}/signup/verify?token=${token}`,
    ),
  });
  return { kind: 'accepted' };
};
