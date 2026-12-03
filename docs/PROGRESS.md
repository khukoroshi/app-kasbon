# Project Progress and Roadmap — Warung Kasbon

> This is the single source of truth for **project progress and roadmap**. Rules for agents live in [`AGENTS.md`](../AGENTS.md). Product requirements live in [`docs/PRD.md`](PRD.md) (**Draft v0.1**). Current and target architecture live in [`docs/ARCHITECTURE.md`](ARCHITECTURE.md). Storage architecture decisions live in [`ADR-001`](adr/ADR-001-local-storage.md). Do not duplicate or contradict those documents here.

## 1. Last updated

| Field | Value |
|---|---|
| Last updated | 2026-12-03 |
| Verified against commit | `2004f92` plus the Task 9 working-tree changes (verified before commit) |
| Current branch | `main` |
| Verification method | Source-code review, `git log`, `git show --stat`, `git diff --check`, `pnpm exec tsc --noEmit` in both projects, `pnpm expo export --platform android`, and a temporary SQLite logic harness |
| Runtime testing | **Android runtime not run.** This environment has no device, emulator, `adb`, or Android SDK. Statuses below are source/logic/type-check verified, not device-verified. |

The original read-only audit report is **not stored in this repository**. Findings in this document were re-checked directly against the source at the commit above. Where a claim could not be verified, it is labelled as such. Task 5 reconciled this document with the current documentation set and repository state; Task 8 re-reconciled it after the Task 7 type-check fix; Task 9 added the isolated SQLite spike and its verification results.

## 2. Project overview

### What it is

Warung Kasbon is a bookkeeping application for a small family warung (shop). Its core purpose is to record customer credit purchases (**kasbon**), payments received, and outstanding balances accurately. The longer-term goal is to support related shop operations such as inventory, expenses, and reporting.

### Intended users

- **Primary:** the owner's family, working shifts in the warung on an Android phone.
- **Secondary:** the owner as developer/learner, and viewers of the project as a portfolio piece.

### Current goals

1. Make kasbon and payment recording **durable, accurate, and safe** for real shop use.
2. Keep the codebase small and understandable enough for a beginner/intermediate developer to learn from.
3. Provide a credible portfolio project and a possible foundation for a future product.

### Current scope and boundaries

- Android is the primary operational platform. Web supports development, demos, and portfolio use. iOS is unverified and out of scope for now.
- The current approved scope is **core bookkeeping**: customers, kasbon, payments, balances.
- Inventory, expenses, shifts, wholesale/grosir, and POS are **future** topics. They are not approved for implementation.
- Cloud sync is **disabled/gated** until persistence and backend correctness/security are fixed.
- The application is **not yet safe for real financial data**. See §6.

## 3. Current project status

### Status labels used in this document

| Label | Meaning |
|---|---|
| **Implemented** | Present in source and believed to work for its current purpose. Not necessarily persistent or safe. |
| **Partially implemented** | Some behavior exists, but important parts are missing, limited, or unreliable. |
| **Not implemented** | No implementation exists in source. |
| **Needs verification** | Code may exist, but behavior has not been confirmed in this project/environment. |
| **Needs attention** | A check was run and currently fails or is incomplete; must be fixed before it can be trusted. |
| **Approved, not implemented** | An approved direction, recorded in `AGENTS.md`/ADR-001, with no implementation yet. |

> A screen existing is **not** the same as a feature being complete. Nothing below should be read as "safe for real customer data" unless it explicitly says so.

### Application areas

| Area | Status | Verified evidence and limits |
|---|---|---|
| Mobile application | **Partially implemented** | Expo SDK 58 / React Native 0.88.1 app with three screens defined. All data is in memory, so it is not yet a usable bookkeeping tool. |
| Screens and navigation | **Implemented (source-verified)** | `mobile/App.tsx` switches between `DASHBOARD`, `QUICK_DEBT`, and `PAYMENT` via `useState`. No navigation library; no hardware-back handling; not run on a device in this task. |
| Customer management | **Partially implemented** | Add, list, and search work in memory (`addCustomer`, `getCustomers`). No edit, rename, deactivate, or delete. `credit_limit` exists but is never enforced and defaults to `0` from the UI; seed data uses sample values. |
| Kasbon / debt recording | **Partially implemented** | `QuickDebtScreen` records `DEBT` transactions with notes and quick-item chips. Data is lost on reload. No credit-limit check, no upper bound, no date control. |
| Payment recording | **Partially implemented** | `PaymentScreen` records `PAYMENT` with CASH/TRANSFER/QRIS. **Overpayment is silently clamped, not rejected** (`Math.max(0, balance - amount)`). |
| Balance calculations | **Partially implemented** | Balance is a mutable `current_balance` field mutated on each write, **not derived from a ledger** on the device. Backend recomputes from transactions, which discards balances that have no matching transaction (see §6). |
| Local data storage and persistence | **Not implemented** | `mobile/src/database/sqlite.ts` is named "sqlite" but uses two in-memory `Map` objects. App data is still lost on reload, process kill, and Web refresh. A separate spike database exists but is not used by `LocalDatabase`. |
| `expo-sqlite` dependency | **Installed for spike** | `expo-sqlite@~58.0.18` (resolved `58.0.18`) is in `mobile/package.json` and the lockfile. It is not referenced by `LocalDatabase`. |
| SQLite Android spike | **Partially verified** | Isolated files under `mobile/src/database/spike/`; a temporary DEV entry point is in `App.tsx`. Type-check, Android bundle, migration logic, and CRUD logic pass. Runtime and persistence on Android are **not run**. |
| Demo / seed data | **Partially implemented (non-compliant)** | Auto-seeding works, but `init()` calls `seedInitialData()` whenever the store is empty and `App.tsx` calls `init()` on every data load. Approved direction is **opt-in only**, and no opt-in mechanism exists. |
| Backend | **Partially implemented** | Express 4 API with health check, dashboard summary, and sync push/pull. No authentication, open CORS, money stored as `REAL`, no migration system, no atomic multi-row writes. |
| API | **Partially implemented** | `GET /`, `GET /api/v1/dashboard/summary`, `POST /api/v1/sync/push`, `GET /api/v1/sync/pull`. No payload validation, no auth, no documented contract (no `docs/API.md`). |
| Synchronization | **Partially implemented (unsafe, gated)** | Manual button only. Returns success even when push/pull responses are not OK; hardcoded `http://10.0.2.2:5000`; no conflict or acknowledgement rules. Must stay disabled. |
| Security / authentication | **Not implemented** | No auth on any endpoint. `app.use(cors())` allows all origins. `app.listen(PORT)` binds to all interfaces by default. Dashboard and pull expose all customer data. |
| Web support | **Needs verification** | `react-dom` and `react-native-web` are installed, but there is no custom Metro config and no Web SQLite setup. Never verified in this project. |
| Testing | **Not implemented** | No `test`, `lint`, or `format` scripts in either project. No test framework installed. Task 9 used a temporary SQLite logic harness outside the repository; it is not a test suite. |
| Documentation | **Partially implemented** | Governance and design docs exist: `AGENTS.md`, `docs/PROGRESS.md`, `docs/PRD.md` (Draft v0.1), `docs/ARCHITECTURE.md`, `docs/SQLITE-FEASIBILITY.md` (planning plus Task 9 results), and `docs/adr/ADR-001-local-storage.md`. `docs/API.md`, `docs/DATABASE.md`, and `docs/AI-WORKFLOW.md` do not exist yet. |
| Type checking | **Implemented (passing)** | Re-run 2026-12-03 on the Task 9 working tree: backend `tsc --noEmit` **passes** and mobile `tsc --noEmit` **passes** (exit 0). Runtime UI was still not device-tested. |
| Backup / export | **Not implemented** | No export, no restore, no verification. Sync is not a backup. |
| Inventory, expenses, reporting | **Not implemented** | Future scope only. Not approved. |

### Verified repository facts

- Two independent projects: `mobile/` and `backend/`. No root `package.json`, no root lockfile, no shared pnpm workspace.
- `backend/data/warung_cloud.db` is **tracked by Git**. Its contents were not inspected during this task.
- Mobile dependencies include `@react-native-community/netinfo`, but **no source file uses it**.
- `expo-sqlite@58.0.18` is installed for the isolated spike; `LocalDatabase` still uses in-memory `Map` objects.
- `mobile/app.json` now lists the `expo-sqlite` config plugin (auto-added by `pnpm expo install`).
- No `android/` or `ios/` directories exist; this is an Expo managed workflow.
- `docs/` currently contains `PROGRESS.md`, `PRD.md` (Draft v0.1), `ARCHITECTURE.md`, `SQLITE-FEASIBILITY.md` (planning plus Task 9 results), and `adr/ADR-001-local-storage.md` (Accepted). `docs/API.md`, `docs/DATABASE.md`, and `docs/AI-WORKFLOW.md` do not exist.
- Source code was last changed by Task 9 (uncommitted at the time this document was updated): new `mobile/src/database/spike/` files, the temporary DEV entry point in `App.tsx`, and dependency/config changes.
- This environment has **no Android device, emulator, `adb`, or Android SDK**, so the spike has not been run on Android.

## 4. Completed milestones

All completion claims below were checked with `git show --stat`.

| Task | Deliverable | Commit | Message | Verified |
|---|---|---|---|---|
| Task 0 | Project-level `AGENTS.md` | `18afcef` | `docs: add project instructions for AI agents` | 1 file changed, 297 insertions |
| Task 1 | `docs/adr/ADR-001-local-storage.md` | `59c181b` | `docs: record approved local storage architecture` | 1 file changed, 229 insertions |
| Task 2 | `docs/PROGRESS.md` and initial roadmap | `64aa1e5` | `docs: add project progress and roadmap` | 1 file changed, 331 insertions |
| Task 3 | `docs/PRD.md` (Draft v0.1) | `49c16ea` | `docs: define Warung Kasbon product requirements` | 1 file changed, 622 insertions |
| Task 4 | `docs/ARCHITECTURE.md` | `ca9e556` | `docs: document application architecture` | 1 file changed, 1124 insertions |
| Task 5 | Documentation consistency and project-state reconciliation | `d2dd62e` | `docs: reconcile project documentation status` | 2 files changed (`AGENTS.md`, `docs/PROGRESS.md`); verified before commit |
| Task 6 | `docs/SQLITE-FEASIBILITY.md` feasibility analysis and implementation plan | `36b4e67` | `docs: add SQLite feasibility and implementation plan` | 1 file changed, 1,388 insertions |
| Task 7 | Mobile `StatusBar` TypeScript error fix | `602b31b` | `fix(mobile): resolve StatusBar type error` | 1 file changed, 1 insertion, 1 deletion; mobile and backend type-check pass |
| Task 8 | Documentation reconciliation after Task 7 | `2004f92` | `docs: reconcile documentation after Task 7` | 3 files changed (`docs/PROGRESS.md`, `docs/ARCHITECTURE.md`, `docs/SQLITE-FEASIBILITY.md`) |
| Task 9 | Isolated Android SQLite implementation spike | This commit | `feat(mobile): add Android SQLite implementation spike` | `expo-sqlite@58.0.18`; spike files, temporary DEV entry point, and docs; logic/type/bundle verified, Android runtime not run |

### Pre-governance history (for context only)

The repository has earlier commits, including the initial application (`e63ca31 membuat aplikasi kasbon`), package-manager migration, and a series of Expo SDK upgrades up to SDK 58. These are not governed checkpoints and carry no verification guarantees.

## 5. Current phase

**Phase 1 — Storage feasibility and preparation (in progress).**

Phase 0 documentation remains partially open (`docs/AI-WORKFLOW.md` and optional API/database docs), but Task 9 started Phase 1 with an isolated SQLite spike. `expo-sqlite` is installed, the spike modules exist, and static/logic checks pass. The critical remaining evidence is **Android runtime and persistence after restart**, which this environment cannot provide.

Phase 0 is **not** the critical path for real use. The critical path is now finishing the runtime spike (Phase 1) and then reliable persistence (Phase 2).

## 6. Known critical issues

Ordered by risk to real bookkeeping. "P0" means it blocks real use.

### P0 — Blocks real use

| # | Issue | Evidence | Impact |
|---|---|---|---|
| 1 | **No persistent local storage** | `mobile/src/database/sqlite.ts` uses in-memory `Map`s; no SQL is executed anywhere in `mobile/src`. | Every reload, process kill, or Web refresh destroys all customer and transaction data. The app cannot be used for real bookkeeping. |
| 2 | **Demo data auto-seeds** | `LocalDatabase.init()` calls `seedInitialData()` when the customer map is empty; `App.tsx` calls `init()` on every load. | Fake customers ("Pak Budi", "Bu RT Endang") reappear on every launch. Demo data can be mistaken for real data and undermines trust. Conflicts with ADR-001. |
| 3 | **No backup or export** | No export/import code exists. | Uninstall, device loss, or cleared browser storage destroys history with no recovery path. SQLite alone is not a backup. |

### P1 — Financial correctness

| # | Issue | Evidence | Impact |
|---|---|---|---|
| 4 | **Balances are mutable fields, not ledger-derived** | `recordTransaction()` mutates `customer.current_balance` directly. | Balances can drift from transaction history; there is no single source of truth on the device. Conflicts with ADR-001. |
| 5 | **Overpayment is silently clamped** | `customer.current_balance = Math.max(0, balance - amount)`. | A payment larger than the debt is accepted and the excess is discarded without warning. Backend recompute can instead produce a **negative** balance. Approved behavior is to reject overpayment. |
| 6 | **Backend recompute erases balances without transactions** | `syncService.handlePush()` recomputes `current_balance` from `SUM(transactions)` only. | Any customer balance with no matching transaction is recomputed to 0. Today the seeded rows are marked `SYNCED` so they are not pushed, but the flaw surfaces as soon as an imported or opening balance reaches the server. |
| 7 | **Money stored as floating point on the backend** | `credit_limit REAL`, `current_balance REAL`, `amount REAL`. | Rounding/equality errors are unacceptable for money. Approved direction is integer rupiah. |
| 8 | **Weak write validation and no atomicity** | UI-only `amount > 0` checks; backend trusts `req.body` and runs row-by-row `run()` calls with no transaction wrapper. | Invalid or partial data can be written. A failure mid-push can leave the server inconsistent. `FOREIGN KEY` is declared but not enabled (`PRAGMA foreign_keys` never set). |
| 9 | **No correction or audit trail** | Sync upsert overwrites `amount`/`notes` by timestamp; no reversal or edit history. | Mistakes cannot be corrected auditably, and history can be silently overwritten. |

### P1 — Security and synchronization

| # | Issue | Evidence | Impact |
|---|---|---|---|
| 10 | **No authentication or authorization; open CORS; wide bind** | `app.use(cors())`, no auth middleware, `app.listen(PORT)`. | Anyone who can reach the server can read all customers and write data. Must not be exposed beyond a trusted local environment. |
| 11 | **Sync reports false success** | `runSync()` returns `success: true` even when push or pull responses are non-OK; only a thrown network error returns false. | The UI can claim "Sinkronisasi berhasil!" when nothing synced. Users may believe data is backed up when it is not. |
| 12 | **Hardcoded emulator server URL** | `serverUrl = 'http://10.0.2.2:5000'`, no configuration. | Works only on a specific Android emulator setup; real devices cannot reach it. |
| 13 | **Unsafe sync conflict and pull behavior** | Pull is always full (client never sends `since`); last-write-wins by `updated_at` (parsed as `Date` on mobile, compared as text on the server); no acknowledgements. | Conflicts can silently overwrite data; large datasets re-download on every sync. |

Additional source-verified sync defects (also documented in `docs/ARCHITECTURE.md` §J.2):

- The dashboard sync badge counts only customers with `PENDING` status, not pending transactions.
- `handlePush()` returns every pushed ID as synced even when the `WHERE excluded.updated_at >= ...` clause skips the write.

### P2 — Data handling, documentation, and tooling

| # | Issue | Evidence | Impact |
|---|---|---|---|
| 14 | **Database file tracked by Git** | `git ls-files` includes `backend/data/warung_cloud.db`. | Real customer data could be committed and pushed. Origin and sensitivity are unknown; do not inspect or rewrite without owner approval. |
| 15 | **README overstates implementation** | Claims automatic sync and a SQLite local client that do not exist, and implies durable offline-first behavior. | Misleads contributors and the owner; contradicts `AGENTS.md` accuracy rules. Treat README as aspirational. |
| 16 | **Mobile type-check failure — resolved** | `StatusBar` rejected `backgroundColor` under React Native 0.88.1 types. Fixed in `602b31b` by removing the unsupported prop; re-run 2026-12-02 at `602b31b`: mobile and backend both pass. | Kept as a record; keep both type-checks green. This does not mean the UI was device-tested. |
| 17 | **No tests, lint, or formatting** | No scripts or config in either `package.json`. | Regressions in financial logic are likely and undetected. Adding tooling requires a separate approved task. |
| 18 | **Android SQLite spike not runtime-verified** | `expo-sqlite@58.0.18` is installed; type-check, Android bundle, and SQLite logic tests pass. No device/emulator/`adb` exists in this environment. | Native persistence after restart is still unproven; do not start production schema work as if it were settled. |

## 7. Technical debt

- **Duplicate type definitions** in `mobile/src/types/index.ts` and `backend/src/types/index.ts`; they can drift (the backend omits `sync_status`).
- **Custom screen switch** instead of a navigation library; no back-button or deep-link handling.
- **IDs from `Math.random()`**: `generateUUID()` is not cryptographically strong. Collision risk is low but IDs are primary keys.
- **UTC date handling**: `transaction_date` is derived from `toISOString()`, so entries made in the early morning (roughly 00:00–07:00 in WIB/UTC+7) can land on the previous calendar day. Noted as an open item in ADR-001.
- **Unused dependency**: `@react-native-community/netinfo` is installed but unused.
- **Unused field**: `credit_limit` is never enforced and defaults to `0` from the UI; seed data uses sample values.
- **No mobile server configuration UI**: the sync URL is hardcoded by default (`http://10.0.2.2:5000`); `setServerUrl()` exists but is not called by the UI. Only the backend port is configurable (via `.env`).
- **Timestamp comparison differs by side**: mobile parses `updated_at` with `new Date()`; the backend compares ISO strings in SQL. Equal timestamps resolve differently (remote wins on mobile; `>=` on the server).
- **Full-list client-side search**; no pagination; all customers load into memory.
- **Debug logging** is left in production paths (`console.log` in `init()`, `console.error` on failures). Nothing sensitive is logged today, but there is no policy preventing financial details from being added later.
- **No migration infrastructure** on the backend: `CREATE TABLE IF NOT EXISTS` only, no `user_version`, no versioned migrations.
- **Temporary SQLite spike entry point**: `DEV: SQLite Spike` in `App.tsx` and the files under `mobile/src/database/spike/` are for the spike only; remove or gate them before production.
- **Installed but unused by the app**: `expo-sqlite` is only used by the isolated spike; `LocalDatabase` still uses in-memory maps.
- **No `docs/API.md`**, so the API contract exists only in code.
- **No error boundary** in the mobile app; unexpected render errors would blank the app.

## 8. Initial roadmap

Checkboxes record **verified** progress. Do not tick an item because code was written; tick it only after the acceptance evidence exists.

Roadmap categories: **documentation/governance**, **approved architecture decisions**, **implementation work**, **future features**, and **blockers/open questions**. Approved direction is not implementation. Open product questions are tracked in `docs/PRD.md` §14.3; open architecture questions are tracked in `docs/ARCHITECTURE.md` §P.

### Phase 0 — Project governance and documentation foundation

- [x] Create `AGENTS.md` — commit `18afcef`
- [x] Record approved local-storage architecture in ADR-001 — commit `59c181b`
- [x] Create project progress and roadmap document — commit `64aa1e5`
- [x] Create PRD (`docs/PRD.md`) — commit `49c16ea`; still **Draft v0.1**
- [x] Create architecture documentation (`docs/ARCHITECTURE.md`) — commit `ca9e556`
- [x] Reconcile documentation status — this commit
- [ ] Create AI workflow documentation (`docs/AI-WORKFLOW.md`)
- [ ] Establish remaining documentation structure (API, database as needed)

### Phase 1 — Storage feasibility and preparation

- [ ] Verify `expo-sqlite` compatibility with the current Expo SDK and Android. **Dependency/type/bundle/logic verified; Android runtime pending.**
- [ ] Run the isolated spike on Android and verify persistence after a full restart.
- [ ] Investigate Web compatibility, including required configuration and headers.
- [x] Document findings before deciding implementation details — Task 9 (see `docs/SQLITE-FEASIBILITY.md`).
- [ ] Define migration and data-preservation strategy for the production schema.
- [ ] Plan removal of automatic demo-data seeding.
- [ ] Define persistence verification and recovery tests.

> Web SQLite support is **not** verified. Treat Web as unproven until tested in this project.
> The Android spike is **not runtime-verified** yet. Do not treat the dependency, type-check, bundle, or logic test as proof that persistence works on a device.

### Phase 2 — Reliable local data foundation

- [ ] Implement persistent SQLite storage.
- [ ] Implement versioned migrations.
- [ ] Preserve the existing `LocalDatabase` API where practical.
- [ ] Remove automatic demo-data insertion.
- [ ] Add an opt-in demo-data mechanism that is clearly marked and removable.
- [ ] Verify records survive reloads, process kills, and app restarts.
- [ ] Verify error handling and database transaction behavior.

### Phase 3 — Financial data integrity

- [ ] Establish the ledger as the source of truth for balances.
- [ ] Store Rupiah values as integers.
- [ ] Implement opening balance as a ledger entry.
- [ ] Validate debt and payment transactions.
- [ ] Reject overpayments in the initial version.
- [ ] Review transaction correction and auditability.
- [ ] Add relevant automated tests.

### Phase 4 — Mobile usability and reliability

- [ ] Review existing screens and user flows.
- [ ] Identify and fix UI save-feedback problems (including success shown before a write is confirmed).
- [ ] Verify error and loading states.
- [ ] Verify usability for family members working different shifts.
- [ ] Test real operational flows using **controlled test data only**.

### Phase 5 — Backend and synchronization readiness

- [ ] Review backend data correctness.
- [ ] Review backend security and authentication.
- [ ] Review authorization and CORS configuration.
- [ ] Review sync conflict handling.
- [ ] Review sync error handling and false-success conditions.
- [ ] Define sync architecture and recovery strategy.
- [ ] Enable synchronization only after all approved readiness requirements are met.

> Do not enable or expand sync until the eight conditions in ADR-001 are satisfied.

### Phase 6 — Inventory (future)

**Not approved for implementation. Do not start.**

Possible future scope, subject to a separate approved decision:

- Product catalog.
- Stock tracking.
- Cigarettes as the first product category.
- Stock adjustments and transaction history.

### Phase 7 — Future shop management (exploratory)

Only after core features are reliable and persistent. Possible areas: broader inventory, shop operations, and other workflows. POS, wholesale/grosir, and unrelated features are **not** part of the immediate roadmap.

## 9. Approved decisions and references

Approved architecture is recorded in `AGENTS.md` §5 and ADR-001. Current and target architecture is described in `docs/ARCHITECTURE.md`; product requirements are in `docs/PRD.md` (Draft v0.1). This document does not change them.

| Area | Approved decision |
|---|---|
| Storage engine | `expo-sqlite` |
| Primary platform | Android |
| Supporting platform | Web (development, demos, portfolio) — unverified |
| Application behavior | Offline-first |
| Existing API | Preserve `LocalDatabase` where practical |
| Query style | Raw SQL; no ORM |
| Schema changes | Versioned migrations |
| Balances | Derived from ledger transactions |
| Money | Integer rupiah |
| Opening balance | Dedicated ledger entry |
| Overpayment | Rejected in the initial version |
| Demo data | Opt-in only |
| Sync | Disabled/gated until readiness conditions are met |

References:

- [`AGENTS.md`](../AGENTS.md) — operating rules, scope, Git workflow, verification policy.
- [`docs/PRD.md`](PRD.md) — product requirements (**Draft v0.1**); proposed and open items are not approved.
- [`docs/ARCHITECTURE.md`](ARCHITECTURE.md) — current/target architecture, risks, and open architecture questions.
- [`docs/SQLITE-FEASIBILITY.md`](SQLITE-FEASIBILITY.md) — `expo-sqlite` feasibility analysis, proposed implementation plan, and Task 9 isolated spike results (**app persistence still not implemented**).
- [`docs/adr/ADR-001-local-storage.md`](adr/ADR-001-local-storage.md) — storage decision, alternatives, risks, sync preconditions.
- [`README.md`](../README.md) — project overview; currently partly aspirational.

## 10. Risks and blockers

| Type | Risk | Mitigation |
|---|---|---|
| Blocker | Real customer data cannot be entered safely: no persistence, no backup. | Complete Phases 2–3 and a tested backup/restore before real use. |
| Blocker | Web SQLite is unverified and may need extra configuration or a fallback. | Run a feasibility spike and document results before relying on Web. |
| Blocker (feature decisions) | Product rules such as duplicate names, zero-balance customers, transaction correction, credit limit, and backup scope remain open. | Resolve PRD Q-01–Q-16 before implementing affected rules; do not guess. |
| Risk | Demo data is mistaken for real shop data. | Remove auto-seeding; make demo data opt-in, marked, and removable. |
| Risk | Data loss from uninstall, device loss, or cleared browser storage. | Build and test export/restore; do not treat sync as backup. |
| Risk | Sync is enabled prematurely and creates false confidence. | Keep it gated; enforce ADR-001 preconditions through review. |
| Risk | Silent financial errors from clamping, floating point, or recompute. | Ledger-derived integer balances; explicit overpayment rejection; tests. |
| Risk | Open endpoints expose customer data. | Keep the backend local until authentication and CORS are addressed. |
| Risk | Tracked database file leaks or corrupts data. | Decide its fate with the owner; never rewrite it unilaterally. |
| Risk | Adding test/tooling dependencies expands scope. | Propose tooling as a separate approved task. |
| Risk | iOS and native builds remain unverified. | Keep iOS explicitly out of scope until approved. |
| Risk | Documentation drifts from implementation or contradicts itself. | Keep `AGENTS.md`, `PROGRESS.md`, `PRD.md`, `ARCHITECTURE.md`, and ADRs consistent; reconcile after each task. |
| Risk | Android SQLite spike is treated as proven without a device run. | Persistence may fail on real devices; schema decisions would be premature. | Run the spike on a physical device/emulator and record the results before production schema work. |
| Risk | Temporary spike code or `DEV` entry point reaches production. | UI and maintenance noise. | Remove the entry point and spike files after the runtime evidence is captured. |

## 11. Next recommended task

**Phase 1, Step 2 — Run the isolated SQLite spike on an Android device/emulator.**

Why this one: dependency installation, type-check, Android bundling, migration logic, and CRUD logic already pass. The only missing evidence is native runtime behavior and persistence after the app is fully closed and reopened. That evidence must exist before designing the production schema or touching `LocalDatabase`.

Proposed scope:

- Run the mobile app on a physical Android device or emulator (Expo Go or development build).
- Open the temporary `DEV: SQLite Spike` screen.
- Add records, confirm they appear, force-close the app, reopen, and confirm they are still there.
- Update and delete records, then close/reopen again to confirm consistency.
- Run the on-screen CRUD self-test and record the result.
- Record the device/emulator, Android version, Expo Go/build version, commands used, and each result.
- Update `docs/SQLITE-FEASIBILITY.md` (and this file) with the runtime evidence.

Out of scope: production schema, `LocalDatabase` rewrite, demo-data changes, sync changes, backend changes, Web SQLite.

Notes and constraints:

- This environment has **no Android device/emulator**, so the owner must run this step.
- Do not point the spike at real customer or financial data.
- If the runtime fails, record the full error and stop; do not hide it or claim success from the static checks.
- After the runtime evidence is captured, remove the temporary `DEV` entry point or keep it behind an explicit development gate.
- Web remains a separate, unverified follow-up.

## 12. Progress update rules

Update this file whenever any of the following happens:

- A task is completed **and verified**.
- A task is committed.
- A milestone or roadmap phase is completed.
- Roadmap priorities change.
- A blocker or important risk is discovered.
- An architecture decision changes.

Rules:

1. **Verified only.** A checkbox means the acceptance evidence exists — not that code was written or a feature was planned.
2. **Record the commit.** Add the short hash and message for completed milestones.
3. **Update the header.** Refresh "Last updated" and "Verified against commit" with every change.
4. **Separate reality from intent.** Never describe approved or planned work as implemented.
5. **One source of truth.** Do not create duplicate progress or roadmap files. Keep detailed rules in `AGENTS.md` and architecture rationale in ADR-001.
6. **Respect decisions.** Do not use this file to change approved architecture; that requires an ADR update and owner approval.
7. **No real data.** Never include real customer names, phone numbers, or financial details in examples, logs, or screenshots.
8. **State uncertainty.** If something cannot be verified, say so and label it unknown.
