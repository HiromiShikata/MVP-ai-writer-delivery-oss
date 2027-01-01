import { describe, expect, it } from 'vitest';
import type { LegalDocument } from '../entity/LegalDocument';
import type { SignupRequest } from '../entity/SignupRequest';
import type { Clock } from './adapter-interface/Clock';
import type { LegalDocumentRepository } from './adapter-interface/repository/LegalDocumentRepository';
import type { SignupRequestRepository } from './adapter-interface/repository/SignupRequestRepository';
import type { MailSender } from './adapter-interface/MailSender';
import {
  requestSignup,
  signupRequestDailyLimitPerEmail,
  signupRequestLimitPerClientIp,
  type RequestSignupCommand,
} from './requestSignup';

const startIso = '2026-12-24T00:00:00.000Z';
const minuteMilliseconds = 60 * 1000;

type StoredRow = {
  tokenHash: string;
  email: string;
  clientIp: string;
  requestedAt: string;
  status: SignupRequest['status'];
};

const createFakes = (options: { useAdmission?: boolean } = {}) => {
  void options;
  let nowMilliseconds = Date.parse(startIso);
  let tokenCount = 0;
  const rows: StoredRow[] = [];
  const registeredEmails = new Set<string>();
  const sent: { to: string; text: string }[] = [];
  const countAfter = (
    requestedAfter: string,
    matches: (row: StoredRow) => boolean,
  ): number =>
    rows.filter(
      (row) =>
        matches(row) &&
        Date.parse(row.requestedAt) > Date.parse(requestedAfter),
    ).length;
  const signupRequestRepository: SignupRequestRepository = {
    saveSignupRequest: async (request: SignupRequest) => {
      rows.push({
        tokenHash: request.tokenHash,
        email: request.email,
        clientIp: request.clientIp,
        requestedAt: request.requestedAt,
        status: request.status,
      });
    },
    removeSignupRequest: async (tokenHash) => {
      const rowIndex = rows.findIndex((row) => row.tokenHash === tokenHash);
      if (rowIndex !== -1) rows.splice(rowIndex, 1);
    },
    admitSignupRequest: async (request, windows) => {
      if (
        countAfter(
          windows.repeatRequestedAfter,
          (row) => row.email === request.email,
        ) > 0
      )
        return 'repeat_interval';
      if (
        countAfter(
          windows.dailyRequestedAfter,
          (row) => row.email === request.email,
        ) >= signupRequestDailyLimitPerEmail
      )
        return 'daily_limit';
      if (
        countAfter(
          windows.clientRequestedAfter,
          (row) => row.clientIp === request.clientIp,
        ) >= signupRequestLimitPerClientIp
      )
        return 'client_limit';
      await signupRequestRepository.saveSignupRequest(request);
      return 'admitted';
    },
    findPendingSignupRequestByTokenHash: async () => null,
    countSignupRequestsByEmailRequestedAfter: async (email, requestedAfter) =>
      countAfter(requestedAfter, (row) => row.email === email),
    countSignupRequestsByClientIpRequestedAfter: async (
      clientIp,
      requestedAfter,
    ) => countAfter(requestedAfter, (row) => row.clientIp === clientIp),
    isEmailRegistered: async (email) => registeredEmails.has(email),
    saveSignupVerification: async () => {
      throw new Error('not used by the request use case');
    },
  };
  signupRequestRepository.findEarliestSignupRequestRequestedAfter = async (
    email,
    requestedAfter,
  ) => {
    const earliest = rows
      .filter(
        (row) =>
          row.email === email &&
          Date.parse(row.requestedAt) > Date.parse(requestedAfter),
      )
      .sort(
        (left, right) =>
          Date.parse(left.requestedAt) - Date.parse(right.requestedAt),
      )[0];
    return earliest?.requestedAt ?? null;
  };
  const legalDocumentRepository: LegalDocumentRepository = {
    listByKind: async (kind): Promise<LegalDocument[]> => [
      {
        id: `${kind}-v1`,
        kind,
        version: 1,
        body: '本文',
        effectiveFrom: '2026-01-01T00:00:00.000Z',
      },
    ],
    saveUserLegalDocuments: async () => {
      throw new Error('not used by the request use case');
    },
  };
  const mailSender: MailSender = {
    send: async (mail) => {
      sent.push({ to: mail.to, text: mail.text });
    },
  };
  const clock: Clock = { now: () => new Date(nowMilliseconds) };
  const deps = {
    signupRequestRepository,
    legalDocumentRepository,
    mailSender,
    clock,
    appBaseUrl: 'https://writer.example.test',
    hashSecret: async (value: string) => `hash:${value}`,
    digestSignupToken: async (token: string) => `digest:${token}`,
    createToken: () => {
      tokenCount += 1;
      return `token-${tokenCount}`;
    },
  };
  return {
    deps,
    rows,
    sent,
    registerEmail: (email: string) => {
      registeredEmails.add(email);
    },
    advanceMinutes: (minutes: number) => {
      nowMilliseconds += minutes * minuteMilliseconds;
    },
  };
};

const commandFrom = (
  email: string,
  clientIp: string,
): RequestSignupCommand => ({
  clientIp,
  body: {
    email,
    ownerName: '試験 申込者',
    tenantName: '試験 株式会社',
    password: 'FixtureApplicantPassword2026',
    consent: {
      termsOfServiceVersion: 1,
      privacyPolicyVersion: 1,
      specifiedCommercialTransactionsVersion: 1,
    },
  },
});

describe('requestSignup limits per client IP', () => {
  it('stores and mails the first ten requests from one client IP and throttles the eleventh', async () => {
    const fakes = createFakes();
    for (let index = 0; index < signupRequestLimitPerClientIp; index += 1) {
      await requestSignup(
        fakes.deps,
        commandFrom(`applicant-${index}@example.test`, '203.0.113.7'),
      );
    }
    expect(fakes.rows).toHaveLength(10);
    expect(fakes.sent).toHaveLength(10);

    const result = await requestSignup(
      fakes.deps,
      commandFrom('applicant-10@example.test', '203.0.113.7'),
    );

    expect(result).toEqual({ kind: 'rate_limited', reason: 'client_limit' });
    expect(fakes.rows).toHaveLength(10);
    expect(fakes.sent).toHaveLength(10);
  });

  it.each([
    {
      name: 'another client IP within the same hour',
      advanceMinutes: 0,
      clientIp: '198.51.100.9',
    },
    {
      name: 'the first client IP after one hour has passed',
      advanceMinutes: 60,
      clientIp: '203.0.113.7',
    },
  ])(
    'stores and mails a request from $name',
    async ({ advanceMinutes, clientIp }) => {
      const fakes = createFakes();
      for (let index = 0; index < signupRequestLimitPerClientIp; index += 1) {
        await requestSignup(
          fakes.deps,
          commandFrom(`applicant-${index}@example.test`, '203.0.113.7'),
        );
      }
      await requestSignup(
        fakes.deps,
        commandFrom('applicant-10@example.test', '203.0.113.7'),
      );
      fakes.advanceMinutes(advanceMinutes);

      await requestSignup(
        fakes.deps,
        commandFrom('applicant-11@example.test', clientIp),
      );

      expect(fakes.rows).toHaveLength(11);
      expect(fakes.sent[10]?.to).toBe('applicant-11@example.test');
    },
  );

  it('does not cap the total across client IPs, so one client cannot block every applicant', async () => {
    const fakes = createFakes();
    const requestCount = 150;
    for (let index = 0; index < requestCount; index += 1) {
      await requestSignup(
        fakes.deps,
        commandFrom(
          `applicant-${index}@example.test`,
          `10.1.${Math.floor(index / 250)}.${(index % 250) + 1}`,
        ),
      );
    }
    expect(fakes.rows).toHaveLength(requestCount);
    expect(fakes.sent).toHaveLength(requestCount);
  });
});

describe('requestSignup limits per email address', () => {
  it.each([
    {
      name: 'a repeat within the repeat interval',
      minutesBetweenRequests: [0, 5],
      expectedResults: [
        { kind: 'accepted' },
        { kind: 'rate_limited', reason: 'repeat_interval' },
      ],
      expectedMailCount: 1,
    },
    {
      name: 'a repeat after the repeat interval',
      minutesBetweenRequests: [0, 11],
      expectedResults: [{ kind: 'accepted' }, { kind: 'accepted' }],
      expectedMailCount: 2,
    },
    {
      name: 'the sixth request within the daily window',
      minutesBetweenRequests: [0, 11, 22, 33, 44, 55],
      expectedResults: [
        ...Array.from({ length: signupRequestDailyLimitPerEmail }, () => ({
          kind: 'accepted',
        })),
        {
          kind: 'rate_limited',
          reason: 'daily_limit',
          dailyLimitRetryAt: '2026-12-25T00:00:00.000Z',
        },
      ],
      expectedMailCount: signupRequestDailyLimitPerEmail,
    },
  ])(
    'answers $expectedResults and mails $expectedMailCount time(s) for $name',
    async ({ minutesBetweenRequests, expectedResults, expectedMailCount }) => {
      const fakes = createFakes();
      const results = [];
      for (const minutes of minutesBetweenRequests) {
        fakes.advanceMinutes(minutes);
        results.push(
          await requestSignup(
            fakes.deps,
            commandFrom('applicant@example.test', `10.2.0.${minutes + 1}`),
          ),
        );
      }
      expect(results).toEqual(expectedResults);
      expect(fakes.sent).toHaveLength(expectedMailCount);
      expect(fakes.rows).toHaveLength(expectedMailCount);
    },
  );

  it('returns when the earliest request leaves the daily window on the admission path', async () => {
    const fakes = createFakes({ useAdmission: true });
    for (
      let requestIndex = 0;
      requestIndex < signupRequestDailyLimitPerEmail;
      requestIndex += 1
    ) {
      if (requestIndex > 0) fakes.advanceMinutes(11);
      await requestSignup(
        fakes.deps,
        commandFrom('applicant@example.test', `10.2.0.${requestIndex + 1}`),
      );
    }
    fakes.advanceMinutes(11);

    const result = await requestSignup(
      fakes.deps,
      commandFrom('applicant@example.test', '10.2.0.6'),
    );

    expect(result).toEqual({
      kind: 'rate_limited',
      reason: 'daily_limit',
      dailyLimitRetryAt: '2026-12-25T00:00:00.000Z',
    });
  });
});

describe('requestSignup for an address already registered', () => {
  it('mails the login and password reset links without a verification link, and records the request as registered', async () => {
    const fakes = createFakes();
    fakes.registerEmail('registered@example.test');
    const result = await requestSignup(
      fakes.deps,
      commandFrom('registered@example.test', '10.3.0.1'),
    );
    expect(result).toEqual({ kind: 'accepted' });
    expect(fakes.sent).toHaveLength(1);
    expect(fakes.sent[0].text).toContain('https://writer.example.test/login');
    expect(fakes.sent[0].text).toContain(
      'https://writer.example.test/password-reset',
    );
    expect(fakes.sent[0].text).not.toContain('/signup/verify');
    expect(fakes.rows.map((row) => row.status)).toEqual(['registered']);
  });

  it('counts a registered request against the repeat interval and mails nothing for the repeat', async () => {
    const fakes = createFakes();
    fakes.registerEmail('registered@example.test');
    await requestSignup(
      fakes.deps,
      commandFrom('registered@example.test', '10.3.0.1'),
    );
    fakes.advanceMinutes(5);
    const repeat = await requestSignup(
      fakes.deps,
      commandFrom('registered@example.test', '10.3.0.2'),
    );
    expect(repeat).toEqual({ kind: 'rate_limited', reason: 'repeat_interval' });
    expect(fakes.sent).toHaveLength(1);
    expect(fakes.rows).toHaveLength(1);
  });
});

describe('requestSignup consent versions', () => {
  it('rejects a consent version that is not the current published version without storing or mailing', async () => {
    const fakes = createFakes();
    const command = commandFrom('applicant@example.test', '203.0.113.7');
    command.body.consent = {
      termsOfServiceVersion: 2,
      privacyPolicyVersion: 1,
      specifiedCommercialTransactionsVersion: 1,
    };

    const result = await requestSignup(fakes.deps, command);

    expect(result).toEqual({ kind: 'legal_document_version_changed' });
    expect(fakes.rows).toHaveLength(0);
    expect(fakes.sent).toHaveLength(0);
  });
});
