# ResQGrid · Phase 4

Coordinating Rescue. Managing Resources. Saving Lives.

A single Next.js App Router application for administrators, authorities, and ground officers. Phase 1 provides authentication, role-based dashboards, user management, area assignments, and audit logging. Phase 2 adds the inventory catalog, locations, stock balances, and a transaction ledger. Phase 3 adds rescue teams, area operations, resource requests, and stock reservations. Phase 4 adds dispatch handover, field receipt verification, and discrepancy review.

## Run locally

Prerequisites: Node.js 22.12+ (Node 24 LTS recommended) and PostgreSQL. Bun 1.4+ is needed for the included local database helper and test suites; the application and database seed commands can also run through npm.

```bash
bun install --frozen-lockfile
cp .env.example .env
openssl rand -base64 48
```

The example leaves `NEXTAUTH_SECRET` blank. Put the generated value there, set `DATABASE_URL` to your PostgreSQL connection string including the database name, and set `NEXTAUTH_URL=http://localhost:3000`. In PowerShell, copy the template with `Copy-Item .env.example .env` and generate a secret with:

```powershell
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$bytes = New-Object byte[] 48
$rng.GetBytes($bytes)
[Convert]::ToBase64String($bytes)
$rng.Dispose()
```

Supply distinct emails and passwords for all three seed accounts using the `SEED_*` variables in `.env.example`. Passwords must have 12–72 characters and at most 72 UTF-8 bytes. Never commit `.env`.

To start the included local PostgreSQL server, run this in a separate terminal.

```bash
bun run db:local
```

The helper listens on `127.0.0.1:5432` and keeps data under `$XDG_DATA_HOME/resqgrid/postgres` (by default `~/.local/share/resqgrid/postgres`). Its connection URL matches `.env.example`. You can also use an existing PostgreSQL server by setting its connection URL in `DATABASE_URL`.

```bash
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

Open http://localhost:3000. Sign in with the `SEED_*_EMAIL` and `SEED_*_PASSWORD` values in `.env`. Admin → `/admin`, Authority → `/authority`, Ground Officer → `/officer`. The seed creates missing accounts and one explicitly labeled demo area; it does not overwrite existing accounts or reset passwords. If a local seed account exists but its password no longer matches `.env`, run `npm run db:seed -- --reset-seed-credentials` to update only the three configured seed-account password hashes. This seed refuses to run with `NODE_ENV=production`.

There is no public staff sign-up: an administrator creates staff accounts at `/admin/users`. Residents can submit SOS requests from the public portal without creating an account. The seed does not create fake public updates, camps, contacts, or services; those sections show an empty state until verified information is published. Official flood alerts are imported from NDMA SACHET by the separate sync command below. Authorized staff manage locally verified public information at `/public-information`.

Both `bun run dev` and `bun run start` check the database before starting the web server and exit with an error if the connection fails. Use `bun run db:migrate:dev --name <name>` to create a migration from schema changes and `bun run db:migrate` to apply checked-in migrations.

For an existing MongoDB installation, update `DATABASE_URL` to PostgreSQL. If you need to retain MongoDB records, import them separately and map their ObjectIds and references to UUIDs.

## Version decisions

- Kept the installed Next.js 16.4.6 / React 19.3.0 starter; read the installed Next.js authentication and route-handler guides before implementation. Strict TypeScript and absolute `@/` imports remain enabled. Existing root-level `app/` is retained rather than introducing a nested application.
- **Prisma and @prisma/client are pinned together to 6.19.0.** Prisma uses the PostgreSQL connector and SQL migrations checked in under `prisma/migrations`.
- **Auth.js / next-auth 4.24.15**, the registry's current stable release, with Credentials Provider and JWT sessions. No beta authentication dependency. Its installed App Router implementation awaits Next.js cookies, headers, and route parameters.
- Tailwind CSS 4, local shadcn-style Button/Input/Dialog components composed with Radix, Lucide, Zod 4, React Hook Form, bcryptjs. `components.json` defines the component aliases and styling. Components are locally owned and themed in `app/globals.css`.
- Cache Components are disabled for this foundation's request-time authentication and database reads. No user-specific server cache is used.

## Architecture and security

- `app/`: server-rendered route protection and Route Handlers; client code receives selected public account data only.
- `features/`: login and user-management forms. `components/`: local UI primitives, responsive shell, dashboard presentation. `validators/`: shared Zod input contracts.
- `lib/auth.ts`: Auth.js settings; eight-hour encrypted JWT session in HTTP-only, SameSite=Lax cookies. HTTPS automatically uses secure cookies; production configuration rejects HTTP. Logout clears the session cookie.
- `lib/permissions.ts`: `requireAuth`, `requireRole`, `requirePermission`, `requireAreaAccess`; account activity and role are re-read from PostgreSQL on every protected request. Sessions cannot retain a previous role or bypass deactivation. Dashboard cross-role requests redirect to the user's own dashboard with an access-denied message. APIs return 401/403.
- `services/users.ts`: permission checks, public field selection, bcrypt cost-12 hashes, transactionally coupled account changes/audits. User mutations re-check the acting administrator inside the transaction. A shared `SecurityState` row serializes administrative writes, with bounded write-conflict retries; concurrent demotions/deactivations cannot remove the last active administrator. Audit metadata never contains passwords/hashes.
- `services/authentication.ts`: Zod-validated credentials, password comparison including a dummy hash for unknown accounts, generic failures for invalid/inactive/rate-limited accounts. A persistent account-scoped fixed-window limit permits 10 attempts per 15 minutes across application instances. It does not trust client IP headers. Old buckets are cleaned on login. Add an ingress-level IP/global limiter in deployment for volumetric traffic; the application limiter does not prevent distributed account enumeration traffic or infrastructure denial of service.
- Custom cookie-authenticated mutations require a matching Origin and JSON content type. Auth.js authentication/sign-out endpoints retain Auth.js CSRF token protection. Request bodies are capped at the application layer; configure a request size limit at the deployment proxy as well.
- Assigned-area queries always use the authenticated officer ID; query parameters cannot change ownership. Unassigned area detail requests return 403 without revealing the area. Production area provisioning is an administrative server/database process in Phase 1; an assignment editor is not included.
- Authority inventory access covers active locations. Ground officers see inventory at active locations linked to their current area assignments. The application defaults to an empty inventory after seeding Phase 1 accounts.

Domain records use PostgreSQL UUIDs and indexed relations. `SecurityState` and `LoginAttempt` are internal security tables. Audit records have no update/delete API. Configure database access controls and retention/backup policies for production append-only enforcement.

## API

Custom endpoints use `{data, meta?, requestId}` and `{error: {code, message, details?}, requestId}`. Auth.js' own CSRF/provider/callback/signout endpoints retain their native contract.

| Method | Path                                          | Access                                                 |
| ------ | --------------------------------------------- | ------------------------------------------------------ |
| GET    | `/api/health`                                 | Public; database readiness (503 if unavailable)        |
| GET    | `/api/auth/session`                           | Any active authenticated user; public account fields   |
| GET    | `/api/users?page=1&pageSize=10&search=&role=` | Admin; max page size 100                               |
| POST   | `/api/users`                                  | Admin; name, email, password, role, optional isActive  |
| GET    | `/api/users/[id]`                             | Admin                                                  |
| PATCH  | `/api/users/[id]`                             | Admin; partial account update; optional password reset |
| GET    | `/api/areas/assigned`                         | Ground Officer; own assignments only                   |
| GET    | `/api/areas/[id]`                             | Ground Officer; assigned-area detail only              |

Validation failures: 422; unauthenticated: 401; unauthorized: 403; absent users: 404; duplicate email/last-admin protection: 409. Password hashes never appear in account responses. User creation, role changes, activation, deactivation, and other account updates create audit records in the same transaction.

## Inventory

Open `/admin/inventory` to reach the catalog, categories, locations, stock management, and ledger. Create a category, register a resource with its stock unit, and create a location before receiving stock. Use **Adjust stock** for count corrections and **Update condition** on a balance for maintenance, repairs, damage, or expiry. Each confirmed movement records the previous and resulting balances, reason, and acting administrator. Use the **Transactions** page to inspect these records.

- Authorities have a read-only stock view at `/authority/inventory`. Officers have a read-only view at `/officer/inventory`. To expose a location to an officer, link it to an area on the location detail page and ensure the officer has a `FieldAssignment` for that area. Unassigned locations are visible to admins and authorities according to location status.
- Batch numbers are normalized to uppercase and unique per resource and location. Expiry-tracked resources require a batch for every movement and an expiry date on new batches. An expiry date is the last usable UTC calendar day. Once it passes, recorded available and maintenance quantities move into the read model’s unusable totals. Use **Mark expired stock unusable** to record the physical disposition in the ledger.
- Discrete units use whole counts. Liters and kilograms support three decimal places and are stored as integers in milliliters and grams. Each balance bucket can hold up to 2,147,483,647 stored units. Aggregates are grouped by unit. The dashboard counts active resource types with at most five base units of usable stock across all active locations, including types without receipts. The stock table’s low-stock filter applies the same threshold to each balance.
- A resource or location with stock in an operational balance must have that stock reconciled before deactivation. Damaged, expired, or lost balances can remain in historical records. Category deactivation prevents assigning new resources to that category. Existing resources can continue to use it.
- Inventory and account administration share a PostgreSQL transaction lock, so role changes and stock postings have a defined order. A committed stock movement includes the immutable ledger entry, the materialized balance, and the audit event. Conflicts are retried within a bounded limit. The same authenticated administrator and idempotency key can retrieve the existing movement after a lost response.

### Inventory API

All paths below are relative to `/api/inventory`. Write requests require the configured same-origin `Origin` header and `Content-Type: application/json`. Lists accept `page` and `pageSize` (default 10, maximum 100), return `meta.total` and `meta.totalPages`, and use stable sorting. Read access includes all three roles unless stated otherwise and is subject to the inventory scope above. All writes require Admin.

| Method | Path | Filters or request body |
| --- | --- | --- |
| GET | `/categories` | `search`, `active=true\|false` |
| POST | `/categories` | `name`, optional `description` and `isActive` |
| PATCH | `/categories/[id]` | Partial category fields |
| GET | `/resources` | `search` (name or SKU), `categoryId`, `active=true\|false` |
| GET | `/resources/[id]` | Resource details and category |
| POST | `/resources` | `name`, `sku`, `categoryId`, `unit`; optional `description`, `isActive`, `isConsumable`, `requiresExpiryTracking` |
| PATCH | `/resources/[id]` | Partial resource fields. Stock history fixes the unit and expiry policy. |
| GET | `/locations` | `search` (name or code), `district`, `state`, `active=true\|false` |
| GET | `/locations/[id]` | Location details. Pass the location ID to `/stock` for contents. |
| POST | `/locations` | `name`, `code`, `address`, `district`, `state`; optional `areaId` and `isActive` |
| PATCH | `/locations/[id]` | Partial location fields. Set `areaId: null` to unlink. |
| GET | `/stock` | `search` (name, SKU, batch), `resourceId`, `locationId`, `categoryId`, `low=true` |
| POST | `/stock/in` | Common stock payload with optional `reason`. Use `batchId` or `batchNumber` with optional ISO `expiryDate` (`YYYY-MM-DD`). |
| POST | `/stock/adjust` | Common stock payload, `reason`, optional `batchId`, and `transactionType` of `STOCK_ADJUSTMENT_IN` or `STOCK_ADJUSTMENT_OUT` |
| POST | `/stock/maintenance` | Common stock payload, `reason`, optional `batchId`, and `transactionType` of `MARK_MAINTENANCE`, `RESTORE_FROM_MAINTENANCE`, or `MARK_UNUSABLE`. The latter also requires `disposition` (`DAMAGED` or `EXPIRED`) and `source` (`AVAILABLE` or `MAINTENANCE`). |
| GET | `/transactions` | Admin only. `search` (name, SKU, reason), `resourceId`, `locationId`, `transactionType`. |
| GET | `/transactions/[id]` | Admin only. Transaction detail with before and after snapshots. |
| GET | `/summary` | Scoped catalog and location counts, unit-separated inventory breakdowns, low-stock count, and recent ledger entries for admins. |

The common stock payload is `{resourceId, locationId, quantity}`, with optional `referenceType` and `referenceId` supplied together. Send `quantity` in base units (for example, `"1.250"` liters). Manual adjustment and condition changes require a trimmed reason of 8–500 characters. Stock writes require an `Idempotency-Key` header (8–128 letters, digits, underscores, or hyphens). A new movement returns 201. An exact replay returns 200 with `meta.replayed: true`. Key reuse with a different payload returns 409.

Response quantities (`usableQty`, `reservedQty`, `maintenanceQty`, `unusableQty`, transaction `quantity`, and the before/after snapshots) are integer storage units. Divide by 1,000 for `LITER` and `KG`. Admin stock responses also show the recorded available and maintenance balances to support disposal of expired stock. Insufficient stock, blocked deactivation, and expiry conflicts return 409. Invalid quantities and malformed inputs return 422. Requests without a valid session return 401, forbidden actions return 403, and nonexistent or out-of-scope inventory details return 404. Ledger update and delete methods return 405.

## Rescue operations and allocations

- **Admin** registers teams under `/admin/rescue-teams` and reviews allocation history at `/admin/allocations`. Deactivation keeps historical assignments accessible. Team availability changes to Assigned while an active operation owns the assignment. Closing the operation or ending the assignment restores availability.
- **Authority** creates an area operation from `/authority/operations`, records resource requests, assigns a team, and uses the reservation wizard at `/authority/allocations/new`. Select a location and a usable stock balance for each line. Quantities can link to requests or represent additional operational needs. A team can hold one active operation assignment at a time.
- **Ground officers** read operations and allocations through `/officer/operations` and `/officer/allocations`. An operation’s area must match a current field assignment. The officer views include relevant team information and shared coordination notes.
- Reservation moves quantity from Available to Reserved. Request `fulfilledQty` is the linked active reserved quantity. An allocation item’s active reservation subtracts released and handed-over quantities from cumulative stock reserved for the item. Updates preserve earlier movement records.
- Planned and active operations accept reservations. On-hold operations accept releases and cancellations. An operation can close only after its active reservations have been resolved. Cancelling an allocation releases its remaining quantities and keeps the reason, allocation timeline, and ledger history.
- Releases restore the recorded available balance of the original stock lot. Expired lots remain excluded from usable stock and should go through the inventory expiry disposition workflow. Each stock balance’s available and reserved buckets share the integer storage limit so a restock cannot prevent a later release.
- Allocation writes share the PostgreSQL transaction lock with catalog, stock, and account administration. A stock movement writes an immutable `RESERVE` or `RELEASE` ledger entry, an allocation event, and an audit record in the same transaction as the stock and request updates. A multi-item allocation commits as a unit.

### Operations and allocation API

These endpoints use the same response envelope, pagination, JSON origin checks, and fixed-point quantity policy as the inventory API. Reads require an active account and scope ground officer results to assigned areas. Admin auditors can inspect operations and the allocation event history.

| Method | Path | Write access or filters |
| --- | --- | --- |
| GET | `/api/rescue-teams` | `search`, `organizationType`, `status`, `active` |
| POST | `/api/rescue-teams` | Admin. `name`, `code`, `organizationType`, optional contact, base, availability, and active status fields. |
| GET, PATCH | `/api/rescue-teams/[id]` | PATCH requires Admin and accepts changed directory fields. |
| GET | `/api/operations` | `search`, `areaId`, `priority`, `status` |
| POST | `/api/operations` | Authority. `title`, `description`, `areaId`, `priority`, optional `operationCode`. |
| GET, PATCH | `/api/operations/[id]` | PATCH requires Authority and accepts `title`, `description`, `priority`, or `status`. |
| POST | `/api/operations/[id]/teams` | Authority. `rescueTeamId`, optional `action` of `ASSIGN` (default) or `UNASSIGN`. |
| GET, POST | `/api/operations/[id]/requests` | POST requires Authority and accepts `resourceId`, `requestedQty`, optional `notes`. |
| PATCH | `/api/resource-requests/[id]` | Authority. Change `requestedQty` or `notes`, or set `status` to `CANCELLED` after releasing associated stock. |
| GET | `/api/allocations`, `/api/allocations/summary` | `search` (allocation code), `areaId`, `operationId`, `resourceId`, `rescueTeamId`, `status`, `from`, `to` (inclusive UTC dates). |
| POST | `/api/allocations` | Authority. `operationId`, `rescueTeamId`, optional `coordinationNotes`, and 1–20 items. |
| GET, PATCH | `/api/allocations/[id]` | PATCH requires Authority and accepts `coordinationNotes` and/or `items` of `{itemId, quantity}`. Item quantity is the desired active reservation, with a required reason for quantity changes. |
| POST | `/api/allocations/[id]/release` | Authority. `items` of `{itemId, quantity}` to release, and `reason`. |
| POST | `/api/allocations/[id]/cancel` | Authority. `reason` of 8–500 characters. |
| GET | `/api/allocations/[id]/events` | Admin and Authority. Paginated immutable event history. |

A new allocation item uses `{resourceId, inventoryLocationId, quantity}` with optional `inventoryBatchId` and `resourceRequestId`. Send input quantities in base units as decimal strings or numbers. Response quantities use the inventory storage unit. Provide an `Idempotency-Key` for creation, modification, release, and cancellation. Retrying a committed key with the same payload returns the original result. Reusing it for a different allocation change returns 409.

The allocation dashboard’s operation counts reflect area and operation filters. Shortages compare outstanding requests with usable inventory for the selected area, operation, and resource. Team, allocation status, and date filters apply to reservations and allocation history.


## Dispatch and field delivery

1. An Authority prepares a dispatch from an allocation at `/authority/dispatches/new`. Choose any registered destination area and one or more dispatchable reservation lines. A draft claims its quantities while the stock remains reserved. Cancel the draft to free its claim. Record a physical handover to move its quantities to in transit.
2. An assigned Ground Officer opens `/officer/deliveries` and selects **Verify delivery**. Each submission records the physical quantities observed, including damaged items, with optional photos. Use zero for a checked line with nothing received. Leave a line blank to verify it later. Excess requires explicit confirmation.
3. An Authority reviews unresolved issues at `/authority/discrepancies`. They can document a review, escalate a case, request another officer observation, or record a supported resolution. Resolving a shortage requires accounted follow-up receipt by an assigned officer. Review changes record events and leave inventory balances untouched.
4. An Admin can inspect verification, dispatch, and ledger history through `/admin/dispatches`, `/admin/inventory/transactions`, and `/admin/audit`.

For a lot of ten boats with five reserved and sent, a report of four physically received undamaged boats leaves five available, four delivered, and one unresolved shortage. A later verified receipt moves the missing boat from unresolved to delivered. In-transit, delivered, quarantined, and unresolved balances remain attributed to their source lot in the inventory ledger. Dispatch items identify the destination holding by area. Matched damage moves to quarantine. Reported excess is held separately in the discrepancy record pending origin and ownership checks, with no increase to tracked stock.

Allocation item active stock equals cumulative reserved quantity minus released and handed-over quantities. Linked requests retain separate reserved and dispatched amounts and use both when calculating remaining unallocated need. To plan a replacement, record a new requirement or allocate an additional line through the existing allocation workflow. Dispatch creation, handover, verification, and review use the inventory transaction lock and bounded retries. Area-scoped notifications come from the immutable dispatch event stream.

### Private evidence storage

Evidence images are private objects and are never served from a public bucket URL. Development defaults to a filesystem directory under the user data directory. For a persistent production filesystem, configure `DELIVERY_EVIDENCE_DIR` to a directory outside the application tree with mode `0700`, mount the same private volume for every application instance, and back it up alongside PostgreSQL.

For serverless hosting, Neon Object Storage is the recommended free option: the Neon Free plan includes 5 GB of object storage per project. Create a private bucket on the production branch, then configure `DELIVERY_EVIDENCE_STORAGE=s3`, the branch S3 endpoint, bucket name, and a Neon credential with `storage:read` and `storage:write` scopes. Use the credential's token ID as the access key ID and its S3 secret as the secret access key. Store both in the hosting provider's secret manager and do not make the bucket public. The application uses the S3-compatible API with HTTPS and serves downloads only after its existing authentication and area-scope checks. `DELIVERY_EVIDENCE_DIR` is ignored in S3 mode. Cloudflare R2 is also supported, but its free allowance has billable overages. Production must explicitly configure either S3 mode with all required values or filesystem mode with a persistent private directory.

Uploads accept one JPEG, PNG, or WebP up to 5 MiB per request and up to five attached photos per report. Originals enter a private temporary quarantine. The server validates and re-encodes a normalized single JPEG, then discards the original before storing the normalized object. Set `DELIVERY_EVIDENCE_SCANNER` to the absolute path of a ClamAV-compatible `clamscan` executable to screen quarantined originals before conversion. Verify scanner and storage readiness in deployments that enable photo uploads. Download routes require an authenticated account, check officer destination scope, and serve only files attached to a verification. Successful uploads and downloads are audited. Unattached uploads remain private. Storage operators may remove abandoned staging objects as part of their retention process.

### Delivery and discrepancy API

All write actions use the existing same-origin credentials, JSON validation, and error envelope. Send `Idempotency-Key` with dispatch, verification, and discrepancy actions. Retrying the same key and payload returns the original result. Evidence upload uses multipart form data.

| Method | Path | Access or fields |
| --- | --- | --- |
| GET | `/api/dispatches`, `/api/deliveries/pending`, `/api/deliveries/summary` | Authenticated. Filters include `areaId`, `operationId`, `rescueTeamId`, `resourceId`, `status`, `search`, `from`, and `to`. Dates are inclusive UTC creation dates. |
| POST | `/api/dispatches` | Authority. `allocationId`, `destinationAreaId`, optional matching `rescueTeamId`, `coordinationNotes`, and 1–20 `{allocationItemId, quantity}` items. |
| GET | `/api/dispatches/[id]`, `/api/deliveries/[id]` | Dispatch detail and expected, verified, damaged, outstanding, and unresolved amounts. |
| POST | `/api/dispatches/[id]/send`, `/api/dispatches/[id]/cancel` | Authority. Use `handoverNotes` for send and `reason` for cancel. Only prepared dispatches are eligible. |
| POST | `/api/deliveries/[id]/verify` | Assigned Ground Officer. `observedAt` ISO date-time, optional `expectedVersion` from the dispatch, `remarks`, `evidenceIds`, and `items` of `{dispatchItemId, receivedQty, damagedQty?, confirmExcess?, issueType?, remarks?}`. |
| GET | `/api/deliveries/[id]/verifications`, `/api/dispatches/[id]/events`, `/api/deliveries/notifications` | Paginated verification history, dispatch events, or in-app notifications. |
| POST | `/api/delivery-evidence/upload` | Assigned Ground Officer. Multipart `dispatchId` and `file`. Attach the returned ID when verifying. |
| GET | `/api/delivery-evidence/[id]` | Private attachment download. Officers need a matching destination assignment. |
| GET | `/api/discrepancies`, `/api/discrepancies/[id]` | Discrepancy rows and details. Lists also accept `type` and review `status`. |
| POST | `/api/discrepancies/[id]/review`, `/api/discrepancies/[id]/request-reverification` | Authority. `notes` and optional `escalate` on review. |
| POST | `/api/discrepancies/[id]/resolve` | Authority. `notes` and a supported `action` for the case type. |
| GET | `/api/audit` | Admin. Paginated audit record summaries with optional `search` by action. |

Quantities follow the existing fixed-point policy. Request quantities use base units, and response amounts use stored units. Incompatible quantities are reported separately by resource and unit. Ground Officer lists exclude drafts and restrict visibility to assigned destination areas. Out-of-scope details return 404.


## SOS intake and recovery

The public form reuses a submission UUID when retrying the same details. The API accepts
`submissionId` in the JSON body. Repeating it with identical normalized fields returns
the same tracking code. Changing the fields under the same ID returns 409.

The response confirms that PostgreSQL saved the SOS. Grouping runs after the response.
Vercel runs the private `sos-recovery` function every 15 minutes in production to recover interrupted work. Inspect its run history under Schedules. For a manual sweep on another host, use `npm run rescue:cluster`.
Pending requests remain visible to authorities while they await grouping. The Needs
attention queue shows up to 25 requests per filter and uses a 30-minute threshold for
assigned requests without an update.

## Public flood information

The landing page at `/` is available without signing in. It shows published alerts, updates, relief camps, emergency contacts, safety guidance, relief support, and public totals. Choose a district to see its entries alongside information shared across districts.

Administrators and authorities can open **Public information** from the workspace sidebar. Create a draft with a source, review its public details, then publish it. Alerts require an expiry date, which is inclusive in UTC. Staff can withdraw an item immediately. Saving an edit returns the item to draft for review. Publication changes are recorded in the audit log.

Active alert and relief camp totals count staff-published listings for the selected view. Staff can publish other verified totals as public statistics.

### Automatic official flood alerts

The **Official flood alerts** panel uses public `Actual` flood messages from [NDMA SACHET](https://sachet.ndma.gov.in/CapFeed). It shows the issuing agency, affected area, issue and expiry times, source link, and last successful sync. The landing page refreshes the panel every minute. Staff bulletins continue to use the publication queue.

Run `npm run db:migrate` and `npm run alerts:sync` to fetch the current official feed. For local development, run `npm run alerts:watch` in a separate terminal to sync about every five minutes. On a scheduled deployment, run `npm run alerts:sync` every five minutes. The database lease allows one active sync at a time, and the importer stores the source XML and ETags according to the [SACHET integration guide](https://sachet.ndma.gov.in/docs/Integration_Guide_For_Agencies.pdf). The panel flags partial failures and a last successful sync older than 15 minutes. When a message has no expiry, the app displays it for up to six hours after issuance.

**Use my location** makes a single lookup after permission is granted. The server matches the point against official CAP geometry and uses the [Survey of India district boundary layer](https://services2.arcgis.com/fQDJ6zNJPJ0yhFjv/arcgis/rest/services/IND_AdminBoundary/FeatureServer/2) to identify the district where coverage is available. The server fetches the same boundary dataset for all visitors. Exact coordinates are used for that request only. The browser can remember the district for later refreshes, and residents can enter a district manually.

### User roles

| Role | Features |
| --- | --- |
| Administrator | Manage user accounts, inventory and stock movements, and the rescue team directory. Audit allocations, dispatches, and system changes. Publish public information. |
| Authority | Plan operations, assign rescue teams, record resource requests, reserve stock, and dispatch supplies. Review delivery discrepancies and publish public information. |
| Ground officer | View operations, allocations, and inventory in assigned areas. Verify field deliveries, report shortages or damage, and attach evidence. |
| Public visitor | Browse official flood alerts and staff updates, relief camp listings, emergency contacts, safety guidance, and published totals without signing in. |

## Validation

```bash
bun run test
bun run typecheck
bun run lint
bunx playwright install chromium
bun run test:e2e
bun run build
```

`test:e2e` launches a temporary PostgreSQL instance, applies migrations and the real seed, then runs each Playwright spec in its own Next.js development-server process to keep memory use bounded. All specs share an isolated test database; the app uses its own `.next-e2e` directory, generated TypeScript config, random throwaway secrets/passwords, and an ephemeral port. It never reads or resets the application's database and removes the test database on exit. Tests exercise actual Auth.js cookies, the UI, HTTP APIs, and database audits. Tests use `/usr/bin/chromium` when available, otherwise the Playwright browser; `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` can override it. Install a Playwright browser if a system Chromium is unavailable. Tests include valid logins for every role, invalid/inactive logins, logout, unauthenticated and cross-role protection, user creation/update/deactivation, scoped areas, secret exclusion, role audit metadata, input errors, origin checks, pagination, session revalidation, login limiting, concurrent last-admin protection, and mobile/dark-mode layouts. The inventory suite covers catalog creation, permissions, scope isolation, ledger immutability, stock reconciliation, expiry, decimal precision, audit records, concurrent changes, duplicate retries, and the mobile workflow. The operations suite exercises role and area scope, request reconciliation, idempotent allocation changes, concurrent reservations, expiry, maintenance, partial release, cancellation, multi-line rollback, and the allocation wizard. The delivery suite covers handover, split dispatches, immutable partial verification, conservation, damage and excess, notification scope, private evidence, concurrent receipts, and field verification on mobile. Screenshots and failure traces go to ignored `test-results/`.

The GitHub Actions workflow runs lint, type checking, unit and end-to-end tests, and a production build on pushes and pull requests. Its PostgreSQL service and generated authentication secret are CI-only.

For production, configure authenticated PostgreSQL, a stable HTTPS URL and a generated secret in your deployment's secret manager; generate Prisma Client during build (`bun run build` does this), apply `db:migrate` as a reviewed deployment step, and provision the initial administrator using a controlled process. Do not run the development seed or disposable database in production. Health/readiness exposes no connection string. No deployment or production database has been provisioned by this project.
