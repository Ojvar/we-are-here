# WeAreHere administrator guide

This guide is for **platform administrators**, **support agents**, and **organization owners or admins**. It explains the work you do on WeAreHere: who can sign in, how accounts and organizations are managed, and how tours, money, live trips, and moderation fit together.

The administration console is a Quasar back office with grouped navigation, searchable tables, and English, Persian, and Arabic. This guide is organized by **task and data area**, so the steps stay useful when screens change. Screenshots of the current console are collected in [Appendix A](#appendix-a-current-console-screenshots).

> **Note:** There is no traveler or tour-leader mobile/web app yet. End users reach platform features through the API. Day-to-day traveler tasks are described in the [user guide](./user-guide.md).

## Contents

1. [Before you begin](#1-before-you-begin)
2. [Sign in and access](#2-sign-in-and-access)
3. [How administration is organized](#3-how-administration-is-organized)
4. [Dashboard](#4-dashboard)
5. [Users and access](#5-users-and-access)
6. [Organizations](#6-organizations)
7. [Tours and catalog](#7-tours-and-catalog)
8. [Bookings and groups](#8-bookings-and-groups)
9. [Finance](#9-finance)
10. [Live operations](#10-live-operations)
11. [Communication](#11-communication)
12. [Content and moderation](#12-content-and-moderation)
13. [Support notes](#13-support-notes)
14. [Audit log](#14-audit-log)
15. [Operators: start, back up, restore](#15-operators-start-back-up-restore)
16. [Troubleshooting and FAQ](#16-troubleshooting-and-faq)
17. [Glossary](#17-glossary)
18. [Appendix A. Current console screenshots](#appendix-a-current-console-screenshots)

## 1. Before you begin

You need:

- A WeAreHere account that is allowed into the admin console
- The admin console URL (locally: `http://localhost:5173`)
- The API URL (locally: `http://localhost:3000`, with Swagger at `/docs`)

Local seed data creates `admin@wearehere.local` outside production. The password comes from `SEED_ADMIN_PASSWORD`, or from the local default in `apps/api/prisma/seed.ts` when that variable is unset. **Change that password before anyone else can reach the environment.** This manual does not print the default password.

> **Warning:** Never paste live secrets, JWT values, or payment callback secrets into tickets or screenshots.

## 2. Sign in and access

1. Open the admin console.
2. Enter the operator email and password.
3. Choose **Sign in**.
4. If the account is a platform admin, support agent, or organization owner/admin, the console loads. Other accounts are refused.

The console stores a short-lived access token and refreshes it automatically. **Sign out** ends the current session.

Who can open the console:

| Role                            | What they can see                                                                       |
| ------------------------------- | --------------------------------------------------------------------------------------- |
| `PLATFORM_ADMIN`                | The whole platform                                                                      |
| `SUPPORT_AGENT`                 | Platform dashboards, complaints, memories, and audit logs; not user-role administration |
| Organization `OWNER` or `ADMIN` | Only the organizations they manage                                                      |
| Traveler or ordinary member     | No admin console access                                                                 |

> **Tip:** If sign-in succeeds on the API but the console returns you to the login page, the account is authenticated but is not an admin operator.

## 3. How administration is organized

WeAreHere separates **global roles** from **organization membership**.

- Global roles include `TOURIST`, `TOUR_LEADER`, `PLATFORM_ADMIN`, and `SUPPORT_AGENT`.
- Organization roles are `OWNER`, `ADMIN`, and `MEMBER`.
- A platform admin can act across tenants. An organization admin can act only inside that organization. Cross-organization reads and writes return `403`.

Sensitive admin actions require a short **reason**. Those reasons are stored with the audit record.

## 4. Dashboard

The dashboard is a health and workload snapshot, not a full reporting suite.

Platform operators see counts such as:

- API health
- Active users
- Organizations
- Published tours
- Open complaints
- Memories waiting for approval
- Succeeded payment totals, in minor currency units

Organization operators see the same idea, limited to their organization.

Use the dashboard to decide where to go next: a spike in open complaints, pending memories, or unpublished catalog work.

## 5. Users and access

### Find an account

1. Open the users area (platform admins only).
2. Search by email or display name.
3. Filter by status: `ACTIVE`, `SUSPENDED`, or `PENDING_VERIFICATION`.

New registrations start as `PENDING_VERIFICATION` until email or phone is confirmed. Verification currently uses a mock delivery adapter. No live email or SMS provider is connected.

### Suspend or reactivate

1. Open the user.
2. Suspend the account and record a reason. Active sessions are revoked.
3. Reactivate later if the person should return.

> **Warning:** Suspending a platform admin is a high-impact action. Keep at least one reachable platform admin.

### Assign or remove global roles

Role changes are available to platform admins through the admin API (`POST /api/v1/admin/users/:userId/roles` and `DELETE /api/v1/admin/users/:userId/roles/:role`). The current console lists roles but does not yet offer a role editor.

Guards you should expect:

- You cannot demote yourself out of the last platform-admin seat.
- Last-admin and self-demotion checks reject unsafe role removals.

Give `TOUR_LEADER` when a person should publish leader-owned tours. Organization tour management comes from organization `OWNER`/`ADMIN` membership, not from that global role alone.

## 6. Organizations

Organizations are tour operators, clubs, or agencies. Creating an organization makes the creator its `OWNER`.

### Platform review

1. List organizations.
2. Check whether each one is verified.
3. **Verify** after you have reviewed the operator. Verification is platform-admin only.
4. **Suspend** an organization that should stop operating. **Reactivate** it when the issue is closed.

Organization admins can inspect their own organization, members, tours, subscriptions, complaints, memories, and audit trail. They cannot verify or suspend the organization itself.

### Membership

Owners and admins invite existing users by user id, email, or phone, then the invitee accepts. Membership is separate from global roles.

## 7. Tours and catalog

A tour is the published product: title, category, meeting point, stops, price, and schedules. A **tour group** is one departure of that tour.

Tour statuses:

| Status      | Meaning                      |
| ----------- | ---------------------------- |
| `DRAFT`     | Not public                   |
| `PUBLISHED` | Visible in public discovery  |
| `SUSPENDED` | Hidden from public discovery |
| `ARCHIVED`  | Closed                       |

### What admins can do

1. List tours for the platform or for one organization.
2. **Suspend** a tour so travelers can no longer find it. Record a reason.
3. **Force-archive** a tour, including a tour that still has active bookings. Ordinary leader archive is blocked while bookings are active.
4. Reactivate a suspended tour through the admin API when it should return to its previous public state.

Leaders and organization managers create, edit, publish, and archive their own tours. Publishing checks plan entitlements such as `max_published_tours`.

> **Tip:** Seeded categories are Hiking, Cultural, and Adventure. Platform admins can add categories through the API.

## 8. Bookings and groups

Travelers reserve seats on an **open** tour group. Capacity is enforced in the database, so two simultaneous bookings cannot overbook the same departure.

Booking statuses you will see in support work:

| Status      | Meaning                                                |
| ----------- | ------------------------------------------------------ |
| `RESERVED`  | Seats held; paid checkout still needed                 |
| `CONFIRMED` | Free booking, or paid booking after successful payment |
| `CANCELED`  | Seats released; paid captures can be refunded          |

Unpaid reservations stay reserved until someone cancels them. An automatic unpaid-booking expiry worker is **not implemented**.

The current admin console does not include a dedicated bookings browser. Use dashboard booking counts, support notes, and the API (`GET /api/v1/admin/support` and booking endpoints) when you investigate a reservation.

Group operations (start, end, leaders, members) belong to the tour leader. Admins intervene through tour suspension, complaints, and audit review.

## 9. Finance

Money is stored as integer **minor units**. For Iranian rial amounts in this MVP, `1500000` means 1,500,000 IRR.

### Plans and subscriptions

- Public plans are listed at `GET /api/v1/plans`.
- Seeded baseline plans are `leader-starter` and `org-standard`. Both are currently priced at `0`.
- Tour leaders and organization managers create subscriptions. A free plan activates immediately. A paid plan stays `PENDING` until checkout succeeds.
- Platform admins can create or update plans and dynamic features through the API. The current console shows a subscriptions overview; it does not yet include a plan editor.

### Payments, ledger, and payouts

- Checkout uses sandbox adapters `MOCK_IR` and `MOCK_INTL`. Live Zarinpal, IDPay, and Stripe are **not configured**.
- Successful payments post double-entry ledger journals. Journals are immutable after finalization.
- Leaders can read balances and request payouts after the hold window. Platform admins review payouts through `/api/v1/admin/payouts`.
- The dashboard shows succeeded payment totals. Detailed payment and ledger lists are API-only in the current console: `GET /api/v1/admin/payments` and `GET /api/v1/admin/ledger`.

> **Warning:** Production boot currently refuses mock payment and map adapters, and live adapters are not implemented. Do not treat this release candidate as production-ready. See `KNOWN_ISSUES.md`.

## 10. Live operations

Live location is **off by default**. Each participant grants, pauses, resumes, or revokes consent for one tour group.

Tracking is accepted only while the group is `IN_PROGRESS` and inside the tour window. Leaders start and end operations explicitly. Ending the group stops tracking.

Leaders can also:

- Create checkpoints, including from tour stops
- Review attendance
- Set geofence or route-deviation rules
- Acknowledge location alerts

Users can delete their own location history. Expired history is removed by the retention policy. Coordinates are redacted from logs.

Admins usually do not run a live trip. You step in when a complaint, privacy request, or suspended tour needs investigation. Location purge for expired history is a platform-admin API action: `POST /api/v1/admin/locations/purge-expired`.

Live Neshan, Balad, Mapbox, and Google map credentials are not configured. Local maps use sandbox adapters.

## 11. Communication

Group chat belongs to a tour group. Direct chat is allowed only when two people share an active tour group or organization.

Voice, video, and push-to-talk (PTT) sessions are created per group. PTT allows one speaker at a time. Leaders can force-release the floor.

**Driver Mode** blocks typed chat and video publishing. Preset statuses and PTT stay available.

Live LiveKit and TURN servers are not required for local API checks. Production refuses the mock RTC adapter. Real-device call quality is not verified because the mobile app is still a placeholder.

The admin console does not include a chat or call monitor. Use complaints, support notes, and audit records when a communication incident is reported.

## 12. Content and moderation

### Memories

1. A participant uploads private media and adds it to the group album.
2. Group memories start as `PENDING` approval.
3. A leader, or a platform operator, approves, rejects, or hides the memory.
4. Public listing also requires the owner’s public-sharing consent. Revoking consent hides the memory immediately.

The current console moderation page lists open complaints and pending memories, with Approve/Reject on memories.

### Complaints

Anyone signed in can file a complaint against a tour, group, leader, organization, memory, comment, or review. Categories include safety, harassment, fraud, content, privacy, and other.

Lifecycle:

1. `OPEN`
2. `UNDER_REVIEW`
3. `RESOLVED` or `DISMISSED`

Platform moderators move complaints through that lifecycle with the complaints API (`/api/v1/admin/complaints/:id/review`, `.../resolve`, `.../dismiss`). The current console lists open complaints; it does not yet include review/resolve buttons. Every moderation action is immutable and audited.

## 13. Support notes

Support notes are internal comments on a user, organization, booking, complaint, or tour. They are not visible to travelers.

- Platform: `GET/POST /api/v1/admin/support/notes`
- Organization: `GET/POST /api/v1/admin/orgs/:organizationId/support/notes`

The current console has no support-notes screen. Use the API or Swagger until the fuller admin panel lands.

Write notes that another operator can act on: what you checked, who you contacted, and what remains open.

## 14. Audit log

Administrative mutations write `audit_logs`. Typical actions include login, role changes, organization verification, tour suspension, payment callbacks, and support notes.

1. Open the audit log.
2. Filter by action name when you know it, for example `TOUR_SUSPENDED`.
3. Match the resource type and id to the user, tour, or complaint you are investigating.

Organization admins see only their organization’s audit trail. Platform readers see the platform log.

## 15. Operators: start, back up, restore

### Start a local stack

```bash
corepack enable
pnpm install
cp .env.example .env
# set DATABASE_URL and REDIS_URL as in the root README
docker compose up -d
pnpm prisma:generate
pnpm db:migrate:deploy
pnpm db:seed
pnpm --filter @wearehere/contracts build
pnpm --filter @wearehere/api dev
pnpm --filter @wearehere/admin dev
```

- API: `http://localhost:3000`
- Admin: `http://localhost:5173`
- Swagger: `http://localhost:3000/docs`

Build `@wearehere/contracts` before the API if the Nest watcher cannot resolve that package.

### Back up and restore

PostgreSQL is the source of truth. Follow [`docs/operations/BACKUP_AND_RESTORE.md`](../../operations/BACKUP_AND_RESTORE.md).

```bash
BACKUP_FORMAT=custom ./infra/scripts/backup-postgres.sh
TARGET_DB=wearehere_restore_verify ./infra/scripts/restore-postgres.sh infra/backups/<dump-file>
./infra/scripts/verify-backup-restore.sh
```

Restore refuses to overwrite the source database unless `ALLOW_DESTRUCTIVE_RESTORE=true`. Deployment notes are in [`docs/operations/DEPLOYMENT.md`](../../operations/DEPLOYMENT.md).

## 16. Troubleshooting and FAQ

**I cannot sign in.**  
Check email, password, and account status. Suspended users cannot keep a session. Too many attempts return HTTP `429`.

**Sign-in works, then the console sends me back to login.**  
The account is not a platform admin, support agent, or organization owner/admin.

**The users page is missing.**  
Only `PLATFORM_ADMIN` can list users. Organization admins do not get that page.

**A published tour disappeared from discovery.**  
Check whether an admin suspended it. Suspended tours stay hidden until they are reactivated.

**A traveler paid, but the booking is still reserved.**  
Confirm the sandbox callback was accepted. Live payment providers are not connected.

**Verification codes never arrive by email or SMS.**  
Expected in this MVP. Delivery is mocked. In local development, enable `VERIFICATION_MOCK_OUTBOX_ENABLED` and read `GET /api/v1/auth/verify/mock-outbox`.

**Where do I change plans or write support notes?**  
Those actions exist on the API. The current console does not expose every admin endpoint.

**Can I run this in production today?**  
No. See `KNOWN_ISSUES.md` and `RELEASE_NOTES.md`. Live payment, map, RTC, and storage adapters are required, and production refuses the mock adapters.

## 17. Glossary

| Term           | Meaning                                                         |
| -------------- | --------------------------------------------------------------- |
| Platform admin | Global operator with `PLATFORM_ADMIN`                           |
| Organization   | Tenant that can own tours and members                           |
| Tour           | Catalog product with price, route, and schedules                |
| Tour group     | One departure of a tour                                         |
| Entitlement    | Plan limit or feature, such as maximum published tours          |
| Minor units    | Integer money amount; never a floating-point value              |
| Consent        | Explicit permission, used for live location and public memories |
| Audit log      | Immutable record of sensitive actions                           |

## Appendix A. Current console screenshots

These images show the **current** Quasar admin console with local demo data. Recapture them with `node scripts/capture-admin-screenshots.mjs` after the stack is running. Passwords are not shown.

**Sign-in**

![Admin sign-in screen](../images/admin-login.png)

**Dashboard**

![Operational dashboard](../images/admin-dashboard.png)

**Users**

![Users list](../images/admin-users.png)

**Organizations**

![Organizations list](../images/admin-organizations.png)

**Tours**

![Tours list](../images/admin-tours.png)

**Subscriptions**

![Subscriptions overview](../images/admin-subscriptions.png)

**Complaints and memories**

![Moderation queues](../images/admin-complaints.png)

**Audit log**

![Audit log](../images/admin-audit.png)

**Persian layout**

![Persian right-to-left admin console](../images/admin-rtl.png)
