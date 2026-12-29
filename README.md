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
The Worker also binds two rate limiters, `ATTEMPT_PAIR_RATE_LIMITER` and `ATTEMPT_IP_RATE_LIMITER`, declared in `wrangler.toml`. They limit password and token entry points. When they are absent, the app runs without attempt limits, unless `ATTEMPT_LIMIT_REQUIRED` is `true` (set in `wrangler.toml`). In that case, a request that needs a missing binding fails with a server error, so that a missing production binding is visible.

- Worker secrets: `OPENAI_API_KEY`, `SES_ACCESS_KEY_ID`, `SES_SECRET_ACCESS_KEY`, and `DELIVERY_` secrets.
- Worker variables in `wrangler.toml`: `APP_BASE_URL`, `SES_REGION`, `MAIL_FROM`, and `ARTICLE_DELIVERY_ENABLED`.
- Required Worker variable: `OPERATOR_NOTIFICATION_EMAIL`, the address that receives operator error notifications.
- Each `DELIVERY_` secret holds a JSON object of the form `{"host":"<hostname>","token":"<token>"}`.
- `SELF_SIGNUP_ENABLED` controls public legal documents and recording of consent at self sign-up. It is disabled unless it is set to `true`.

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
