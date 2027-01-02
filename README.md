# Article delivery

A web application for planning, writing, reviewing, approving, and scheduling the delivery of multi-tenant article series by email and through an external delivery integration API.

- Roles: writers, reviewers, approvers, and tenant owners, with a super administrator for the whole service.
- Articles are grounded in source materials that the tenant registers.
- Approved articles are delivered on schedule through delivery channels.

## Local development

Run `npm ci`, then:

- `npm run dev` starts the Vite development server.
- `npm test` runs the test suite.
- `npm run typecheck` runs the TypeScript type check.
- `npm run lint` runs ESLint.

The D1 schema is defined by the SQL files in `migrations/`. Apply them to a local D1 database before running the application against it.

## Environment and secrets

The Worker binds its D1 database as `DB`.
The Worker binds two rate limiters, `ATTEMPT_PAIR_RATE_LIMITER` and `ATTEMPT_IP_RATE_LIMITER`, declared in `wrangler.toml`. They limit the password and token entry points. When a binding is missing, those entry points answer `503` and the error is recorded for the operator. For local development only, put `ATTEMPT_LIMITS_DISABLED=true` in `.dev.vars` to run without the limits; `.dev.vars` is not committed.

- Worker secrets: `OPENAI_API_KEY`, `SES_ACCESS_KEY_ID`, `SES_SECRET_ACCESS_KEY`, and `DELIVERY_` secrets.
- Worker variables in `wrangler.toml`: `APP_BASE_URL`, `SES_REGION`, `MAIL_FROM`, and `ARTICLE_DELIVERY_ENABLED`.
- `ACCOUNT_SECURITY_ENABLED` controls two-factor authentication: its sign-in steps, settings screens, links, and APIs. It is disabled unless it is set to `true`. Disabling it after public release removes two-factor protection from users with registered authenticators.
- Required Worker variable: `OPERATOR_NOTIFICATION_EMAIL`, the address that receives operator error notifications.
- Each `DELIVERY_` secret holds a JSON object of the form `{"host":"<hostname>","token":"<token>"}`.
- `SELF_SIGNUP_ENABLED` controls public legal documents and recording of consent at self sign-up. It is disabled unless it is set to `true`.
- `TOTP_ENCRYPTION_KEY` is a Worker secret holding a base64-encoded 32-byte AES-256 key that encrypts two-factor (TOTP) secrets. Sign-in steps that need two-factor authentication return 503 while it is unset.

### Self sign-up

With `SELF_SIGNUP_ENABLED` set to `true`, the login screen links to `/signup`. A visitor submits an email address, name, organization name, and password, and agrees to the current versions of the legal documents. The application mails a confirmation link valid for 24 hours. Opening the link creates a tenant with status `unpaid`, its Owner user, and the consent records, and signs the user in. An unpaid tenant shows a payment-required notice on its screens, and its tenant API returns `403` with `tenant_unpaid`. Payment screens are not part of this feature.

While the flag is not `true`, the sign-up and verification endpoints return `404`.

Sign-up requests are limited as follows:

- Same email address: a request within 10 minutes of the previous one, or a sixth request within 24 hours, returns `429` and sends no mail.
- Same client IP (`CF-Connecting-IP`, or `unknown` when the header is absent): at most 10 stored requests per hour; the 11th returns `429`.
- Email address that already has an account: the request returns `202` and sends a mail with login and password-reset links. It sends no confirmation link and creates no tenant.

A `429` response states when the visitor may apply again. A confirmation link sent earlier stays valid.

Do not commit secret values. Set them with `wrangler secret` or through the deploy workflow.

## Deploy

A push to `main`, or a manual run of the `Deploy` workflow, runs these steps in order:

1. `npm ci` and `npm run build`.
2. `wrangler d1 migrations apply` against the production D1 database.
3. `wrangler deploy`.
4. `wrangler secret bulk` for the secrets listed above.

The deploy job runs only when the repository variable `PRODUCTION_DEPLOY_ENABLED` is set to `true`. Without it, a push to `main` runs no deployment.

The workflow reads these GitHub Actions secrets: `CLOUDFLARE_D1_API_TOKEN`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `OPENAI_API_KEY`, `SES_ACCESS_KEY_ID`, and `SES_SECRET_ACCESS_KEY`. Pass the Cloudflare account ID through `CLOUDFLARE_ACCOUNT_ID`; it is not stored in `wrangler.toml`.

## Delivery integration API

- Push: at the scheduled time, the application sends a JSON delivery to an external endpoint, authenticated with a Bearer token and an `Idempotency-Key` header.
- Pull: the external system uses an API token to list scheduled deliveries, then reports each result with a `PUT` request.

## License

MIT. See `LICENSE`.
