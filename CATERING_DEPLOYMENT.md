# BismiTech Catering development deployment

This project uses one Vendure application with separate API and worker processes,
a PostgreSQL database, and a React storefront. It is not a microservice
architecture.

## Start with Docker

1. Copy `.env.catering.example` to `.env.catering` and set database and SMTP
   credentials.
2. Build the compiled Vendure backend:

   ```sh
   bun run --cwd packages/dev-server build:catering
   ```

3. Start the database and application:

   ```sh
   docker compose --env-file .env.catering -f docker-compose.catering.yml up --build
   ```

4. Populate a new empty database once:

   ```sh
   docker compose --env-file .env.catering -f docker-compose.catering.yml --profile tools run --rm populate
   ```

The storefront is available at `http://localhost:5174`, the Vendure API and
legacy admin UI at `http://localhost:3000`, and the new Dashboard at
`http://localhost:3000/dashboard`.

## Smoke test

After starting the containers, run the smoke test from the repository root:

```sh
bun run smoke:catering
```

The test checks health, storefront, admin UI, dashboard, mailbox, Shop API,
admin login, the catering operations API, and negative security cases for phone
format, XSS-like input, and the 5000-person limit. Override defaults with
`BASE_URL`, `STOREFRONT_URL`, `ADMIN_USER`, and `ADMIN_PASSWORD` when needed.

## Validation and deletion policy

- Request phone numbers must be stored in international `+...` format. The
  storefront can format typed digits with `+`, but it does not convert `8` to
  `7`.
- The public request form caps `guestCount` at `5000`; the Shop API validates
  the same limit server-side.
- Public text input is normalized and checked on both frontend and backend.
  GraphQL variables and TypeORM repositories are used for writes; no raw SQL
  interpolation is used.
- Email templates use escaped Handlebars bindings.
- Customers, customer groups, promotions, facets/tags, collections, products,
  assets, and roles use normal Vendure delete mutations and bulk-delete actions.
- Draft orders can be deleted. Placed orders are cancelled with a reason rather
  than physically deleted, so revenue analytics and history remain auditable.

## Email notifications

Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM` for
real delivery. In the admin settings, set the `Email для уведомлений` global
setting. If SMTP is not configured, emails are written to
`packages/dev-server/test-emails`.

## Administrator credentials

Administrator and superadmin login identifiers and passwords are managed in the
Administrators section and in the active account settings. Passwords must not be
stored as global settings.
