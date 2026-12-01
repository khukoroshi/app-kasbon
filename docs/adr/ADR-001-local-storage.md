# ADR-001: Local Storage Architecture

- **Status:** Accepted
- **Date:** 2026-12-01
- **Decision owner:** Warung Kasbon project owner
- **Scope:** Local persistence for the `mobile/` application, with implications for future sync work
- **Related files:** `AGENTS.md`, `mobile/src/database/sqlite.ts`, `mobile/src/services/syncEngine.ts`, `backend/src/server.ts`, `backend/src/services/syncService.ts`

> This ADR records approved direction. It does not claim that any part of the decision is already implemented. The current application still uses in-memory storage.

## Context

Warung Kasbon is intended to record real kasbon (customer credit), payments, and outstanding balances for a small family warung. The same project is also a learning project, a portfolio project, and a possible foundation for a future product.

The read-only project audit found that the mobile app does **not** currently persist data:

- `mobile/src/database/sqlite.ts` defines `LocalDatabase` with in-memory `Map` objects for customers and transactions.
- Data is lost when the app reloads, the process is killed, or the Web page is refreshed.
- Demo customers are seeded automatically whenever the in-memory store is empty, so demo data reappears on every launch.
- The sync client is a prototype: it can report success when the server rejects a request, uses a hardcoded server address, and is not safe to rely on.
- The backend has no authentication and currently uses open CORS.
- The backend stores money as `REAL` and recomputes balances from transactions, which can erase opening balances.

The app needs durable local data before it can be used for real bookkeeping. Future modules such as inventory, expenses, shifts, and reporting also need a relational store that can answer queries and preserve relationships. A storage decision is therefore required before implementation begins.

The owner has approved the decisions recorded below. This ADR explains the reasoning so future contributors and AI agents do not re-litigate or silently change them.

## Decision

### Approved decisions

| Area | Approved decision |
|---|---|
| Storage engine | Use `expo-sqlite` as the local persistence database. |
| Platform priority | Android is the primary operational platform. |
| Web role | Web is a supporting platform for development, demonstration, and portfolio purposes. |
| Application behavior | The application should be offline-first. |
| Existing API | Preserve the existing `LocalDatabase` API where practical to avoid unnecessary screen rewrites. |
| Query style | Use raw SQL for now; no ORM is approved. |
| Schema changes | Use versioned database migrations. |
| Balance source of truth | Customer balances are derived from ledger transactions, not maintained as a separate mutable balance. |
| Money representation | Store money as integer rupiah. |
| Opening balances | Represent an opening balance as a dedicated ledger entry. |
| Overpayment | Reject overpayment for the initial version. |
| Demo data | Demo data is opt-in; it must not appear automatically when the database is empty. |
| Sync | Sync remains disabled until local persistence and backend correctness/security are addressed. |

### Storage and platforms

`expo-sqlite` is the approved local database because it provides a real relational store, supports database transactions, and is available on Android and Web through Expo. Android is the operational target; Web is supported for development, demos, and portfolio use, but Web SQLite behavior and configuration are **not yet verified in this project**.

The app remains offline-first: the local database is the primary working store, and the app must remain usable without a network connection.

The existing `LocalDatabase` method names and shapes should be preserved where practical. Screens should continue to call the same high-level methods rather than being rewritten around a new storage API.

### Kasbon ledger

The ledger is the source of truth:

- A debt increases the amount owed.
- A payment decreases the amount owed.
- An opening balance is a dedicated ledger entry, not an untracked number.
- A customer's balance is calculated from ledger entries.

Money is stored as integer rupiah. Floating-point values must not be used for monetary storage. Amounts must be validated before they are written.

Overpayment is rejected for the initial version. A payment may not exceed the outstanding balance. Store credit, refunds, and change are out of scope until a separate approved decision defines them.

### Demo data and sync

Demo data is opt-in. It must never be inserted automatically just because the database is empty. Demo records must be distinguishable from real records, and the owner must be able to remove them.

Sync is disabled for now. The current sync path is not safe enough to enable:

- the client can report success when a request fails;
- the server address is hardcoded for an Android emulator;
- the backend has no authentication and uses open CORS;
- payloads are not validated;
- the backend can recompute away opening balances;
- conflict and acknowledgement rules are not defined.

This ADR records the decision to keep sync disabled/gated. The current code still contains a manual sync button; that is an implementation gap, not permission to enable or expand sync.

## Alternatives considered

| Alternative | Why it was not chosen |
|---|---|
| Keep the current in-memory `Map` storage | Rejected: it loses all data on reload, process kill, or Web refresh. It cannot support real bookkeeping. |
| `AsyncStorage` / key-value storage as the primary store | Rejected for the ledger: no relationships, no SQL queries, no database transactions, and practical size limits. It is suitable only for small settings, not customer/transaction history. |
| `expo-sqlite/kv-store` for everything | Rejected as the primary ledger store for the same reasons as AsyncStorage. A key-value API does not replace relational tables. |
| A single JSON file written with `expo-file-system` | Rejected: the whole file must be rewritten on each change, corruption risk is high, and queries/relationships are manual. |
| WatermelonDB or another ORM-style layer | Deferred: more complexity and a larger learning curve than the project needs now. No ORM has been approved. |
| A separate Web storage implementation (for example, IndexedDB or AsyncStorage on Web only) | Rejected as the default: it creates two data models and two behavior sets. The single `expo-sqlite` API is preferred if Web configuration can be verified. |
| Keep a mutable `current_balance` as the source of truth | Rejected: separate balance and ledger values drift, and the audit already found balance bugs. Balances must be derived from ledger entries. |
| Store money as `REAL` or floating point | Rejected: floating-point rounding and equality problems are unacceptable for financial data. Integer rupiah is required. |
| Store an opening balance as a customer column only | Rejected: it adds a second balance source and complicates reporting and sync. An opening ledger entry keeps one formula and an audit trail. |
| Allow overpayment and treat the excess as store credit | Deferred: it requires credit, refund, and reporting rules that have not been approved. Reject overpayment for now. |
| Automatically seed demo data on an empty database | Rejected: it hides the empty state, confuses demo data with real data, and can destroy trust after a restart. Demo data must be opt-in. |
| Enable sync now | Rejected: the current client, backend, authentication, validation, and balance rules are not safe enough. Sync must wait for local persistence and backend correctness/security work. |

## Consequences

### Positive consequences

- Once implemented, customer and transaction data will survive app restarts and Web reloads.
- A relational schema supports future inventory, expenses, shifts, and reporting without replacing the storage engine.
- A ledger-derived balance gives one source of truth and reduces the risk of balance drift.
- Integer rupiah avoids floating-point money errors.
- Keeping the `LocalDatabase` API limits screen rewrites and keeps the change understandable for a beginner developer.
- Raw SQL keeps queries visible and debuggable; no hidden ORM behavior is introduced.
- Versioned migrations provide a controlled path for future schema changes.
- Opt-in demo data prevents fake customers from appearing in a real shop ledger.
- Keeping sync disabled prevents false confidence and protects data until the backend is trustworthy.

### Costs and trade-offs

- `expo-sqlite` becomes a new dependency and must be installed in an approved implementation task.
- Web support requires additional configuration and verification: WebAssembly asset handling, cross-origin isolation headers, and hosting support. This is not yet verified in the current project.
- Raw SQL means writing and maintaining queries directly, including migrations and mapping rows to TypeScript objects.
- Derived balances require sensible indexes and may need a cache later if performance becomes a problem.
- Versioned migrations require discipline: migrations must be tested on both fresh installs and upgrades.
- Disabling sync means there is no cloud backup in the initial version. Local backup/export becomes especially important.
- Rejecting overpayment may require a clear user-facing message and may not cover every real-world case; that is a deliberate initial limitation.
- Demo data opt-in requires an empty-state experience and an explicit way to load or remove demo data.

### Data-loss risks and backup requirements

SQLite makes local storage durable, but it is **not** a backup. Data can still be lost if:

- the app is uninstalled or its data is cleared on Android;
- the phone is lost, stolen, or damaged;
- browser site data is cleared on Web;
- a migration fails or is applied incorrectly;
- a device is reset;
- multiple Web tabs or devices write conflicting data.

Therefore:

- The current in-memory prototype must **not** be used for real customer data.
- Before real operational data is entered, a backup/export mechanism must exist and be tested.
- A backup must be verified by restoring it, not merely by creating a file.
- Migrations must be tested before they touch real data.
- Demo data must never be mixed with real data.

## Constraints and safeguards

### Scope constraints for this ADR

- This ADR is documentation only.
- It does not install `expo-sqlite`, change source code, change package files, or modify the database.
- It does not enable sync.
- It does not authorize a schema migration.

### Implementation safeguards

- Preserve the `LocalDatabase` API where practical.
- Use raw SQL, not an ORM.
- Use versioned migrations; do not edit an already-released migration.
- Use integer rupiah for monetary values.
- Derive balances from ledger entries.
- Represent opening balances as ledger entries.
- Reject overpayment in the initial version.
- Use a database transaction when multiple related writes must succeed or fail together.
- Validate amounts, transaction types, required fields, and dates.
- Do not delete financial history without explicit owner approval. Prefer auditable corrections.
- Keep demo data opt-in and clearly distinguishable.
- Do not auto-seed a real database.
- Keep sync disabled/gated until the conditions below are met.
- Verify the change on Android first, then Web where applicable.
- Do not use real customer data in tests, examples, logs, screenshots, or documentation.
- Do not treat `backend/data/warung_cloud.db` as a backup; it is currently tracked by Git and must be handled carefully.

### Conditions before enabling sync

Sync must remain disabled until all of the following are addressed in separate approved work:

1. Local persistence is implemented and verified.
2. The backend validates payloads and applies writes atomically.
3. The backend has authentication and restricted CORS.
4. The client and server agree on integer money and ledger semantics.
5. Opening balances are handled consistently by both sides.
6. The client only marks records as synced when the server confirms the write.
7. Failure, retry, and conflict behavior is defined and tested.
8. A backup/export path exists so sync is not the only safety net.

## Not yet decided / future investigation

The following are **not** approved or verified by this ADR:

- **Web SQLite verification:** whether the current project can run `expo-sqlite` on Web, including Metro WebAssembly configuration, `Cross-Origin-Embedder-Policy`/`Cross-Origin-Opener-Policy` headers, hosting support, browser compatibility, and actual persistence behavior.
- **Exact schema version 1:** table definitions, indexes, constraints, and migration numbering.
- **Opening-balance mechanics:** the exact ledger entry type, sign, date, and how it is presented to the owner.
- **Backup/export design:** format, destination, restore process, and verification.
- **Encryption at rest:** whether SQLCipher or another approach is required, and the development-build implications.
- **Sync protocol:** transport, authentication, conflict resolution, retries, acknowledgements, and multi-device behavior.
- **Backend alignment:** changing `REAL` amounts to integer rupiah, handling opening entries, and reconciling the server ledger.
- **Demo data content and removal UX:** what demo records exist and how the owner removes them.
- **Performance:** whether derived-balance queries need a cache, additional indexes, or pagination at realistic data volumes.
- **Date handling:** transaction dates should be stored as local calendar dates; the audit found a UTC-date issue that needs a dedicated fix.
- **Platform scope:** iOS support and verification.
- **Repository data handling:** whether `backend/data/warung_cloud.db` should remain tracked.
- **Testing tools and strategy:** no test framework currently exists.

## Implementation follow-up

This is a proposed sequence for separate, approved tasks. None of these are implemented by this ADR.

| Step | Task | Acceptance criteria |
|---|---|---|
| 1 | Verify Web SQLite prerequisites | A minimal `expo-sqlite` database opens, writes, and reloads on Android and Web; Web headers and WASM configuration are documented; if Web cannot work, the owner reviews the fallback. |
| 2 | Add `expo-sqlite` | Dependency installed with the Expo-compatible version; app still starts on Android; no unrelated dependencies added. |
| 3 | Define schema version 1 | Tables, indexes, constraints, foreign keys, money types, and `PRAGMA user_version` migration are reviewed and approved. |
| 4 | Implement `LocalDatabase` | Existing public methods work against SQLite; rows map to existing TypeScript types; plain objects are returned instead of live references. |
| 5 | Implement write transactions | Debt/payment writes update the ledger atomically; invalid amounts are rejected; overpayment is rejected. |
| 6 | Implement opt-in demo data | Demo data is never inserted automatically; it is clearly marked and removable. |
| 7 | Verify persistence | Data survives app reload, process kill, Web refresh, and a normal restart on Android and Web. |
| 8 | Add backup/export | The owner can create and restore a backup; restore is tested before real data is used. |
| 9 | Fix backend before sync | Validation, atomic writes, authentication, CORS, integer money, opening balances, and acknowledgement semantics are addressed in approved tasks. |

Until steps 1–8 are complete, do not enter real shop data. Until step 9 is complete, do not enable or expand sync.

## References

- `AGENTS.md` — project instructions and approved constraints.
- `mobile/src/database/sqlite.ts` — current in-memory `LocalDatabase`.
- `mobile/src/services/syncEngine.ts` — current sync client.
- `backend/src/server.ts` — current Express routes, open CORS, and server startup.
- `backend/src/services/syncService.ts` — current push/pull and balance-recompute behavior.
- Expo SDK 58 SQLite documentation: <https://docs.expo.dev/versions/v58.0.0/sdk/sqlite/>
