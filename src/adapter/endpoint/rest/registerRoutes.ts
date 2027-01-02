import { Hono } from 'hono';
import type { D1Database } from '@cloudflare/workers-types';
import type { Clock } from '../../../domain/usecase/adapter-interface/Clock';
import {
  hash,
  verifyPassword,
} from '../../repository/D1InitialAccountBootstrap';
import { permissionCodes } from '../../../shared/apiContract';
import type { AppDependencies } from '../../../appDependencies';
import {
  AttemptLimitUnavailableError,
  attemptLimitUnavailableResponse,
  isAttemptRejected,
  rateLimitedResponse,
} from './attemptLimit';
import { sha256TokenHash, sha256TokenHashPattern } from './tokenHash';
import { HTTPException } from 'hono/http-exception';
import { notifyOperatorError } from '../../../domain/usecase/notifyOperatorError';
import { recordOperatorErrorReport } from '../../../recordOperatorErrorReport';
import { legalDocumentKinds } from '../../../domain/entity/LegalDocument';
import { deliveryLateCutoff } from '../../../domain/entity/Delivery';
import { D1LegalDocumentRepository } from '../../repository/D1LegalDocumentRepository';
import { getCurrentLegalDocument } from '../../../domain/usecase/getCurrentLegalDocument';
import { recordUserLegalConsent } from '../../../domain/usecase/recordUserLegalConsent';
import { requestSignup } from '../../../domain/usecase/requestSignup';
import { verifySignupRequest } from '../../../domain/usecase/verifySignupRequest';
import { D1SignupRequestRepository } from '../../repository/D1SignupRequestRepository';
import { webCryptoSha256Hex } from '../../crypto/WebCryptoSha256Hex';
import { webCryptoHmacSha1 } from '../../crypto/webCryptoHmacSha1';
import { webCryptoRandomBytes } from '../../crypto/webCryptoRandomBytes';
import { createWebCryptoAes256GcmCipher } from '../../crypto/WebCryptoAes256GcmCipher';
import { qrCodeGeneratorSvg } from '../../qr/QrCodeGeneratorSvg';
import { D1UserTotpCredentialRepository } from '../../repository/D1UserTotpCredentialRepository';
import { D1TotpLoginChallengeRepository } from '../../repository/D1TotpLoginChallengeRepository';
import { D1TenantRepository } from '../../repository/D1TenantRepository';
import { D1SessionRepository } from '../../repository/D1SessionRepository';
import { D1AuditLogRepository } from '../../repository/D1AuditLogRepository';
import { loginStepDecide } from '../../../domain/usecase/loginStepDecide';
import { totpLoginChallengeCreate } from '../../../domain/usecase/totpLoginChallengeCreate';
import { totpLoginCodeVerify } from '../../../domain/usecase/totpLoginCodeVerify';
import { totpLoginRecoveryCodeVerify } from '../../../domain/usecase/totpLoginRecoveryCodeVerify';
import { userTotpCredentialCreate } from '../../../domain/usecase/userTotpCredentialCreate';
import { userTotpCredentialUpdate } from '../../../domain/usecase/userTotpCredentialUpdate';
import { userTotpCredentialDelete } from '../../../domain/usecase/userTotpCredentialDelete';
import { userTotpRecoveryCodesUpdate } from '../../../domain/usecase/userTotpRecoveryCodesUpdate';
import { userTotpCredentialReset } from '../../../domain/usecase/userTotpCredentialReset';
import { tenantSecurityGet } from '../../../domain/usecase/tenantSecurityGet';
import { tenantTotpRequirementUpdate } from '../../../domain/usecase/tenantTotpRequirementUpdate';
import {
  isTotpLoginChallengeExpired,
  type TotpLoginChallengePurpose,
} from '../../../domain/entity/TotpLoginChallenge';
import type { TotpSecretCipher } from '../../../domain/usecase/adapter-interface/TotpSecretCipher';

export type { AppDependencies } from '../../../appDependencies';
const newId = () => crypto.randomUUID();
const opaqueToken = () =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const totpIssuer = 'AI Writer Delivery';
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
const error = (code: string, message: string, status: number) =>
  json({ error: { code, message } }, status);
class MalformedRequestBodyError extends Error {}
const parseBody = async (
  request: Request,
): Promise<Record<string, unknown>> => {
  let body: unknown;
  try {
    body = await request.json();
  } catch (error) {
    if (error instanceof SyntaxError) throw new MalformedRequestBodyError();
    throw error;
  }
  if (
    body === null ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(body))
  )
    throw new HTTPException(400, {
      res: error(
        'invalid_request_body',
        'リクエストボディはJSONオブジェクトで指定してください',
        400,
      ),
    });
  return body as Record<string, unknown>;
};
const isCredentialInput = (value: unknown): value is string | number =>
  typeof value === 'string' || typeof value === 'number';
const nowIso = (clock: Clock) => clock.now().toISOString();
const dailyLimitMessage = (retryAt: string | undefined, now: Date) => {
  if (retryAt === undefined)
    return '同じメールアドレスへの申込みは24時間に5回までです。しばらく空けてから再度お試しください';
  const remainingMilliseconds = Math.max(
    0,
    Date.parse(retryAt) - now.getTime(),
  );
  const remainingMinutes = Math.floor(remainingMilliseconds / 60_000);
  const hours = Math.floor(remainingMinutes / 60);
  const minutes = remainingMinutes % 60;
  return `同じメールアドレスへの申込みは24時間に5回までです。${hours}時間${minutes}分後に再度お試しください`;
};
const list = async (database: D1Database, sql: string, ...args: unknown[]) =>
  (
    await database
      .prepare(sql)
      .bind(...args)
      .all()
  ).results as Record<string, unknown>[];
const one = async (database: D1Database, sql: string, ...args: unknown[]) =>
  (await database
    .prepare(sql)
    .bind(...args)
    .first()) as Record<string, unknown> | null;
const passwordCookie = (token: string) =>
  `session=${token}; HttpOnly; Secure; SameSite=Lax; Path=/`;
const responseWithCookie = (body: unknown, status: number, token: string) => {
  const result = json(body, status);
  result.headers.set('Set-Cookie', passwordCookie(token));
  return result;
};
const originAllowed = (request: Request) => {
  const origin = request.headers.get('Origin');
  return !origin || new URL(request.url).origin === origin;
};
const isSuperAdminRole = (role: Record<string, unknown>) =>
  Boolean(role.fixed) && role.tenant_id == null;
const isOwnerRole = (role: Record<string, unknown>, tenantId: string) =>
  Boolean(role.fixed) && String(role.tenant_id) === tenantId;
const isFixedRoleName = (name: unknown) =>
  typeof name === 'string' &&
  ['superadmin', 'owner'].includes(name.trim().toLowerCase());
export function registerRestRoutes(
  dependencies: AppDependencies & { operatorNotificationEmail?: string },
): Hono {
  const app = new Hono();
  const db = dependencies.database;
  const legalDocumentRepository = new D1LegalDocumentRepository(db);
  const signupRequestRepository = new D1SignupRequestRepository(db);
  app.onError(async (error, context) => {
    if (error instanceof HTTPException) return error.getResponse();
    if (error instanceof AttemptLimitUnavailableError) {
      console.error(error);
      try {
        await recordOperatorErrorReport(
          dependencies.database,
          dependencies.clock,
          {
            source: 'http-request',
            summary: 'Attempt limit binding is not configured',
            detail: error.message,
          },
        );
      } catch (recordError) {
        console.error(recordError);
      }
      return attemptLimitUnavailableResponse();
    }
    if (error instanceof MalformedRequestBodyError)
      return context.text('Internal Server Error', 500);
    console.error(error);
    try {
      await recordOperatorErrorReport(
        dependencies.database,
        dependencies.clock,
        {
          source: 'http-request',
          summary: 'Unexpected HTTP request error',
          detail:
            error instanceof Error
              ? (error.stack ?? error.message)
              : String(error),
        },
      );
    } catch (recordError) {
      console.error(recordError);
    }
    return context.json(
      { error: { code: 'internal_error', message: 'Internal Server Error' } },
      500,
    );
  });
  app.use('/api/*', async (context, next) => {
    const path = context.req.path;
    const isLegalDocumentPath = path.startsWith('/api/legal-documents/');
    const isLegalConsentPath = path === '/api/legal-consents';
    const isSignupPath =
      path === '/api/signup-requests' || path === '/api/signup-verifications';
    const isPublicSettingsPath = path === '/api/public-settings';
    const sessionPaths = [
      '/api/session',
      '/api/session/totp',
      '/api/session/totp/enrollment',
      '/api/session/totp/enrollment/confirm',
      '/api/session/recovery-code',
    ];
    const secondStepPaths = sessionPaths.slice(1);
    const isSessionPath =
      (path === '/api/session' && dependencies.selfSignupEnabled) ||
      (dependencies.selfSignupEnabled &&
        dependencies.accountSecurityEnabled &&
        secondStepPaths.includes(path));
    if (
      !dependencies.articleDeliveryEnabled &&
      !isLegalDocumentPath &&
      !isLegalConsentPath &&
      !isSignupPath &&
      !isPublicSettingsPath &&
      !isSessionPath
    )
      return context.notFound();
    await next();
  });
  app.get('/api/public-settings', () =>
    json({
      selfSignupEnabled: dependencies.selfSignupEnabled,
      ...(dependencies.accountSecurityEnabled && {
        accountSecurityEnabled: true,
      }),
    }),
  );
  const findUnusedPasswordReset = async (token: string) => {
    const current = await one(
      db,
      'SELECT * FROM password_resets WHERE token_hash=?',
      await sha256TokenHash(token),
    );
    if (current) return current;
    const legacyRows = await list(
      db,
      'SELECT * FROM password_resets WHERE used=0 AND expires_at>? AND token_hash NOT LIKE ?',
      nowIso(dependencies.clock),
      sha256TokenHashPattern,
    );
    for (const row of legacyRows)
      if (await verifyPassword(token, String(row.token_hash))) return row;
    return null;
  };
  const findPendingInvitation = async (token: string) => {
    const invitationSql =
      'SELECT i.*,r.name role_name,t.name tenant_name FROM invitations i JOIN roles r ON r.id=i.role_id JOIN tenants t ON t.id=r.tenant_id';
    const current = await one(
      db,
      `${invitationSql} WHERE i.token_hash=? AND i.status="pending"`,
      await sha256TokenHash(token),
    );
    if (current) return current;
    const legacyRows = await list(
      db,
      `${invitationSql} WHERE i.status="pending" AND i.expires_at>? AND i.token_hash NOT LIKE ?`,
      nowIso(dependencies.clock),
      sha256TokenHashPattern,
    );
    for (const row of legacyRows)
      if (await verifyPassword(token, String(row.token_hash))) return row;
    return null;
  };
  const userFromRequest = async (request: Request) => {
    const token = request.headers
      .get('Cookie')
      ?.match(/(?:^|; )session=([^;]+)/)?.[1];
    if (!token) return null;
    const session = await one(
      db,
      'SELECT u.*,u.status AS user_status,s.expires_at FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=?',
      token,
    );
    if (
      !session ||
      String(session.expires_at) <= nowIso(dependencies.clock) ||
      session.user_status !== 'active'
    )
      return null;
    return session;
  };
  app.get('/api/legal-documents/:kind', async (context) => {
    if (!dependencies.selfSignupEnabled) return context.notFound();
    const kind = context.req.param('kind');
    if (
      !legalDocumentKinds.includes(kind as (typeof legalDocumentKinds)[number])
    )
      return context.notFound();
    const document = await getCurrentLegalDocument(
      { legalDocumentRepository, clock: dependencies.clock },
      kind as (typeof legalDocumentKinds)[number],
    );
    return json({
      kind,
      document: document
        ? {
            version: document.version,
            body: document.body,
            effectiveFrom: document.effectiveFrom,
          }
        : null,
    });
  });
  app.post('/api/legal-consents', async (context) => {
    if (!dependencies.selfSignupEnabled) return context.notFound();
    const user = await userFromRequest(context.req.raw);
    if (!user) return error('unauthorized', 'ログインが必要です', 401);
    const result = await recordUserLegalConsent(
      {
        legalDocumentRepository,
        clock: dependencies.clock,
        createId: newId,
      },
      String(user.id),
    );
    if (result.kind === 'missing_published_document')
      return json({ missingKinds: result.missingKinds }, 409);
    return json({ consents: result.consents }, 201);
  });
  app.post('/api/signup-requests', async (context) => {
    if (!dependencies.selfSignupEnabled) return context.notFound();
    const body = await parseBody(context.req.raw);
    const result = await requestSignup(
      {
        signupRequestRepository,
        legalDocumentRepository,
        mailSender: dependencies.mailSender,
        clock: dependencies.clock,
        appBaseUrl: dependencies.appBaseUrl,
        hashSecret: hash,
        digestSignupToken: webCryptoSha256Hex,
        createToken: opaqueToken,
      },
      {
        body,
        clientIp: context.req.header('CF-Connecting-IP') || 'unknown',
      },
    );
    if (result.kind === 'invalid_request')
      return error('invalid_request', '入力内容を確認してください', 400);
    if (result.kind === 'legal_document_version_changed')
      return error(
        'legal_document_version_changed',
        '法的文書が更新されました。画面を開き直してから申込みしてください',
        409,
      );
    if (result.kind === 'rate_limited')
      return error(
        'signup_rate_limited',
        result.reason === 'repeat_interval'
          ? '同じメールアドレスへの申込みは10分ほど空けてから再度お試しください'
          : result.reason === 'daily_limit'
            ? dailyLimitMessage(
                result.dailyLimitRetryAt,
                dependencies.clock.now(),
              )
            : '短時間に申込みが多すぎます。1時間ほど空けて再度お試しください',
        429,
      );
    return json({ accepted: true }, 202);
  });
  app.post('/api/signup-verifications', async (context) => {
    if (!dependencies.selfSignupEnabled) return context.notFound();
    const body = await parseBody(context.req.raw);
    const result = await verifySignupRequest(
      {
        signupRequestRepository,
        legalDocumentRepository,
        clock: dependencies.clock,
        createId: newId,
        ownerPermissionCodes: permissionCodes,
        digestSignupToken: webCryptoSha256Hex,
      },
      typeof body.token === 'string' ? body.token : '',
    );
    if (result.kind === 'invalid_token')
      return error('invalidToken', 'トークンが無効です', 400);
    if (result.kind === 'email_already_registered')
      return error(
        'email_already_registered',
        'このメールアドレスは既に登録されています',
        409,
      );
    if (result.kind === 'legal_document_version_changed')
      return error(
        'legal_document_version_changed',
        '法的文書が更新されました。画面を開き直してから申込みしてください',
        409,
      );
    return responseWithCookie(
      { tenantSlug: result.tenantSlug },
      201,
      result.sessionToken,
    );
  });
  const isPrivateHostname = (hostname: string): boolean => {
    const normalized = hostname.toLowerCase().replace(/\.$/, '');
    if (
      normalized === 'localhost' ||
      normalized === '::1' ||
      normalized === '0.0.0.0' ||
      normalized === '169.254.169.254' ||
      normalized.endsWith('.internal')
    )
      return true;
    const octets = normalized.split('.').map(Number);
    if (
      octets.length !== 4 ||
      octets.some(
        (octet) => !Number.isInteger(octet) || octet < 0 || octet > 255,
      )
    )
      return false;
    return (
      octets[0] === 10 ||
      octets[0] === 127 ||
      (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) ||
      (octets[0] === 192 && octets[1] === 168)
    );
  };
  const tenantBySlug = async (slug: string) =>
    one(db, 'SELECT * FROM tenants WHERE slug=?', slug);
  const rolesFor = async (userId: string, tenantId: string | null) => {
    const rows = await list(
      db,
      'SELECT r.* FROM roles r JOIN user_roles ur ON ur.role_id=r.id WHERE ur.user_id=? AND ur.status="active" AND (r.tenant_id=? OR r.tenant_id IS NULL)',
      userId,
      tenantId,
    );
    return rows;
  };
  const roleNameExists = async (
    tenantId: string,
    name: unknown,
    excludedRoleId?: string,
  ) => {
    const normalizedName = String(name).trim().toLowerCase();
    const roles = await list(
      db,
      'SELECT id,name FROM roles WHERE tenant_id=?',
      tenantId,
    );
    return roles.some(
      (role) =>
        role.id !== excludedRoleId &&
        String(role.name).trim().toLowerCase() === normalizedName,
    );
  };
  const hasPermission = async (
    user: Record<string, unknown>,
    tenantId: string,
    permission: string,
  ) => {
    const roles = await rolesFor(String(user.id), tenantId);
    return roles.some(
      (role) =>
        JSON.parse(String(role.permissions)).includes(permission) ||
        isSuperAdminRole(role),
    );
  };
  const tenantGuard = async (
    request: Request,
    slug: string,
    permission: string | readonly string[],
  ) => {
    const user = await userFromRequest(request);
    if (!user)
      return { response: error('unauthorized', 'ログインが必要です', 401) };
    const tenant = await tenantBySlug(slug);
    if (!tenant)
      return { response: error('notFound', 'テナントが見つかりません', 404) };
    if (tenant.status === 'unpaid')
      return {
        response: error(
          'tenant_unpaid',
          'お支払いが完了していないため利用できません',
          403,
        ),
      };
    if (tenant.status !== 'active')
      return { response: error('forbidden', 'テナントは停止中です', 403) };
    const tenantRoles = await rolesFor(String(user.id), String(tenant.id));
    if (
      !tenantRoles.some(
        (role) =>
          isSuperAdminRole(role) ||
          String(role.tenant_id) === String(tenant.id),
      )
    )
      return { response: error('notFound', 'テナントが見つかりません', 404) };
    const permissions = Array.isArray(permission) ? permission : [permission];
    if (
      !(
        await Promise.all(
          permissions.map((value) =>
            hasPermission(user, String(tenant.id), value),
          ),
        )
      ).some(Boolean)
    )
      return { response: error('forbidden', '権限がありません', 403) };
    return { user, tenant };
  };
  const canSeeSeries = async (
    userId: string,
    tenantId: string,
    seriesId: string,
  ): Promise<boolean> => {
    const privileged = (await rolesFor(userId, tenantId)).some(
      (role) => isOwnerRole(role, tenantId) || isSuperAdminRole(role),
    );
    if (privileged) return true;
    return Boolean(
      await one(
        db,
        'SELECT sc.series_id FROM series_channels sc JOIN user_channels uc ON uc.channel_id=sc.channel_id JOIN delivery_channels c ON c.id=sc.channel_id WHERE sc.series_id=? AND uc.user_id=? AND c.tenant_id=?',
        seriesId,
        userId,
        tenantId,
      ),
    );
  };
  const canSeeChannel = async (
    userId: string,
    tenantId: string,
    channelId: string,
  ): Promise<boolean> => {
    const privileged = (await rolesFor(userId, tenantId)).some(
      (role) => isOwnerRole(role, tenantId) || isSuperAdminRole(role),
    );
    if (privileged) return true;
    return Boolean(
      await one(
        db,
        'SELECT 1 FROM user_channels uc JOIN delivery_channels c ON c.id=uc.channel_id WHERE uc.user_id=? AND uc.channel_id=? AND c.tenant_id=?',
        userId,
        channelId,
        tenantId,
      ),
    );
  };
  const deliveryIntegrationAuthorized = async (
    request: Request,
    channelId: string,
  ): Promise<boolean> => {
    const token = request.headers
      .get('Authorization')
      ?.replace(/^Bearer\s+/, '');
    if (!token) return false;
    const integrations = await list(
      db,
      'SELECT * FROM integrations WHERE channel_id=? AND api_token_hash IS NOT NULL',
      channelId,
    );
    for (const integration of integrations)
      if (await verifyPassword(token, String(integration.api_token_hash)))
        return true;
    return false;
  };
  const recordAudit = async (
    tenantId: string,
    userId: string | null,
    action: string,
    targetType: string,
    targetId: string,
  ): Promise<void> => {
    await db
      .prepare('INSERT INTO audit_logs VALUES (?,?,?,?,?,?,?)')
      .bind(
        newId(),
        tenantId,
        userId,
        action,
        targetType,
        targetId,
        nowIso(dependencies.clock),
      )
      .run();
  };
  app.use('/api/*', async (context, next) => {
    if (!originAllowed(context.req.raw) && context.req.method !== 'GET')
      return context.body(
        await error('forbidden', 'Originが不正です', 403).arrayBuffer(),
        403,
      );
    await next();
  });
  app.use('/api/delivery-integration/*', async (context, next) => {
    if (await isAttemptRejected(dependencies, context.req.raw, null))
      return rateLimitedResponse();
    await next();
  });
  const twoFactorPaths = [
    '/api/session/totp',
    '/api/session/recovery-code',
    '/api/session/totp/enrollment',
    '/api/session/totp/enrollment/confirm',
  ];
  app.use('/api/*', async (context, next) => {
    if (
      twoFactorPaths.includes(context.req.path) &&
      !dependencies.accountSecurityEnabled
    )
      return context.notFound();
    await next();
  });
  app.post('/api/session', async (context) => {
    const body = await parseBody(context.req.raw);
    if (!isCredentialInput(body.email) || !isCredentialInput(body.password))
      return error(
        'invalid_request',
        'メールアドレスとパスワードは文字列で指定してください',
        400,
      );
    if (
      await isAttemptRejected(dependencies, context.req.raw, String(body.email))
    )
      return rateLimitedResponse();
    const user = await one(db, 'SELECT * FROM users WHERE email=?', body.email);
    if (
      !user ||
      user.status !== 'active' ||
      !(await verifyPassword(String(body.password), String(user.password_hash)))
    )
      return error(
        'invalidCredentials',
        'メールアドレスまたはパスワードが違います',
        401,
      );
    if (!dependencies.accountSecurityEnabled)
      return sessionResponseFor(user, 200);
    const hasActiveCredential =
      (await totpCredentialRepository.findByUserId(String(user.id)))?.status ===
      'active';
    const requiredByTenant =
      (await tenantRepository.findTotpRequiredSlugsByUserId(String(user.id)))
        .length > 0;
    const loginStep = loginStepDecide({
      hasActiveCredential,
      requiredByTenant,
    });
    if (loginStep === 'session') return sessionResponseFor(user, 200);
    if (!dependencies.totpEncryptionKey) return totpUnavailable();
    const challenge = await totpLoginChallengeCreate(
      {
        challengeRepository: totpChallengeRepository,
        digestToken: webCryptoSha256Hex,
        createToken: opaqueToken,
        clock: dependencies.clock,
      },
      {
        userId: String(user.id),
        purpose: loginStep === 'totp' ? 'totp' : 'enrollment',
      },
    );
    return loginStep === 'totp'
      ? json({ mfaRequired: true, challengeToken: challenge.challengeToken })
      : json({
          enrollmentRequired: true,
          challengeToken: challenge.challengeToken,
        });
  });
  const sessionUser = async (user: Record<string, unknown>) => {
    const roleRows = await list(
      db,
      'SELECT r.name,r.permissions,r.tenant_id,r.fixed FROM roles r JOIN user_roles ur ON ur.role_id=r.id WHERE ur.user_id=? AND ur.status="active"',
      user.id,
    );
    const isSuper = roleRows.some(isSuperAdminRole);
    const tenantRows = isSuper
      ? await list(db, 'SELECT * FROM tenants WHERE status="active"')
      : await list(
          db,
          'SELECT t.* FROM tenants t JOIN roles r ON r.tenant_id=t.id JOIN user_roles ur ON ur.role_id=r.id WHERE ur.user_id=? AND ur.status="active"',
          user.id,
        );
    const tenants = await Promise.all(
      tenantRows.map(async (tenant) => {
        const tenantRoles = isSuper
          ? roleRows.filter(isSuperAdminRole)
          : roleRows.filter(
              (row) => String(row.tenant_id) === String(tenant.id),
            );
        const channels = isSuper
          ? await list(
              db,
              'SELECT id FROM delivery_channels WHERE tenant_id=?',
              tenant.id,
            )
          : await list(
              db,
              'SELECT channel_id FROM user_channels WHERE user_id=? AND channel_id IN (SELECT id FROM delivery_channels WHERE tenant_id=?)',
              user.id,
              tenant.id,
            );
        return {
          slug: tenant.slug,
          name: tenant.name,
          roleNames: tenantRoles.map((row) => String(row.name)),
          permissions: [
            ...new Set(
              tenantRoles.flatMap(
                (row) => JSON.parse(String(row.permissions)) as string[],
              ),
            ),
          ],
          deliveryChannelIds: channels.map((row) =>
            String(row.id ?? row.channel_id),
          ),
          isOwner: tenantRoles.some((row) =>
            isOwnerRole(row, String(tenant.id)),
          ),
        };
      }),
    );
    return {
      id: String(user.id),
      name: String(user.name),
      email: String(user.email),
      isSuperAdmin: isSuper,
      tenants,
    };
  };
  app.get('/api/session', async (context) => {
    const user = await userFromRequest(context.req.raw);
    return user
      ? json({ user: await sessionUser(user) })
      : error('unauthorized', 'ログインが必要です', 401);
  });
  app.delete('/api/session', async (context) => {
    const token = context.req.header('Cookie')?.match(/session=([^;]+)/)?.[1];
    if (token)
      await db.prepare('DELETE FROM sessions WHERE token=?').bind(token).run();
    return new Response(null, { status: 204 });
  });
  const totpCredentialRepository = new D1UserTotpCredentialRepository(db);
  const totpChallengeRepository = new D1TotpLoginChallengeRepository(db);
  const tenantRepository = new D1TenantRepository(db);
  const sessionRepository = new D1SessionRepository(db);
  const auditLogRepository = new D1AuditLogRepository(db);
  const totpUnavailable = () =>
    error('two_factor_unavailable', '二要素認証は現在利用できません', 503);
  const totpCipher = async () =>
    dependencies.totpEncryptionKey
      ? createWebCryptoAes256GcmCipher(dependencies.totpEncryptionKey)
      : null;
  const totpFactorDependencies = (cipher: TotpSecretCipher) => ({
    credentialRepository: totpCredentialRepository,
    tenantRepository,
    auditLogRepository,
    cipher,
    hmacSha1: webCryptoHmacSha1,
    randomBytes: webCryptoRandomBytes,
    digestToken: webCryptoSha256Hex,
    createId: newId,
    verifyPassword,
    clock: dependencies.clock,
  });
  const totpChallengeDependencies = (cipher: TotpSecretCipher) => ({
    ...totpFactorDependencies(cipher),
    challengeRepository: totpChallengeRepository,
  });
  const totpRecoveryChallengeDependencies = () => ({
    credentialRepository: totpCredentialRepository,
    challengeRepository: totpChallengeRepository,
    tenantRepository,
    auditLogRepository,
    digestToken: webCryptoSha256Hex,
    clock: dependencies.clock,
  });
  const totpEnrollmentDependencies = (cipher: TotpSecretCipher) => ({
    credentialRepository: totpCredentialRepository,
    cipher,
    randomBytes: webCryptoRandomBytes,
    clock: dependencies.clock,
    qrCodeRenderer: qrCodeGeneratorSvg,
    issuer: totpIssuer,
  });
  const challengeFrom = async (
    token: string,
    purpose: TotpLoginChallengePurpose,
  ) => {
    const tokenHash = await webCryptoSha256Hex(token);
    const challenge = await totpChallengeRepository.findByTokenHash(tokenHash);
    if (
      !challenge ||
      challenge.purpose !== purpose ||
      isTotpLoginChallengeExpired(challenge, nowIso(dependencies.clock))
    )
      return null;
    return { challenge, tokenHash };
  };
  const activeUserById = async (userId: string) => {
    const user = await one(db, 'SELECT * FROM users WHERE id=?', userId);
    return user && user.status === 'active' ? user : null;
  };
  const sessionResponseFor = async (
    user: Record<string, unknown>,
    status: number,
    extra: Record<string, unknown> = {},
  ) => {
    const token = newId();
    await db
      .prepare('INSERT INTO sessions VALUES (?,?,?)')
      .bind(
        token,
        user.id,
        new Date(dependencies.clock.now().getTime() + 86400000).toISOString(),
      )
      .run();
    return responseWithCookie(
      { ...extra, user: await sessionUser(user) },
      status,
      token,
    );
  };
  const isSixDigitBody = (value: unknown): value is string =>
    typeof value === 'string' && /^\d{6}$/.test(value);
  const ownerTenantGuard = async (request: Request, slug: string) => {
    const user = await userFromRequest(request);
    if (!user)
      return { response: error('unauthorized', 'ログインが必要です', 401) };
    const tenant = await tenantRepository.findBySlug(slug);
    if (!tenant)
      return { response: error('notFound', 'テナントが見つかりません', 404) };
    const roles = await rolesFor(String(user.id), tenant.id);
    if (!roles.some((role) => isOwnerRole(role, tenant.id)))
      return { response: error('forbidden', '権限がありません', 403) };
    return { user, tenant };
  };
  app.post('/api/session/totp', async (context) => {
    const body = await parseBody(context.req.raw);
    if (typeof body.challengeToken !== 'string' || !isSixDigitBody(body.code))
      return error('invalid_request', '入力内容を確認してください', 400);
    const cipher = await totpCipher();
    if (!cipher) return totpUnavailable();
    const result = await totpLoginCodeVerify(
      totpChallengeDependencies(cipher),
      { challengeToken: body.challengeToken, code: body.code },
    );
    if (result.kind === 'locked')
      return error('mfa_attempts_exceeded', '試行回数が上限を超えました', 429);
    if (result.kind !== 'verified')
      return error('invalidCredentials', '認証コードが違います', 401);
    const user = await activeUserById(result.userId);
    if (!user) return error('invalidCredentials', '認証コードが違います', 401);
    return sessionResponseFor(user, 200);
  });
  app.post('/api/session/recovery-code', async (context) => {
    const body = await parseBody(context.req.raw);
    if (
      typeof body.challengeToken !== 'string' ||
      typeof body.recoveryCode !== 'string'
    )
      return error('invalid_request', '入力内容を確認してください', 400);
    const result = await totpLoginRecoveryCodeVerify(
      totpRecoveryChallengeDependencies(),
      { challengeToken: body.challengeToken, recoveryCode: body.recoveryCode },
    );
    if (result.kind === 'locked')
      return error('mfa_attempts_exceeded', '試行回数が上限を超えました', 429);
    if (result.kind !== 'verified')
      return error('invalidCredentials', '回復コードが違います', 401);
    const user = await activeUserById(result.userId);
    if (!user) return error('invalidCredentials', '回復コードが違います', 401);
    return sessionResponseFor(user, 200);
  });
  app.post('/api/session/totp/enrollment', async (context) => {
    const body = await parseBody(context.req.raw);
    if (typeof body.challengeToken !== 'string')
      return dependencies.accountSecurityEnabled
        ? error('invalid_request', '入力内容を確認してください', 400)
        : context.notFound();
    const found = await challengeFrom(body.challengeToken, 'enrollment');
    if (!found)
      return dependencies.accountSecurityEnabled
        ? error('invalidCredentials', '認証に失敗しました', 401)
        : context.notFound();
    const user = await activeUserById(found.challenge.userId);
    if (!user) return error('invalidCredentials', '認証に失敗しました', 401);
    const cipher = await totpCipher();
    if (!cipher) return totpUnavailable();
    const result = await userTotpCredentialCreate(
      totpEnrollmentDependencies(cipher),
      { userId: String(user.id), accountEmail: String(user.email) },
    );
    if (result.kind === 'already_enrolled')
      return error(
        'enrollment_not_required',
        '二要素認証の登録は不要です',
        409,
      );
    return json({ qrSvg: result.qrSvg, expiresAt: result.expiresAt });
  });
  app.post('/api/session/totp/enrollment/confirm', async (context) => {
    const body = await parseBody(context.req.raw);
    if (typeof body.challengeToken !== 'string')
      return dependencies.accountSecurityEnabled
        ? error('invalid_request', '入力内容を確認してください', 400)
        : context.notFound();
    if (!isSixDigitBody(body.code))
      return dependencies.accountSecurityEnabled
        ? error('invalid_request', '入力内容を確認してください', 400)
        : context.notFound();
    const found = await challengeFrom(body.challengeToken, 'enrollment');
    if (!found)
      return dependencies.accountSecurityEnabled
        ? error('invalidCredentials', '認証に失敗しました', 401)
        : context.notFound();
    const user = await activeUserById(found.challenge.userId);
    if (!user) return error('invalidCredentials', '認証に失敗しました', 401);
    const cipher = await totpCipher();
    if (!cipher) return totpUnavailable();
    const result = await userTotpCredentialUpdate(
      totpChallengeDependencies(cipher),
      { userId: String(user.id), code: body.code },
    );
    if (result.kind === 'locked')
      return error('mfa_attempts_exceeded', '試行回数が上限を超えました', 429);
    if (result.kind === 'invalid_or_expired_enrollment')
      return error(
        'invalid_or_expired_enrollment',
        '登録の有効期限が切れています',
        409,
      );
    if (result.kind === 'invalid_code')
      return error('invalidCredentials', '認証コードが違います', 401);
    await totpChallengeRepository.deleteByTokenHash(found.tokenHash);
    return sessionResponseFor(user, 200, {
      recoveryCodes: result.recoveryCodes,
    });
  });
  app.get('/api/me/totp', async (context) => {
    if (!dependencies.accountSecurityEnabled) return context.notFound();
    const user = await userFromRequest(context.req.raw);
    if (!user) return error('unauthorized', 'ログインが必要です', 401);
    const credential = await totpCredentialRepository.findByUserId(
      String(user.id),
    );
    const enrolled = credential?.status === 'active';
    return json({
      enrolled,
      recoveryCodeCount: enrolled
        ? await totpCredentialRepository.countUnusedRecoveryCodes(
            String(user.id),
          )
        : 0,
      requiredByTenantSlugs:
        await tenantRepository.findTotpRequiredSlugsByUserId(String(user.id)),
    });
  });
  app.post('/api/me/totp/enrollment', async (context) => {
    if (!dependencies.accountSecurityEnabled) return context.notFound();
    const user = await userFromRequest(context.req.raw);
    if (!user) return error('unauthorized', 'ログインが必要です', 401);
    const body = await parseBody(context.req.raw);
    if (typeof body.currentPassword !== 'string')
      return error('invalid_request', '入力内容を確認してください', 400);
    if (
      !(await verifyPassword(body.currentPassword, String(user.password_hash)))
    )
      return error('reauthentication_required', '再認証が必要です', 403);
    const cipher = await totpCipher();
    if (!cipher) return totpUnavailable();
    const result = await userTotpCredentialCreate(
      totpEnrollmentDependencies(cipher),
      { userId: String(user.id), accountEmail: String(user.email) },
    );
    if (result.kind === 'already_enrolled')
      return error('already_enrolled', '二要素認証は登録済みです', 409);
    return json({ qrSvg: result.qrSvg, expiresAt: result.expiresAt });
  });
  app.post('/api/me/totp/enrollment/confirm', async (context) => {
    if (!dependencies.accountSecurityEnabled) return context.notFound();
    const user = await userFromRequest(context.req.raw);
    if (!user) return error('unauthorized', 'ログインが必要です', 401);
    const body = await parseBody(context.req.raw);
    if (!isSixDigitBody(body.code))
      return error('invalid_request', '入力内容を確認してください', 400);
    const cipher = await totpCipher();
    if (!cipher) return totpUnavailable();
    const result = await userTotpCredentialUpdate(
      totpChallengeDependencies(cipher),
      { userId: String(user.id), code: body.code },
    );
    if (result.kind === 'activated')
      return json({ enrolled: true, recoveryCodes: result.recoveryCodes });
    if (result.kind === 'locked')
      return error('mfa_attempts_exceeded', '試行回数が上限を超えました', 429);
    if (result.kind === 'invalid_code')
      return error('invalidCredentials', '認証コードが違います', 401);
    return error(
      'invalid_or_expired_enrollment',
      '登録の有効期限が切れています',
      409,
    );
  });
  app.post('/api/me/totp/recovery-codes', async (context) => {
    if (!dependencies.accountSecurityEnabled) return context.notFound();
    const user = await userFromRequest(context.req.raw);
    if (!user) return error('unauthorized', 'ログインが必要です', 401);
    const body = await parseBody(context.req.raw);
    if (typeof body.currentPassword !== 'string' || !isSixDigitBody(body.code))
      return error('invalid_request', '入力内容を確認してください', 400);
    const cipher = await totpCipher();
    if (!cipher) return totpUnavailable();
    const result = await userTotpRecoveryCodesUpdate(
      totpFactorDependencies(cipher),
      {
        userId: String(user.id),
        passwordHash: String(user.password_hash),
        currentPassword: body.currentPassword,
        code: body.code,
      },
    );
    if (result.kind === 'regenerated')
      return json({ recoveryCodes: result.recoveryCodes });
    if (result.kind === 'not_enrolled')
      return error('totp_not_enrolled', '二要素認証は登録されていません', 409);
    if (result.kind === 'locked')
      return error('mfa_attempts_exceeded', '試行回数が上限を超えました', 429);
    return error('reauthentication_required', '再認証が必要です', 403);
  });
  app.delete('/api/me/totp', async (context) => {
    if (!dependencies.accountSecurityEnabled) return context.notFound();
    const user = await userFromRequest(context.req.raw);
    if (!user) return error('unauthorized', 'ログインが必要です', 401);
    const body = await parseBody(context.req.raw);
    if (typeof body.currentPassword !== 'string' || !isSixDigitBody(body.code))
      return error('invalid_request', '入力内容を確認してください', 400);
    const cipher = await totpCipher();
    if (!cipher) return totpUnavailable();
    const result = await userTotpCredentialDelete(
      {
        ...totpFactorDependencies(cipher),
        sessionRepository,
        auditLogRepository,
        tenantRepository,
      },
      {
        userId: String(user.id),
        passwordHash: String(user.password_hash),
        currentPassword: body.currentPassword,
        code: body.code,
      },
    );
    if (result.kind === 'deleted') return new Response(null, { status: 204 });
    if (result.kind === 'not_enrolled')
      return error('totp_not_enrolled', '二要素認証は登録されていません', 409);
    if (result.kind === 'tenant_requires_totp')
      return error(
        'tenant_requires_totp',
        '所属するテナントが二要素認証を必須にしています',
        403,
      );
    if (result.kind === 'locked')
      return error('mfa_attempts_exceeded', '試行回数が上限を超えました', 429);
    return error('reauthentication_required', '再認証が必要です', 403);
  });
  app.get('/api/tenants/:slug/security', async (context) => {
    if (!dependencies.accountSecurityEnabled) return context.notFound();
    const guard = await ownerTenantGuard(
      context.req.raw,
      context.req.param('slug'),
    );
    if ('response' in guard) return guard.response;
    return json(
      await tenantSecurityGet({ tenantRepository }, { tenant: guard.tenant }),
    );
  });
  app.put('/api/tenants/:slug/security', async (context) => {
    if (!dependencies.accountSecurityEnabled) return context.notFound();
    const guard = await ownerTenantGuard(
      context.req.raw,
      context.req.param('slug'),
    );
    if ('response' in guard) return guard.response;
    const body = await parseBody(context.req.raw);
    if (typeof body.requireTotp !== 'boolean')
      return error('invalid_request', '入力内容を確認してください', 400);
    if (body.requireTotp && !dependencies.totpEncryptionKey)
      return totpUnavailable();
    return json(
      await tenantTotpRequirementUpdate(
        {
          tenantRepository,
          auditLogRepository,
          clock: dependencies.clock,
        },
        {
          tenantId: guard.tenant.id,
          actorUserId: String(guard.user.id),
          requireTotp: body.requireTotp,
        },
      ),
    );
  });
  app.post('/api/tenants/:slug/users/:userId/totp-reset', async (context) => {
    if (!dependencies.accountSecurityEnabled) return context.notFound();
    const user = await userFromRequest(context.req.raw);
    if (!user) return error('unauthorized', 'ログインが必要です', 401);
    const tenant = await tenantRepository.findBySlug(context.req.param('slug'));
    if (!tenant) return error('notFound', 'テナントが見つかりません', 404);
    const result = await userTotpCredentialReset(
      {
        credentialRepository: totpCredentialRepository,
        sessionRepository,
        challengeRepository: totpChallengeRepository,
        tenantRepository,
        auditLogRepository,
        clock: dependencies.clock,
      },
      {
        actorUserId: String(user.id),
        actorIsSuperAdmin: (await rolesFor(String(user.id), null)).some(
          isSuperAdminRole,
        ),
        tenantId: tenant.id,
        targetUserId: context.req.param('userId'),
      },
    );
    if (result.kind === 'not_found')
      return error('notFound', 'ユーザーが見つかりません', 404);
    if (result.kind === 'forbidden')
      return error('forbidden', '権限がありません', 403);
    return json({ reset: true });
  });
  app.post('/api/password-reset-requests', async (context) => {
    const body = await parseBody(context.req.raw);
    if (!isCredentialInput(body.email))
      return error(
        'invalid_request',
        'メールアドレスは文字列で指定してください',
        400,
      );
    if (
      await isAttemptRejected(dependencies, context.req.raw, String(body.email))
    )
      return rateLimitedResponse();
    const user = await one(db, 'SELECT * FROM users WHERE email=?', body.email);
    if (user) {
      const token = newId();
      await db
        .prepare('INSERT INTO password_resets VALUES (?,?,?,0)')
        .bind(
          await sha256TokenHash(token),
          user.id,
          new Date(dependencies.clock.now().getTime() + 3600000).toISOString(),
        )
        .run();
      await dependencies.mailSender.send({
        to: String(user.email),
        subject: 'パスワード再設定',
        text: `${dependencies.appBaseUrl}/password-reset/confirm?token=${token}`,
      });
    }
    return json({ accepted: true }, 202);
  });
  app.post('/api/password-resets', async (context) => {
    const body = await parseBody(context.req.raw);
    if (await isAttemptRejected(dependencies, context.req.raw, null))
      return rateLimitedResponse();
    const found = await findUnusedPasswordReset(String(body.token));
    if (
      !found ||
      String(found.expires_at) <= nowIso(dependencies.clock) ||
      String(body.password).length < 12
    )
      return error('invalidToken', 'トークンが無効です', 400);
    const updated = await db
      .prepare(
        'UPDATE password_resets SET used=1 WHERE token_hash=? AND used=0 AND expires_at>?',
      )
      .bind(found.token_hash, nowIso(dependencies.clock))
      .run();
    if (updated.meta.changes !== 1)
      return error('invalidToken', 'トークンが無効です', 400);
    await db.batch([
      db
        .prepare('UPDATE users SET password_hash=? WHERE id=?')
        .bind(await hash(String(body.password)), found.user_id),
      db.prepare('DELETE FROM sessions WHERE user_id=?').bind(found.user_id),
      db
        .prepare('DELETE FROM totp_login_challenges WHERE user_id=?')
        .bind(found.user_id),
    ]);
    return new Response(null, { status: 204 });
  });
  app.get('/api/invitations/:token', async (context) => {
    if (await isAttemptRejected(dependencies, context.req.raw, null))
      return rateLimitedResponse();
    const invitation = await findPendingInvitation(context.req.param('token'));
    return invitation
      ? String(invitation.expires_at) > nowIso(dependencies.clock)
        ? json({
            email: invitation.email,
            tenantName: invitation.tenant_name,
            roleName: invitation.role_name,
          })
        : error('notFound', '招待が見つかりません', 404)
      : error('notFound', '招待が見つかりません', 404);
  });
  app.post('/api/invitations/:token/acceptance', async (context) => {
    const body = await parseBody(context.req.raw);
    if (await isAttemptRejected(dependencies, context.req.raw, null))
      return rateLimitedResponse();
    const invitation = await findPendingInvitation(context.req.param('token'));
    if (
      !invitation ||
      String(invitation.expires_at) <= nowIso(dependencies.clock) ||
      String(body.password).length < 12
    )
      return error('notFound', '招待が見つかりません', 404);
    const requirementRow = dependencies.accountSecurityEnabled
      ? await one(
          db,
          'SELECT t.require_totp AS require_totp FROM roles r JOIN tenants t ON t.id=r.tenant_id WHERE r.id=?',
          invitation.role_id,
        )
      : null;
    const acceptanceStep = dependencies.accountSecurityEnabled
      ? loginStepDecide({
          hasActiveCredential: false,
          requiredByTenant: Number(requirementRow?.require_totp) === 1,
        })
      : 'session';
    if (acceptanceStep === 'enrollment' && !dependencies.totpEncryptionKey)
      return totpUnavailable();
    const userId = newId();
    const token = newId();
    await db.batch([
      db
        .prepare('INSERT INTO users VALUES (?,?,?,?,?)')
        .bind(
          userId,
          invitation.email,
          body.name,
          await hash(String(body.password)),
          'active',
        ),
      db
        .prepare('INSERT INTO user_roles VALUES (?,?,?)')
        .bind(userId, invitation.role_id, 'active'),
      db
        .prepare('UPDATE invitations SET status="accepted" WHERE id=?')
        .bind(invitation.id),
      ...(acceptanceStep === 'session'
        ? [
            db
              .prepare('INSERT INTO sessions VALUES (?,?,?)')
              .bind(
                token,
                userId,
                new Date(
                  dependencies.clock.now().getTime() + 86400000,
                ).toISOString(),
              ),
          ]
        : []),
    ]);
    const channelIds = JSON.parse(String(invitation.channel_ids)) as string[];
    for (const channelId of channelIds)
      await db
        .prepare('INSERT OR IGNORE INTO user_channels VALUES (?,?)')
        .bind(userId, channelId)
        .run();
    if (acceptanceStep === 'enrollment') {
      const challenge = await totpLoginChallengeCreate(
        {
          challengeRepository: totpChallengeRepository,
          digestToken: webCryptoSha256Hex,
          createToken: opaqueToken,
          clock: dependencies.clock,
        },
        { userId, purpose: 'enrollment' },
      );
      return json(
        { enrollmentRequired: true, challengeToken: challenge.challengeToken },
        201,
      );
    }
    return responseWithCookie({ id: userId }, 201, token);
  });
  app.post('/api/admin/tenants', async (context) => {
    const user = await userFromRequest(context.req.raw);
    if (
      !user ||
      !(await rolesFor(String(user.id), null)).some(isSuperAdminRole)
    )
      return error('forbidden', '権限がありません', 403);
    const body = await parseBody(context.req.raw);
    const tenantId = newId(),
      roleId = newId();
    await db.batch([
      db
        .prepare('INSERT INTO tenants (id,name,slug,status) VALUES (?,?,?,?)')
        .bind(tenantId, body.name, body.slug, 'active'),
      db
        .prepare('INSERT INTO roles VALUES (?,?,?,?,?)')
        .bind(roleId, tenantId, 'Owner', JSON.stringify(permissionCodes), 1),
    ]);
    return json(
      { id: tenantId, name: body.name, slug: body.slug, status: 'active' },
      201,
    );
  });
  app.get('/api/admin/tenants', async (context) => {
    const user = await userFromRequest(context.req.raw);
    if (
      !user ||
      !(await rolesFor(String(user.id), null)).some(isSuperAdminRole)
    )
      return error('forbidden', '権限がありません', 403);
    const rows = await list(
      db,
      'SELECT id,name,slug,status FROM tenants ORDER BY name',
    );
    return json({ items: rows, total: rows.length });
  });
  app.get('/api/admin/tenants/:slug', async (context) => {
    const user = await userFromRequest(context.req.raw);
    if (
      !user ||
      !(await rolesFor(String(user.id), null)).some(isSuperAdminRole)
    )
      return error('forbidden', '権限がありません', 403);
    const tenant = await one(
      db,
      'SELECT id,name,slug,status FROM tenants WHERE slug=?',
      context.req.param('slug'),
    );
    if (!tenant) return error('notFound', 'テナントが見つかりません', 404);
    const rows = await list(
      db,
      'SELECT u.id,u.email,u.name,u.status,GROUP_CONCAT(DISTINCT ur.role_id) AS role_ids,GROUP_CONCAT(DISTINCT uc.channel_id) AS channel_ids,(SELECT json_group_array(name) FROM (SELECT DISTINCT r2.name FROM roles r2 JOIN user_roles ur2 ON ur2.role_id=r2.id WHERE ur2.user_id=u.id AND r2.tenant_id=? ORDER BY r2.name)) AS role_names FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id LEFT JOIN user_channels uc ON uc.user_id=u.id WHERE r.tenant_id=? GROUP BY u.id ORDER BY u.name',
      tenant.id,
      tenant.id,
    );
    const users = rows.map((row) => ({
      id: row.id,
      email: row.email,
      name: row.name,
      status: row.status,
      roleIds: String(row.role_ids ?? '')
        .split(',')
        .filter(Boolean),
      roleNames: JSON.parse(String(row.role_names ?? '[]')) as string[],
      deliveryChannelIds: String(row.channel_ids ?? '')
        .split(',')
        .filter(Boolean),
    }));
    return json({ tenant, users });
  });
  app.get('/api/admin/llm-usages', async (context) => {
    const user = await userFromRequest(context.req.raw);
    if (
      !user ||
      !(await rolesFor(String(user.id), null)).some(isSuperAdminRole)
    )
      return error('forbidden', '権限がありません', 403);
    const rows = await list(
      db,
      'SELECT * FROM llm_usages ORDER BY created_at DESC',
    );
    return json({
      items: rows.map((r) => ({
        id: r.id,
        tenantId: r.tenant_id,
        purpose: r.purpose,
        model: r.model,
        inputTokens: r.input_tokens,
        cachedInputTokens: r.cached_input_tokens,
        outputTokens: r.output_tokens,
        costUsd: r.cost_usd,
        createdAt: r.created_at,
      })),
      total: rows.length,
    });
  });
  app.put('/api/admin/tenants/:slug/status', async (context) => {
    const user = await userFromRequest(context.req.raw);
    if (
      !user ||
      !(await rolesFor(String(user.id), null)).some(isSuperAdminRole)
    )
      return error('forbidden', '権限がありません', 403);
    const body = await parseBody(context.req.raw);
    const tenant = await one(
      db,
      'SELECT * FROM tenants WHERE slug=?',
      context.req.param('slug'),
    );
    if (!tenant) return error('notFound', 'テナントが見つかりません', 404);
    await db
      .prepare('UPDATE tenants SET status=? WHERE id=?')
      .bind(body.status, tenant.id)
      .run();
    return json({
      id: tenant.id,
      name: tenant.name,
      slug: tenant.slug,
      status: body.status,
    });
  });
  const tenantResources = [
    ['roles', 'roleManagement', 'roles'],
    ['writers', 'writerManagement', 'writers'],
    ['reviewers', 'reviewerManagement', 'reviewers'],
    ['source-materials', 'sourceMaterialManagement', 'source_materials'],
    ['delivery-channels', 'deliveryChannelManagement', 'delivery_channels'],
  ] as const;
  app.get('/api/tenants/:slug/users', async (context) => {
    const guard = await tenantGuard(
      context.req.raw,
      context.req.param('slug'),
      'userManagement',
    );
    if ('response' in guard) return guard.response;
    const rows = await list(
      db,
      'SELECT u.id,u.email,u.name,u.status, GROUP_CONCAT(DISTINCT ur.role_id) AS role_ids, (SELECT GROUP_CONCAT(DISTINCT uc2.channel_id) FROM user_channels uc2 JOIN delivery_channels c2 ON c2.id=uc2.channel_id WHERE uc2.user_id=u.id AND c2.tenant_id=?) AS channel_ids, (SELECT json_group_array(name) FROM (SELECT DISTINCT r2.name FROM roles r2 JOIN user_roles ur2 ON ur2.role_id=r2.id WHERE ur2.user_id=u.id AND r2.tenant_id=? ORDER BY r2.name)) AS role_names, CASE WHEN u.status="disabled" OR NOT EXISTS (SELECT 1 FROM user_roles ur3 JOIN roles r3 ON r3.id=ur3.role_id WHERE ur3.user_id=u.id AND r3.tenant_id=? AND ur3.status="active") THEN "disabled" ELSE "active" END AS tenant_status FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id AND r.tenant_id=? GROUP BY u.id ORDER BY u.name',
      guard.tenant.id,
      guard.tenant.id,
      guard.tenant.id,
      guard.tenant.id,
    );
    const items = rows.map((row) => ({
      id: row.id,
      email: row.email,
      name: row.name,
      status: row.tenant_status,
      roleIds: String(row.role_ids ?? '')
        .split(',')
        .filter(Boolean),
      roleNames: JSON.parse(String(row.role_names ?? '[]')) as string[],
      deliveryChannelIds: String(row.channel_ids ?? '')
        .split(',')
        .filter(Boolean),
    }));
    return json({ items, total: items.length });
  });
  app.get('/api/tenants/:slug/deliveries', async (context) => {
    const guard = await tenantGuard(
      context.req.raw,
      context.req.param('slug'),
      'seriesArticleView',
    );
    if ('response' in guard) return guard.response;
    const allRows = await list(
      db,
      'SELECT d.id AS delivery_id,d.article_id,r.title AS article_title,d.channel_id AS delivery_channel_id,c.name AS channel_name,d.scheduled_at,d.status FROM deliveries d JOIN articles a ON a.id=d.article_id JOIN revisions r ON r.article_id=a.id AND r.number=(SELECT MAX(number) FROM revisions WHERE article_id=a.id) JOIN series s ON s.id=a.series_id JOIN delivery_channels c ON c.id=d.channel_id WHERE s.tenant_id=? ORDER BY d.scheduled_at',
      guard.tenant.id,
    );
    const rows = (
      await Promise.all(
        allRows.map(async (row) =>
          (await canSeeChannel(
            String(guard.user.id),
            String(guard.tenant.id),
            String(row.delivery_channel_id),
          ))
            ? row
            : null,
        ),
      )
    ).filter((row): row is Record<string, unknown> => row !== null);
    return json({
      items: rows.map((row) => ({
        deliveryId: row.delivery_id,
        articleId: row.article_id,
        articleTitle: row.article_title,
        deliveryChannelId: row.delivery_channel_id,
        channelName: row.channel_name,
        scheduledAt: row.scheduled_at,
        status: row.status,
      })),
      total: rows.length,
    });
  });
  app.get('/api/tenants/:slug/users/:id', async (context) => {
    const guard = await tenantGuard(
      context.req.raw,
      context.req.param('slug'),
      'userManagement',
    );
    if ('response' in guard) return guard.response;
    const user = await one(
      db,
      'SELECT u.id,u.email,u.name,u.status, CASE WHEN u.status="disabled" OR NOT EXISTS (SELECT 1 FROM user_roles ur2 JOIN roles r2 ON r2.id=ur2.role_id WHERE ur2.user_id=u.id AND r2.tenant_id=? AND ur2.status="active") THEN "disabled" ELSE "active" END AS tenant_status FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id AND r.tenant_id=? WHERE u.id=?',
      guard.tenant.id,
      guard.tenant.id,
      context.req.param('id'),
    );
    if (!user) return error('notFound', 'ユーザーが見つかりません', 404);
    const roles = await list(
      db,
      'SELECT id,tenant_id,name,permissions,fixed FROM roles WHERE tenant_id=?',
      guard.tenant.id,
    );
    const channels = await list(
      db,
      'SELECT id,tenant_id,name,reader_description FROM delivery_channels WHERE tenant_id=?',
      guard.tenant.id,
    );
    const roleIds = await list(
      db,
      'SELECT ur.role_id FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=? AND r.tenant_id=?',
      user.id,
      guard.tenant.id,
    );
    const roleNames = await list(
      db,
      'SELECT r.name FROM roles r JOIN user_roles ur ON ur.role_id=r.id WHERE ur.user_id=? AND r.tenant_id=? ORDER BY r.name',
      user.id,
      guard.tenant.id,
    );
    const channelIds = await list(
      db,
      'SELECT uc.channel_id FROM user_channels uc JOIN delivery_channels c ON c.id=uc.channel_id WHERE uc.user_id=? AND c.tenant_id=?',
      user.id,
      guard.tenant.id,
    );
    return json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        status: user.tenant_status,
        roleIds: roleIds.map((row) => row.role_id),
        roleNames: roleNames.map((row) => String(row.name)),
        deliveryChannelIds: channelIds.map((row) => row.channel_id),
      },
      roles: roles.map((row) => ({
        id: row.id,
        tenantId: row.tenant_id,
        name: row.name,
        permissions: JSON.parse(String(row.permissions)),
        fixed: Boolean(row.fixed),
      })),
      deliveryChannels: channels.map((row) => ({
        id: row.id,
        tenantId: row.tenant_id,
        name: row.name,
        readerDescription: row.reader_description,
      })),
    });
  });
  app.put('/api/tenants/:slug/users/:id', async (context) => {
    const guard = await tenantGuard(
      context.req.raw,
      context.req.param('slug'),
      'userManagement',
    );
    if ('response' in guard) return guard.response;
    const body = await parseBody(context.req.raw);
    const user = await one(
      db,
      'SELECT u.id FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id AND r.tenant_id=? WHERE u.id=?',
      guard.tenant.id,
      context.req.param('id'),
    );
    if (!user) return error('notFound', 'ユーザーが見つかりません', 404);
    const roleIds = Array.isArray(body.roleIds) ? body.roleIds : [];
    const channelIds = Array.isArray(body.deliveryChannelIds)
      ? body.deliveryChannelIds
      : [];
    if (
      roleIds.length === 0 ||
      !['active', 'disabled'].includes(String(body.status)) ||
      roleIds.some((roleId) => typeof roleId !== 'string') ||
      channelIds.some((channelId) => typeof channelId !== 'string')
    )
      return error('invalidRequest', '入力内容が不正です', 400);
    const validRoles = await list(
      db,
      `SELECT id FROM roles WHERE tenant_id=? AND id IN (${roleIds.map(() => '?').join(',')})`,
      guard.tenant.id,
      ...roleIds,
    );
    const validChannels = channelIds.length
      ? await list(
          db,
          `SELECT id FROM delivery_channels WHERE tenant_id=? AND id IN (${channelIds.map(() => '?').join(',')})`,
          guard.tenant.id,
          ...channelIds,
        )
      : [];
    if (
      validRoles.length !== roleIds.length ||
      validChannels.length !== channelIds.length
    )
      return error('invalidRequest', '入力内容が不正です', 400);
    const membershipStatus = String(body.status);
    await db.batch([
      db
        .prepare(
          'DELETE FROM user_roles WHERE user_id=? AND role_id IN (SELECT id FROM roles WHERE tenant_id=?)',
        )
        .bind(user.id, guard.tenant.id),
      ...roleIds.map((roleId) =>
        db
          .prepare(
            'INSERT INTO user_roles (user_id,role_id,status) VALUES (?,?,?)',
          )
          .bind(user.id, roleId, membershipStatus),
      ),
      db
        .prepare(
          'DELETE FROM user_channels WHERE user_id=? AND channel_id IN (SELECT id FROM delivery_channels WHERE tenant_id=?)',
        )
        .bind(user.id, guard.tenant.id),
      ...channelIds.map((channelId) =>
        db
          .prepare('INSERT INTO user_channels VALUES (?,?)')
          .bind(user.id, channelId),
      ),
      ...(membershipStatus === 'active'
        ? [
            db
              .prepare('UPDATE users SET status="active" WHERE id=?')
              .bind(user.id),
          ]
        : []),
    ]);
    return json({ id: user.id });
  });
  for (const [path, permission, table] of tenantResources) {
    app.get(`/api/tenants/:slug/${path}`, async (context) => {
      const guard = await tenantGuard(
        context.req.raw,
        context.req.param('slug'),
        table === 'delivery_channels'
          ? [
              'deliveryChannelManagement',
              'seriesArticleEdit',
              'deliveryScheduling',
            ]
          : permission,
      );
      if ('response' in guard) return guard.response;
      let rows = await list(
        db,
        `SELECT * FROM ${table} WHERE tenant_id=?${table === 'roles' ? ' ORDER BY fixed DESC, name ASC' : ''}`,
        guard.tenant.id,
      );
      if (
        table === 'delivery_channels' &&
        !(await hasPermission(
          guard.user,
          String(guard.tenant.id),
          'deliveryChannelManagement',
        ))
      ) {
        rows = (
          await Promise.all(
            rows.map(async (row) =>
              (await canSeeChannel(
                String(guard.user.id),
                String(guard.tenant.id),
                String(row.id),
              ))
                ? row
                : null,
            ),
          )
        ).filter((row): row is Record<string, unknown> => row !== null);
      }
      const channelIdsWithIntegration =
        table === 'delivery_channels'
          ? new Set(
              (
                await list(
                  db,
                  'SELECT i.channel_id FROM integrations i JOIN delivery_channels c ON c.id=i.channel_id WHERE c.tenant_id=?',
                  guard.tenant.id,
                )
              ).map((row) => String(row.channel_id)),
            )
          : new Set<string>();
      const items = rows.map((row) =>
        table === 'roles'
          ? {
              id: row.id,
              tenantId: row.tenant_id,
              name: row.name,
              permissions: JSON.parse(String(row.permissions)),
              fixed: Boolean(row.fixed),
            }
          : table === 'source_materials'
            ? {
                id: row.id,
                tenantId: row.tenant_id,
                kind: row.kind,
                title: row.title,
                source: row.source,
                body: row.body,
                importedAt: row.imported_at,
              }
            : table === 'delivery_channels'
              ? {
                  id: row.id,
                  tenantId: row.tenant_id,
                  name: row.name,
                  readerDescription: row.reader_description,
                  hasIntegration: channelIdsWithIntegration.has(String(row.id)),
                }
              : row,
      );
      return json({ items, total: items.length });
    });
    app.get(`/api/tenants/:slug/${path}/:id`, async (context) => {
      const guard = await tenantGuard(
        context.req.raw,
        context.req.param('slug'),
        permission,
      );
      if ('response' in guard) return guard.response;
      const requestedResourceId =
        table === 'roles' && context.req.param('id') === 'owner-role'
          ? await one(
              db,
              'SELECT id FROM roles WHERE fixed=1 AND tenant_id=?',
              guard.tenant.id,
            )
          : { id: context.req.param('id') };
      const resource = await one(
        db,
        `SELECT * FROM ${table} WHERE id=? AND tenant_id=?`,
        requestedResourceId?.id,
        guard.tenant.id,
      );
      if (!resource) return error('notFound', '対象が見つかりません', 404);
      if (table === 'delivery_channels') {
        const integration = await one(
          db,
          'SELECT mode,endpoint_url,credential_reference FROM integrations WHERE channel_id=?',
          resource.id,
        );
        return json({
          deliveryChannel: {
            id: resource.id,
            tenantId: resource.tenant_id,
            name: resource.name,
            readerDescription: resource.reader_description,
          },
          integration: integration
            ? {
                mode: integration.mode,
                endpointUrl: integration.endpoint_url,
                credentialReference: integration.credential_reference,
              }
            : null,
        });
      }
      if (table === 'reviewers')
        return json({
          id: resource.id,
          tenantId: resource.tenant_id,
          name: resource.name,
          viewpoint: resource.viewpoint,
          instruction: resource.instruction,
        });
      if (table === 'source_materials')
        return json({
          id: resource.id,
          tenantId: resource.tenant_id,
          kind: resource.kind,
          title: resource.title,
          source: resource.source,
          body: resource.body,
          importedAt: resource.imported_at,
        });
      if (table === 'writers')
        return json({
          writer: resource,
          styleReferenceArticles: await list(
            db,
            'SELECT * FROM style_references WHERE writer_id=?',
            resource.id,
          ),
          styleGuides: await list(
            db,
            'SELECT * FROM style_guides WHERE writer_id=? ORDER BY version DESC',
            resource.id,
          ),
          styleGuideJob: null,
        });
      return json(resource);
    });
    app.post(`/api/tenants/:slug/${path}`, async (context) => {
      const guard = await tenantGuard(
        context.req.raw,
        context.req.param('slug'),
        permission,
      );
      if ('response' in guard) return guard.response;
      const body = await parseBody(context.req.raw);
      if (table === 'roles' && isFixedRoleName(body.name))
        return error(
          'conflict',
          'このロール名は使用できません。別の名前を入力してください',
          409,
        );
      if (
        table === 'roles' &&
        (await roleNameExists(String(guard.tenant.id), body.name))
      )
        return error(
          'conflict',
          'このロール名は使用できません。別の名前を入力してください',
          409,
        );
      const id = newId();
      if (table === 'roles')
        await db
          .prepare('INSERT INTO roles VALUES (?,?,?,?,0)')
          .bind(
            id,
            guard.tenant.id,
            body.name,
            JSON.stringify(body.permissions),
          )
          .run();
      if (table === 'writers')
        await db
          .prepare('INSERT INTO writers VALUES (?,?,?,?)')
          .bind(id, guard.tenant.id, body.name, body.persona)
          .run();
      if (table === 'reviewers')
        await db
          .prepare('INSERT INTO reviewers VALUES (?,?,?,?,?)')
          .bind(
            id,
            guard.tenant.id,
            body.name,
            body.viewpoint,
            body.instruction,
          )
          .run();
      if (table === 'source_materials')
        await db
          .prepare('INSERT INTO source_materials VALUES (?,?,?,?,?,?,?)')
          .bind(
            id,
            guard.tenant.id,
            body.kind,
            body.title,
            body.source,
            body.body,
            nowIso(dependencies.clock),
          )
          .run();
      if (table === 'delivery_channels')
        await db
          .prepare('INSERT INTO delivery_channels VALUES (?,?,?,?)')
          .bind(id, guard.tenant.id, body.name, body.readerDescription)
          .run();
      await recordAudit(
        String(guard.tenant.id),
        String(guard.user.id),
        'create',
        table,
        id,
      );
      return json({ id, ...body, tenantId: guard.tenant.id }, 201);
    });
    if (table === 'source_materials')
      app.delete(`/api/tenants/:slug/${path}/:id`, async (context) => {
        const guard = await tenantGuard(
          context.req.raw,
          context.req.param('slug'),
          permission,
        );
        if ('response' in guard) return guard.response;
        await db
          .prepare('DELETE FROM source_materials WHERE id=? AND tenant_id=?')
          .bind(context.req.param('id'), guard.tenant.id)
          .run();
        await recordAudit(
          String(guard.tenant.id),
          String(guard.user.id),
          'delete',
          'sourceMaterial',
          context.req.param('id'),
        );
        return new Response(null, { status: 204 });
      });
  }
  app.put('/api/tenants/:slug/roles/:roleId', async (context) => {
    const guard = await tenantGuard(
      context.req.raw,
      context.req.param('slug'),
      'roleManagement',
    );
    if ('response' in guard) return guard.response;
    const roleId = context.req.param('roleId');
    const role =
      roleId === 'owner'
        ? await one(
            db,
            'SELECT * FROM roles WHERE fixed=1 AND tenant_id=?',
            guard.tenant.id,
          )
        : await one(
            db,
            'SELECT * FROM roles WHERE id=? AND tenant_id=?',
            roleId,
            guard.tenant.id,
          );
    if (!role) return error('notFound', 'ロールが見つかりません', 404);
    if (role.fixed) return error('conflict', '固定ロールは変更できません', 409);
    const body = await parseBody(context.req.raw);
    if (isFixedRoleName(body.name))
      return error(
        'conflict',
        'このロール名は使用できません。別の名前を入力してください',
        409,
      );
    if (
      await roleNameExists(String(guard.tenant.id), body.name, String(role.id))
    )
      return error(
        'conflict',
        'このロール名は使用できません。別の名前を入力してください',
        409,
      );
    await db
      .prepare('UPDATE roles SET name=?,permissions=? WHERE id=?')
      .bind(body.name, JSON.stringify(body.permissions), role.id)
      .run();
    await recordAudit(
      String(guard.tenant.id),
      String(guard.user.id),
      'update',
      'role',
      String(role.id),
    );
    return json({
      id: role.id,
      ...body,
      tenantId: guard.tenant.id,
      fixed: false,
    });
  });
  app.post('/api/tenants/:slug/user-invitations', async (context) => {
    const guard = await tenantGuard(
      context.req.raw,
      context.req.param('slug'),
      'userManagement',
    );
    if ('response' in guard) return guard.response;
    const body = await parseBody(context.req.raw);
    const role = await one(
      db,
      'SELECT id FROM roles WHERE id=? AND tenant_id=?',
      body.roleId,
      guard.tenant.id,
    );
    const invitationChannels = (body.deliveryChannelIds as string[]) ?? [];
    const validChannels = invitationChannels.length
      ? await list(
          db,
          'SELECT id FROM delivery_channels WHERE tenant_id=? AND id IN (' +
            invitationChannels.map(() => '?').join(',') +
            ')',
          guard.tenant.id,
          ...invitationChannels,
        )
      : [];
    if (!role || validChannels.length !== invitationChannels.length)
      return error('notFound', '対象が見つかりません', 404);
    const id = newId(),
      token = newId();
    await db
      .prepare('INSERT INTO invitations VALUES (?,?,?,?,?,?,?)')
      .bind(
        id,
        await sha256TokenHash(token),
        body.email,
        body.roleId,
        JSON.stringify(body.deliveryChannelIds),
        new Date(dependencies.clock.now().getTime() + 604800000).toISOString(),
        'pending',
      )
      .run();
    let mailDelivered = true;
    try {
      await dependencies.mailSender.send({
        to: String(body.email),
        subject: '招待',
        text: `${dependencies.appBaseUrl}/invitations/${token}`,
      });
    } catch {
      mailDelivered = false;
      await notifyOperatorError(
        {
          mailSender: dependencies.mailSender,
          operatorNotificationEmail:
            dependencies.operatorNotificationEmail ?? '',
        },
        {
          source: 'invitation-mail',
          summary: 'Invitation mail delivery failed',
          detail: `tenantId: ${guard.tenant.id}\ninvitationId: ${id}`,
          occurredAt: dependencies.clock.now(),
        },
      );
    }
    return json(
      {
        id,
        invitationUrl: `${dependencies.appBaseUrl}/invitations/${token}`,
        mailDelivered,
      },
      201,
    );
  });
  app.put(
    '/api/tenants/:slug/delivery-channels/:id/integration',
    async (context) => {
      const guard = await tenantGuard(
        context.req.raw,
        context.req.param('slug'),
        'deliveryChannelManagement',
      );
      if ('response' in guard) return guard.response;
      const channel = await one(
        db,
        'SELECT * FROM delivery_channels WHERE id=? AND tenant_id=?',
        context.req.param('id'),
        guard.tenant.id,
      );
      if (!channel)
        return error('notFound', '配信チャネルが見つかりません', 404);
      const body = await parseBody(context.req.raw);
      if (
        body.credentialReference !== null &&
        body.credentialReference !== undefined &&
        !String(body.credentialReference).startsWith('DELIVERY_')
      )
        return error(
          'invalidRequest',
          'credentialReferenceはDELIVERY_で始める必要があります',
          400,
        );
      if (body.mode === 'push' && body.endpointUrl) {
        try {
          const endpoint = new URL(String(body.endpointUrl));
          if (
            endpoint.protocol !== 'https:' ||
            isPrivateHostname(endpoint.hostname)
          )
            return error('invalidRequest', '安全な公開URLが必要です', 400);
        } catch {
          return error('invalidRequest', 'URLが不正です', 400);
        }
      }
      await db
        .prepare(
          'INSERT OR REPLACE INTO integrations (channel_id,mode,endpoint_url,credential_reference,api_token_hash) VALUES (?,?,?,?,COALESCE((SELECT api_token_hash FROM integrations WHERE channel_id=?),NULL))',
        )
        .bind(
          channel.id,
          body.mode,
          body.endpointUrl ?? null,
          body.credentialReference ?? null,
          channel.id,
        )
        .run();
      return json({
        mode: body.mode,
        endpointUrl: body.endpointUrl ?? null,
        credentialReference: body.credentialReference ?? null,
      });
    },
  );
  app.post(
    '/api/tenants/:slug/delivery-channels/:id/integration/api-token',
    async (context) => {
      const guard = await tenantGuard(
        context.req.raw,
        context.req.param('slug'),
        'deliveryChannelManagement',
      );
      if ('response' in guard) return guard.response;
      const channel = await one(
        db,
        'SELECT * FROM delivery_channels WHERE id=? AND tenant_id=?',
        context.req.param('id'),
        guard.tenant.id,
      );
      if (!channel)
        return error('notFound', '配信チャネルが見つかりません', 404);
      const integration = await one(
        db,
        'SELECT channel_id FROM integrations WHERE channel_id=?',
        channel.id,
      );
      if (!integration)
        return error(
          'integrationNotSaved',
          '連携設定を保存してからAPIトークンを発行してください',
          409,
        );
      const apiToken = newId();
      const updated = await db
        .prepare('UPDATE integrations SET api_token_hash=? WHERE channel_id=?')
        .bind(await hash(apiToken), channel.id)
        .run();
      if (updated.meta.changes !== 1)
        return error(
          'integrationNotSaved',
          '連携設定を保存してからAPIトークンを発行してください',
          409,
        );
      return json({ id: channel.id, apiToken }, 201);
    },
  );
  app.post('/api/tenants/:slug/series', async (context) => {
    const guard = await tenantGuard(
      context.req.raw,
      context.req.param('slug'),
      'seriesArticleEdit',
    );
    if ('response' in guard) return guard.response;
    const body = await parseBody(context.req.raw);
    const writer = await one(
      db,
      'SELECT id FROM writers WHERE id=? AND tenant_id=?',
      body.writerId,
      guard.tenant.id,
    );
    const channels = await list(
      db,
      'SELECT id FROM delivery_channels WHERE tenant_id=? AND id IN (' +
        (body.deliveryChannelIds as string[]).map(() => '?').join(',') +
        ')',
      guard.tenant.id,
      ...(body.deliveryChannelIds as string[]),
    );
    if (
      !writer ||
      channels.length !== (body.deliveryChannelIds as string[]).length
    )
      return error('notFound', '対象が見つかりません', 404);
    for (const channel of channels)
      if (
        !(await canSeeChannel(
          String(guard.user.id),
          String(guard.tenant.id),
          String(channel.id),
        ))
      )
        return error('notFound', '対象が見つかりません', 404);
    const id = newId();
    await db
      .prepare('INSERT INTO series VALUES (?,?,?,?,?,?,?,?,?)')
      .bind(
        id,
        guard.tenant.id,
        body.writerId,
        body.title,
        body.purpose,
        body.articleCount,
        'writing',
        null,
        null,
      )
      .run();
    for (const channelId of body.deliveryChannelIds as string[])
      await db
        .prepare('INSERT INTO series_channels VALUES (?,?)')
        .bind(id, channelId)
        .run();
    return json(
      {
        id,
        ...body,
        tenantId: guard.tenant.id,
        planStatus: 'writing',
        planApprovedBy: null,
        planApprovedAt: null,
      },
      201,
    );
  });
  app.get('/api/tenants/:slug/series', async (context) => {
    const guard = await tenantGuard(
      context.req.raw,
      context.req.param('slug'),
      'seriesArticleView',
    );
    if ('response' in guard) return guard.response;
    let rows = await list(
      db,
      'SELECT s.*,w.name AS writer_name,GROUP_CONCAT(DISTINCT c.name) AS channel_names FROM series s LEFT JOIN writers w ON w.id=s.writer_id LEFT JOIN series_channels sc ON sc.series_id=s.id LEFT JOIN delivery_channels c ON c.id=sc.channel_id WHERE s.tenant_id=? GROUP BY s.id',
      guard.tenant.id,
    );
    const visibleRows = await Promise.all(
      rows.map(async (row) =>
        (await canSeeSeries(
          String(guard.user.id),
          String(guard.tenant.id),
          String(row.id),
        ))
          ? row
          : null,
      ),
    );
    rows = visibleRows.filter(
      (row): row is Record<string, unknown> => row !== null,
    );
    return json({
      items: rows.map((r) =>
        seriesDto({
          ...r,
          writerName: r.writer_name,
          channelName: r.channel_names,
        }),
      ),
      total: rows.length,
    });
  });
  app.get('/api/tenants/:slug/series/:id', async (context) => {
    const guard = await tenantGuard(
      context.req.raw,
      context.req.param('slug'),
      'seriesArticleView',
    );
    if ('response' in guard) return guard.response;
    const series = await one(
      db,
      'SELECT * FROM series WHERE id=? AND tenant_id=?',
      context.req.param('id'),
      guard.tenant.id,
    );
    if (!series) return error('notFound', '連載が見つかりません', 404);
    if (
      !(await canSeeSeries(
        String(guard.user.id),
        String(guard.tenant.id),
        String(series.id),
      ))
    )
      return error('notFound', '連載が見つかりません', 404);
    const writer = await one(
      db,
      'SELECT * FROM writers WHERE id=? AND tenant_id=?',
      series.writer_id,
      guard.tenant.id,
    );
    const episodes = await list(
      db,
      'SELECT * FROM episodes WHERE series_id=? ORDER BY sequence',
      series.id,
    );
    const articles = await list(
      db,
      'SELECT * FROM articles WHERE series_id=? ORDER BY sequence',
      series.id,
    );
    const channels = await list(
      db,
      'SELECT c.* FROM delivery_channels c JOIN series_channels sc ON sc.channel_id=c.id WHERE sc.series_id=?',
      series.id,
    );
    const visibleChannels = (
      await Promise.all(
        channels.map(async (channel) =>
          (await canSeeChannel(
            String(guard.user.id),
            String(guard.tenant.id),
            String(channel.id),
          ))
            ? channel
            : null,
        ),
      )
    ).filter((channel): channel is Record<string, unknown> => channel !== null);
    return json({
      series: seriesDto(series),
      writer,
      deliveryChannels: visibleChannels,
      episodes,
      articles: articles.map(articleDto),
    });
  });
  app.put('/api/tenants/:slug/series/:id/plan-approval', async (context) => {
    const guard = await tenantGuard(
      context.req.raw,
      context.req.param('slug'),
      'seriesArticleEdit',
    );
    if ('response' in guard) return guard.response;
    const series = await one(
      db,
      'SELECT * FROM series WHERE id=? AND tenant_id=?',
      context.req.param('id'),
      guard.tenant.id,
    );
    if (!series) return error('notFound', '連載が見つかりません', 404);
    if (
      !(await canSeeSeries(
        String(guard.user.id),
        String(guard.tenant.id),
        String(series.id),
      ))
    )
      return error('notFound', '連載が見つかりません', 404);
    if (
      series.plan_status !== 'awaitingApproval' &&
      series.plan_status !== 'writing'
    )
      return error('conflict', '計画が承認待ちではありません', 409);
    if (series.plan_status === 'writing')
      await db
        .prepare('INSERT INTO episodes VALUES (?,?,?)')
        .bind(series.id, 1, '素材の価値を伝える')
        .run();
    await db
      .prepare(
        'UPDATE series SET plan_status="approved",plan_approved_by=?,plan_approved_at=? WHERE id=?',
      )
      .bind(guard.user.id, nowIso(dependencies.clock), series.id)
      .run();
    const updated = await one(db, 'SELECT * FROM series WHERE id=?', series.id);
    const articles = await list(
      db,
      'SELECT * FROM articles WHERE series_id=?',
      series.id,
    );
    return json({
      series: seriesDto(updated!),
      articles: articles.map(articleDto),
    });
  });
  app.get('/api/tenants/:slug/articles', async (context) => {
    const guard = await tenantGuard(
      context.req.raw,
      context.req.param('slug'),
      'seriesArticleView',
    );
    if ('response' in guard) return guard.response;
    let rows = await list(
      db,
      'SELECT a.*, (SELECT r.title FROM revisions r WHERE r.article_id=a.id ORDER BY r.number DESC LIMIT 1) AS title, s.title AS series_title FROM articles a JOIN series s ON s.id=a.series_id WHERE s.tenant_id=?',
      guard.tenant.id,
    );
    const visibleRows = await Promise.all(
      rows.map(async (row) =>
        (await canSeeSeries(
          String(guard.user.id),
          String(guard.tenant.id),
          String(row.series_id),
        ))
          ? row
          : null,
      ),
    );
    rows = visibleRows.filter(
      (row): row is Record<string, unknown> => row !== null,
    );
    return json({
      items: rows.map((row) =>
        articleDto({ ...row, seriesTitle: row.series_title }),
      ),
      total: rows.length,
    });
  });
  app.get('/api/tenants/:slug/articles/:id', async (context) => {
    const guard = await tenantGuard(
      context.req.raw,
      context.req.param('slug'),
      'seriesArticleView',
    );
    if ('response' in guard) return guard.response;
    const article = await one(
      db,
      'SELECT a.* FROM articles a JOIN series s ON s.id=a.series_id WHERE a.id=? AND s.tenant_id=?',
      context.req.param('id'),
      guard.tenant.id,
    );
    if (!article) return error('notFound', '記事が見つかりません', 404);
    if (
      !(await canSeeSeries(
        String(guard.user.id),
        String(guard.tenant.id),
        String(article.series_id),
      ))
    )
      return error('notFound', '記事が見つかりません', 404);
    const revisions = await list(
      db,
      'SELECT * FROM revisions WHERE article_id=? ORDER BY number',
      article.id,
    );
    const reviews = await list(
      db,
      'SELECT * FROM reviews WHERE revision_id IN (SELECT id FROM revisions WHERE article_id=?)',
      article.id,
    );
    const deliveries = await list(
      db,
      'SELECT * FROM deliveries WHERE article_id=?',
      article.id,
    );
    const channels = await list(
      db,
      'SELECT c.* FROM delivery_channels c JOIN series_channels sc ON sc.channel_id=c.id WHERE sc.series_id=?',
      article.series_id,
    );
    const visibleChannels = (
      await Promise.all(
        channels.map(async (channel) =>
          (await canSeeChannel(
            String(guard.user.id),
            String(guard.tenant.id),
            String(channel.id),
          ))
            ? channel
            : null,
        ),
      )
    ).filter((channel): channel is Record<string, unknown> => channel !== null);
    const visibleChannelIds = new Set(
      visibleChannels.map((channel) => String(channel.id)),
    );
    const reviewChannelIds = [
      ...new Set(reviews.map((review) => String(review.channel_id))),
    ];
    const visibleReviewChannelIds = new Set(
      (
        await Promise.all(
          reviewChannelIds.map(async (channelId) =>
            (await canSeeChannel(
              String(guard.user.id),
              String(guard.tenant.id),
              channelId,
            ))
              ? channelId
              : null,
          ),
        )
      ).filter((channelId): channelId is string => channelId !== null),
    );
    return json({
      article: articleDto({
        ...article,
        title: (
          await one(
            db,
            'SELECT title FROM revisions WHERE article_id=? ORDER BY number DESC LIMIT 1',
            article.id,
          )
        )?.title,
      }),
      series: await one(
        db,
        'SELECT * FROM series WHERE id=? AND tenant_id=?',
        article.series_id,
        guard.tenant.id,
      ),
      revisions: revisions.map(revisionDto),
      reviews: reviews
        .filter((review) =>
          visibleReviewChannelIds.has(String(review.channel_id)),
        )
        .map(reviewDto),
      deliveries: deliveries
        .filter((delivery) =>
          visibleChannelIds.has(String(delivery.channel_id)),
        )
        .map(deliveryDto),
      deliveryChannels: visibleChannels.map((c) => ({
        id: c.id,
        tenantId: c.tenant_id,
        name: c.name,
        readerDescription: c.reader_description,
      })),
      reviewers: await list(
        db,
        'SELECT id,name FROM reviewers WHERE tenant_id=?',
        guard.tenant.id,
      ),
    });
  });
  app.put('/api/tenants/:slug/articles/:id/approval', async (context) => {
    const guard = await tenantGuard(
      context.req.raw,
      context.req.param('slug'),
      'articleApproval',
    );
    if ('response' in guard) return guard.response;
    const body = await parseBody(context.req.raw);
    const article = await one(
      db,
      'SELECT a.* FROM articles a JOIN series s ON s.id=a.series_id WHERE a.id=? AND s.tenant_id=?',
      context.req.param('id'),
      guard.tenant.id,
    );
    if (!article) return error('notFound', '記事が見つかりません', 404);
    if (
      !(await canSeeSeries(
        String(guard.user.id),
        String(guard.tenant.id),
        String(article.series_id),
      ))
    )
      return error('notFound', '記事が見つかりません', 404);
    if (article.status !== 'awaitingApproval')
      return error('conflict', '承認待ちではありません', 409);
    const sent = await one(
      db,
      'SELECT id FROM deliveries WHERE article_id=? AND status="sent" LIMIT 1',
      article.id,
    );
    if (sent) return error('conflict', '配信済みの記事は変更できません', 409);
    const rev = await one(
      db,
      'SELECT * FROM revisions WHERE article_id=? AND number=?',
      context.req.param('id'),
      body.revisionNumber,
    );
    if (!rev) return error('notFound', '版が見つかりません', 404);
    const scheduledDelivery = await one(
      db,
      'SELECT d.id FROM deliveries d JOIN revisions r ON r.id=d.sent_revision_id WHERE d.article_id=? AND d.status="scheduled" AND d.sent_revision_id<>? AND r.approved_by IS NOT NULL LIMIT 1',
      article.id,
      rev.id,
    );
    await db
      .prepare('UPDATE revisions SET approved_by=?,approved_at=? WHERE id=?')
      .bind(guard.user.id, nowIso(dependencies.clock), rev.id)
      .run();
    await db
      .prepare(
        `UPDATE articles SET status="${scheduledDelivery ? 'scheduled' : 'approved'}" WHERE id=?`,
      )
      .bind(context.req.param('id'))
      .run();
    await db
      .prepare(
        'UPDATE deliveries SET sent_revision_id=? WHERE article_id=? AND status="scheduled"',
      )
      .bind(rev.id, article.id)
      .run();
    return new Response(null, { status: 204 });
  });
  app.post(
    '/api/tenants/:slug/articles/:id/writer-revisions',
    async (context) => {
      const guard = await tenantGuard(
        context.req.raw,
        context.req.param('slug'),
        'seriesArticleEdit',
      );
      if ('response' in guard) return guard.response;
      const article = await one(
        db,
        'SELECT a.* FROM articles a JOIN series s ON s.id=a.series_id WHERE a.id=? AND s.tenant_id=?',
        context.req.param('id'),
        guard.tenant.id,
      );
      if (!article) return error('notFound', '記事が見つかりません', 404);
      if (
        !(await canSeeSeries(
          String(guard.user.id),
          String(guard.tenant.id),
          String(article.series_id),
        ))
      )
        return error('notFound', '記事が見つかりません', 404);
      if (article.status === 'writing' || article.status === 'reviewing')
        return error(
          'conflict',
          '執筆中か点検中の記事は、ライターに直させられません',
          409,
        );
      const sentOrActiveDelivery = await one(
        db,
        'SELECT id FROM deliveries WHERE article_id=? AND status IN ("sent", "sending") LIMIT 1',
        article.id,
      );
      if (sentOrActiveDelivery)
        return error(
          'conflict',
          '配信中か配信済みの記事は、ライターに直させられません',
          409,
        );
      const id = newId();
      const latest = await one(
        db,
        'SELECT MAX(number) number FROM revisions WHERE article_id=?',
        article.id,
      );
      const jobKey = `writer-revision:${article.id}:${Number(latest?.number ?? 0) + 1}`;
      const now = nowIso(dependencies.clock);
      await db
        .prepare('INSERT OR IGNORE INTO llm_jobs VALUES (?,?,?,?,?,?,?,?,?,?)')
        .bind(
          id,
          jobKey,
          'writer-revision',
          article.id,
          'pending',
          0,
          null,
          null,
          now,
          now,
        )
        .run();
      const job = await one(
        db,
        'SELECT id,status,attempts FROM llm_jobs WHERE job_key=?',
        jobKey,
      );
      if (job?.status === 'failed' && Number(job.attempts) >= 3)
        await db
          .prepare(
            'UPDATE llm_jobs SET status="pending",attempts=0,lease_until=NULL,error=NULL,updated_at=? WHERE job_key=? AND status="failed" AND attempts>=3',
          )
          .bind(now, jobKey)
          .run();
      return json({ id: job?.id ?? id }, 202);
    },
  );
  app.post('/api/tenants/:slug/articles/:id/revisions', async (context) => {
    const guard = await tenantGuard(
      context.req.raw,
      context.req.param('slug'),
      'seriesArticleEdit',
    );
    if ('response' in guard) return guard.response;
    const body = await parseBody(context.req.raw);
    const currentArticle = await one(
      db,
      'SELECT a.* FROM articles a JOIN series s ON s.id=a.series_id WHERE a.id=? AND s.tenant_id=?',
      context.req.param('id'),
      guard.tenant.id,
    );
    if (!currentArticle) return error('notFound', '記事が見つかりません', 404);
    if (
      !(await canSeeSeries(
        String(guard.user.id),
        String(guard.tenant.id),
        String(currentArticle.series_id),
      ))
    )
      return error('notFound', '記事が見つかりません', 404);
    const sentDelivery = await one(
      db,
      'SELECT id FROM deliveries WHERE article_id=? AND status="sent" LIMIT 1',
      currentArticle.id,
    );
    if (sentDelivery)
      return error('conflict', '配信済みの記事は変更できません', 409);
    const latest = await one(
      db,
      'SELECT MAX(number) number FROM revisions WHERE article_id=?',
      context.req.param('id'),
    );
    if (Number(latest?.number) !== Number(body.baseRevisionNumber))
      return error('conflict', '版が古くなっています', 409);
    const id = newId();
    await db
      .prepare('INSERT INTO revisions VALUES (?,?,?,?,?,?,?,?,?)')
      .bind(
        id,
        context.req.param('id'),
        Number(latest?.number) + 1,
        body.title,
        body.body,
        JSON.stringify(body.lineEvidences ?? []),
        guard.user.id,
        null,
        null,
      )
      .run();
    await db
      .prepare('UPDATE articles SET status="reviewing" WHERE id=?')
      .bind(context.req.param('id'))
      .run();
    return json(
      {
        id,
        articleId: context.req.param('id'),
        number: Number(latest?.number) + 1,
        title: body.title,
        body: body.body,
        lineEvidences: body.lineEvidences ?? [],
        createdByUserId: guard.user.id,
        approvedBy: null,
        approvedAt: null,
      },
      201,
    );
  });
  app.post('/api/tenants/:slug/articles/:id/deliveries', async (context) => {
    const guard = await tenantGuard(
      context.req.raw,
      context.req.param('slug'),
      'deliveryScheduling',
    );
    if ('response' in guard) return guard.response;
    const body = await parseBody(context.req.raw);
    const scheduledAtMs = Date.parse(String(body.scheduledAt));
    if (
      Number.isNaN(scheduledAtMs) ||
      scheduledAtMs < dependencies.clock.now().getTime()
    )
      return error(
        'invalidRequest',
        '予約の時刻は現在より後の日時で指定してください',
        400,
      );
    const scheduledAt = new Date(scheduledAtMs).toISOString();
    const article = await one(
      db,
      'SELECT a.* FROM articles a JOIN series s ON s.id=a.series_id WHERE a.id=? AND s.tenant_id=?',
      context.req.param('id'),
      guard.tenant.id,
    );
    if (
      !article ||
      !(await canSeeSeries(
        String(guard.user.id),
        String(guard.tenant.id),
        String(article.series_id),
      ))
    )
      return error('notFound', '記事が見つかりません', 404);
    const channel = await one(
      db,
      'SELECT c.id FROM delivery_channels c JOIN series_channels sc ON sc.channel_id=c.id WHERE c.id=? AND c.tenant_id=? AND sc.series_id=?',
      body.deliveryChannelId,
      guard.tenant.id,
      article.series_id,
    );
    if (
      !channel ||
      !(await canSeeChannel(
        String(guard.user.id),
        String(guard.tenant.id),
        String(channel.id),
      ))
    )
      return error('notFound', '配信チャネルが見つかりません', 404);
    const existing = await one(
      db,
      'SELECT * FROM deliveries WHERE article_id=? AND channel_id=? AND status<>"canceled"',
      context.req.param('id'),
      body.deliveryChannelId,
    );
    const latestRevision = await one(
      db,
      'SELECT * FROM revisions WHERE article_id=? ORDER BY number DESC LIMIT 1',
      context.req.param('id'),
    );
    if (existing) {
      if (existing.status === 'onHold' && latestRevision?.approved_by == null)
        return error(
          'conflict',
          '最新の版を承認してから予約し直してください',
          409,
        );
      if (existing.status === 'onHold' && latestRevision?.approved_by != null) {
        await db
          .prepare(
            'UPDATE deliveries SET scheduled_at=?,status="scheduled",sent_revision_id=? WHERE id=?',
          )
          .bind(scheduledAt, latestRevision.id, existing.id)
          .run();
        await db
          .prepare('UPDATE articles SET status="scheduled" WHERE id=?')
          .bind(article.id)
          .run();
        const rescheduled = await one(
          db,
          'SELECT * FROM deliveries WHERE id=?',
          existing.id,
        );
        return json(deliveryDto(rescheduled as Record<string, unknown>), 201);
      }
      return json(deliveryDto(existing), 201);
    }
    const rev = await one(
      db,
      'SELECT * FROM revisions WHERE article_id=? AND approved_by IS NOT NULL ORDER BY number DESC LIMIT 1',
      context.req.param('id'),
    );
    if (!article || !rev)
      return error('conflict', '承認済み記事だけ予約できます', 409);
    const id = newId();
    await db
      .prepare(
        'INSERT INTO deliveries (id,article_id,channel_id,scheduled_at,status,sent_revision_id) VALUES (?,?,?,?,?,?)',
      )
      .bind(
        id,
        article.id,
        body.deliveryChannelId,
        scheduledAt,
        'scheduled',
        rev.id,
      )
      .run();
    await db
      .prepare('UPDATE articles SET status="scheduled" WHERE id=?')
      .bind(article.id)
      .run();
    return json(
      {
        id,
        articleId: article.id,
        deliveryChannelId: body.deliveryChannelId,
        scheduledAt,
        status: 'scheduled',
        sentArticleRevisionId: rev.id,
        sentCount: 0,
        openCount: 0,
        clickCount: 0,
        applicationCount: 0,
      },
      201,
    );
  });
  app.get('/api/delivery-integration/deliveries', async (context) => {
    const token = context.req.header('Authorization')?.replace('Bearer ', '');
    if (!token) return error('unauthorized', '認証が必要です', 401);
    const integrations = await list(
      db,
      'SELECT * FROM integrations WHERE api_token_hash IS NOT NULL',
    );
    let integration: Record<string, unknown> | null = null;
    for (const row of integrations)
      if (await verifyPassword(token, String(row.api_token_hash)))
        integration = row;
    if (!integration) return error('unauthorized', 'トークンが無効です', 401);
    const url = new URL(context.req.url);
    const limit = Math.min(Number(url.searchParams.get('limit') ?? 50), 100);
    const offset = Math.max(Number(url.searchParams.get('offset') ?? 0), 0);
    const until = url.searchParams.get('until') ?? nowIso(dependencies.clock);
    const rows = await list(
      db,
      'SELECT d.*,r.title,r.body FROM deliveries d JOIN revisions r ON r.id=d.sent_revision_id JOIN revisions latest ON latest.article_id=d.article_id AND latest.number=(SELECT MAX(number) FROM revisions WHERE article_id=d.article_id) WHERE d.channel_id=? AND d.status="scheduled" AND d.scheduled_at<=? AND d.scheduled_at<=? AND d.scheduled_at>=? AND latest.approved_by IS NOT NULL LIMIT ? OFFSET ?',
      integration.channel_id,
      nowIso(dependencies.clock),
      until,
      deliveryLateCutoff(dependencies.clock.now()),
      limit,
      offset,
    );
    return json({
      items: rows.map((r) => ({
        deliveryId: r.id,
        deliveryChannelId: r.channel_id,
        scheduledAt: r.scheduled_at,
        title: r.title,
        body: r.body,
      })),
      total: rows.length,
    });
  });
  app.put('/api/delivery-integration/deliveries/:id/sent', async (context) => {
    const delivery = await one(
      db,
      'SELECT * FROM deliveries WHERE id=?',
      context.req.param('id'),
    );
    if (!delivery) return error('notFound', '配信が見つかりません', 404);
    if (
      !(await deliveryIntegrationAuthorized(
        context.req.raw,
        String(delivery.channel_id),
      ))
    )
      return error('unauthorized', 'トークンが無効です', 401);
    await db
      .prepare('UPDATE deliveries SET status="sent" WHERE id=?')
      .bind(delivery.id)
      .run();
    return new Response(null, { status: 204 });
  });
  app.put(
    '/api/delivery-integration/deliveries/:id/results',
    async (context) => {
      const delivery = await one(
        db,
        'SELECT * FROM deliveries WHERE id=?',
        context.req.param('id'),
      );
      if (!delivery) return error('notFound', '配信が見つかりません', 404);
      if (
        !(await deliveryIntegrationAuthorized(
          context.req.raw,
          String(delivery.channel_id),
        ))
      )
        return error('unauthorized', 'トークンが無効です', 401);
      const body = await parseBody(context.req.raw);
      await db
        .prepare(
          'UPDATE deliveries SET sent_count=?,open_count=?,click_count=?,application_count=? WHERE id=?',
        )
        .bind(
          body.sentCount,
          body.openCount,
          body.clickCount,
          body.applicationCount,
          context.req.param('id'),
        )
        .run();
      return new Response(null, { status: 204 });
    },
  );
  app.post(
    '/api/tenants/:slug/writers/:id/style-reference-articles',
    async (context) => {
      const guard = await tenantGuard(
        context.req.raw,
        context.req.param('slug'),
        'writerManagement',
      );
      if ('response' in guard) return guard.response;
      const writer = await one(
        db,
        'SELECT id FROM writers WHERE id=? AND tenant_id=?',
        context.req.param('id'),
        guard.tenant.id,
      );
      if (!writer) return error('notFound', 'ライターが見つかりません', 404);
      const body = await parseBody(context.req.raw);
      const id = newId();
      await db
        .prepare('INSERT INTO style_references VALUES (?,?,?,?,?,?)')
        .bind(id, writer.id, body.author, body.title, body.source, body.body)
        .run();
      return json({ id, writerId: writer.id, ...body }, 201);
    },
  );
  app.post('/api/tenants/:slug/writers/:id/style-guides', async (context) => {
    const guard = await tenantGuard(
      context.req.raw,
      context.req.param('slug'),
      'writerManagement',
    );
    if ('response' in guard) return guard.response;
    const writer = await one(
      db,
      'SELECT id FROM writers WHERE id=? AND tenant_id=?',
      context.req.param('id'),
      guard.tenant.id,
    );
    if (!writer) return error('notFound', 'ライターが見つかりません', 404);
    const latest = await one(
      db,
      'SELECT MAX(version) version FROM style_guides WHERE writer_id=?',
      writer.id,
    );
    const version = Number(latest?.version ?? 0) + 1;
    const items: unknown[] = [];
    await db
      .prepare('INSERT INTO style_guides VALUES (?,?,?,?,?)')
      .bind(newId(), writer.id, version, JSON.stringify(items), 'draft')
      .run();
    return new Response(null, { status: 202 });
  });
  app.put(
    '/api/tenants/:slug/writers/:id/style-guides/:version/status',
    async (context) => {
      const guard = await tenantGuard(
        context.req.raw,
        context.req.param('slug'),
        'writerManagement',
      );
      if ('response' in guard) return guard.response;
      const writer = await one(
        db,
        'SELECT id FROM writers WHERE id=? AND tenant_id=?',
        context.req.param('id'),
        guard.tenant.id,
      );
      if (!writer) return error('notFound', 'ライターが見つかりません', 404);
      await db
        .prepare(
          'UPDATE style_guides SET status=? WHERE writer_id=? AND version=?',
        )
        .bind(
          (await parseBody(context.req.raw)).status,
          context.req.param('id'),
          context.req.param('version'),
        )
        .run();
      return new Response(null, { status: 204 });
    },
  );
  return app;
  function seriesDto(row: Record<string, unknown>) {
    return {
      id: row.id,
      tenantId: row.tenant_id,
      writerId: row.writer_id,
      title: row.title,
      purpose: row.purpose,
      articleCount: row.article_count,
      planStatus: row.plan_status,
      planApprovedBy: row.plan_approved_by,
      planApprovedAt: row.plan_approved_at,
      writerName: row.writerName ?? row.writer_name,
      channelName: row.channelName ?? row.channel_names,
    };
  }
  function articleDto(row: Record<string, unknown>) {
    return {
      id: row.id,
      seriesId: row.series_id,
      writerId: row.writer_id,
      sequence: row.sequence,
      aim: row.aim,
      status: row.status,
      title: row.title,
      seriesTitle: row.seriesTitle ?? row.series_title,
    };
  }
  function revisionDto(row: Record<string, unknown>) {
    return {
      id: row.id,
      articleId: row.article_id,
      number: row.number,
      title: row.title,
      body: row.body,
      lineEvidences: JSON.parse(String(row.evidences)),
      createdByUserId: row.created_by,
      approvedBy: row.approved_by,
      approvedAt: row.approved_at,
    };
  }
  function reviewDto(row: Record<string, unknown>) {
    return {
      articleRevisionId: row.revision_id,
      reviewerId: row.reviewer_id,
      deliveryChannelId: row.channel_id,
      lineComments: JSON.parse(String(row.comments)),
      result: row.result,
    };
  }
  function deliveryDto(row: Record<string, unknown>) {
    return {
      id: row.id,
      articleId: row.article_id,
      deliveryChannelId: row.channel_id,
      scheduledAt: row.scheduled_at,
      status: row.status,
      sentArticleRevisionId: row.sent_revision_id,
      sentCount: row.sent_count,
      openCount: row.open_count,
      clickCount: row.click_count,
      applicationCount: row.application_count,
    };
  }
}
