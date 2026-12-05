# Production Database Design — Warung Kasbon

| Field | Value |
|---|---|
| Document | `docs/DATABASE-DESIGN.md` |
| Version | 0.5 (Proposed) |
| Date | 2026-12-05 |
| Status | **Proposed design v0.5 — design only. Not implemented and not a migration. The design as a whole is not approved, but the correction business policy and the D-26/D-27/D-28/D-29/Q-10 decisions are owner-approved; schema representation and all other parts still require review.** |
| Repository baseline | Commit `3edcf71` (`fix(mobile): support SQLite on web`), branch `main` |
| Scope | Production local SQLite schema for the `mobile/` application |
| Related documents | [`AGENTS.md`](../AGENTS.md), [`docs/PRD.md`](PRD.md), [`docs/ARCHITECTURE.md`](ARCHITECTURE.md), [`docs/PROGRESS.md`](PROGRESS.md), [`docs/SQLITE-FEASIBILITY.md`](SQLITE-FEASIBILITY.md), [`docs/adr/ADR-001-local-storage.md`](adr/ADR-001-local-storage.md) |
| Review required | Owner approval before any implementation or migration is written |

> **Important:** this document is a proposal. No production table, view, index, or trigger exists yet. `mobile/src/database/sqlite.ts` still uses in-memory `Map` objects, and no data has been migrated. Nothing in this document may be treated as an implemented feature.
>
> On 2026-12-05 the owner approved the **business policy** for transaction corrections: no direct edit/delete, full reversal for unpaid debt, and linked adjustment for paid debt, wrong payments, and wrong adjustments. The same review approved the correction date (D-26), the v1 payment-allocation policy (D-27), the ban on reversing a debt that already has an adjustment (D-28), and the opening-balance correction policy (Q-10). A later review finalized **D-29**: an `OPENING_BALANCE` must never be reversed directly, even when it has no payment or adjustment; every opening-balance correction uses a linked `ADJUSTMENT`. v0.5 incorporates those decisions and proposes their schema representation. The policy is approved; the schema, SQL, triggers, and UI are still **Proposed** and not implemented.
>
> The reference DDL in this document was **not executed against a project database**. Its constructs were checked only in a temporary in-memory SQLite database (see §12). `backend/data/warung_cloud.db` was not inspected, opened, modified, reset, or rewritten.

---

## 0. How to read this document

### 0.1 Status labels

| Label | Meaning |
|---|---|
| **Verified (current)** | Checked directly in the repository at the baseline commit. Describes what exists now. |
| **Approved** | Recorded as an approved direction in `AGENTS.md` or ADR-001. Approved direction is not proof of implementation. |
| **Proposed** | A recommendation in this document. It needs owner review and is not final. |
| **Open** | Requires a business/product/architecture decision before implementation. Do not guess. |
| **Assumption** | Believed to be true for this design but not fully verified. Must be confirmed during implementation. |

When a statement is not labelled, it is explanatory context, not a claim that the feature exists.

### 0.2 Boundaries of this task

Task 11E produced documentation only:

- No application code was changed.
- No dependency was added or removed.
- No database was created and no migration was executed.
- `LocalDatabase`, `syncEngine.ts`, screens, backend, and existing ADRs were not modified.
- No inventory, sales, POS, reporting, authentication, or sync feature was designed into the schema.
- No commit or push was performed.
- The correction policy and the D-26/D-27/D-28/D-29/Q-10 decisions are recorded as approved business input; this document only proposes how to represent them in SQLite.
- D-29 is represented by restricting `REVERSAL` to `DEBT` and rejecting any reversal that targets an `OPENING_BALANCE`; opening-balance correction is an `ADJUSTMENT` only.
- `backend/data/warung_cloud.db` was not inspected, opened, modified, reset, or rewritten.

### 0.3 What this document answers

1. What data the current application actually holds and how it behaves.
2. Which tables the production local database should contain, with types, keys, constraints, defaults, indexes, and relationships.
3. How the ledger becomes the source of truth for balances.
4. How opening balances, kasbon, payments, overpayment rejection, duplicate prevention, reversals, and adjustments are handled.
5. How SQLite transactions, foreign keys, and migrations protect the data.
6. Which existing `LocalDatabase` methods, types, screens, and services are affected.
7. Which decisions still need the owner before implementation.

### 0.4 What this document does **not** answer

- The final answer to open product questions such as customer uniqueness, zero-balance display, credit limits, correction UX, or backup format. The correction **policy** is decided; the correction **UI/UX** is still open.
- The sync protocol, conflict resolution, authentication, or backend schema changes.
- Encryption at rest, backup/export implementation, or Web production hosting.
- Inventory or any future module.

Those remain **Open** and are listed in §10.

---

## 1. Purpose and design principles

### 1.1 Purpose

The production database must make the core bookkeeping flow durable and financially correct:

- record customers;
- record kasbon (debt) entries;
- record payments;
- represent an existing customer's opening debt;
- derive each customer's outstanding balance from history;
- correct a recorded transaction without editing or deleting its history;
- show a history that explains the balance;
- survive a restart on Android and a reload on Web;
- remain correct when a write fails partway through.

The design is intentionally limited to the approved MVP scope: **customers, kasbon, payments, balances, and history**. It is not an ERP, POS, inventory, or accounting system.

### 1.2 Approved decisions this design preserves

| Area | Approved decision | How this design preserves it |
|---|---|---|
| Storage engine | `expo-sqlite` | The schema targets SQLite via `expo-sqlite`; no other engine is proposed. |
| Query style | Raw SQL, no ORM | Tables, views, constraints, and examples are plain SQL. |
| Application behaviour | Offline-first | The local database is the operational store; no backend call is required for core writes. |
| Platforms | Android primary; Web supported | The design avoids native-only SQL features where practical. `STRICT`, WAL, and triggers must still be verified on both platforms (§8, §10). |
| Existing API | Preserve `LocalDatabase` where practical | §9 maps each existing method and identifies required changes. |
| Schema evolution | Versioned migrations | §8 defines `PRAGMA user_version` and a migration-runner approach. |
| Balance source of truth | Ledger entries | Balances come from `ledger_entries` through a view; there is no authoritative mutable balance column. |
| Money | Integer Rupiah | `INTEGER` amounts, database `CHECK` constraints, and application validation. No `REAL` money. |
| Opening balance | Dedicated ledger entry | A distinct `OPENING_BALANCE` entry type plus a one-per-customer uniqueness rule. A wrong nominal is corrected with a linked `ADJUSTMENT`; the entry is never edited or deleted. |
| Correction policy | No direct edit/delete; corrections are new ledger entries | `REVERSAL` for an unpaid `DEBT` with no prior adjustment; `ADJUSTMENT` for paid debt, wrong payments, wrong reversals, wrong adjustments, and every opening-balance correction. Every correction carries a reason and a reference to the corrected entry. See §5.6. |
| Opening balance reversal | Rejected in v1 | An `OPENING_BALANCE` is never reversed directly, even when it has no payment and no adjustment. A wrong nominal is corrected with a linked `ADJUSTMENT` (D-29, Q-10). |
| Correction date | The date the correction is recorded | Both `REVERSAL` and `ADJUSTMENT` use their own `transaction_date`; a correction does not move a past transaction. |
| Payment allocation | Not in v1 | Payments reduce the customer's total balance, not a selected debt. The customer-level reversal check is a temporary design limitation, not a permanent business rule. |
| Reversal after adjustment | Rejected | An entry that already has an `ADJUSTMENT` cannot be `REVERSAL`ed; further corrections use another `ADJUSTMENT`. |
| Overpayment | Rejected in the initial version | Payments are guarded against the ledger balance inside the write transaction. |
| Demo data | Opt-in and never auto-seeded | `is_demo` markers and a separate opt-in loading rule; `init()` must not seed. |
| Sync | Disabled/gated | No outbox, conflict, or sync tables are added. Sync methods are explicitly gated in §9.5. |

### 1.3 Design principles

1. **One financial source of truth.** Every balance-changing event is a row in one ledger table. Customer balances are derived, never edited directly.
2. **Append-only financial history.** Kasbon, payments, opening balances, reversals, and adjustments are recorded as new rows. Financial fields are not silently updated or deleted. A correction never rewrites the original row; it adds a linked row that explains the correction.
3. **Money is integer Rupiah.** Values are whole rupiah. No floating-point storage, no rounding of stored amounts.
4. **Direction is explicit.** All amounts are positive; `entry_type` determines whether the entry increases or decreases debt. `ADJUSTMENT` additionally stores an explicit `effect_direction` (`+1` increase, `-1` decrease). This keeps validation and UI amounts unambiguous.
5. **Validate at two levels.** The UI/repository validates input for good error messages; the database enforces the same invariants for safety.
6. **Atomic related writes.** A write that affects more than one row runs inside one SQLite transaction and either commits fully or rolls back fully.
7. **No false success.** The UI reports success only after the database transaction commits.
8. **Minimal schema.** Do not add tables or columns for hypothetical features. Extend later with additive migrations when a feature is approved.
9. **Demo data is separated.** Demo rows are marked and removable; an empty database stays empty.
10. **Migration safety over convenience.** Never destroy data to make an upgrade succeed. Refuse an unknown newer schema instead of guessing.
11. **Honest documentation.** Proposed design is labelled as proposed; current behaviour is labelled as verified; unresolved business rules are labelled open.

### 1.4 Deliberately excluded from schema v1

| Excluded item | Why it is excluded | Consequence |
|---|---|---|
| Inventory / products / stock | PRD §12 excludes inventory from the MVP; QuickChips currently add free text to `notes`, not product references. | No `products`, `stock`, or `sale_items` tables. A future approved inventory task can add them without changing the ledger. |
| Separate `payments` table | A payment is a ledger entry. A second table would create two sources of truth for money. | `ledger_entries.entry_type = 'PAYMENT'` represents payments. |
| Separate `opening_balances` table | An opening balance is a ledger entry. | `entry_type = 'OPENING_BALANCE'` with a partial unique index. |
| Separate `corrections` / `reversals` table | A correction is a ledger entry that points at another ledger entry. A second financial table would split the balance formula and the audit trail. | `entry_type = 'REVERSAL'` or `'ADJUSTMENT'`, with `corrects_entry_id` and `correction_reason` on `ledger_entries`. |
| `current_balance` column | A cached mutable balance can drift from history; ADR-001 rejects it as the source of truth. | Balance is computed by the `customer_balances` view. |
| Sync/outbox/conflict tables | Sync is gated and its protocol is unresolved. | Existing `sync_status` columns are retained for API compatibility only. |
| Users/roles/auth tables | The app is a single-device family tool; backend auth is a separate problem. | No user or permission tables in the local schema. |
| Multi-store / multi-currency / tax | Outside the approved product scope. | One shop, IDR only. |
| `deleted_at` on ledger entries | Financial entries are immutable; deletion is not a normal operation. | Customers use `is_active`; real ledger rows cannot be deleted. |
| Settings/metadata table | Not required for v1: schema version uses `PRAGMA user_version`, and demo state is per-row. | No speculative `settings` table. Add one later only if a real requirement appears. |
| Backup/export tables | Backup is a file/format concern, not a relational table. | Backup remains a prerequisite before real data (§8.11). |
| Encryption configuration | Open question Q-09; SQLCipher has Expo Go implications. | The design does not claim encryption at rest. |

---

## 2. Existing application findings

### 2.1 Sources inspected

**Verified (current)** at commit `3edcf71`:

- `AGENTS.md`
- `docs/PRD.md` (Draft v0.1)
- `docs/ARCHITECTURE.md`
- `docs/PROGRESS.md`
- `docs/SQLITE-FEASIBILITY.md`
- `docs/adr/ADR-001-local-storage.md`
- `mobile/App.tsx`
- `mobile/src/database/sqlite.ts`
- `mobile/src/database/spike/connection.ts`
- `mobile/src/database/spike/migrations.ts`
- `mobile/src/types/index.ts`
- `mobile/src/screens/DashboardScreen.tsx`
- `mobile/src/screens/QuickDebtScreen.tsx`
- `mobile/src/screens/PaymentScreen.tsx`
- `mobile/src/services/syncEngine.ts`
- `mobile/src/services/whatsapp.ts` (behaviour referenced only where relevant)
- Backend schema and sync behaviour as documented in `docs/ARCHITECTURE.md`; the backend database file itself was **not** opened or inspected.

### 2.2 Current mobile data model — **Verified (current)**

`mobile/src/types/index.ts` defines:

```ts
type TransactionType = 'DEBT' | 'PAYMENT';
type PaymentMethod = 'CASH' | 'TRANSFER' | 'QRIS';
type SyncStatus = 'PENDING' | 'SYNCED' | 'FAILED';

interface Customer {
  id: string;
  name: string;
  phone?: string | null;
  address?: string | null;
  credit_limit: number;
  current_balance: number;
  is_active: number;
  sync_status: SyncStatus;
  created_at: string;
  updated_at: string;
}

interface Transaction {
  id: string;
  customer_id: string;
  type: TransactionType;
  amount: number;
  notes?: string | null;
  transaction_date: string; // YYYY-MM-DD
  payment_method: PaymentMethod;
  sync_status: SyncStatus;
  created_at: string;
  updated_at: string;
}
```

Relevant observations:

- `current_balance` is a required mutable field on `Customer`.
- `payment_method` is required, even for `DEBT`.
- Amounts are plain `number`, not validated as safe integers by the type system.
- `transaction_date` is documented as `YYYY-MM-DD`.
- IDs are strings; `generateUUID()` in `sqlite.ts` uses `Math.random()`, not a cryptographic source.

### 2.3 Current `LocalDatabase` behaviour — **Verified (current)**

`mobile/src/database/sqlite.ts` is named "sqlite" but executes **no SQL**. It stores data in two in-memory `Map` objects. Key behaviour:

| Method | Current behaviour |
|---|---|
| `init()` | Logs a message. If `customers.size === 0`, calls `seedInitialData()`. Called by `App.tsx` on every `loadData()`. |
| `seedInitialData()` | Creates two demo customers. The first has balance `75000` and one `DEBT` transaction of `75000`. The second has balance `150000` and **no transaction**. Both are marked `SYNCED`. |
| `getSummaryStats()` | `totalCustomers` = all customers; `totalOutstandingDebt` = sum of active customers with `current_balance > 0`; `customersWithDebtCount` = count of those. |
| `getCustomers(search?)` | Filters `is_active === 1`; sorts by `current_balance` descending; with a query, filters by `name.toLowerCase().includes(q)` or `phone.includes(q)`. |
| `addCustomer(...)` | Creates a UUID, stores `current_balance: 0`, `is_active: 1`, `sync_status: 'PENDING'`; returns the object. |
| `recordTransaction(...)` | Inserts a transaction, then mutates the customer's balance. `DEBT` adds; `PAYMENT` subtracts with `Math.max(0, balance - amount)`, silently discarding overpayment. Marks the customer `PENDING` and updates `updated_at`. |
| `getCustomerTransactions(id)` | Filters and sorts transactions by `created_at` descending. **No screen calls it.** |
| `getPendingMutations()` | Returns customers/transactions with `sync_status === 'PENDING'`. |
| `markMutationsSynced(...)` | Sets supplied IDs to `SYNCED`. |
| `mergeRemoteData(...)` | Last-write-wins by `updated_at`; remote wins on equal timestamps (`>=`). |

The exact balance mutation is:

```ts
if (type === 'DEBT') {
  customer.current_balance += amount;
} else {
  customer.current_balance = Math.max(0, customer.current_balance - amount);
}
```

This is the core financial defect the production schema must remove: the balance is a mutable field, and overpayment is clamped instead of rejected.

`init()` calls `seedInitialData()` whenever the store is empty. Because `App.tsx` calls `init()` on every data load, demo data reappears on every launch. That contradicts ADR-001's opt-in requirement.

### 2.4 Current screen and service behaviour — **Verified (current)**

| File | Relevant current behaviour | Consequence for the design |
|---|---|---|
| `App.tsx` | `loadData()` calls `init()`, `getCustomers()`, `getSummaryStats()`. On error it only logs and still sets `loading = false` in `finally`. The add-customer handler has no `try/catch`. | A database failure could be shown as an empty loaded app. The future implementation must surface blocking errors and handle add-customer failures. |
| `QuickDebtScreen.tsx` | Validates `currentAmount > 0`; calls `recordTransaction(..., 'DEBT', ...)`; reloads customers to compute the new total; shows success and optional WhatsApp. | Mostly compatible. Needs integer validation, local-date handling, and clear errors. |
| `PaymentScreen.tsx` | Validates only `currentAmount > 0`; calls `recordTransaction(..., 'PAYMENT', ...)`; computes `remaining = Math.max(0, customer.current_balance - currentAmount)` from the **prop snapshot**; does not check overpayment. | Must be changed to reject overpayment, retrieve the balance from the database inside/after the write, and use the database result for the message. |
| `DashboardScreen.tsx` | Filters customers client-side by name/phone. `pendingCount` counts only customers with `PENDING` status, not transactions. The sync button is always available. | Sync must be explicitly gated. The pending badge is not a reliable sync indicator. Customer search currently does not use the `search` parameter of `getCustomers`. Demo rows must be hidden outside demo mode, and the dashboard total must not mix demo and real balances. |
| `syncEngine.ts` | Manual push/pull; returns `success: true` even when push or pull responses are non-OK; hardcoded emulator URL. | Must not be used or enabled. See §9.5. |
| `whatsapp.ts` | Formats Rupiah and builds messages from supplied values. | Unaffected by the schema, but callers must pass fresh balances read from the database. |

### 2.5 Backend and sync context — **Verified (current), read-only**

The backend is a separate project and is **not changed by this design**. Relevant facts from the documentation and source review:

- Backend tables are `customers` and `transactions`.
- Money columns (`credit_limit`, `current_balance`, `amount`) are `REAL`.
- `FOREIGN KEY` is declared but `PRAGMA foreign_keys = ON` is never set.
- There is no schema version or migration mechanism.
- There is no authentication; CORS is open.
- Push writes are not wrapped in a database transaction.
- The backend recomputes `current_balance` from `transactions` using `SUM(CASE WHEN type = 'DEBT' THEN amount ELSE -amount END)`.
- That formula would treat an `OPENING_BALANCE` entry as a **subtraction**, because only `DEBT` is treated as positive. Sending opening balances to the current backend before fixing it would produce wrong balances.
- The sync client can report success despite failed responses.

These are reasons to keep sync **disabled/gated**. This document does not design or authorize backend changes.

### 2.6 Findings that shape the production schema

| # | Finding | Design response |
|---|---|---|
| 1 | No durable local storage exists. Data is lost on reload. | Start from a fresh database. There is no legacy database to migrate (§8.7). |
| 2 | Balance is a mutable field. | Remove `current_balance` as a stored column; compute it through `customer_balances`. |
| 3 | Overpayment is silently clamped. | Reject payments above the ledger balance; write nothing on rejection. |
| 4 | Demo customer "Bu RT Endang" has a balance with no ledger entry. | A balance may only exist through ledger entries. Demo data must create an `OPENING_BALANCE` entry if it needs an opening balance. |
| 5 | `transaction_date` is derived from UTC (`toISOString().split('T')[0]`). | Store a **local calendar date** in `transaction_date`; store audit timestamps in UTC separately. |
| 6 | `payment_method` is required even for debt. | Make it nullable for `DEBT`/`OPENING_BALANCE` and required only for `PAYMENT`. This is a deliberate type change. |
| 7 | Auto-seed inserts demo data into an empty store. | `init()` must not seed. Demo data is opt-in and marked with `is_demo`. |
| 8 | No history screen exists, although `getCustomerTransactions()` exists. | The schema supports history from day one; UI work is separate. |
| 9 | IDs use `Math.random()`. | Keep the current generator temporarily; record ID generation as an open decision (AQ-05). The schema does not depend on the generator. |
| 10 | No automated tests, lint, or format tooling exist. | Verification must use a temporary harness/manual checks until tooling is approved as a separate task. |
| 11 | Sync is unsafe and false-success prone. | Keep sync gated. Do not add sync/outbox tables in v1. |
| 12 | `credit_limit` exists but is never enforced. | Keep it for compatibility, constrain it to a non-negative integer, and do not enforce the limit (Q-11). |
| 13 | `getSummaryStats().totalCustomers` counts all customers, while the list shows only active customers. | Record as an open metric decision; do not change silently. |
| 14 | Backend uses `REAL` and a recompute formula that mishandles opening balances. | Do not enable sync. Backend alignment is a separate approved task. |

#### Date example — **Verified (current) bug, illustrative**

If the device is in WIB (UTC+7) and the local time is `2026-12-04 00:30`, then:

```text
local time:        2026-12-04 00:30 (WIB)
UTC instant:       2026-12-03 17:30Z
current code:      new Date().toISOString().split('T')[0] -> "2026-12-03"
proposed:          local calendar date -> "2026-12-04"
```

The proposed schema separates `transaction_date` (local business date) from `created_at` (UTC audit timestamp), so fixing the date logic does not require a schema change.

### 2.7 No legacy data can be migrated — **Verified (current)**

Because the current application stores data only in memory, there is no durable database file to migrate. If the prototype is closed or restarted, its data is already gone. The production implementation must therefore:

- start from a fresh database;
- not claim to migrate in-memory data automatically;
- warn the owner to re-enter any data that matters **before** switching to the new version;
- never treat the demo seed data as real data.

The spike database (`warung_kasbon_sqlite_spike.db`) is separate and contains only `spike_notes`. It must not be adopted as the production database.

---

## 3. Proposed entity relationship diagram

**Proposed schema v1.** The diagram shows stored tables and the derived balance view. The view is not a stored table and has no independent data.

```mermaid
erDiagram
    CUSTOMERS ||--o{ LEDGER_ENTRIES : "has financial history"
    CUSTOMERS ||--|| CUSTOMER_BALANCES : "derives one balance"
    LEDGER_ENTRIES ||--o{ LEDGER_ENTRIES : "is corrected by"

    CUSTOMERS {
        TEXT id PK
        TEXT name
        TEXT phone
        TEXT address
        INTEGER credit_limit
        INTEGER is_active
        INTEGER is_demo
        TEXT sync_status
        TEXT created_at
        TEXT updated_at
    }

    LEDGER_ENTRIES {
        TEXT id PK
        TEXT customer_id FK
        TEXT entry_type
        INTEGER amount
        TEXT notes
        TEXT transaction_date
        TEXT payment_method
        TEXT corrects_entry_id FK
        TEXT correction_reason
        INTEGER effect_direction
        INTEGER is_demo
        TEXT sync_status
        TEXT created_at
        TEXT updated_at
    }

    CUSTOMER_BALANCES {
        TEXT customer_id PK
        INTEGER balance
    }
```

### 3.1 Why one ledger table instead of separate debt/payment/opening tables

A kasbon, a payment, and an opening balance are all financial events that change what a customer owes. Keeping them in one table:

- gives one balance formula;
- gives one chronological history;
- avoids synchronizing separate tables;
- makes audit queries simple;
- lets a correction entry reference the original entry without joining across multiple tables.

`entry_type` is the discriminator:

| `entry_type` | Effect on debt | Meaning |
|---|---|---|
| `DEBT` | `+amount` | New kasbon / credit purchase. |
| `PAYMENT` | `-amount` | Payment received. |
| `OPENING_BALANCE` | `+amount` | Debt that already existed before the app. |
| `REVERSAL` | `-amount` | Full cancellation of an unpaid `DEBT`; references the original via `corrects_entry_id`. It never targets an `OPENING_BALANCE` (D-29). |
| `ADJUSTMENT` | `effect_direction × amount` | Linked correction of a paid debt, a wrong payment, a wrong reversal, a wrong adjustment, or a wrong opening-balance nominal. `effect_direction = +1` increases debt; `-1` decreases it. |

All amounts are positive. The direction is never encoded by a negative amount. `REVERSAL` is deliberately debt-only in v1: it always reduces debt by the full original amount. An `ADJUSTMENT` stores its own direction because the same correction mechanism must be able to increase or decrease debt.

The self-relationship `LEDGER_ENTRIES ||--o{ LEDGER_ENTRIES` is the correction link: one entry may be corrected by zero or more correction rows, while each correction references exactly one original. A normal entry has no reference; a `REVERSAL` or `ADJUSTMENT` must reference the entry it corrects.

### 3.2 Why there is no stored `current_balance`

The proposed schema deliberately has **no** `current_balance` column in `customers`.

- ADR-001 requires the ledger to be the source of truth.
- A cached balance can drift from history, especially after a failed write, a manual correction, or a sync bug.
- The backend already demonstrates the risk: it recomputes balances and can erase balances that have no matching transaction.
- The `customer_balances` view computes the value from ledger rows. `Customer.current_balance` remains in the TypeScript object for UI compatibility, but it is a **read-only derived value**, not a column and not an editable field.

If performance later requires a cache, it must be derived from the ledger, rebuildable, and never authoritative. That is not part of v1.

### 3.3 Why there is no inventory or metadata table

- Inventory is explicitly out of MVP scope (PRD §12). The QuickChips in the current UI add text to `notes`; they are not products, stock items, or prices.
- Schema version is tracked by `PRAGMA user_version`, not a table.
- Demo status is tracked per row with `is_demo`.
- Backup metadata belongs to the backup design, which is not approved.
- Adding empty speculative tables would increase maintenance and imply unimplemented features.

A future approved inventory task can add new tables in an additive migration without changing the ledger design.

---

## 4. Detailed table definitions

All definitions below are **Proposed schema v1**. They are not implemented.

### 4.1 Conventions

| Topic | Proposed convention |
|---|---|
| SQLite types | `TEXT` for strings/IDs/timestamps, `INTEGER` for money/flags/version. No `REAL` for money. |
| Table mode | `STRICT` tables are proposed to reject type mismatches. Platform support must be verified on Android and Web. Fallback: ordinary tables plus the same `CHECK` constraints. |
| Money | Integer Rupiah, stored in `INTEGER`. The maximum accepted value is `9007199254740991` (`Number.MAX_SAFE_INTEGER`), so values remain safe in JavaScript. |
| IDs | `TEXT` UUID strings. IDs are immutable. The schema does not enforce a UUID format, so imports/tests remain possible. |
| Audit timestamps | `created_at`/`updated_at` are UTC ISO 8601 strings with milliseconds, e.g. `2026-12-04T03:28:00.413Z`. Defaults use SQLite `strftime`. |
| Business date | `transaction_date` is a local calendar date in `YYYY-MM-DD` form. It is not a UTC timestamp. |
| Null vs empty | Optional text fields use `NULL`. The application normalizes empty/whitespace-only input to `NULL`. Empty strings are rejected where a value is present. |
| Naming | Lowercase `snake_case` table and column names. |
| Derived data | Balances are derived; no authoritative balance column. |
| Correction entries | A correction is a normal `ledger_entries` row with `entry_type` `REVERSAL` or `ADJUSTMENT`. It must set `corrects_entry_id` and a non-empty `correction_reason`. It never edits or deletes the original row. |
| Adjustment direction | `ADJUSTMENT` rows store `effect_direction` (`+1` or `-1`). All other entry types store `NULL`, because their direction is implied by `entry_type`. |
| Triggers | Optional immutability, demo-consistency, and correction-guard triggers are proposed in §4.5; they are not required for the basic schema, but are recommended for financial safety. |

### 4.2 `customers`

**Purpose:** stores the identity and operational state of each customer. It does **not** store the balance.

| Column | SQLite type | Null? | Default | Constraints / meaning |
|---|---|---|---|---|
| `id` | `TEXT` | No | — | Primary key. UUID string. Immutable. |
| `name` | `TEXT` | No | — | Customer name. `CHECK (length(trim(name)) > 0)`. The application trims input. |
| `phone` | `TEXT` | Yes | `NULL` | Optional phone/WhatsApp number. If present, must be non-empty after trimming. |
| `address` | `TEXT` | Yes | `NULL` | Optional address/description. If present, must be non-empty after trimming. |
| `credit_limit` | `INTEGER` | No | `0` | Non-negative safe integer. **Not enforced** as a credit limit yet (Q-11). |
| `is_active` | `INTEGER` | No | `1` | `0` or `1`. `0` means deactivated/hidden from normal lists; history remains. |
| `is_demo` | `INTEGER` | No | `0` | `0` or `1`. `1` marks demo data. Never auto-loaded. |
| `sync_status` | `TEXT` | No | `'PENDING'` | One of `PENDING`, `SYNCED`, `FAILED`. Retained for compatibility; sync is gated. |
| `created_at` | `TEXT` | No | UTC now | Audit timestamp. |
| `updated_at` | `TEXT` | No | UTC now | Audit timestamp for non-financial changes. |

**Keys and constraints**

- Primary key: `id`.
- No `UNIQUE` constraint on `name` or `phone`. Customer uniqueness is **Open** (Q-01). Do not enforce a rule before the owner decides.
- No `current_balance` column.
- `CHECK` constraints for non-empty name, optional non-empty phone/address, integer/non-negative `credit_limit`, boolean flags, and the sync-status set.

**Relationships**

- One customer has zero or more `ledger_entries` (`1:N`).
- One customer has one derived row in `customer_balances` (including zero balance).

**Delete behaviour**

- `ledger_entries.customer_id` uses `ON DELETE RESTRICT`. A customer with financial history cannot be deleted.
- Real customers should be deactivated with `is_active = 0`, not deleted. This is a **Proposed** operational rule pending Q-03.
- Demo customers may be deleted only through the explicit demo-removal path, after their demo ledger entries are deleted in the same transaction (§6.7).

**Indexes**

- Primary key index on `id` (implicit).
- No additional customer index is required in v1. The customer table is small, and the main list query aggregates/sorts balances. A `(is_active, name)` index is deferred until a real name-ordered query exists (§7.3).

### 4.3 `ledger_entries`

**Purpose:** the append-only financial history. Every kasbon, payment, and opening balance is one row. This table is the source of truth for balances.

| Column | SQLite type | Null? | Default | Constraints / meaning |
|---|---|---|---|---|
| `id` | `TEXT` | No | — | Primary key. UUID string. Immutable. |
| `customer_id` | `TEXT` | No | — | Foreign key to `customers.id`. `ON DELETE RESTRICT`, `ON UPDATE RESTRICT`. |
| `entry_type` | `TEXT` | No | — | One of `OPENING_BALANCE`, `DEBT`, `PAYMENT`, `REVERSAL`, `ADJUSTMENT`. |
| `amount` | `INTEGER` | No | — | Integer Rupiah. `CHECK (typeof(amount) = 'integer' AND amount > 0 AND amount <= 9007199254740991)`. Always positive, including corrections. |
| `notes` | `TEXT` | Yes | `NULL` | Optional note. If present, must be non-empty after trimming. No arbitrary length limit in v1. |
| `transaction_date` | `TEXT` | No | — | Local calendar date `YYYY-MM-DD`. A hardened `CHECK` (see §4.6) enforces text type, canonical format, and a real calendar date. For a correction, this is the date the correction is recorded, not the original transaction date. |
| `payment_method` | `TEXT` | Yes | `NULL` | `CASH`/`TRANSFER`/`QRIS` for `PAYMENT`; `NULL` for `DEBT`, `OPENING_BALANCE`, `REVERSAL`, and `ADJUSTMENT`. Enforced by a table `CHECK`. |
| `corrects_entry_id` | `TEXT` | Yes | `NULL` | Self-reference to `ledger_entries.id` (`ON DELETE RESTRICT`, `ON UPDATE RESTRICT`). Required for `REVERSAL`/`ADJUSTMENT`; must be `NULL` for normal entries. `CHECK (corrects_entry_id <> id)` prevents self-correction. |
| `correction_reason` | `TEXT` | Yes | `NULL` | Audit reason. Required and non-empty for `REVERSAL`/`ADJUSTMENT`; must be `NULL` for normal entries. `notes` remains available for additional context. |
| `effect_direction` | `INTEGER` | Yes | `NULL` | `-1` or `+1`. Required only for `ADJUSTMENT`; must be `NULL` for every other type. `-1` decreases debt, `+1` increases debt. |
| `is_demo` | `INTEGER` | No | `0` | `0` or `1`. Mirrors the customer's demo marker. |
| `sync_status` | `TEXT` | No | `'PENDING'` | One of `PENDING`, `SYNCED`, `FAILED`. Retained for compatibility; sync is gated. |
| `created_at` | `TEXT` | No | UTC now | When the entry was recorded on the device (UTC audit timestamp). |
| `updated_at` | `TEXT` | No | UTC now | Last non-financial metadata change (for example sync status). Not part of the balance formula. |

**Keys and constraints**

- Primary key: `id`.
- Foreign key: `customer_id` → `customers(id)`, `ON DELETE RESTRICT`, `ON UPDATE RESTRICT`.
- Self-referencing foreign key: `corrects_entry_id` → `ledger_entries(id)`, `ON DELETE RESTRICT`, `ON UPDATE RESTRICT`.
- `entry_type` `CHECK` restricts the known types to `OPENING_BALANCE`, `DEBT`, `PAYMENT`, `REVERSAL`, `ADJUSTMENT`.
- `amount` `CHECK` enforces integer, positive, safe value. Correction amounts are also positive; direction is separate.
- `transaction_date` `CHECK` enforces `typeof = 'text'`, the exact `YYYY-MM-DD` shape via `GLOB`, and a real calendar date via `date()` plus an equality check. See §6.6 for the verified SQLite behaviour and the application-level validation.
- `payment_method` `CHECK` enforces the semantic rule:
  - `PAYMENT` must have a non-null method in `CASH`/`TRANSFER`/`QRIS`.
  - `DEBT`, `OPENING_BALANCE`, `REVERSAL`, and `ADJUSTMENT` must have `NULL`.
- Correction `CHECK`:
  - `REVERSAL`/`ADJUSTMENT` must have a non-null `corrects_entry_id` and a non-empty `correction_reason`.
  - `OPENING_BALANCE`/`DEBT`/`PAYMENT` must have both `corrects_entry_id` and `correction_reason` set to `NULL`.
  - `corrects_entry_id <> id` prevents an entry from correcting itself.
- `effect_direction` `CHECK`:
  - `ADJUSTMENT` must have `effect_direction` in `(-1, 1)`.
  - Every other type must have `effect_direction IS NULL`.
- Partial unique index: at most one `OPENING_BALANCE` per customer.
- Partial unique index: at most one `REVERSAL` per corrected entry. This is the database guarantee for “one original debt has at most one full reversal”.
- `is_demo` and `sync_status` `CHECK` constraints.

**Correction semantics**

`corrects_entry_id` is the equivalent of the owner's proposed `reversed_entry_id`. A single generic reference is used instead of two separate columns so that every correction (reversal or adjustment) has exactly one corrected entry. The meaning is determined by `entry_type`:

| `entry_type` | May reference | Required additional fields | Amount rule |
|---|---|---|---|
| `REVERSAL` | `DEBT` of the same customer, with no payments and no adjustment on that entry. `OPENING_BALANCE` is never a valid target (D-29). | `correction_reason` | Must equal the original amount (full reversal only). |
| `ADJUSTMENT` | `OPENING_BALANCE`, `DEBT`, `PAYMENT`, `REVERSAL`, or `ADJUSTMENT` of the same customer | `correction_reason`, `effect_direction` | Positive difference; the application computes it. The database prevents a negative-direction adjustment from making the balance negative. |

The reference/type rules that require reading another row are enforced by the optional triggers in §4.5, not by a `CHECK` (SQLite `CHECK` cannot use a subquery). The application must enforce the same rules even if triggers are not enabled.

**Reversal eligibility (D-27, D-28, D-29, Q-10)**

A `REVERSAL` is the narrow, full-cancellation path for `DEBT` only. It is allowed only when all of the following are true for the referenced entry:

1. the type is `DEBT`;
2. it belongs to the same customer;
3. the customer has no `PAYMENT` entry (v1's conservative customer-level rule, §5.6.6);
4. no `ADJUSTMENT` references that entry (D-28);
5. no earlier `REVERSAL` references it;
6. the balance is at least the reversal amount.

An `OPENING_BALANCE` is **never** a valid reversal target in v1 (D-29), even when conditions 2–6 would otherwise hold. Every opening-balance correction — including a wrong nominal — is an `ADJUSTMENT` linked to the opening entry (Q-10).

**Why a generic `corrects_entry_id` and not a separate table**

- A correction is still a financial event; keeping it in `ledger_entries` preserves one balance formula and one chronological history.
- A self-reference is enough to model reversal, payment correction, and adjustment-of-adjustment without adding a second source of truth.
- A separate corrections table would require an extra join in every balance query and would make it possible to have a correction with no matching ledger effect.

**Why `effect_direction` is stored only for `ADJUSTMENT`**

- `DEBT`/`OPENING_BALANCE` always increase debt; `PAYMENT` and `REVERSAL` always decrease it.
- An adjustment may need to increase or decrease debt, depending on whether the original entry was over- or under-recorded.
- Storing the direction explicitly avoids negative amounts and keeps the “amount is always positive” rule intact.

**Why the date check uses `GLOB` and `date()` together**

SQLite does **not** return `NULL` for an impossible calendar day. It normalizes it:

```text
date('2026-02-31') -> '2026-03-03'
date('2026-02-29') -> '2026-03-01'   -- 2026 is not a leap year
date('2024-02-29') -> '2024-02-29'   -- 2024 is a leap year
date('2026-13-01') -> NULL
```

The equality test `transaction_date = date(transaction_date)` is therefore the part that rejects an impossible day: the normalized result no longer equals the stored text. `GLOB` makes the exact `YYYY-MM-DD` shape explicit and prevents the design from relying only on `date()` normalization. `typeof(transaction_date) = 'text'` protects the non-`STRICT` fallback. The full expression is in §4.6 and its behaviour is documented in §6.6.

**Relationships**

- Many ledger entries belong to one customer (`N:1`).
- Each entry contributes to exactly one customer's derived balance.
- A `REVERSAL`/`ADJUSTMENT` also points to exactly one earlier entry through `corrects_entry_id`. That earlier entry must belong to the same customer.
- Correction chains are possible: an `ADJUSTMENT` may correct an earlier `ADJUSTMENT` or `REVERSAL`. A `REVERSAL` may never correct a `REVERSAL`, and it may not target an entry that already has an `ADJUSTMENT`.

**Delete behaviour**

- Ledger entries are immutable financial history. Real entries must not be deleted or have financial fields updated. This includes correction rows.
- Demo entries (`is_demo = 1`) may be deleted only through the explicit demo-removal path.
- The customer foreign key prevents deleting a customer that still has entries.
- The self-referencing `corrects_entry_id` foreign key prevents deleting an entry while a correction still points at it.
- Correction rows are ordinary ledger rows for demo cleanup: they follow the same `is_demo` rules and are removed with their demo customer.

**Indexes**

- `idx_ledger_customer_date` on `(customer_id, transaction_date DESC, created_at DESC)`: supports per-customer history and customer-scoped balance aggregation.
- `idx_ledger_corrects_entry` on `(corrects_entry_id)`: supports “what corrects this entry?” and correction-chain queries.
- `ux_ledger_opening_per_customer` unique partial index on `(customer_id)` where `entry_type = 'OPENING_BALANCE'`: prevents a second opening balance for the same customer.
- `ux_ledger_reversal_per_entry` unique partial index on `(corrects_entry_id)` where `entry_type = 'REVERSAL'`: prevents a second reversal of the same original entry.
- Primary key index on `id` (implicit).

**Why `payment_method` is nullable here but required in the current type**

The current `Transaction` type requires a payment method, and the current repository defaults to `CASH` even for debt. Recording "CASH" for a debt is semantically wrong. The proposed design stores `NULL` for non-payment entries and makes the TypeScript field nullable. This is a deliberate compatibility change documented in §9.2.

### 4.4 `customer_balances` (derived view)

**Purpose:** centralizes the balance formula so every read path uses the same definition. It is a **view**, not a table, and has no independent data.

**Columns**

| Column | Type | Meaning |
|---|---|---|
| `customer_id` | `TEXT` | Customer ID. One row per customer. |
| `balance` | `INTEGER` | Current outstanding debt in integer Rupiah. `0` if there are no entries. |

**Definition (proposed)**

```sql
CREATE VIEW customer_balances (customer_id, balance) AS
SELECT
  c.id,
  COALESCE(SUM(
    CASE le.entry_type
      WHEN 'OPENING_BALANCE' THEN le.amount
      WHEN 'DEBT'            THEN le.amount
      WHEN 'PAYMENT'         THEN -le.amount
      WHEN 'REVERSAL'        THEN -le.amount
      WHEN 'ADJUSTMENT'      THEN le.effect_direction * le.amount
    END
  ), 0)
FROM customers c
LEFT JOIN ledger_entries le ON le.customer_id = c.id
GROUP BY c.id;
```

**How corrections enter the balance**

- `REVERSAL` is always `-amount` because v1 allows it only for `DEBT`. The full original amount is removed from the balance. An `OPENING_BALANCE` is never reversed; it is corrected with `ADJUSTMENT` (D-29).
- `ADJUSTMENT` applies `effect_direction × amount`. A `+1` adjustment increases debt; a `-1` adjustment decreases it.
- The original entry is never changed. The view sums the original and its corrections, so the history explains the final balance.
- The view does not need a self-join because the correction's effect is fully described by its own `entry_type`, `amount`, and `effect_direction`. The reference is for audit and validation, not for recalculating the sign.
- If a future policy allows reversing a `PAYMENT`, the `REVERSAL` branch must change from `-amount` to `+amount` for that case, or the design must add a direction column. That is not v1.

**Properties**

- Returns a row for every customer, including customers with no entries (`balance = 0`).
- Includes demo entries; demo filtering is an application/query concern, not a balance concern.
- Does not store or cache anything.
- A negative result indicates inconsistent data (for example, a payment inserted without the overpayment guard, or a correction that was not reviewed). It is not a normal state.
- If a new `entry_type` is ever added, the view **must** be updated in the same migration. Otherwise the `CASE` would return `NULL` for that type and `SUM` would silently ignore it. The v1 `CHECK` prevents unknown types until such a migration is written.

### 4.5 Optional integrity hardening (proposed triggers)

The core schema already uses foreign keys and application rules. The following triggers are **Proposed optional hardening**. They make accidental history rewriting, invalid corrections, or demo/real mixing fail loudly at the database level. They add complexity, so the owner should decide whether to include them in v1 (D-16).

- The first trigger protects financial history from updates.
- The next two prevent deleting real ledger entries or real customers.
- The next two protect the demo/real boundary and are justified by the demo-removal procedure in §6.7.
- The last two enforce correction rules that a `CHECK` cannot express because they must read another row: reference type/customer, full-reversal amount, no-payment rule, no-adjustment rule, one-reversal rule, and non-negative adjustment.

If any trigger is not enabled, the repository must enforce the same rule before the insert. The triggers are defense-in-depth, not a replacement for application validation.

```sql
-- Financial fields cannot be changed after insert.
CREATE TRIGGER trg_ledger_financial_fields_immutable
BEFORE UPDATE OF
  id, customer_id, entry_type, amount, notes,
  transaction_date, payment_method, corrects_entry_id,
  correction_reason, effect_direction, is_demo, created_at
ON ledger_entries
BEGIN
  SELECT RAISE(ABORT, 'ledger financial fields are immutable');
END;

-- Real ledger entries cannot be deleted.
CREATE TRIGGER trg_ledger_no_delete_real
BEFORE DELETE ON ledger_entries
WHEN OLD.is_demo = 0
BEGIN
  SELECT RAISE(ABORT, 'real ledger entries cannot be deleted');
END;

-- Real customers cannot be deleted; deactivate instead.
CREATE TRIGGER trg_customers_no_delete_real
BEFORE DELETE ON customers
WHEN OLD.is_demo = 0
BEGIN
  SELECT RAISE(ABORT, 'real customers cannot be deleted; deactivate instead');
END;

-- A ledger entry's demo flag must match its customer's demo flag.
CREATE TRIGGER trg_ledger_demo_flag_matches_customer
BEFORE INSERT ON ledger_entries
WHEN NEW.is_demo IS NOT (
  SELECT is_demo FROM customers WHERE id = NEW.customer_id
)
BEGIN
  SELECT RAISE(ABORT, 'ledger is_demo must match customer is_demo');
END;

-- A customer's demo flag is creation-time metadata and cannot be toggled later.
CREATE TRIGGER trg_customers_is_demo_immutable
BEFORE UPDATE OF is_demo ON customers
WHEN NEW.is_demo IS NOT OLD.is_demo
BEGIN
  SELECT RAISE(ABORT, 'customer is_demo is immutable');
END;

-- A reversal must reference an unpaid debt of the same customer, in full,
-- and an entry may be reversed only once. An opening balance is never
-- reversible; its correction path is ADJUSTMENT (D-29).
CREATE TRIGGER trg_ledger_reversal_guard
BEFORE INSERT ON ledger_entries
WHEN NEW.entry_type = 'REVERSAL'
BEGIN
  SELECT RAISE(ABORT, 'an opening balance cannot be reversed; use an adjustment')
  WHERE EXISTS (
    SELECT 1
    FROM ledger_entries orig
    WHERE orig.id = NEW.corrects_entry_id
      AND orig.entry_type = 'OPENING_BALANCE'
  );

  SELECT RAISE(ABORT, 'reversal must reference an existing debt of the same customer')
  WHERE NOT EXISTS (
    SELECT 1
    FROM ledger_entries orig
    WHERE orig.id = NEW.corrects_entry_id
      AND orig.customer_id = NEW.customer_id
      AND orig.entry_type = 'DEBT'
  );

  SELECT RAISE(ABORT, 'reversal amount must equal the original debt amount')
  WHERE NOT EXISTS (
    SELECT 1
    FROM ledger_entries orig
    WHERE orig.id = NEW.corrects_entry_id
      AND orig.amount = NEW.amount
  );

  SELECT RAISE(ABORT, 'reversal is not allowed after a payment')
  WHERE EXISTS (
    SELECT 1
    FROM ledger_entries p
    WHERE p.customer_id = NEW.customer_id
      AND p.entry_type = 'PAYMENT'
  );

  SELECT RAISE(ABORT, 'reversal is not allowed after an adjustment to this entry')
  WHERE EXISTS (
    SELECT 1
    FROM ledger_entries a
    WHERE a.entry_type = 'ADJUSTMENT'
      AND a.corrects_entry_id = NEW.corrects_entry_id
  );

  SELECT RAISE(ABORT, 'this entry already has a reversal')
  WHERE EXISTS (
    SELECT 1
    FROM ledger_entries r
    WHERE r.entry_type = 'REVERSAL'
      AND r.corrects_entry_id = NEW.corrects_entry_id
  );

  SELECT RAISE(ABORT, 'a reversal cannot make the balance negative')
  WHERE NEW.amount > COALESCE(
    (SELECT balance FROM customer_balances WHERE customer_id = NEW.customer_id),
    0
  );
END;

-- An adjustment must reference an entry of the same customer and must not
-- push the balance below zero when it decreases debt.
CREATE TRIGGER trg_ledger_adjustment_guard
BEFORE INSERT ON ledger_entries
WHEN NEW.entry_type = 'ADJUSTMENT'
BEGIN
  SELECT RAISE(ABORT, 'adjustment must reference an existing entry of the same customer')
  WHERE NOT EXISTS (
    SELECT 1
    FROM ledger_entries orig
    WHERE orig.id = NEW.corrects_entry_id
      AND orig.customer_id = NEW.customer_id
      AND orig.entry_type IN (
        'OPENING_BALANCE', 'DEBT', 'PAYMENT', 'REVERSAL', 'ADJUSTMENT'
      )
  );

  SELECT RAISE(ABORT, 'a negative adjustment cannot make the balance negative')
  WHERE NEW.effect_direction = -1
    AND NEW.amount > COALESCE(
      (SELECT balance FROM customer_balances WHERE customer_id = NEW.customer_id),
      0
    );
END;
```

Notes:

- `sync_status` and `updated_at` are intentionally **not** in the immutable column list, so sync metadata can be updated later without pretending a financial value changed.
- Demo rows (`is_demo = 1`) remain deletable through the explicit demo-removal path.
- The demo-consistency triggers are optional under D-16. If they are not enabled, the repository must enforce the same flags and must run the pre-cleanup mismatch check in §6.7. They are recommended because demo cleanup is a delete operation.
- The existing `trg_ledger_financial_fields_immutable` already prevents changing `ledger_entries.is_demo`; `trg_customers_is_demo_immutable` covers the customer side.
- The correction guards are optional under D-16. If they are not enabled, the repository must implement the same checks in the write path. They are recommended because a bad correction is a financial error, not a cosmetic one.
- The “no payment” rule in `trg_ledger_reversal_guard` is conservative at the **customer** level. The v1 schema has no payment-to-debt allocation, so it cannot prove which payment belongs to which debt. See §5.6.6 and D-27.
- Triggers do not replace the application's amount/difference calculation. They only enforce reference, type, full-reversal, direction, and non-negative-balance rules.
- Do not add further triggers for ordinary validation that `CHECK`, foreign keys, and application rules already cover.
- Corrections must be new `REVERSAL`/`ADJUSTMENT` rows, never updates or deletes. The business policy is approved; the schema representation remains **Proposed**.
- If a future migration needs to rebuild a table, the migration must drop and recreate these triggers around the rebuild.

### 4.6 Reference DDL — **Proposed, not executed**

> This is a reference for review. It is **not** a migration file, it has **not** been executed against the application, and it must not be copied into the app until the design is approved. The `STRICT` keyword and triggers require platform verification.

```sql
-- Reference only. Do not execute as part of this design task.

PRAGMA foreign_keys = ON;

CREATE TABLE customers (
  id            TEXT    PRIMARY KEY NOT NULL,
  name          TEXT    NOT NULL CHECK (length(trim(name)) > 0),
  phone         TEXT    NULL CHECK (phone IS NULL OR length(trim(phone)) > 0),
  address       TEXT    NULL CHECK (address IS NULL OR length(trim(address)) > 0),
  credit_limit  INTEGER NOT NULL DEFAULT 0
                        CHECK (
                          typeof(credit_limit) = 'integer'
                          AND credit_limit >= 0
                          AND credit_limit <= 9007199254740991
                        ),
  is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  is_demo       INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
  sync_status   TEXT    NOT NULL DEFAULT 'PENDING'
                        CHECK (sync_status IN ('PENDING', 'SYNCED', 'FAILED')),
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE TABLE ledger_entries (
  id                TEXT    PRIMARY KEY NOT NULL,
  customer_id       TEXT    NOT NULL
                            REFERENCES customers(id)
                            ON DELETE RESTRICT
                            ON UPDATE RESTRICT,
  entry_type        TEXT    NOT NULL
                            CHECK (entry_type IN (
                              'OPENING_BALANCE', 'DEBT', 'PAYMENT',
                              'REVERSAL', 'ADJUSTMENT'
                            )),
  amount            INTEGER NOT NULL
                            CHECK (
                              typeof(amount) = 'integer'
                              AND amount > 0
                              AND amount <= 9007199254740991
                            ),
  notes             TEXT    NULL
                            CHECK (notes IS NULL OR length(trim(notes)) > 0),
  transaction_date  TEXT    NOT NULL
                            CHECK (
                              typeof(transaction_date) = 'text'
                              AND transaction_date GLOB
                                '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
                              AND date(transaction_date) IS NOT NULL
                              AND transaction_date = date(transaction_date)
                            ),
  payment_method    TEXT    NULL
                            CHECK (
                              (entry_type = 'PAYMENT'
                                AND payment_method IS NOT NULL
                                AND payment_method IN ('CASH', 'TRANSFER', 'QRIS'))
                              OR
                              (entry_type IN (
                                 'OPENING_BALANCE', 'DEBT', 'REVERSAL', 'ADJUSTMENT'
                               )
                               AND payment_method IS NULL)
                            ),
  corrects_entry_id TEXT    NULL
                            REFERENCES ledger_entries(id)
                            ON DELETE RESTRICT
                            ON UPDATE RESTRICT,
  correction_reason TEXT    NULL
                            CHECK (
                              correction_reason IS NULL
                              OR length(trim(correction_reason)) > 0
                            ),
  effect_direction  INTEGER NULL
                            CHECK (effect_direction IN (-1, 1)),
  is_demo           INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
  sync_status       TEXT    NOT NULL DEFAULT 'PENDING'
                            CHECK (sync_status IN ('PENDING', 'SYNCED', 'FAILED')),
  created_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),

  CHECK (corrects_entry_id IS NULL OR corrects_entry_id <> id),
  CHECK (
    (entry_type IN ('REVERSAL', 'ADJUSTMENT')
      AND corrects_entry_id IS NOT NULL
      AND correction_reason IS NOT NULL)
    OR
    (entry_type IN ('OPENING_BALANCE', 'DEBT', 'PAYMENT')
      AND corrects_entry_id IS NULL
      AND correction_reason IS NULL)
  ),
  CHECK (
    (entry_type = 'ADJUSTMENT' AND effect_direction IS NOT NULL)
    OR
    (entry_type IN ('OPENING_BALANCE', 'DEBT', 'PAYMENT', 'REVERSAL')
      AND effect_direction IS NULL)
  )
) STRICT;

CREATE INDEX idx_ledger_customer_date
  ON ledger_entries (customer_id, transaction_date DESC, created_at DESC);

CREATE INDEX idx_ledger_corrects_entry
  ON ledger_entries (corrects_entry_id);

CREATE UNIQUE INDEX ux_ledger_opening_per_customer
  ON ledger_entries (customer_id)
  WHERE entry_type = 'OPENING_BALANCE';

CREATE UNIQUE INDEX ux_ledger_reversal_per_entry
  ON ledger_entries (corrects_entry_id)
  WHERE entry_type = 'REVERSAL';

CREATE VIEW customer_balances (customer_id, balance) AS
SELECT
  c.id,
  COALESCE(SUM(
    CASE le.entry_type
      WHEN 'OPENING_BALANCE' THEN le.amount
      WHEN 'DEBT'            THEN le.amount
      WHEN 'PAYMENT'         THEN -le.amount
      WHEN 'REVERSAL'        THEN -le.amount
      WHEN 'ADJUSTMENT'      THEN le.effect_direction * le.amount
    END
  ), 0)
FROM customers c
LEFT JOIN ledger_entries le ON le.customer_id = c.id
GROUP BY c.id;

-- Optional hardening from §4.5:
CREATE TRIGGER trg_ledger_financial_fields_immutable
BEFORE UPDATE OF
  id, customer_id, entry_type, amount, notes,
  transaction_date, payment_method, corrects_entry_id,
  correction_reason, effect_direction, is_demo, created_at
ON ledger_entries
BEGIN
  SELECT RAISE(ABORT, 'ledger financial fields are immutable');
END;

CREATE TRIGGER trg_ledger_no_delete_real
BEFORE DELETE ON ledger_entries
WHEN OLD.is_demo = 0
BEGIN
  SELECT RAISE(ABORT, 'real ledger entries cannot be deleted');
END;

CREATE TRIGGER trg_customers_no_delete_real
BEFORE DELETE ON customers
WHEN OLD.is_demo = 0
BEGIN
  SELECT RAISE(ABORT, 'real customers cannot be deleted; deactivate instead');
END;

CREATE TRIGGER trg_ledger_demo_flag_matches_customer
BEFORE INSERT ON ledger_entries
WHEN NEW.is_demo IS NOT (
  SELECT is_demo FROM customers WHERE id = NEW.customer_id
)
BEGIN
  SELECT RAISE(ABORT, 'ledger is_demo must match customer is_demo');
END;

CREATE TRIGGER trg_customers_is_demo_immutable
BEFORE UPDATE OF is_demo ON customers
WHEN NEW.is_demo IS NOT OLD.is_demo
BEGIN
  SELECT RAISE(ABORT, 'customer is_demo is immutable');
END;

CREATE TRIGGER trg_ledger_reversal_guard
BEFORE INSERT ON ledger_entries
WHEN NEW.entry_type = 'REVERSAL'
BEGIN
  SELECT RAISE(ABORT, 'an opening balance cannot be reversed; use an adjustment')
  WHERE EXISTS (
    SELECT 1
    FROM ledger_entries orig
    WHERE orig.id = NEW.corrects_entry_id
      AND orig.entry_type = 'OPENING_BALANCE'
  );

  SELECT RAISE(ABORT, 'reversal must reference an existing debt of the same customer')
  WHERE NOT EXISTS (
    SELECT 1
    FROM ledger_entries orig
    WHERE orig.id = NEW.corrects_entry_id
      AND orig.customer_id = NEW.customer_id
      AND orig.entry_type = 'DEBT'
  );

  SELECT RAISE(ABORT, 'reversal amount must equal the original debt amount')
  WHERE NOT EXISTS (
    SELECT 1
    FROM ledger_entries orig
    WHERE orig.id = NEW.corrects_entry_id
      AND orig.amount = NEW.amount
  );

  SELECT RAISE(ABORT, 'reversal is not allowed after a payment')
  WHERE EXISTS (
    SELECT 1
    FROM ledger_entries p
    WHERE p.customer_id = NEW.customer_id
      AND p.entry_type = 'PAYMENT'
  );

  SELECT RAISE(ABORT, 'reversal is not allowed after an adjustment to this entry')
  WHERE EXISTS (
    SELECT 1
    FROM ledger_entries a
    WHERE a.entry_type = 'ADJUSTMENT'
      AND a.corrects_entry_id = NEW.corrects_entry_id
  );

  SELECT RAISE(ABORT, 'this entry already has a reversal')
  WHERE EXISTS (
    SELECT 1
    FROM ledger_entries r
    WHERE r.entry_type = 'REVERSAL'
      AND r.corrects_entry_id = NEW.corrects_entry_id
  );

  SELECT RAISE(ABORT, 'a reversal cannot make the balance negative')
  WHERE NEW.amount > COALESCE(
    (SELECT balance FROM customer_balances WHERE customer_id = NEW.customer_id),
    0
  );
END;

CREATE TRIGGER trg_ledger_adjustment_guard
BEFORE INSERT ON ledger_entries
WHEN NEW.entry_type = 'ADJUSTMENT'
BEGIN
  SELECT RAISE(ABORT, 'adjustment must reference an existing entry of the same customer')
  WHERE NOT EXISTS (
    SELECT 1
    FROM ledger_entries orig
    WHERE orig.id = NEW.corrects_entry_id
      AND orig.customer_id = NEW.customer_id
      AND orig.entry_type IN (
        'OPENING_BALANCE', 'DEBT', 'PAYMENT', 'REVERSAL', 'ADJUSTMENT'
      )
  );

  SELECT RAISE(ABORT, 'a negative adjustment cannot make the balance negative')
  WHERE NEW.effect_direction = -1
    AND NEW.amount > COALESCE(
      (SELECT balance FROM customer_balances WHERE customer_id = NEW.customer_id),
      0
    );
END;

PRAGMA user_version = 1;
```

### 4.7 Tables deliberately not created

| Candidate | Decision | Reason |
|---|---|---|
| `payments` | Not created in v1. | A payment is a `ledger_entries` row with `entry_type = 'PAYMENT'`. A separate table would duplicate the financial source of truth. |
| `opening_balances` | Not created in v1. | Opening debt is a `ledger_entries` row with `entry_type = 'OPENING_BALANCE'` and a partial unique index. |
| `products`, `stock`, `sale_items` | Not created. | Inventory is out of MVP scope (PRD §12). |
| `settings` / `app_metadata` | Not created. | No v1 setting requires a table. Schema version uses `PRAGMA user_version`; demo status is per-row. Add later only with a real requirement. |
| `sync_outbox`, `conflicts`, `devices` | Not created. | Sync is gated; its protocol is not approved. |
| `users`, `roles` | Not created. | The local app has no authentication/user model. |
| `audit_log` | Not created. | The ledger itself is the audit trail. Reversals and adjustments are linked ledger rows with a mandatory correction reason (§5.6); they are not duplicated into a separate log. |
| `corrections` / `reversals` | Not created. | A correction is a `ledger_entries` row with `entry_type = 'REVERSAL'` or `'ADJUSTMENT'`, `corrects_entry_id`, and `correction_reason`. A separate table would split the balance formula and the audit trail. |

---

## 5. Ledger and balance calculation examples

All examples use **fictional** customers and integer Rupiah amounts. No real customer data is used.

### 5.1 Balance formula

For one customer:

```text
balance =
    SUM(amount for OPENING_BALANCE)
  + SUM(amount for DEBT)
  - SUM(amount for PAYMENT)
  - SUM(amount for REVERSAL)
  + SUM(effect_direction * amount for ADJUSTMENT)
```

Equivalently, from the view:

```sql
SELECT balance
FROM customer_balances
WHERE customer_id = ?;
```

The balance is always an integer. A balance of `0` means the customer has no outstanding debt under the recorded history. A negative balance is not a valid normal state; it indicates inconsistent data.

### 5.2 Example 1 — Opening balance, kasbon, payments, and payoff

Customer `Contoh A` (fictional). All amounts are integer Rupiah.

| # | `transaction_date` | `entry_type` | `amount` | Signed effect | Balance after | Notes |
|---|---|---|---|---|---|---|
| 1 | 2026-11-30 | `OPENING_BALANCE` | 50000 | `+50000` | 50000 | Saldo awal dari buku manual |
| 2 | 2026-12-01 | `DEBT` | 25000 | `+25000` | 75000 | Beras 5 kg |
| 3 | 2026-12-02 | `PAYMENT` | 30000 | `-30000` | 45000 | Transfer |
| 4 | 2026-12-03 | `DEBT` | 15000 | `+15000` | 60000 | Minyak, telur |
| 5 | 2026-12-04 | `PAYMENT` | 60000 | `-60000` | 0 | Lunas tunai |

Arithmetic check:

```text
50000 + 25000 - 30000 + 15000 - 60000 = 0
```

The opening balance is a real ledger row, not a hidden number. The customer's history explains the balance completely.

### 5.3 Example 2 — Overpayment rejection

Starting from the state after row 3 in Example 1, the balance is `45000`.

| Attempt | Requested amount | Balance before | Result | Balance after | Row written? |
|---|---|---|---|---|---|
| A | `50000` (`PAYMENT`) | 45000 | **Rejected**: amount > balance | 45000 | No |
| B | `45000` (`PAYMENT`) | 45000 | Accepted: exact payoff | 0 | Yes |
| C | `1000` (`PAYMENT`) | 0 | **Rejected**: amount > balance | 0 | No |
| D | `0` (`PAYMENT`) | 0 | **Rejected**: amount must be > 0 | 0 | No |
| E | `-1000` (`PAYMENT`) | 0 | **Rejected**: amount must be > 0 | 0 | No |
| F | `10000.5` (`PAYMENT`) | 0 | **Rejected**: not an integer | 0 | No |

Important properties:

- The excess is **not** clamped to zero and silently discarded.
- No ledger row is written for a rejected payment.
- The error message should state the current balance and the attempted amount.
- The check and the insert happen inside the same write transaction (§6.3).

### 5.4 Example 3 — Duplicate submission and idempotency

A user taps "save" once, but the response is lost and the UI retries.

```text
Request 1: id = 8f14e45f-ea3c-4f0c-9c1e-3b2a1d5c7e90
           customer = c1, type = DEBT, amount = 25000, date = 2026-12-01
Result:    inserted; balance increases by 25000

Retry:     same id = 8f14e45f-ea3c-4f0c-9c1e-3b2a1d5c7e90
           same payload
Result:    primary-key conflict detected; existing row is read and compared.
           If identical, the operation is treated as already applied.
           No second row; balance does not change.
```

Design rules:

- Generate the entry ID **once per user action**, before the first write attempt.
- On an ambiguous failure, retry with the same ID.
- Use `INSERT ... ON CONFLICT(id) DO NOTHING` (or catch the primary-key error), then check `changes`/read the existing row.
- Never use `INSERT OR REPLACE`: replacing a row can destroy audit history and break references.
- If the retry uses a **new** ID, it is a new financial action. The database does not attempt to guess whether it is a duplicate. A duplicate warning is a separate product rule (Q-06) and must not silently block legitimate identical transactions.

The current `recordTransaction` signature does not accept an ID. The future implementation can add an optional `id`/options parameter without breaking existing callers (§9.1).

### 5.5 Example 4 — Duplicate opening balance

A separate fictional customer, `Contoh B`, starts with no entries.

| Attempt | Entry | Result | Balance |
|---|---|---|---|
| 1 | `OPENING_BALANCE` 50000 for `Contoh B` | Accepted | 50000 |
| 2 | `OPENING_BALANCE` 20000 for `Contoh B` | **Rejected** by `ux_ledger_opening_per_customer` | 50000 |

A second opening balance is rejected because it would inflate debt and make the history ambiguous. If the first opening balance has the wrong nominal, use the approved Q-10/D-29 correction policy in §5.6.8: an `ADJUSTMENT` that references the opening entry. Do not delete or edit the first row. An `OPENING_BALANCE` is never reversed directly, even when it has no payment and no adjustment (D-29).

### 5.6 Example 5 — Correction policy (Approved policy, proposed schema)

**Status:** the business policy below was approved by the owner on 2026-12-05, together with D-26, D-27, D-28, the Q-10 correction rules, and the D-29 opening-balance rule. This answers the correction-method question in Q-05. The SQL representation in this document is **Proposed** and has not been implemented. The correction UI/UX is still **Open**. `docs/PRD.md` is not edited by this documentation task, so its Q-05 entry still reads as open; §10.4 records the reconciliation that a later documentation task must perform.

#### 5.6.1 General principle

- A recorded financial transaction must not be edited or deleted directly.
- Every correction produces a **new** ledger entry.
- The original transaction remains in the history.
- Every correction records:
  - a reference to the transaction it corrects (`corrects_entry_id`);
  - a non-empty reason (`correction_reason`);
  - its own business date (`transaction_date`, the date the correction is recorded);
  - its own audit timestamp (`created_at`).
- A correction is never a generic edit button. It is an explicit, confirmed action.
- The balance is always recalculated from the original entry plus all linked corrections.

#### 5.6.2 Schema representation

The v1 candidate schema adds two entry types and three correction columns to `ledger_entries`:

| Element | Proposed representation |
|---|---|
| Unpaid debt correction (no payment, no prior adjustment) | `entry_type = 'REVERSAL'` |
| Paid debt / payment / reversal / adjustment / opening-balance correction | `entry_type = 'ADJUSTMENT'` |
| Reference to the corrected entry | `corrects_entry_id TEXT NULL REFERENCES ledger_entries(id) ON DELETE RESTRICT ON UPDATE RESTRICT` |
| Mandatory reason | `correction_reason TEXT` (nullable column, but required non-empty for correction rows; `NULL` for normal rows) |
| Adjustment direction | `effect_direction INTEGER` in `(-1, 1)` for `ADJUSTMENT`, `NULL` otherwise |
| One full reversal per original | `ux_ledger_reversal_per_entry` unique partial index on `(corrects_entry_id)` where `entry_type = 'REVERSAL'` |
| Reference lookup | `idx_ledger_corrects_entry` on `(corrects_entry_id)` |

`corrects_entry_id` is the single generic reference used for both reversal and adjustment. It is the “rancangan relasi setara” allowed by the approved policy; a separate `reversed_entry_id` column is not needed. The meaning of the reference is determined by `entry_type`.

A normal entry (`OPENING_BALANCE`, `DEBT`, `PAYMENT`) must have `corrects_entry_id = NULL` and `correction_reason = NULL`. A correction row must have both set. A `CHECK` enforces this, and `corrects_entry_id <> id` prevents self-correction.

An `OPENING_BALANCE` is never the target of a `REVERSAL`. It may be the target of an `ADJUSTMENT`, which is the only v1 correction path for an opening balance (D-29, Q-10).

#### 5.6.3 Reversal of unpaid debt

| Rule | Proposed enforcement |
|---|---|
| Only `DEBT` may be reversed | `trg_ledger_reversal_guard` checks the referenced type. An `OPENING_BALANCE` is rejected with an explicit message (D-29). |
| The debt must not have a payment | See §5.6.6. v1 checks at customer level because no payment-to-debt allocation exists. |
| The entry must not already have an adjustment | `trg_ledger_reversal_guard` rejects a reversal when any `ADJUSTMENT` references the same entry (D-28). |
| Full reversal only | `trg_ledger_reversal_guard` requires `NEW.amount = original.amount`. |
| One reversal per original | `ux_ledger_reversal_per_entry` unique partial index; the trigger also gives a clear error. |
| Reversal date is the correction date | The row stores the date supplied when the correction is recorded, not the original `transaction_date`. |
| Original is unchanged | The immutability trigger blocks financial updates; the delete trigger blocks deletion. |
| Reversal cannot be reversed | A `REVERSAL` may reference only `DEBT`, never another `REVERSAL` or an `OPENING_BALANCE`. |
| Opening balance is corrected by adjustment | An `OPENING_BALANCE` is never a reversal target; §5.6.8 requires a linked `ADJUSTMENT` (D-29). |

Example:

```text
Original debt:   DEBT 25000          effect +25000   balance 75000
Reversal:        REVERSAL 25000      effect -25000   balance 50000
```

The reversal row stores its own `transaction_date`, for example `2026-12-05`, even if the original debt was on `2026-12-01`.

#### 5.6.4 Adjustment rules

An adjustment is used when a direct full reversal is not allowed or not sufficient. It is the only correction path once an entry has an adjustment, and the required path for a wrong opening-balance nominal (Q-10).

| Scenario | Correction | Effect |
|---|---|---|
| **Debt already paid, partially or fully** | `ADJUSTMENT` referencing the debt. Amount is the difference needed to correct the debt. | `effect_direction = -1` reduces debt; `+1` increases it. The real payments remain untouched. |
| **Payment recorded wrongly** | `ADJUSTMENT` referencing the payment. Amount is the difference between recorded and actual payment. | If the payment never happened, the adjustment restores the full payment impact with `effect_direction = +1`. |
| **Reversal recorded wrongly** | `ADJUSTMENT` referencing the reversal. Amount restores the reversal impact. | `effect_direction = +1` restores the debt reduced by the wrong reversal. The reversal remains visible. |
| **Adjustment recorded wrongly** | `ADJUSTMENT` referencing the earlier adjustment. Amount is the exact difference needed. | The correction can be partial; the history keeps both adjustments. |
| **Opening balance nominal wrong** | `ADJUSTMENT` referencing the `OPENING_BALANCE` (Q-10). | The original opening stays; the net equals the correct nominal. No second opening is created. |

Rules:

- The adjustment must reference an entry of the same customer.
- The adjustment must have a non-empty `correction_reason`.
- The adjustment amount is a positive integer difference; direction is explicit.
- A negative-direction adjustment may not make the customer balance negative.
- An adjustment may correct an `OPENING_BALANCE`, `DEBT`, `PAYMENT`, `REVERSAL`, or another `ADJUSTMENT`.
- An adjustment may not reference itself.
- An adjustment never edits or deletes the original row.
- The adjustment uses the date it is actually recorded, never the original transaction date (D-26).
- The database cannot know the “true” difference by itself. The application must compute it and ask the owner to confirm the effect before writing.

#### 5.6.5 Worked examples

**A. Debt already paid — owner's example**

```text
DEBT           +80000   balance 80000
PAYMENT        -30000   balance 50000
ADJUSTMENT     -30000   balance 20000   (reference: the DEBT, reason recorded)
```

The payment is a real event and is not changed. The adjustment reduces the debt because the original debt was too high by `30000`.

**B. Wrong payment — owner's example**

```text
DEBT                 +80000   balance 80000
PAYMENT (recorded)   -50000   balance 30000
ADJUSTMENT           +20000   balance 50000   (reference: the PAYMENT, reason recorded)
```

The actual payment was `30000`; the recorded payment was `50000`; the adjustment adds back the `20000` difference.

**C. Payment that never happened**

```text
DEBT                 +80000   balance 80000
PAYMENT (recorded)   -50000   balance 30000
ADJUSTMENT           +50000   balance 80000   (reference: the PAYMENT)
```

The adjustment restores the entire wrong payment impact. The wrong payment remains visible for audit.

**D. Wrong adjustment — owner's example**

```text
ADJUSTMENT           -20000   effect -20000
ADJUSTMENT (fix)     +5000    effect +5000    (reference: the first ADJUSTMENT)
Net effect:                    -15000
```

The first adjustment remains; the second adjustment partially offsets it.

**E. Wrong reversal**

```text
DEBT                 +80000   balance 80000
REVERSAL             -80000   balance 0       (wrongly recorded)
ADJUSTMENT           +80000   balance 80000   (reference: the REVERSAL)
```

The reversal is not deleted or reversed. A new adjustment restores the balance.

**F. Wrong opening-balance nominal (Q-10)**

```text
OPENING_BALANCE      +100000  balance 100000
ADJUSTMENT            -25000  balance  75000  (reference: the OPENING_BALANCE)
```

The opening row stays in history; the adjustment carries the correction date. A second `OPENING_BALANCE` is still rejected, and an opening balance is never reversed directly, whether or not an adjustment already exists (D-29).

#### 5.6.6 Payment allocation — v1 decision and temporary limitation

**Approved business rule for v1 (D-27):**

- A payment is not allocated to a specific debt transaction.
- A payment reduces the customer's total balance.
- The customer's balance is computed from the whole ledger.
- Per-transaction payment allocation is deferred to a later version.

**Technical consequence — temporary, not a permanent business rule:**

Because v1 stores no payment-to-debt link, the database cannot prove which debt a payment belongs to. It therefore enforces a conservative check:

> If the customer has **any** `PAYMENT` entry, a direct `REVERSAL` of any debt for that customer is rejected. Use an `ADJUSTMENT`.

This is a **design limitation of v1**, not a statement that customers are permanently forbidden from reversing one debt after paying another. It can be stricter than the owner expects when a customer has several debts and a payment was meant for only one of them. The application must explain why the reversal is unavailable and offer the adjustment path.

When per-transaction allocation is introduced (a future approved version), the reversal check can become debt-specific and this limitation disappears. Candidate designs, none approved yet:

- a `related_debt_id` on payments;
- FIFO allocation (oldest debt first);
- manual allocation in the UI.

See D-27. The allocation feature itself is not part of v1.

#### 5.6.7 Validation and transactional integrity

The database enforces what it can:

- `CHECK` constraints: required reference, required reason, direction, positive amount, no self-reference.
- Self-referencing foreign key: the corrected entry must exist.
- Optional triggers: same customer, allowed reference type, full-reversal amount, no-payment rule, no-adjustment rule, one-reversal rule, non-negative adjustment.
- The application must perform the same checks before the insert and must show a clear error.

A correction that changes two customers (for example “wrong customer”) is **two** correction operations in **one** transaction:

1. reverse or adjust the wrong customer's entry;
2. create the correct entry on the right customer;
3. commit only if both succeed.

If either step fails, roll back both. Do not leave a half-corrected pair.

Example conditional insert for a negative adjustment (application guard, complementing the trigger):

```sql
INSERT INTO ledger_entries (
  id, customer_id, entry_type, amount, notes,
  transaction_date, corrects_entry_id, correction_reason,
  effect_direction, is_demo, sync_status
)
SELECT
  ?, ?, 'ADJUSTMENT', ?, NULL, ?, ?, ?, -1, ?, 'PENDING'
WHERE ? <= COALESCE(
  (SELECT balance FROM customer_balances WHERE customer_id = ?),
  0
);
```

If `changes = 0`, the adjustment would make the balance negative. The repository must throw and roll back; it must not clamp or partially write.

For a reversal, the equivalent guard is a transaction that:

1. reads the original row and verifies type, customer, amount, absence of payments, and absence of adjustments on that entry;
2. verifies no reversal already exists;
3. verifies the balance is at least the reversal amount;
4. inserts the reversal;
5. commits and only then reports success.

Do not perform the check in one transaction and the insert in another.

#### 5.6.8 Opening balance correction (Q-10, D-29 approved)

`OPENING_BALANCE` is a special ledger entry, not a customer column. The approved rules are:

- It must not be edited or deleted directly.
- It must **never** be `REVERSAL`ed, not even when it has no payment and no adjustment (D-29). `REVERSAL` is restricted to `DEBT` entries.
- If the **nominal is wrong**, the only correction is an `ADJUSTMENT` that references the `OPENING_BALANCE` through `corrects_entry_id`. The original opening row stays in history.
- The adjustment requires a non-empty `correction_reason` and uses the date it is actually recorded (`transaction_date`), not the original opening date (D-26).
- An opening balance that already has an `ADJUSTMENT` still must not be reversed; further corrections use another `ADJUSTMENT`, and all adjustment history is preserved (D-28, D-29).
- A second `OPENING_BALANCE` is still rejected by `ux_ledger_opening_per_customer`. An adjustment is a different entry type, so the one-opening rule is preserved.
- If the opening balance was entered on the **wrong customer**, it still must not be reversed. D-29 and Q-10 do not define the full procedure for that case; the owner must approve the correction workflow before it is implemented. Do not infer one.

The timing of when an opening balance may be entered (for example, only during customer creation) is **not decided** by Q-10's correction text. That remains open; do not infer it in implementation.

#### 5.6.9 What is not decided

- The correction UI/UX, permissions, and confirmation flow.
- How to show a correction chain in the history screen without confusing the owner.
- Who performed the correction. The app has no user identity yet.
- The timing and entry point for opening balances (Q-10 correction rules are approved; "when an opening balance may be entered" is not).
- Which product surface offers payment-to-debt allocation, and in which future version (D-27 defers the feature).
- How to correct an `OPENING_BALANCE` that was entered on the wrong customer. D-29 forbids reversal, but the full adjustment workflow for this case is not defined.

#### 5.6.10 V1 scope

- The schema candidate in this document includes `REVERSAL`, `ADJUSTMENT`, `corrects_entry_id`, `correction_reason`, `effect_direction`, the indexes, and the optional guards.
- A wrong opening-balance nominal is corrected with `ADJUSTMENT` (Q-10); an `OPENING_BALANCE` is never reversed (D-29).
- The correction **UI** and repository methods are not implemented in this task.
- Do not expose a generic edit/delete action for any real ledger row.
- A real correction must be an explicit, confirmed action with a reason.
- If a mistake cannot be corrected safely, stop and ask the owner. Restore from a verified backup only when that is the approved recovery path.

### 5.7 Example 6 — Negative balance is an inconsistency, not a feature

If a bug or manual edit inserts a payment larger than the balance, or a correction over-reduces debt, the view can produce a negative number:

```text
balance = -5000
```

This is not a valid normal state. It must be detected, not netted into the dashboard total. Diagnostic:

```sql
SELECT customer_id, balance
FROM customer_balances
WHERE balance < 0;
```

The dashboard total should sum only positive balances of active customers (§5.8), so a corrupt negative balance cannot silently reduce the shop's total receivables. The database guard in §5.6.7 also rejects a negative-direction adjustment that would cross zero.

### 5.8 Query examples for the planned read paths

**Customer list with derived balances**

```sql
SELECT
  c.id,
  c.name,
  c.phone,
  c.address,
  c.credit_limit,
  c.is_active,
  c.is_demo,
  c.sync_status,
  c.created_at,
  c.updated_at,
  cb.balance AS current_balance
FROM customers c
JOIN customer_balances cb ON cb.customer_id = c.id
WHERE c.is_active = 1
  AND c.is_demo = 0          -- real mode
ORDER BY cb.balance DESC, c.name ASC;
```

**Customer search (if implemented in SQL)**

```sql
SELECT ...
FROM customers c
JOIN customer_balances cb ON cb.customer_id = c.id
WHERE c.is_active = 1
  AND c.is_demo = 0          -- real mode
  AND (
    c.name LIKE '%' || ? || '%' COLLATE NOCASE
    OR c.phone LIKE '%' || ? || '%'
  )
ORDER BY cb.balance DESC, c.name ASC;
```

The current dashboard filters client-side. SQL `LIKE`/`NOCASE` is ASCII-only for case folding, so the implementation must preserve or document the search behaviour. If exact current behaviour matters, keep the client-side filter and use the SQL query without the search predicate.

**Customer history**

```sql
SELECT
  id,
  customer_id,
  entry_type,
  amount,
  notes,
  transaction_date,
  payment_method,
  corrects_entry_id,
  correction_reason,
  effect_direction,
  is_demo,
  sync_status,
  created_at,
  updated_at
FROM ledger_entries
WHERE customer_id = ?
ORDER BY transaction_date DESC, created_at DESC;
```

**Correction history for one customer**

```sql
SELECT
  le.id,
  le.entry_type,
  le.amount,
  le.effect_direction,
  le.corrects_entry_id,
  orig.entry_type AS original_type,
  orig.amount     AS original_amount,
  le.correction_reason,
  le.transaction_date,
  le.created_at
FROM ledger_entries le
LEFT JOIN ledger_entries orig ON orig.id = le.corrects_entry_id
WHERE le.customer_id = ?
  AND le.entry_type IN ('REVERSAL', 'ADJUSTMENT')
ORDER BY le.transaction_date DESC, le.created_at DESC;
```

**All corrections in a period (audit / reporting)**

```sql
SELECT
  le.transaction_date,
  le.entry_type,
  COUNT(*) AS correction_count,
  SUM(
    CASE le.entry_type
      WHEN 'REVERSAL'   THEN -le.amount
      WHEN 'ADJUSTMENT' THEN le.effect_direction * le.amount
    END
  ) AS net_debt_effect
FROM ledger_entries le
WHERE le.entry_type IN ('REVERSAL', 'ADJUSTMENT')
  AND le.transaction_date BETWEEN ? AND ?
GROUP BY le.transaction_date, le.entry_type
ORDER BY le.transaction_date, le.entry_type;
```

`net_debt_effect` is signed from the debt perspective. A reversal reduces debt (`-amount`); an adjustment follows its `effect_direction`. Do not add raw amounts across directions without this signed calculation.

**Entries that have been corrected**

```sql
SELECT
  orig.id,
  orig.entry_type,
  orig.amount,
  orig.transaction_date,
  COUNT(le.id) AS correction_count
FROM ledger_entries orig
JOIN ledger_entries le ON le.corrects_entry_id = orig.id
WHERE orig.customer_id = ?
GROUP BY orig.id
ORDER BY orig.transaction_date DESC, orig.created_at DESC;
```

**Summary statistics**

```sql
SELECT
  COUNT(*) AS total_active_customers,
  COALESCE(SUM(CASE WHEN cb.balance > 0 THEN cb.balance ELSE 0 END), 0)
    AS total_outstanding_debt,
  COALESCE(SUM(CASE WHEN cb.balance > 0 THEN 1 ELSE 0 END), 0)
    AS customers_with_debt_count
FROM customers c
JOIN customer_balances cb ON cb.customer_id = c.id
WHERE c.is_active = 1
  AND c.is_demo = 0;         -- real mode
```

On an empty database this returns:

| Field | Value | SQLite type |
|---|---|---|
| `total_active_customers` | `0` | `integer` |
| `total_outstanding_debt` | `0` | `integer` |
| `customers_with_debt_count` | `0` | `integer` |

The `COALESCE` around `customers_with_debt_count` is required. `SUM(...)` over zero rows returns `NULL`, not `0`. Without it, the API would receive `0 | 0 | NULL`, and a `number`-typed UI field could display a blank or break. Do not rely on the JavaScript layer to coerce it.

`totalCustomers` is **Open**: the current code counts all customers, while the list shows only active customers. The query above counts active customers. The owner must decide whether the dashboard label should use active-only or all customers (D-10).

**Demo filtering in read paths**

The queries above are **real-mode** queries. They exclude `is_demo = 1`, so demo balances cannot silently inflate the real dashboard. A demo-mode screen must use a separate query with `c.is_demo = 1`, or a separate demo database, and must not combine the two totals. `getSummaryStats()` currently has no mode parameter; the implementation must default it to real mode and add an explicit demo path (or separate method) when demo mode is built. This is part of D-11/Q-13, not an approved API change in this document.

**Balance for one customer**

```sql
SELECT balance
FROM customer_balances
WHERE customer_id = ?;
```

Returns `0` for an existing customer with no entries. If the caller cannot guarantee that the customer exists, check existence first:

```sql
SELECT COALESCE(
  (SELECT balance FROM customer_balances WHERE customer_id = ?),
  0
) AS balance;
```

The second form returns `0` for a missing ID as well, which can hide a typo or a deleted customer. The repository should therefore distinguish “customer not found” from “customer exists with a zero balance” before returning a number to the UI.

---

## 6. Transaction and integrity rules

### 6.1 Write path

A typical financial write should follow this order:

1. **Validate input** in the application:
   - customer exists;
   - entry type is `DEBT` or `PAYMENT` (opening balance and corrections use separate approved flows);
   - amount is a safe integer greater than zero;
   - date is a valid local calendar date;
   - notes are trimmed or `NULL`;
   - payment method is valid for a payment and `NULL` for debt.
2. **Acquire the write queue** so financial writes on the same connection do not interleave (§6.10).
3. **Open a transaction** with `withTransactionAsync`.
4. **For a payment**, insert only if the amount is less than or equal to the current ledger balance. The guard and insert are one SQL statement (§6.3).
5. **For debt/opening**, insert the row. The opening partial unique index prevents a second opening balance.
6. **Update customer metadata** (`updated_at`, and `sync_status = 'PENDING'` for compatibility) in the same transaction.
7. **Commit.** If any step throws, the transaction rolls back.
8. **Only after commit**, return success to the screen and show a success message.

**Correction write path**

A correction must not go through the normal `recordTransaction` path. It needs its own validated flow:

1. **Load the original entry** and confirm it belongs to the selected customer.
2. **Determine the correction type**:
   - `REVERSAL` only for `DEBT` with no payment and no adjustment on that entry; never for an `OPENING_BALANCE` (D-29);
   - `ADJUSTMENT` for a paid debt, a wrong payment, a wrong reversal, a wrong adjustment, or any opening-balance correction.
3. **Run the policy checks** (same rules as §5.6 and the optional triggers):
   - no existing reversal for the original entry;
   - no existing adjustment for a reversal candidate (D-28);
   - the reversal amount equals the original amount;
   - the adjustment reference is valid and belongs to the same customer;
   - a negative adjustment does not make the balance negative.
4. **Use the correction date** (D-26), not the original transaction date.
5. **Require a reason** and a confirmation of the balance effect.
6. **Compute the amount and direction** in the application. The database cannot infer the intended difference.
7. **Open one transaction**, insert the correction, update customer metadata, and commit.
8. **Only after commit**, report success and refresh the balance/history.

If the correction affects two customers (for example a wrong-customer debt), both operations run in the same transaction. A failure rolls back both.

The repository must return a plain object read from the database, not a live in-memory reference. The current screens reload data after writes, which reduces the impact of this change.

### 6.2 Atomicity, foreign keys, and pragmas

**Proposed connection setup (outside any transaction):**

```sql
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;   -- verify on Web; fall back if unsupported
PRAGMA busy_timeout = 5000;  -- proposed; verify on both platforms
```

Rules:

- SQLite disables foreign keys by default. `PRAGMA foreign_keys = ON` must run after opening the connection and **outside** a transaction.
- `PRAGMA foreign_keys` has no effect inside a transaction.
- Use `withTransactionAsync()` rather than `withExclusiveTransactionAsync()` when foreign keys must be enforced and Web must work. The exclusive variant runs on a new connection where the original connection's PRAGMAs do not apply (verified in the Expo documentation reviewed in `docs/SQLITE-FEASIBILITY.md`).
- `withTransactionAsync()` is **not exclusive**. A module-level write queue is required to serialize financial writes on the same connection.
- `PRAGMA journal_mode = WAL` cannot be changed inside a transaction. Verify Web support; if the Web VFS does not support WAL, fall back to the platform default and document it. Correctness must not depend on WAL.
- Do not use `execAsync()` with user-provided values. Use parameter binding (`runAsync`, `getFirstAsync`, `getAllAsync`).
- A multi-row write (for example, insert ledger entry + update customer metadata, insert customer + opening balance, or a two-customer correction) must be inside one transaction.

### 6.3 Overpayment rejection — safe algorithm

**Rule:** a payment may not exceed the current outstanding balance. A payment equal to the balance is allowed (payoff). A payment above the balance is rejected and writes no row.

**Strong guard using one conditional insert:**

```sql
INSERT INTO ledger_entries (
  id, customer_id, entry_type, amount, notes,
  transaction_date, payment_method, is_demo, sync_status,
  created_at, updated_at
)
SELECT
  ?, ?, 'PAYMENT', ?, ?, ?, ?, ?, 'PENDING', ?, ?
WHERE ? <= COALESCE(
  (SELECT balance FROM customer_balances WHERE customer_id = ?),
  0
);
```

Then check the number of changed rows:

```ts
const result = await db.runAsync(/* SQL above */, /* bindings */);
if (result.changes !== 1) {
  // Re-read the balance for a clear message, then throw a domain error.
  throw new OverpaymentError(currentBalance);
}
```

Why this is safer than a naive read-then-write:

- The balance check and the insert are one SQL statement, so another write cannot slip between them.
- The write queue adds application-level ordering on the same connection.
- If the guard fails, no row is written. The transaction can roll back the metadata update as well.
- The current `Math.max(0, ...)` clamp is removed completely.

The application should still read the balance first if it wants to show a friendly pre-check before the write. The database guard remains the final authority.

### 6.4 Integer Rupiah validation

At the application boundary:

- Accept only whole rupiah amounts.
- Use `Number.isSafeInteger(value)` and `value > 0`.
- Reject `NaN`, `Infinity`, negative numbers, decimals, empty strings, and strings with separators unless they are parsed deliberately.
- Do not use `parseFloat` for stored money.
- The maximum accepted amount is `9007199254740991` (`Number.MAX_SAFE_INTEGER`). This is a technical safety bound, not a business credit limit.
- The database repeats the check with `typeof(amount) = 'integer'`, `amount > 0`, and the same upper bound.
- `STRICT` tables provide an additional type check; verify platform support.

`credit_limit` is also stored as a non-negative safe integer, but it is **not enforced** as a limit in v1 (Q-11). Storing a credit limit and enforcing it are separate decisions.

### 6.5 Preventing duplicate financial entries

There are two distinct meanings of "duplicate":

1. **Retry of the same user action.** Solve with a stable ID generated once per action. The primary key makes the insert idempotent. On conflict, compare the existing row with the retry payload; if identical, treat it as already applied. If different, raise a conflict error.
2. **Two separate user actions that happen to look similar.** Do **not** block them automatically. Identical amounts on the same day can be legitimate. A duplicate warning is a product feature (Q-06) and must not be invented as a database constraint.

Additional rules:

- `id` is the primary key; no duplicate IDs are possible.
- At most one `OPENING_BALANCE` per customer, enforced by a partial unique index.
- At most one `REVERSAL` per corrected entry, enforced by `ux_ledger_reversal_per_entry`.
- A correction retry with the same `id` and identical content is idempotent. A retry with a new `id` is a **new correction**; do not generate a fresh ID automatically for a correction.
- Do not use `INSERT OR REPLACE`.
- The UI should disable the save button while a write is in progress (the current screens already do this with `isSubmitting`).
- A future retry wrapper should reuse the ID; the current `recordTransaction` signature may need an optional ID parameter.

### 6.6 Dates and timestamps

| Value | Proposed representation | Example | Notes |
|---|---|---|---|
| `transaction_date` | Local calendar date, `YYYY-MM-DD` | `2026-12-04` | Business date shown to the user. Must be computed from local date parts, not `toISOString()`. |
| `created_at` | UTC ISO 8601 with milliseconds | `2026-12-04T03:28:00.413Z` | Audit timestamp of when the entry was recorded. |
| `updated_at` | UTC ISO 8601 with milliseconds | `2026-12-04T03:28:00.413Z` | Last non-financial metadata change. Not part of the balance formula. |

**Verified SQLite behaviour**

SQLite's `date()` does not return `NULL` for every impossible day. It normalizes many of them:

| Input | `date(input)` | Accepted by the hardened `CHECK`? |
|---|---|---|
| `2026-12-04` | `2026-12-04` | Yes |
| `2026-02-28` | `2026-02-28` | Yes |
| `2024-02-29` | `2024-02-29` | Yes (leap year) |
| `2026-02-29` | `2026-03-01` | No: 2026 is not a leap year; normalized value differs |
| `2026-02-31` | `2026-03-03` | No: normalized value differs |
| `2026-04-31` | `2026-05-01` | No: April has 30 days |
| `2026-13-01` | `NULL` | No: invalid month |
| `2026-00-10` | `NULL` | No: invalid month |
| `2026-12-00` | `NULL` | No: invalid day |
| `2026-12-32` | `NULL` | No: invalid day |
| `2026-1-01` | `NULL` | No: not zero-padded |
| `2026-01-01T00:00:00` | `2026-01-01` | No: full text differs from the date |
| `2026-01-01 ` | `2026-01-01` | No: trailing space |
| `20260101` | `NULL` | No: wrong format |
| `2026/12/04` | `NULL` | No: wrong separators |
| `31-12-2026` | `NULL` | No: wrong order |
| `now` | today | No: not a date literal |
| `not-a-date` | `NULL` | No: malformed |

The equality test is the key: for an impossible but normalized day, `transaction_date = date(transaction_date)` is false. The `GLOB` pattern additionally makes the expected shape explicit. The full database expression is in §4.6; the test results are in §12.2.

**Conclusion on the original constraint.** The original expression `date(transaction_date) IS NOT NULL AND transaction_date = date(transaction_date)` is sufficient for calendar validity in the tested SQLite version: it rejects impossible days through normalization plus equality, and rejects malformed strings through `date()` returning `NULL` or through the equality mismatch. The hardened expression adds `typeof` and `GLOB` for explicit format/type enforcement, clearer intent, and the non-`STRICT` fallback. It is defense-in-depth, not a fix for a demonstrated acceptance hole.

**Application-level validation (mandatory)**

The database is the final authority, but the app must validate first so the user gets a useful message:

- Require the exact text shape `YYYY-MM-DD`, for example with `/^\d{4}-\d{2}-\d{2}$/`.
- Reject empty strings, whitespace, timestamps, timezone offsets, localized formats, and separators other than `-`.
- Parse the year/month/day as integers and reject month `< 1` or `> 12`, and day `< 1` or `> 31`.
- Verify the day exists in that month. A safe way is to build a UTC date and round-trip the parts:
  `new Date(Date.UTC(year, month - 1, day))`, then compare `getUTCFullYear()`, `getUTCMonth()`, and `getUTCDate()` with the input. This rejects `2026-02-29` and `2026-04-31`.
- Do not use `new Date('YYYY-MM-DD')` as the only validator; timezone parsing can shift the calendar day.
- Compute the business date from **local** year/month/day (`getFullYear`, `getMonth`, `getDate`), not `toISOString().split('T')[0]`.
- Optionally enforce a sensible year range after the owner decides it; do not invent a range in the database yet.

**Other date rules**

- A `REVERSAL` stores the date the correction is recorded, not the original debt date. This is approved.
- An `ADJUSTMENT` stores the date the correction is recorded, not the original transaction date. This is approved (D-26) and matches the reversal rule. A wrong opening-balance adjustment therefore appears on the correction date, not the opening date.
- Reports must attribute a correction to its own `transaction_date`. The original remains on its original date. A daily report can therefore show a correction in a later period; explain this in the UI rather than silently moving the correction back. This protects already-reported periods from changing silently.
- The cross-midnight rule is **Open** (Q-07): if a transaction starts before midnight and is saved after midnight, which business date should it use? The schema supports either choice because date and audit timestamp are separate. Do not guess; decide before implementation.
- `updated_at` must not be used as the financial edit timestamp in a future sync protocol. The current `mergeRemoteData()` last-write-wins behaviour is unsafe and must not be used (§9.5). A future sync design should use an explicit outbox/version mechanism.
- Changing only `sync_status` should not imply that the financial content changed. The optional triggers in §4.5 allow `sync_status`/`updated_at` updates while blocking financial-field updates.

### 6.7 Immutability, soft delete, and demo removal

**Real financial history**

- Real ledger entries are append-only.
- Financial fields must not be updated after insert.
- Real ledger entries must not be deleted.
- Corrections must be new `REVERSAL`/`ADJUSTMENT` rows per §5.6, not an update or delete.
- The optional triggers in §4.5 enforce this at the database level. Even without triggers, the repository and UI must not expose edit/delete actions for real ledger rows.
- A correction row is also immutable. It cannot be edited or deleted; a wrong correction is fixed by another adjustment (§5.6.4).

**Customers**

- Deactivation uses `is_active = 0`, not deletion. History stays intact.
- A real customer with ledger entries cannot be deleted because of `ON DELETE RESTRICT`.
- Whether customers can ever be hard-deleted is **Open** (Q-03). The proposed default is "no hard delete for real customers."

**Demo data**

`is_demo` is creation-time metadata, not a normal editable field:

- A demo customer and **every one of its ledger entries** use `is_demo = 1`.
- A real customer and its entries use `is_demo = 0`.
- `ledger_entries.is_demo` must equal its customer's `is_demo`. The optional triggers in §4.5 enforce this at insert time and prevent toggling a customer's flag later.
- Demo data is loaded only after an explicit owner action. `init()` never seeds.
- Demo customer balances must be created through `OPENING_BALANCE`/`DEBT` entries, not through a balance column. This fixes the current seed's “balance without transaction” inconsistency.
- Real data must never be entered on a demo customer. Real and demo rows must not mix silently. The exact UX is **Open** (Q-13); an alternative is a separate demo database file.

**Creating demo data atomically**

Create the customer and all of its ledger rows inside one transaction:

```sql
-- Inside one transaction. Every row uses is_demo = 1.
INSERT INTO customers
  (id, name, phone, address, credit_limit, is_active, is_demo, sync_status)
VALUES
  (?, ?, ?, ?, 0, 1, 1, 'PENDING');

INSERT INTO ledger_entries
  (id, customer_id, entry_type, amount, notes, transaction_date,
   payment_method, is_demo, sync_status)
VALUES
  (?, ?, 'OPENING_BALANCE', ?, ?, ?, NULL, 1, 'PENDING');

INSERT INTO ledger_entries
  (id, customer_id, entry_type, amount, notes, transaction_date,
   payment_method, is_demo, sync_status)
VALUES
  (?, ?, 'DEBT', ?, ?, ?, NULL, 1, 'PENDING');
```

If any insert fails, the transaction rolls back. There is no half-created demo customer with missing or partially written history. A demo customer with no entries is valid (zero balance).

**Removing demo data atomically**

Removal is an explicit, confirmed operation. First run the mismatch pre-check **inside the same transaction**, before deleting anything:

```sql
-- Any row returned here means: abort and roll back. Do not auto-repair.
SELECT
  le.id,
  le.customer_id,
  le.is_demo AS entry_demo,
  c.is_demo AS customer_demo
FROM ledger_entries le
JOIN customers c ON c.id = le.customer_id
WHERE le.is_demo <> c.is_demo;
```

If the pre-check returns no rows, delete in this order:

```sql
-- Inside the cleanup transaction, before the deletes.
-- A correction row references another ledger row. A plain bulk delete can
-- fail on the self-referencing foreign key depending on row order, so defer
-- FK enforcement until COMMIT. The deletes are scoped to demo rows, and the
-- real-row delete trigger still blocks real entries.
PRAGMA defer_foreign_keys = ON;

-- 1. Delete only demo entries that belong to demo customers.
DELETE FROM ledger_entries
WHERE is_demo = 1
  AND customer_id IN (
    SELECT id FROM customers WHERE is_demo = 1
  );

-- 2. Delete only demo customers. ON DELETE RESTRICT makes this fail if any
--    entry still references the customer, including a real entry.
DELETE FROM customers
WHERE is_demo = 1;

-- 3. Before COMMIT, verify that no demo rows remain (expected: 0 | 0).
SELECT
  (SELECT COUNT(*) FROM customers WHERE is_demo = 1) AS demo_customers,
  (SELECT COUNT(*) FROM ledger_entries WHERE is_demo = 1) AS demo_entries;
```

Rules:

- **Never** use `DELETE FROM ledger_entries WHERE is_demo = 1` without the demo-customer scope. That could delete a demo-flagged entry attached to a real customer and would bypass the demo boundary.
- Do **not** replace step 2 with `DELETE ... WHERE is_demo = 1 AND NOT EXISTS (...)`. A `NOT EXISTS` filter would silently skip a demo customer that still has a real entry and could commit a partial cleanup. Let the foreign key fail instead, then roll back.
- The pre-check is mandatory. Without it, a demo entry attached to a real customer would survive cleanup and silently inflate or reduce that real customer's balance. A real entry attached to a demo customer would block customer deletion through the foreign key, which is the desired safe failure.
- A correction row references another ledger row. A plain bulk delete can fail on the self-referencing foreign key depending on row order. Use `PRAGMA defer_foreign_keys = ON` inside the cleanup transaction, or delete correction rows leaf-first. Deferral is safe here because the deletes are scoped to demo rows and the real-row delete trigger still blocks real entries.
- Never enable `defer_foreign_keys` outside the cleanup transaction, and never use it to bypass real-row protections.
- Real entries (`is_demo = 0`) are never matched by step 1. If one is attached to a demo customer, step 2 fails and **both** deletions roll back.
- If any statement or the pre-commit verification fails, roll back. No partial demo removal may remain.
- Demo cleanup must never be used as a general “delete data” tool, and it must not touch real customer rows or real ledger rows.

**Preventing silent mixing**

The database flags alone do not stop a user from entering real data while demo data is present. The application must add these rules:

- Use an explicit demo mode. Demo customers are visible only while demo mode is active, and every demo row is visibly marked.
- While demo mode is active, disable or clearly block writes that would create real data. While real mode is active, prevent writes to demo customers.
- Run the mismatch query from above on startup and before cleanup. If it returns rows, show an error and stop; do not hide the inconsistency or “fix” it by deleting rows.
- Never merge demo and real rows in a total that is presented as real. If both coexist, show separate totals or hide demo rows from the real dashboard.
- A separate demo database remains the strongest isolation option and is part of D-11; it is not required for v1, but it avoids mixing entirely.

**Atomicity and failure behaviour**

- Use one `withTransactionAsync` transaction for the pre-check, deletes, and verification. Throw on any failure so the transaction rolls back.
- `PRAGMA defer_foreign_keys` resets at the end of the transaction. Do not rely on it outside the cleanup transaction.
- After a failed cleanup, the database must still contain the original demo customer and all of its demo entries.
- The optional triggers in §4.5 prevent new demo/real mismatches. Legacy or manually altered data still requires the pre-check; triggers do not remove the need for it.
- If triggers are not approved, the repository must set the flags correctly and run the same pre-check before deletion. The cleanup rules are mandatory either way.

Invariant: a ledger entry's `is_demo` must match its customer's `is_demo`, and after cleanup no `is_demo = 1` rows remain. Diagnostic queries are in §6.8.

### 6.8 Invariants and diagnostic queries

The following must hold after every successful transaction:

1. `customer_balances.balance` equals the sum of that customer's ledger effects.
2. No normal flow produces a negative balance.
3. Every `amount` is an integer greater than zero and at most `9007199254740991`.
4. Every payment was less than or equal to the balance at write time.
5. Every ledger entry references an existing customer.
6. Every ID is unique.
7. At most one `OPENING_BALANCE` exists per customer.
8. A ledger entry's `is_demo` matches its customer's `is_demo`; no demo entry is attached to a real customer and no real entry is attached to a demo customer.
9. The dashboard total is the sum of positive balances of active customers.
10. No real financial row has been updated in a financial field or deleted.
11. Every `transaction_date` is valid text in canonical `YYYY-MM-DD` form and a real calendar date; every audit timestamp is present.
12. Demo data is not presented as real data.
13. After demo cleanup, no `is_demo = 1` rows remain, and real rows and real balances are unchanged.
14. Empty-database summary queries return numeric `0` values, never `NULL`.
15. Every `REVERSAL`/`ADJUSTMENT` references an existing entry of the same customer; no correction is orphaned or cross-customer.
16. Every `REVERSAL` is full (amount equals the original) and is the only reversal of that original.
17. A `REVERSAL` is never used when the customer has a `PAYMENT`; that case uses `ADJUSTMENT`.
18. Every `ADJUSTMENT` has a non-empty `correction_reason` and an `effect_direction` of `+1` or `-1`.
19. A `REVERSAL` never references another `REVERSAL`. A wrong reversal is corrected by an `ADJUSTMENT`.
20. Correction rows are immutable; they are never updated or deleted.
21. The balance view includes every correction; there is no separate correction total.
22. A `REVERSAL` never targets an entry that already has an `ADJUSTMENT`; a corrected entry is corrected further with another `ADJUSTMENT` (D-28).
23. Every correction uses its own recorded date; no correction moves the original transaction date (D-26).
24. No `REVERSAL` targets an `OPENING_BALANCE`; every opening-balance correction is an `ADJUSTMENT` (D-29).

Diagnostic queries:

```sql
-- 1. Negative balances (should return no rows in normal operation)
SELECT customer_id, balance
FROM customer_balances
WHERE balance < 0;

-- 2. Orphan ledger entries (should return no rows; FK should prevent these)
SELECT le.id
FROM ledger_entries le
LEFT JOIN customers c ON c.id = le.customer_id
WHERE c.id IS NULL;

-- 3. Demo flag mismatch (should return no rows)
SELECT le.id, le.customer_id, le.is_demo AS entry_demo, c.is_demo AS customer_demo
FROM ledger_entries le
JOIN customers c ON c.id = le.customer_id
WHERE le.is_demo <> c.is_demo;

-- 4. Duplicate opening balances (should return no rows; the unique index prevents them)
SELECT customer_id, COUNT(*) AS opening_count
FROM ledger_entries
WHERE entry_type = 'OPENING_BALANCE'
GROUP BY customer_id
HAVING COUNT(*) > 1;

-- 5. Unknown entry types (should return no rows; the CHECK prevents them)
SELECT entry_type, COUNT(*) AS entry_count
FROM ledger_entries
WHERE entry_type NOT IN (
  'OPENING_BALANCE', 'DEBT', 'PAYMENT', 'REVERSAL', 'ADJUSTMENT'
)
GROUP BY entry_type;

-- 6. Invalid amounts (should return no rows; the CHECK prevents them)
SELECT id, amount, typeof(amount) AS storage_type
FROM ledger_entries
WHERE typeof(amount) <> 'integer'
   OR amount <= 0
   OR amount > 9007199254740991;

-- 7. Invalid dates (should return no rows; the CHECK prevents them)
SELECT id, transaction_date
FROM ledger_entries
WHERE typeof(transaction_date) <> 'text'
   OR transaction_date NOT GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
   OR date(transaction_date) IS NULL
   OR transaction_date <> date(transaction_date);

-- 8. Demo residue after cleanup (expected: 0 | 0)
SELECT
  (SELECT COUNT(*) FROM customers WHERE is_demo = 1) AS demo_customers,
  (SELECT COUNT(*) FROM ledger_entries WHERE is_demo = 1) AS demo_entries;

-- 9. Correction references that are missing or cross-customer
--    (expected: no rows; FK/triggers prevent them)
SELECT le.id, le.entry_type, le.corrects_entry_id
FROM ledger_entries le
LEFT JOIN ledger_entries orig ON orig.id = le.corrects_entry_id
WHERE le.entry_type IN ('REVERSAL', 'ADJUSTMENT')
  AND (orig.id IS NULL OR orig.customer_id <> le.customer_id);

-- 10. Reversals that are not full (expected: no rows)
SELECT r.id, r.amount, o.amount AS original_amount
FROM ledger_entries r
JOIN ledger_entries o ON o.id = r.corrects_entry_id
WHERE r.entry_type = 'REVERSAL'
  AND r.amount <> o.amount;

-- 11. Multiple reversals of one original (expected: no rows)
SELECT corrects_entry_id, COUNT(*) AS reversal_count
FROM ledger_entries
WHERE entry_type = 'REVERSAL'
GROUP BY corrects_entry_id
HAVING COUNT(*) > 1;

-- 12. Reversals recorded even though the customer has a payment
--     (expected: no rows under the v1 conservative rule)
SELECT r.id, r.customer_id
FROM ledger_entries r
WHERE r.entry_type = 'REVERSAL'
  AND EXISTS (
    SELECT 1 FROM ledger_entries p
    WHERE p.customer_id = r.customer_id
      AND p.entry_type = 'PAYMENT'
  );

-- 13. A reversal of a reversal (expected: no rows)
SELECT r.id
FROM ledger_entries r
JOIN ledger_entries o ON o.id = r.corrects_entry_id
WHERE r.entry_type = 'REVERSAL'
  AND o.entry_type = 'REVERSAL';

-- 13a. A reversal targeting an opening balance (expected: no rows; D-29)
SELECT r.id
FROM ledger_entries r
JOIN ledger_entries o ON o.id = r.corrects_entry_id
WHERE r.entry_type = 'REVERSAL'
  AND o.entry_type = 'OPENING_BALANCE';

-- 13b. A reversal inserted after an adjustment on the same entry
--      (expected: no rows; the reversal guard prevents it at insert time)
SELECT r.id AS reversal_id, a.id AS adjustment_id
FROM ledger_entries r
JOIN ledger_entries a
  ON a.entry_type = 'ADJUSTMENT'
 AND a.corrects_entry_id = r.corrects_entry_id
WHERE r.entry_type = 'REVERSAL'
  AND (
    a.created_at < r.created_at
    OR (a.created_at = r.created_at AND a.rowid < r.rowid)
  );

-- 14. Adjustments without a valid reason or direction (expected: no rows)
SELECT id
FROM ledger_entries
WHERE entry_type = 'ADJUSTMENT'
  AND (
    correction_reason IS NULL
    OR length(trim(correction_reason)) = 0
    OR effect_direction NOT IN (-1, 1)
  );

-- 15. Reversals without a reason (expected: no rows; the CHECK prevents them)
SELECT id
FROM ledger_entries
WHERE entry_type = 'REVERSAL'
  AND (
    correction_reason IS NULL
    OR length(trim(correction_reason)) = 0
  );
```

`PRAGMA foreign_key_check` and `PRAGMA integrity_check` should also be used during migration/restore verification, not on every user action.

### 6.9 Failure behaviour

- If a write fails and the application throws, the `withTransactionAsync` callback rejects and the transaction rolls back. No ledger row and no metadata update remain.
- **SQLite does not roll back the whole transaction automatically for every failed statement.** With the default `ABORT` conflict behaviour, a constraint failure aborts the current statement but leaves the transaction open. If the app catches the error and then commits, earlier statements in the same transaction persist (verified in §12.2). The repository must catch the error, explicitly roll back, and rethrow; it must never swallow a failure and commit.
- If demo cleanup fails at any step, the whole transaction rolls back, including any demo entries deleted before the failure. The demo customer and its entries remain intact for diagnosis.
- The screen shows an error and **does not** show a success message.
- The current `App.tsx` behaviour of logging an `init()` error and continuing to an empty loaded screen is not acceptable for production. Database-open/migration failures must be visible and must not look like an empty database.
- The current add-customer modal has no `try/catch`; it needs error handling before production use.
- If a migration fails, do not delete or reset the database. Keep the old version, show a clear error, and restore from a verified backup if one exists.
- If an overpayment is rejected, show the current balance and the attempted amount. Do not create a partial payment or store credit.
- If a duplicate retry is detected with the same ID and identical content, report success for the original entry, not a second entry.
- If a duplicate retry has the same ID but different content, raise a conflict; do not overwrite the original.
- If a correction fails a policy check (wrong reference, partial reversal, payment already exists, duplicate reversal, missing reason, invalid direction), roll back and leave the original untouched. Do not write a partial correction.
- If a negative-direction adjustment would make the balance negative, reject it and show the current balance and the attempted effect. Do not clamp or split the adjustment automatically.
- If a correction affects two customers and either side fails, roll back both. Never leave a half-corrected pair.
- A correction success message appears only after the correction transaction commits. The original row must still exist and be unchanged.
- If the customer list or summary query runs on an empty database, return `0`/`[]`, not `NULL`. The summary query must use `COALESCE` exactly as shown in §5.8.

### 6.10 Concurrency and the Web

- A module-level write queue (promise chain/mutex) must serialize financial writes on the same connection. `withTransactionAsync()` is not exclusive.
- The queue must cover both the balance guard and the insert, not just the insert.
- Web multi-tab writes are **not** supported or verified. Multiple tabs could race despite a per-tab queue. Until a cross-tab lock is designed and tested, document "use one tab at a time" for Web.
- `busy_timeout` may reduce transient `SQLITE_BUSY` errors; it does not replace the write queue or solve multi-tab correctness.
- Do not use `withExclusiveTransactionAsync()` as the only mechanism if Web must work. It runs on a new connection and does not inherit the main connection's `PRAGMA foreign_keys`.
- The transaction must call only database operations that belong to it. Do not perform network calls, UI updates, or WhatsApp actions inside the transaction.

### 6.11 Customer creation and metadata updates

**Creating a customer**

- Insert the `customers` row with `current_balance` absent (there is no such column).
- Return a plain object with `current_balance: 0` for API compatibility.
- If an opening balance is created at the same time, insert the customer and the `OPENING_BALANCE` entry in one transaction. If the opening insert fails, the customer insert rolls back.
- The current `addCustomer()` signature does not accept an opening balance. Adding one is an API decision tied to the still-open Q-10 timing/entry point; do not silently change the signature in this design. The Q-10 correction rules are already approved and do not require a signature change.

**Updating customer metadata**

- Editing name/phone/address (if later approved) updates only customer metadata, not the ledger.
- Every metadata update sets `updated_at`.
- Deactivation sets `is_active = 0`; it does not delete history.
- A customer's balance is always read from `customer_balances`; it is never written.

---

## 7. Index strategy

### 7.1 Query patterns

The v1 app needs these read patterns:

1. List active customers with their derived balances, sorted by balance.
2. Filter/search customers by name or phone (currently client-side; optionally SQL).
3. Read one customer's ledger history, newest first.
4. Compute one customer's balance and the shop summary.
5. Read a customer's correction history, or all corrections in a period (audit view).
6. Read pending mutations for the disabled sync path (not a v1 priority).

### 7.2 Required indexes

| Index | Table / columns | Purpose | Why it is justified |
|---|---|---|---|
| Primary key | `customers(id)` | Unique customer lookup and FK target. | Required for identity and relationships. |
| Primary key | `ledger_entries(id)` | Unique entry lookup and idempotent retries. | Required for identity and duplicate prevention. |
| `idx_ledger_customer_date` | `ledger_entries(customer_id, transaction_date DESC, created_at DESC)` | Customer history; customer-scoped balance aggregation. | The most common read after the dashboard is one customer's history/balance. The leftmost `customer_id` also supports joins/aggregation. |
| `idx_ledger_corrects_entry` | `ledger_entries(corrects_entry_id)` | Find the correction(s) of an entry; correction-chain queries. | Corrections are looked up by the entry they correct. The index also supports the unique reversal index. |
| `ux_ledger_opening_per_customer` | `ledger_entries(customer_id)` **partial** `WHERE entry_type = 'OPENING_BALANCE'` | At most one opening balance per customer. | Financial integrity, not performance. |
| `ux_ledger_reversal_per_entry` | `ledger_entries(corrects_entry_id)` **partial** `WHERE entry_type = 'REVERSAL'` | At most one full reversal per original entry. | Financial integrity, not performance. |

### 7.3 Deliberately deferred indexes

| Candidate | Why it is deferred |
|---|---|
| `customers(is_active, name)` | The current list sorts by balance, not name. Search uses substring matching, which a B-tree index cannot accelerate. Add only if a name-ordered query is introduced. |
| `customers(phone)` | Search is currently substring-based; an index would not help `%query%`. Add only for exact phone lookup with a demonstrated need. |
| `ledger_entries(sync_status)` / partial pending index | Sync is gated. Add when sync work resumes and pending queries are actually used. |
| `ledger_entries(is_demo)` | Demo operations are rare. A scan is fine. |
| `ledger_entries(entry_type, transaction_date)` | The correction audit report is not a v1 screen. The existing customer/date index and the small data volume are enough. Add only when the audit report exists and is measured. |
| Covering `ledger_entries(customer_id, entry_type, amount)` | The current data volume is small. Measure before adding a second index that slows every write. |
| Full-text search on customer names | Not needed for a small family warung; would add complexity/dependency. |

### 7.4 Measurement plan

- Populate a **test** database with synthetic data (for example, 100 customers and 10,000 ledger entries) only after the schema is implemented.
- Measure the customer list, one-customer balance, and history queries.
- Add an index only when a real query is slow and the query plan shows it would help.
- Never add an index that is not tied to a real query. Every index adds write cost and migration surface.
- Do not treat this section as a performance guarantee; no production volumes have been measured.

---

## 8. Migration strategy

### 8.1 Principles — **Approved direction**

- Use versioned migrations.
- Do not edit a migration that has already been released.
- Test migrations on both a fresh database and an upgraded database.
- Do not create destructive migrations without explicit owner approval.
- Back up before a migration that touches real data.
- If a migration fails, roll back; do not leave a half-applied schema.

### 8.2 Version mechanism — **Proposed**

Use SQLite's built-in `PRAGMA user_version` for schema v1.

Reasons:

- It is simple and built into SQLite.
- It requires no extra table.
- It can be set inside the same transaction as the migration's DDL.
- The isolated spike already demonstrated the pattern (`docs/SQLITE-FEASIBILITY.md`).

Trade-off:

- `user_version` stores only an integer, not a history of applied migrations.
- If an audit trail of migrations becomes necessary, add a `schema_migrations` table in a future approved migration. Do not add it speculatively now.

### 8.3 Production database file — **Proposed**

Use a dedicated production file, for example:

```text
warung_kasbon.db
```

Do **not** reuse:

- `warung_cloud.db` — the backend database, currently tracked by Git; it must not be touched.
- `warung_kasbon_sqlite_spike.db` — the isolated spike; it contains only `spike_notes` and must not become production data.

The production database is opened through `expo-sqlite` in the mobile app. The file name should be defined in one module so tests and diagnostics do not accidentally open the spike or backend database.

### 8.4 Initial migration v1 — **Proposed**

The v1 migration should, in order:

1. Ensure the connection is configured outside the transaction:
   - `PRAGMA foreign_keys = ON`;
   - `PRAGMA journal_mode = WAL` (if supported; otherwise document the fallback);
   - `PRAGMA busy_timeout = 5000` (proposed).
2. Read `PRAGMA user_version`.
3. If the version is `0`, run the v1 DDL:
   - create `customers`;
   - create `ledger_entries` with the correction columns;
   - create `idx_ledger_customer_date`;
   - create `idx_ledger_corrects_entry`;
   - create `ux_ledger_opening_per_customer`;
   - create `ux_ledger_reversal_per_entry`;
   - create `customer_balances`;
   - optionally create the triggers in §4.5, including `trg_ledger_reversal_guard` and `trg_ledger_adjustment_guard`;
   - set `PRAGMA user_version = 1`.
4. Commit the transaction.
5. Verify `user_version = 1`.
6. Run `PRAGMA foreign_key_check` and, for a new database, `PRAGMA integrity_check`.
7. Do **not** insert demo data, sample customers, or opening balances during migration.

The v1 DDL should not use `CREATE TABLE IF NOT EXISTS` as a blanket safety net. If `user_version = 0` but the tables already exist, the database is in an unexpected state; failing loudly is safer than silently adopting a partial schema. The migration runner can produce a clear error and ask for restoration.

### 8.5 Migration runner algorithm — **Proposed**

```text
openDatabase()
  -> set foreign_keys, journal_mode, busy_timeout (outside transaction)
  -> read user_version
  -> if user_version > CURRENT_SCHEMA_VERSION:
         refuse to open/write; show a clear error; do not reset
  -> while user_version < CURRENT_SCHEMA_VERSION:
         select the next migration by version
         run its DDL in withTransactionAsync
         set PRAGMA user_version = migration.version inside the same transaction
         commit
  -> verify final user_version == CURRENT_SCHEMA_VERSION
  -> return the open database
```

Rules:

- The version list is fixed in code; never derive SQL from user input.
- `PRAGMA user_version` does not support parameter binding, but its value comes from internal constants, not user input.
- Each migration runs in its own transaction. If a migration fails, that migration rolls back and the version stays at the previous value.
- The runner must be idempotent for an already-current database: reopening it should not re-run migrations.
- The runner must be memoized so `App.tsx` calling `init()` repeatedly does not open multiple connections or run migrations twice.
- A failure must propagate to the UI; do not swallow it and show an empty app.

### 8.6 Fresh install versus upgrade

| Scenario | Expected behaviour |
|---|---|
| Fresh install, no database | Create the file, run v1, set `user_version = 1`, leave the database empty of business data. |
| Reopen at v1 | Do not re-run v1. Open normally. |
| Upgrade from v1 to v2 (future) | Run only v2 in a transaction; keep existing rows; set `user_version = 2`. |
| Database version higher than the app | Refuse to open/write; show "database is newer than this app" guidance. Do not downgrade, delete, or reset. |
| Migration failure | Roll back; version unchanged; show an error; do not auto-reset. |
| Corrupt database | Show an error and restoration guidance; do not delete it automatically. |

### 8.7 No legacy data migration

- There is no durable legacy application database to migrate.
- The in-memory `Map` data is not readable after the process ends and must not be presented as migrated.
- The owner must re-enter any data that matters before switching to the production build.
- Demo data from the old prototype must not be treated as real data.
- The spike database is separate and must not be imported as production data.
- Do not write a migration that pretends to convert in-memory data. There is nothing to read.

### 8.8 Future migration rules

Prefer additive changes:

- `ALTER TABLE ... ADD COLUMN` for new nullable/defaulted columns.
- `CREATE INDEX` for new query needs.
- `CREATE TABLE` for genuinely new approved entities.
- `CREATE VIEW`/`DROP VIEW` + `CREATE VIEW` when the balance formula changes.

For a table rebuild (when SQLite requires it):

1. Back up the database and verify the backup can be restored.
2. Explain the change to the owner and obtain approval if real data is involved.
3. Disable foreign keys **outside** the transaction if the rebuild requires it.
4. Create the new table, copy data explicitly, drop the old table, rename the new table.
5. Recreate indexes, views, and triggers.
6. Run `PRAGMA foreign_key_check` and `PRAGMA integrity_check`.
7. Re-enable foreign keys.
8. Test on a copy of realistic synthetic data before touching real data.

Never:

- drop a table or column to "fix" a migration;
- rewrite history rows;
- reset `user_version` to a lower number;
- delete a database because it is newer or unexpected.

### 8.9 Downgrade policy — **Proposed**

- If the database `user_version` is higher than the app's current schema version, the app must refuse to write and show a clear message.
- Do not implement automatic downgrade by deleting columns/tables.
- The owner's options are: install the matching app version, or restore a compatible backup.
- The final downgrade policy is **Open**; the default is "no automatic downgrade."

### 8.10 Web and multi-tab constraints

- Web SQLite requires the COOP/COEP headers already configured for the spike; production hosting must send them too. This is a deployment concern, not a schema change.
- Web multi-tab concurrent writes are not solved by this design. Use one tab at a time until a cross-tab lock is designed and tested.
- WAL support on the Web VFS must be verified. If unsupported, use the platform default journal mode and document the difference.
- `STRICT` tables and triggers must be verified in the actual Expo SQLite build on Android and Web. If any construct is unsupported, fall back to ordinary tables with the same `CHECK` constraints and equivalent application rules.
- The Web export does not prove production hosting; hosting headers and browser coverage remain separate risks.

### 8.11 Backup and restore prerequisite

SQLite is durable storage, not a backup. Before real customer data is entered:

- a backup/export mechanism must exist;
- a restore must be tested against a copy;
- the restored database must pass `PRAGMA integrity_check`;
- the owner must confirm the restored balances and history;
- backup files must be stored somewhere that survives uninstall/device loss;
- backup files contain sensitive customer/financial data and must be protected.

`expo-sqlite` documents `serializeAsync()` and `backupDatabaseAsync()` as possible mechanisms (see `docs/SQLITE-FEASIBILITY.md`). This design does **not** choose a format, destination, or UX. Backup remains **Open** (Q-08).

### 8.12 Migration verification cases

| # | Case | Expected result |
|---|---|---|
| 1 | Fresh database, no file | v1 tables/view/indexes created; `user_version = 1`; no demo rows. |
| 2 | Reopen at v1 | No migration re-run; data unchanged; `user_version = 1`. |
| 3 | Fresh database with `foreign_keys = ON` | FK enforcement active; orphan insert fails. |
| 4 | Simulated failure inside v1 | Transaction rolls back; `user_version` stays `0`; no half schema. |
| 5 | Database at v2, app at v1 | App refuses to open/write; no downgrade/reset. |
| 6 | `PRAGMA foreign_key_check` | No rows returned. |
| 7 | `PRAGMA integrity_check` | `ok`. |
| 8 | Opening balance uniqueness | Second opening balance for the same customer fails. |
| 9 | Invalid amount/date | Database rejects the row. |
| 10 | Spike database | Never opened or modified by the production path. |
| 11 | Empty database summary | Returns numeric `0` for customers, debt, and customers-with-debt; no `NULL`. |
| 12 | Date matrix | Leap day accepted; `2026-02-29`, `2026-02-31`, `2026-04-31`, invalid months/days, and malformed strings rejected. |
| 13 | Demo cleanup success | Only demo customers and demo entries are deleted; real rows and balances are unchanged. |
| 14 | Demo cleanup with a real entry on a demo customer | Customer deletion fails; the whole cleanup transaction rolls back. |
| 15 | Demo flag mismatch with triggers enabled | Inserting a ledger row whose `is_demo` differs from its customer fails. |
| 16 | Full reversal of an unpaid debt | `REVERSAL` inserts, amount equals the original, and the balance returns to `0`. |
| 17 | Partial reversal | A `REVERSAL` whose amount differs from the original is rejected. |
| 18 | Duplicate reversal | A second `REVERSAL` of the same original is rejected by the unique partial index. |
| 19 | Reversal of a reversal | A `REVERSAL` that references another `REVERSAL` is rejected. |
| 20 | Reversal after any payment | A `REVERSAL` for a customer who has a `PAYMENT` is rejected; use `ADJUSTMENT`. |
| 21 | Correction missing reference or reason | The row is rejected by the table `CHECK`. |
| 22 | Adjustment direction and amount | `effect_direction` outside `(-1, 1)` is rejected; a negative adjustment beyond the balance is rejected. |
| 23 | Cross-customer correction reference | A correction that references another customer's entry is rejected. |
| 24 | Correction demo consistency | A correction row whose `is_demo` differs from its customer is rejected. |
| 25 | Demo cleanup with a correction chain | `PRAGMA defer_foreign_keys = ON` inside the cleanup transaction allows the demo chain to be deleted; real rows and balances are unchanged. |
| 26 | Erroneous reversal repair | Debt `+80000`, `REVERSAL -80000`, `ADJUSTMENT +80000` → balance `80000`; the reversal row still exists. |
| 27 | Wrong-payment repair | Debt `+80000`, wrong `PAYMENT -50000`, `ADJUSTMENT +20000` → balance `50000`. |
| 28 | Reversal after an adjustment (D-28) | Debt with an `ADJUSTMENT` cannot be `REVERSAL`ed, even without a payment; a further `ADJUSTMENT` succeeds. |
| 29 | Opening balance reversal (D-29) | Any `REVERSAL` targeting an `OPENING_BALANCE` is rejected, even when it has no payment and no adjustment. |
| 30 | Wrong opening nominal (Q-10, D-29) | `OPENING_BALANCE` plus `ADJUSTMENT` produces the corrected net; no second opening is created; the original opening remains. |
| 31 | Opening balance with an adjustment (Q-10, D-28, D-29) | The opening entry still cannot be `REVERSAL`ed; a new `ADJUSTMENT` referencing it succeeds and the history remains. |
| 32 | Correction date (D-26) | Both `REVERSAL` and `ADJUSTMENT` keep the correction date, not the original transaction date. |

---

## 9. Compatibility analysis with the existing `LocalDatabase` API

### 9.1 Method-by-method mapping

| Method | Current behaviour (Verified) | Proposed SQLite behaviour | Compatibility | Required change |
|---|---|---|---|---|
| `init()` | Logs; auto-seeds if empty. | Open the production DB, set pragmas, run migrations, **no seed**. Memoized/idempotent. | **Breaking:** demo data no longer appears automatically. Required by ADR-001. | Remove auto-seed; surface errors; do not set loading to false as if success when the DB failed. |
| `getSummaryStats()` | Sums mutable balances. | Aggregate from `customer_balances` for active **non-demo** customers in real mode, with `COALESCE` on every aggregate. Same return shape. | Mostly compatible. `totalCustomers` definition is Open (D-10); defaulting to real mode is a deliberate demo-safety change. | Decide active-only vs all; keep fields; ensure an empty database returns numeric zeros, not `NULL`; add an explicit demo-mode path later. |
| `getCustomers(search?)` | Active customers, mutable balance, sort balance desc, client-side search. | Query active **non-demo** customers joined to `customer_balances` in real mode; sort balance desc, name asc. Search optional. | Shape compatible; tie-breaker adds determinism. | Implement SQL mapping; decide search in SQL vs client; preserve plain objects; hide demo rows outside demo mode. |
| `addCustomer(name, phone?, address?, creditLimit=0)` | Inserts into `Map`; balance 0; PENDING. | Insert into `customers`; return object with `current_balance: 0`; validate. | Compatible for existing callers. | Add validation; handle errors in `App.tsx`; opening balance is a separate flow. |
| `recordTransaction(customerId, type, amount, notes?, paymentMethod='CASH')` | Inserts transaction; mutates balance; clamps overpayment. | Insert ledger entry; validate integer; reject overpayment; do not mutate a balance field. | **Intentional behaviour change** for overpayment and `payment_method`. | Add optional ID for retry; ignore `paymentMethod` for `DEBT`; update `PaymentScreen`. |
| `getCustomerTransactions(customerId)` | Filters `Map`; sorts by `created_at` desc. No UI caller. | Query `ledger_entries`; sort `transaction_date` desc, `created_at` desc. | Shape compatible; ordering is more meaningful. | Map `entry_type` to `type`; handle nullable `payment_method`. |
| `getPendingMutations()` | Filters `sync_status = 'PENDING'`. | Query both tables; exclude demo rows when sync is eventually implemented. | Keep for compatibility. | Do not call while sync is gated. |
| `markMutationsSynced(...)` | Sets `SYNCED`. | Update `sync_status` only after a real server acknowledgement. | Keep for compatibility. | Do not call in v1; sync is gated. |
| `mergeRemoteData(...)` | Last-write-wins by `updated_at`. | **Do not use.** It can overwrite financial history and has no place in a ledger design. | Unsafe. | Guard/throw or remove from the active path; sync is gated. |
| `generateUUID()` | `Math.random()`-based UUID-like string. | Keep temporarily; the schema accepts the string. | Compatible. | Record AQ-05 (crypto UUID) as an open decision. |

**Correction methods — not present today**

The current `LocalDatabase` has no correction method. Under the approved policy, `recordTransaction` must not be reused for corrections: a correction needs its own validated flow and its own method (name proposed):

| Proposed method | Purpose | Notes |
|---|---|---|
| `recordReversal(customerId, entryId, reason)` | Full cancellation of an unpaid `DEBT` that has no prior adjustment. | Loads the original, checks no payment and no adjustment, uses the original amount, writes `REVERSAL`. Never used for an `OPENING_BALANCE` (D-29). |
| `recordAdjustment(customerId, entryId, amount, direction, reason)` | Linked correction of a paid debt, wrong payment, wrong reversal, wrong adjustment, or any opening-balance correction (Q-10, D-29). | Application computes the difference; direction is explicit; rejects a negative balance; uses the correction date (D-26). |
| `getCorrections(customerId)` / `getCorrectionsInPeriod(from, to)` | Read the audit trail. | Read-only; reuses the queries in §5.8. |

These methods are **Proposed** and are not part of this documentation task. §11 places the correction UI and write methods after the base read/write path, not in the first schema task.

### 9.2 Type changes

| Type / field | Current | Proposed | Impact |
|---|---|---|---|
| `TransactionType` | `'DEBT' \| 'PAYMENT'` | Add `'OPENING_BALANCE'`, `'REVERSAL'`, and `'ADJUSTMENT'` for reads. Keep `recordTransaction` restricted to `'DEBT' \| 'PAYMENT'`. | History UI must label opening entries and corrections; kasbon/payment screens do not create them. |
| `Transaction.payment_method` | `PaymentMethod` (required) | `PaymentMethod \| null` | Debt/opening/correction rows store `NULL`; payment rows require a method. The history UI must handle `NULL`. |
| `Transaction.corrects_entry_id` | Not present | `string \| null` | Links a correction to the entry it corrects. |
| `Transaction.correction_reason` | Not present | `string \| null` | Required for corrections; the audit explanation. |
| `Transaction.effect_direction` | Not present | `1 \| -1 \| null` | Required for `ADJUSTMENT`; `NULL` for every other type. |
| `Customer.current_balance` | Stored mutable field | Derived read-only value from `customer_balances` | Same type (`number`), new meaning. No code may write it as a balance. |
| `Customer.is_demo` | Not present | Add `is_demo: number` (or an equivalent read-only flag) | Needed to distinguish demo data in the UI. |
| `Transaction.is_demo` | Not present | Add `is_demo: number` | Needed for demo removal and display. |
| `SyncStatus` | Three values | Unchanged | Sync remains gated. |
| `Transaction.id` | Generated inside `recordTransaction` | Generated once per user action; optional ID accepted for retries | Enables idempotency. Keep existing callers working. |
| `Transaction.transaction_date` | UTC-derived date | Local calendar date | Fixes the midnight bug; callers must use a local-date helper. |

Do not change the meaning of `DEBT`/`PAYMENT`, the meaning of `current_balance` in the UI (amount owed), the Rupiah formatting, the search intent, or the meaning of `is_active`.

### 9.3 Screen and service impact

| File | Impact | Required follow-up (not in this task) |
|---|---|---|
| `App.tsx` | `init()` opens/migrates instead of seeding. Error handling is currently insufficient. Add-customer has no `try/catch`. | Show a blocking error/empty state on DB failure; handle add-customer errors; remove any demo auto-load from `init()`. |
| `QuickDebtScreen.tsx` | Mostly compatible. It already reloads customers after a write. | Use integer validation/local date; show clear errors; pass a stable ID if retrying; keep success after commit. |
| `PaymentScreen.tsx` | Must reject overpayment and stop computing `remaining` from the stale prop snapshot. | Add a pre-check for UX, use the database result after write, show the current balance on rejection, remove `Math.max(0, ...)`. |
| `DashboardScreen.tsx` | Sync button is always available; pending badge counts only customers. | Explicitly gate/disable sync; fix or remove misleading pending counts; decide zero-balance display (Q-02). |
| `syncEngine.ts` | Uses `getPendingMutations`, `markMutationsSynced`, `mergeRemoteData`. | Do not run. Add an explicit gate or disable the entry point until the sync prerequisites are met. |
| `whatsapp.ts` | Formatting/messages only. | No schema change; callers must pass fresh balances. |
| History UI | Does not exist yet. | Build it later; `getCustomerTransactions()` already supports the data shape. It must show corrections as linked rows, not as edits. |
| Correction UI | Does not exist. | Separate approved task. Needs entry selection, type-specific validation, a mandatory reason, a balance-effect preview, and a confirmation step. |

### 9.4 Behaviours that must not change silently

- `DEBT` increases debt; `PAYMENT` decreases debt.
- `current_balance` in the UI means "amount currently owed."
- Rupiah formatting uses no decimals.
- Search still finds customers by name/phone.
- `is_active = 0` hides a customer from normal operational lists but keeps history.
- A success message appears only after the write commits.
- `sync_status` does not become `SYNCED` without a real server acknowledgement.
- Synthesising or rewriting history is forbidden: an edit is a new correction row, not a change to the original.
- A correction never changes the original entry; it adds a linked `REVERSAL`/`ADJUSTMENT` row with a reason.
- Demo data is never presented as real data.

### 9.5 Methods that must be gated or disabled

| Method | Required treatment |
|---|---|
| `mergeRemoteData()` | Do not call. It uses last-write-wins and can overwrite financial history. The future sync design must replace it with an explicit conflict protocol. |
| `markMutationsSynced()` | Do not call until the server returns a trustworthy acknowledgement. |
| `getPendingMutations()` | May remain for API compatibility, but do not use it to claim data is synced. Exclude demo rows when sync is eventually implemented. |
| `syncEngine.runSync()` | Do not enable. The dashboard sync control must not imply that data is backed up. |
| Generic ledger edit/delete | Do not provide one. Real rows are immutable. Corrections go through `recordReversal`/`recordAdjustment` with a reason and a reference. |

---

## 10. Risks, unresolved questions, and decisions requiring owner approval

### 10.1 Risks

| ID | Risk | Impact | Mitigation |
|---|---|---|---|
| R-01 | This design is not implemented; the app remains in-memory. | Data still disappears on reload. | Treat this document as design only; implement in approved stages (§11). |
| R-02 | Opening-balance timing/UX and correction UX are unresolved, even though the correction policy and Q-10 correction rules are approved. | Implementing a guess could create the opening entry at the wrong moment or a confusing correction UI. | Resolve the remaining Q-10 timing/entry point and the correction UI before implementing those flows. The correction policy itself is decided (§5.6). |
| R-03 | `withTransactionAsync()` is not exclusive. | Concurrent writes on the same connection could interleave. | Use a module-level write queue; cover the balance guard and insert. |
| R-04 | Web multi-tab writes are unsupported. | Two tabs could race. | Document one-tab usage; do not rely on Web for concurrent operators. |
| R-05 | `STRICT`, WAL, and triggers may differ on Android/Web. | A construct could fail at runtime. | Verify on both platforms; have a non-STRICT fallback. |
| R-06 | Derived balances may be slow at large volumes. | Slow dashboard/history. | Measure; add indexes only with evidence; consider a rebuildable cache later. |
| R-07 | Date handling remains easy to get wrong. | Wrong business date around midnight, or an impossible date stored. | Database constraint verified against leap/invalid/malformed inputs; app uses exact-shape and round-trip validation; test 00:00–01:00 and cross-midnight cases; decide Q-07. |
| R-08 | No backup exists. | Device loss/uninstall destroys history. | Backup/export/restore before real data. Sync is not a backup. |
| R-09 | Demo data could mix with real data. | Fake balances appear real, or cleanup deletes/leaves the wrong row. | Use matching `is_demo` flags, the pre-check in §6.7, scoped deletes, and the optional demo-consistency triggers; prevent real writes to demo customers; consider a separate demo DB. |
| R-10 | Sync/backend divergence. | Opening balances would be subtracted by the current backend formula. | Keep sync disabled; align backend before enabling. |
| R-11 | No automated tests. | Financial regressions go undetected. | Propose test tooling as a separate approved task; use temporary harnesses meanwhile. |
| R-12 | Migration failure or a newer schema. | Data loss or an unusable app. | Transactional migrations; refuse newer versions; backup before real data; no auto-reset. |
| R-13 | Type changes ripple into screens. | Compile/runtime errors or wrong display. | Update types and screens together in the implementation task; type-check. |
| R-14 | ID collision from `Math.random()`. | Primary-key conflict (low probability). | Keep for now; decide crypto UUID (AQ-05). The PK prevents duplicate rows. |
| R-15 | `backend/data/warung_cloud.db` is tracked by Git. | Real data could be committed. | Do not touch it in this task; decide its handling separately (Q-16). |
| R-16 | Web production hosting lacks COOP/COEP. | SQLite Web fails after deployment. | Configure headers on the real host; test before relying on Web. |
| R-17 | A failed statement inside a transaction does not automatically roll back the transaction under SQLite's default `ABORT`. | Earlier writes could persist if the app catches the error and commits. | Catch, explicitly roll back, and rethrow; never swallow a write failure. Verified in §12.2. |
| R-18 | An aggregate over zero rows returns `NULL` if `COALESCE` is omitted. | An empty database could give the API `NULL` where it expects a number. | Use `COALESCE` on every aggregate; test the empty database (§12.2). |
| R-19 | v1 has no payment-to-debt allocation, so “debt has no payment” can only be checked per customer. | A valid reversal may be blocked when another debt has a payment. | This is a temporary v1 limitation, not a permanent rule (D-27). Use the conservative rule (§5.6.6); explain it in the UI; offer the adjustment path; revisit when allocation is approved. |
| R-20 | A user records the wrong adjustment amount or direction. | The balance moves the wrong way, or by the wrong amount. | Require a reason and preview the balance effect before commit; a wrong adjustment is fixed by another adjustment, never an edit. |
| R-21 | Correction references and chains complicate the history screen. | The owner may not understand why a balance changed. | Show original and correction as linked rows with labels and reasons; defer the UI until the correction flow is approved. |
| R-22 | The UI might expose a reversal action for an `OPENING_BALANCE`. | The action must fail or, worse, imply a behavior that D-29 forbids. | D-29 requires `ADJUSTMENT` for every opening-balance correction; the correction UI must not offer a reversal path for it. |
| R-23 | Adjustment chains grow and the balance becomes hard to explain. | The owner may distrust a balance produced by many linked rows. | Preserve every row; show original and corrections together; require a reason; never hide or collapse the audit trail. |

### 10.2 Decisions requiring owner approval

| ID | Decision | Recommendation | Why it needs approval | Related |
|---|---|---|---|---|
| D-01 | Table name: `ledger_entries` vs `transactions`. | Use `ledger_entries` for clarity; `transactions` is an acceptable alternative with identical columns. | Naming affects implementation and future sync mapping. | §4.3, AQ-01 |
| D-02 | Opening-balance mechanics: only positive debt? When entered? One per customer? | **Partially approved (Q-10, D-29):** the opening balance is a dedicated `OPENING_BALANCE` entry and is corrected with a linked `ADJUSTMENT`; it is not edited, deleted, or reversed directly. **Still open:** whether only positive opening debt is allowed, and when the entry may be created. The one-per-customer rule is a proposed design constraint. | The correction rule is a business decision; the entry timing still affects the workflow. | Q-10, D-29, AQ-03 |
| D-03 | Correction policy: reversal, edit, or both? | **Approved 2026-12-05 (Q-05 answered):** no direct edit/delete of financial rows; unpaid debt uses a full `REVERSAL`; paid debt, wrong payments, wrong reversals, and wrong adjustments use a linked `ADJUSTMENT`; every correction needs a reason and a reference. The correction UI is still open. | Auditability and historical integrity; the policy is decided, the UX is not. | Q-05, AQ-17, §5.6 |
| D-04 | Date/time zone and cross-midnight rule. | Local calendar date for `transaction_date`; UTC audit timestamps; define whether the date is taken at start or save time. | Affects reports and daily records. | Q-07, AQ-06 |
| D-05 | ID generation: keep `Math.random()` or use crypto UUID? | Keep temporarily; decide crypto UUID in a separate task. | Security/collision trade-off; may require a dependency or platform API. | AQ-05 |
| D-06 | Enforce `credit_limit`? | Do not enforce in v1; keep the field as metadata. | Could block legitimate kasbon. | Q-11, AQ-18 |
| D-07 | Customer name uniqueness. | Do not add a UNIQUE constraint; consider a duplicate warning later. | Names can legitimately repeat. | Q-01 |
| D-08 | Zero-balance customers in the dashboard list. | Keep them visible with a "lunas" marker (proposed), or hide per owner preference. | Affects daily workflow. | Q-02 |
| D-09 | Customer deactivation vs hard delete. | Deactivate with `is_active = 0`; never hard-delete real customers. | Protects history. | Q-03 |
| D-10 | `totalCustomers`: all customers or active only? | Active only, to match the operational list. | Current code and list disagree; choose deliberately. | §2.3, §9.1 |
| D-11 | Demo mechanism: `is_demo` flags with a demo mode, or a separate demo database? | `is_demo` + explicit demo mode for v1; separate DB is an alternative. Use the atomic create/cleanup procedure in §6.7. | Prevents demo/real mixing. | Q-13, §6.7 |
| D-12 | Backup/export/restore format and scope. | Design and test before real data; do not choose a format in this document. | Data-loss protection. | Q-08, AQ-09 |
| D-13 | Encryption at rest. | Do not claim encryption; evaluate later. | SQLCipher has Expo Go limitations. | Q-09, AQ-08 |
| D-14 | `payment_method` nullable for `DEBT`/`OPENING_BALANCE`. | Yes; require it only for `PAYMENT`. | Changes the TypeScript type and history display. | §4.3, §9.2 |
| D-15 | Use `STRICT` tables? | Yes if both platforms support it; otherwise use ordinary tables plus the same `CHECK`s. | Platform compatibility. | §4.1 |
| D-16 | Include the immutability, demo-consistency, and correction-guard triggers in v1? | Recommended, but optional; application rules, the correction write path, and the cleanup pre-check are mandatory either way. | Triggers add complexity and migration considerations. | §4.5, §6.7 |
| D-17 | Keep `sync_status`/`updated_at`? | Keep for API compatibility, but do not use `updated_at` for last-write-wins sync. | Avoid misleading sync semantics. | §9.5 |
| D-18 | Amount upper bound and notes length. | Safe-integer maximum for amounts; no arbitrary note limit in v1. | Business/UI validation. | Q-11 |
| D-19 | Web multi-tab and WAL policy. | One tab at a time; verify WAL and fall back if needed. | Correctness on Web. | R-04, R-05 |
| D-20 | Migration audit: `user_version` alone or a `schema_migrations` table? | `user_version` for v1; add a table only if audit is needed. | Observability vs simplicity. | AQ-04 |
| D-21 | Does an opening balance count in dashboard totals? | Yes; it is debt like any other. | Reporting accuracy. | FR-BAL-004 |
| D-22 | How to keep demo rows out of the sync queue. | Filter `is_demo = 0` in `getPendingMutations()` when sync is implemented; do not abuse `SYNCED`. | Prevents fake data from being pushed. | Q-13 |
| D-23 | Real-data gate. | No real data until backup/restore is tested and the persistence checks pass. | ADR-001 requirement. | Q-08 |
| D-24 | Correction representation: two entry types + a generic `corrects_entry_id`, a separate correction table, or signed adjustments? | **Proposed:** `REVERSAL` + `ADJUSTMENT` in `ledger_entries`, generic `corrects_entry_id`, mandatory `correction_reason`, `effect_direction` only for adjustments, a unique partial index for one reversal per original; all amounts remain positive; update the balance view in the same migration. | The policy is approved but this schema representation is not; it affects the view, reports, sync, and audit. | Q-05, §4.3, §5.6 |
| D-25 | Opening-balance correction: linked correction vs editing the opening? | **Approved (Q-10, D-29):** every opening-balance correction is an `ADJUSTMENT` referencing the opening entry; the opening stays in history. Keep one `OPENING_BALANCE` per customer. An `OPENING_BALANCE` is never reversed directly. | The unique index makes a second opening impossible; reporting must show the net. | Q-10, D-29, §5.6.8 |
| D-26 | Correction reporting date. | **Approved:** both `REVERSAL` and `ADJUSTMENT` use the date the correction is actually recorded, never the original transaction date. | Daily totals and audit views can disagree if this is not defined. | Q-05, §5.6, §6.6 |
| D-27 | Payment-to-debt allocation for reversal eligibility. | **Approved for v1:** payments are not allocated to specific debts; they reduce the customer's total balance. The customer-level reversal check is a temporary technical limitation, not a permanent business rule. Per-transaction allocation is deferred to a later version. | Determines when a `REVERSAL` is allowed and what the future allocation feature must change. | §5.6.6, R-19 |
| D-28 | May a debt that already has an `ADJUSTMENT` still be `REVERSAL`ed? | **Approved:** no, even when no payment exists. A corrected entry is corrected further with another `ADJUSTMENT`; all adjustment history is kept. An `OPENING_BALANCE` is never reversible at all (D-29). | Reversing after an adjustment could double-correct the same entry. | §5.6.3, §5.6.8 |
| D-29 | May an `OPENING_BALANCE` be reversed directly? | **Approved for v1:** no, never, even when it has no payment and no adjustment. A wrong nominal is corrected only with a linked `ADJUSTMENT` that carries a reason and uses the correction date. The original opening row remains in history. | Reversal would remove the original opening record and create a second way to repair the same balance; adjustment preserves the audit trail. | Q-10, §5.6.8, §5.6.9 |

### 10.3 Assumptions

| ID | Assumption | If wrong |
|---|---|---|
| A-01 | The app remains a single-shop, single-currency (IDR), single-local-database tool. | Multi-shop/currency would require schema additions; do not assume they are supported. |
| A-02 | Android is primary; Web is used in one tab at a time for development/demo. | Multi-tab or multi-device Web use needs a concurrency design. |
| A-03 | The current in-memory prototype has no durable data worth migrating. | If the owner has data they need, it must be re-entered manually; no automatic migration exists. |
| A-04 | All realistic amounts fit within JavaScript's safe integer range. | A larger bound would need big-integer handling; not expected for a warung. |
| A-05 | The UI can be updated to handle a nullable `payment_method` for debt/opening history. | If not, a compatibility mapping is needed; do not silently store `CASH` for debt. |
| A-06 | Inventory is not part of the current MVP. | Adding it requires a separate approved design and migration. |
| A-07 | Sync remains disabled during and after this design. | Enabling it requires the ADR-001 prerequisites, including backend fixes. |
| A-08 | The owner will review and approve the proposed table name and open business rules before implementation. | Implementation must not proceed on guesses. |

### 10.4 Questions not resolved by this design

**Resolved by this version (recorded, not edited in other documents):**

- Q-05 correction method: answered by the approved correction policy (D-03). The UI remains open.
- Q-10 opening-balance correction: answered for the correction rules (special ledger entry, `ADJUSTMENT` for a wrong nominal, correction date). The entry timing/entry point and whether only positive opening debt is allowed remain open.
- D-29 opening-balance reversal: answered for v1. An `OPENING_BALANCE` is never reversed directly; every correction is an `ADJUSTMENT` (Q-10).

**Still open:**

- The exact correction UI/UX, permissions, and confirmation flow.
- How to display correction chains in the history screen.
- How to correct an `OPENING_BALANCE` entered on the wrong customer. D-29 forbids reversal, but the full adjustment workflow is not defined.
- When an opening balance may be entered, and whether only positive opening debt is allowed (Q-10 residual, D-02).
- The cross-midnight business-date rule (Q-07).
- Customer name uniqueness and duplicate warnings (Q-01, Q-06).
- Zero-balance display (Q-02).
- Customer deactivation/hard-delete policy (Q-03).
- `credit_limit` enforcement (Q-11).
- Demo data content and removal UX (Q-13).
- Backup format, destination, and restore procedure (Q-08).
- Encryption at rest (Q-09).
- Sync protocol, conflict handling, and backend alignment (AQ-11, ADR-001).
- Multi-device behavior (Q-12).
- Whether `backend/data/warung_cloud.db` remains tracked (Q-16).
- Test/lint/format tooling (separate approved task).

**Documentation reconciliation needed (not part of this task):**

`docs/PRD.md` still lists Q-05 and Q-10 as open, `docs/ARCHITECTURE.md` still lists AQ-17 as open, and `docs/SQLITE-FEASIBILITY.md` still marks correction/audit as Open (AQ-17). Those documents were not edited in Task 11D because this task is limited to `docs/DATABASE-DESIGN.md`. A later documentation task should reconcile them with D-03, D-26, D-27, D-28, and Q-10.

---

## 11. Proposed implementation sequence for the next task

This section is a plan. It does not authorize implementation.

### 11.1 Immediate next task — Schema v1 foundation and migration runner

**Goal:** implement the approved schema and a safe migration runner **without changing user-facing bookkeeping behaviour yet**.

Proposed steps:

1. Add a production database module that opens a dedicated database file (for example `warung_kasbon.db`).
2. Configure the connection outside transactions:
   - `PRAGMA foreign_keys = ON`;
   - `PRAGMA journal_mode = WAL` (verify; fall back if needed);
   - `PRAGMA busy_timeout = 5000`.
3. Add a versioned migration module with migration v1 from §4.6:
   - `customers`;
   - `ledger_entries` with the correction columns;
   - `idx_ledger_customer_date`;
   - `idx_ledger_corrects_entry`;
   - `ux_ledger_opening_per_customer`;
   - `ux_ledger_reversal_per_entry`;
   - `customer_balances`;
   - optional triggers if approved, including the correction guards.
4. Implement the migration runner:
   - read `user_version`;
   - refuse a newer version;
   - run missing migrations in order in `withTransactionAsync`;
   - set `user_version` inside the same transaction;
   - verify the final version.
5. Add a temporary/development-only diagnostic harness (not a committed test suite) that checks:
   - fresh database creation;
   - `foreign_keys` is on;
   - view returns `0` for a customer with no entries;
   - a debt and a payment produce the expected balance;
   - overpayment is rejected;
   - a second opening balance is rejected;
   - a full reversal of an unpaid debt is accepted and a second reversal is rejected;
   - a reversal after any payment is rejected;
   - a correction without a reason or reference is rejected;
   - a negative adjustment beyond the balance is rejected;
   - invalid amount/date are rejected;
   - an empty database summary returns numeric `0` values, not `NULL`;
   - demo cleanup removes only demo rows and rolls back on failure;
   - a failed statement followed by rollback leaves no partial write;
   - reopening does not re-run migrations.
6. Do **not** yet:
   - replace the in-memory `LocalDatabase` reads/writes;
   - remove the spike;
   - change screens;
   - enable sync;
   - insert demo data;
   - modify the backend.
7. Run mobile `pnpm exec tsc --noEmit` and report the result honestly.
8. Update `docs/PROGRESS.md` when the task is completed and verified (in that future task).

**Acceptance criteria:**

- A fresh database reaches `user_version = 1` with no business rows.
- Reopening does not re-run migration v1.
- Foreign keys are enforced.
- The balance view returns correct integer results for the synthetic examples.
- Overpayment and duplicate opening balance are rejected.
- A full reversal of an unpaid debt succeeds; partial, duplicate, post-payment, and opening-balance reversals are rejected.
- A correction without a reason or reference is rejected; a negative adjustment beyond the balance is rejected.
- An empty database summary returns `0`/`0`/`0` as integers, not `NULL`.
- The date matrix accepts valid dates and rejects impossible or malformed dates.
- Demo cleanup is all-or-nothing and never deletes a real row.
- A failed write is rolled back explicitly; nothing partial is committed.
- A migration failure rolls back and leaves the version unchanged.
- A database newer than the app is refused, not reset.
- No screen behaviour, demo seeding, or sync behaviour is changed in this step.
- Type-check passes.
- The Android and Web platform checks are performed or explicitly reported as not performed.

### 11.2 Follow-up sequence

| Step | Task | Main work | Gate |
|---|---|---|---|
| 1 | Schema v1 + migration runner | §11.1 | Owner approves the design and D-01/D-14/D-15/D-16; D-24 schema representation reviewed. |
| 2 | Read path | Switch `init`, `getCustomers`, `getSummaryStats`, `getCustomerTransactions` to SQLite; remove auto-seed; add empty state; handle init errors. | Step 1 verified. |
| 3 | Write path | `addCustomer`, `recordTransaction`; integer validation; overpayment rejection; write queue; atomic insert + metadata update; update `PaymentScreen` and `QuickDebtScreen`; local-date helper. | Step 2 verified; Q-07 decided for the date rule. |
| 4 | Opening balance | Add the opening-balance entry flow and method; create the entry, not a balance field. A wrong nominal is corrected by `ADJUSTMENT`, not by editing, deleting, or reversing the entry. | Q-10 correction rules and D-29 decided; the entry timing/entry point still needs approval (Q-10 residual). |
| 5 | Correction flow | `recordReversal`, `recordAdjustment`, `getCorrections`; policy checks (including D-28 and D-29); mandatory reason; correction date (D-26); balance preview; correction history UI. Schema types already exist from step 1. | Correction UX approved; D-29 implemented as a hard rule: no reversal path for an `OPENING_BALANCE`. |
| 6 | Demo data opt-in | Add explicit demo load/remove; use the atomic create/cleanup procedure and mismatch pre-check; mark rows; prevent mixing; verify empty DB stays empty and cleanup rolls back. | Q-13 decided; D-16 decided for optional triggers. |
| 7 | Backup/export/restore | Implement and **test restore** before real data. | Q-08 decided. |
| 8 | Persistence verification | Android restart/process kill; Web reload; error behavior; owner sign-off. | Steps 1–7 verified. |
| 9 | Backend alignment / sync | Separate approved work; integer money, atomic writes, auth, CORS, opening-balance and correction semantics, acknowledgement. | ADR-001 sync preconditions met. |

### 11.3 Gate before real data

Do not enter real customer or financial data until:

- the production schema and migrations are implemented and verified;
- overpayment rejection works;
- balances are derived from the ledger and verified;
- demo data is opt-in and cannot be mistaken for real data;
- the approved correction path exists, or the owner explicitly accepts that corrections are handled only after it is implemented;
- backup and **restore** have been tested;
- Android restart persistence is verified;
- the owner has reviewed and accepted the remaining open decisions that affect daily use.

### 11.4 Explicit non-goals for the next task

- No backend changes.
- No sync enablement.
- No inventory, expenses, shifts, reporting, or POS.
- No correction UI, correction write methods, or correction history screen in the next task. Migration v1 does include the correction columns and entry types because they are part of the reference schema, but nothing exposes them to the user yet.
- No new dependency.
- No destructive migration.
- No deletion or rewrite of `backend/data/warung_cloud.db`.
- No real customer data in tests, examples, logs, screenshots, or documentation.

---

## 12. Verification performed for this document

### 12.1 Repository checks

- At the start of the original design task, the working tree was clean on `main`, up to date with `origin/main`.
- At the start of the v0.2 review, the only working-tree entry was the untracked `docs/DATABASE-DESIGN.md` created by the previous task.
- At the start of the v0.3 review (2026-12-05), the only working-tree entry was still the untracked `docs/DATABASE-DESIGN.md`; the tree had no other change.
- At the start of the v0.4 review (2026-12-05), the same condition held: branch `main`, HEAD `3edcf71`, `origin/main` divergence `0 0`, and only the untracked `docs/DATABASE-DESIGN.md`.
- At the start of the v0.5 review (2026-12-05), the same condition still held: branch `main`, HEAD `3edcf71`, `origin/main` divergence `0 0`, and only the untracked `docs/DATABASE-DESIGN.md`.
- Baseline commit: `3edcf71` (`fix(mobile): support SQLite on web`).
- Re-read the document and the source files listed in §2.1; no application source was changed.
- Did not inspect, open, modify, reset, or rewrite `backend/data/warung_cloud.db`.
- Did not run `pnpm install`, the mobile app, the backend, or any migration against a project database.
- `git diff --check` reported no whitespace error in tracked files; the untracked document was checked with `git diff --no-index --check`, which also reported no whitespace error.

### 12.2 In-memory SQLite checks

Temporary in-memory SQLite sessions (`sqlite3` CLI and Python's `sqlite3` module, SQLite `3.45.1`) were used to validate the proposed SQL constructs. No file was created and no project database was touched.

| Check | Result |
|---|---|
| SQLite version available in the environment | `3.45.1` |
| Exact reference DDL from §4.6 | Executed successfully; `user_version = 1`; two tables, one view, four explicit indexes, and seven triggers created |
| `date('2026-02-31')` | Returned `2026-03-03`, not `NULL` |
| `date('2026-02-29')` | Returned `2026-03-01` (2026 is not a leap year) |
| Original equality-only date `CHECK` | Accepted `2026-12-04`, `2026-02-28`, and `2024-02-29`; rejected `2026-02-29`, `2026-02-31`, `2026-04-31`, `2026-13-01`, empty, malformed, timestamp, whitespace, compact, slash, and `DD-MM-YYYY` inputs |
| Hardened date `CHECK` (`typeof` + `GLOB` + `date` + equality) | Same valid dates accepted; all 17 tested invalid/malformed values rejected |
| `STRICT` table syntax | Accepted |
| `STRICT` table plus `typeof(amount) = 'integer'` `CHECK` | Rejects decimal, zero, and negative amounts |
| `payment_method` semantic `CHECK` | Rejects payment with `NULL`; rejects debt with `CASH`; accepts valid combinations |
| Partial unique index for opening balance | Rejects a second opening balance |
| `customer_balances` view | Returned `45000` for `50000 + 25000 - 30000` |
| Customer with no entries | Returned balance `0` |
| Empty database, original summary query | Returned `(0, 0, NULL)` — the customers-with-debt field was `NULL` |
| Empty database, corrected real-mode summary query | Returned `(0, 0, 0)`; all three fields were `integer` |
| One active non-demo customer with no entries | Returned `(1, 0, 0)`; balance `0` |
| Balance for an unknown customer | Direct view query returned no row; `COALESCE` form returned `0` |
| Conditional overpayment insert | Inserted `0` rows when payment exceeded balance; balance unchanged |
| Exact payoff conditional insert | Inserted `1` row; balance became `0` |
| Payment of `1` at zero balance | Inserted `0` rows |
| Payment of `0` | Rejected by the `amount > 0` `CHECK` |
| Failed statement then `ROLLBACK` | `0` entries remained |
| Failed statement then `COMMIT` | `1` earlier entry persisted — proof that the app must roll back explicitly |
| Immutability trigger | Rejected an update to `amount` |
| Real-row delete trigger | Rejected deleting a real ledger entry |
| Foreign key `ON DELETE RESTRICT` | Rejected deleting a referenced customer |
| Real-mode summary with coexisting demo data | Returned `(1, 10000, 1)`; an unfiltered mixed query returned `(2, 60000, 2)`, confirming the need for the `is_demo` filter |
| Demo cleanup success | Only demo customers/entries removed; real entries and the real balance (`23000`) remained |
| Demo-consistency trigger | Rejected a ledger row whose `is_demo` differed from its customer; rejected changing a customer's `is_demo` |
| Demo cleanup with a real entry on a demo customer | Customer deletion failed on the foreign key; rollback restored the demo entries and customer |
| Demo entry on a real customer | Pre-check detected the mismatch; without the pre-check, cleanup left it behind and changed the real balance from `3000` to `4000` |
| Full reversal of an unpaid debt | Balance `80000` became `0`; the reversal stored the correction date `2026-12-05`, not the original date |
| Duplicate reversal | Rejected by the unique partial index and the reversal guard |
| Partial reversal | Rejected because the amount differed from the original |
| Reversal after a payment | Rejected at customer level, as designed in §5.6.6 |
| Reversal of a reversal | Rejected because a reversal may reference only `DEBT` |
| Reversal of an opening balance (D-29) | Rejected with the explicit opening-balance error, even when no payment or adjustment existed |
| Reversal with the wrong customer | Rejected by the reference/customer guard |
| Missing reason or missing reference | Rejected by the table `CHECK` |
| Normal entry with a correction reference | Rejected by the table `CHECK` |
| Paid-debt adjustment `+80000 -30000 -30000` | Balance `20000` |
| Wrong-payment adjustment `+80000 -50000 +20000` | Balance `50000` |
| Payment-never-happened adjustment `+80000 -50000 +50000` | Balance `80000` |
| Adjustment of an adjustment `-20000 +5000` | Net `-15000`; the full correction chain stayed in the table |
| Erroneous reversal repair `+80000 -80000 +80000` | Balance `80000`; the reversal row remained |
| Negative adjustment beyond the balance | Rejected; exact-to-zero adjustment accepted |
| Adjustment direction `0` or `2` | Rejected by the `effect_direction` `CHECK` |
| `payment_method` on a reversal or adjustment | Rejected by the `payment_method` `CHECK` |
| Adjustment referencing another customer or itself | Rejected |
| Correction demo mismatch | Rejected when `is_demo` differed from the customer |
| Opening-balance reversal (D-29) | A `REVERSAL` targeting `OPENING_BALANCE` was rejected; the opening remained and a second opening was still rejected |
| Reversal after an adjustment (D-28) | Debt `80000` + `ADJUSTMENT -30000`; a subsequent `REVERSAL 80000` was rejected; the adjustment remained |
| Opening balance after an adjustment (Q-10, D-28, D-29) | Opening `100000` + `ADJUSTMENT -20000`; a subsequent `REVERSAL 100000` was rejected; a second `ADJUSTMENT` succeeded |
| Wrong opening nominal (Q-10) | Opening `100000` + `ADJUSTMENT -25000` → balance `75000`; only one `OPENING_BALANCE` existed |
| Adjustment date (D-26) | A correction recorded on `2026-12-05` stored `2026-12-05`, while the original kept its own date |
| Demo cleanup with a correction chain | Plain bulk delete failed on the self-reference; `PRAGMA defer_foreign_keys = ON` inside the transaction allowed a clean delete |
| `PRAGMA foreign_key_check` / `PRAGMA integrity_check` after correction tests | No rows / `ok` |

**Date cases**

| Input | `date(input)` | Accepted? |
|---|---|---|
| `2026-12-04` | `2026-12-04` | Yes |
| `2026-02-28` | `2026-02-28` | Yes |
| `2024-02-29` | `2024-02-29` | Yes (leap year) |
| `2026-02-29` | `2026-03-01` | No |
| `2026-02-31` | `2026-03-03` | No |
| `2026-04-31` | `2026-05-01` | No |
| `2026-13-01` | `NULL` | No |
| `2026-00-10` / `2026-12-00` / `2026-12-32` | `NULL` | No |
| `2026-1-01` / `20260101` / `2026/12/04` / `31-12-2026` | `NULL` | No |
| `2026-01-01T00:00:00` | `2026-01-01` | No (text differs) |
| `2026-01-01 ` (trailing space) | `2026-01-01` | No (text differs) |
| `now` / `+1 day` | current date / `NULL` | No (not a date literal) |

These checks validate SQL syntax and constraint behaviour only. They do **not** prove that the real Expo SQLite build on Android or Web supports `STRICT`, `GLOB`, WAL, or triggers. Those must be verified during implementation.

### 12.3 Arithmetic checks

The ledger examples in §5 were checked manually and by the in-memory view query:

```text
Example 1:
  50000 + 25000 - 30000 + 15000 - 60000 = 0

Example 2:
  balance 45000; payment 50000 -> rejected; balance 45000
  balance 45000; payment 45000 -> accepted; balance 0
  balance 0;     payment 1000  -> rejected; balance 0

Correction examples:
  80000 - 30000 - 30000 = 20000
  80000 - 50000 + 20000 = 50000
  80000 - 50000 + 50000 = 80000
  80000 - 20000 + 5000  = 65000
  80000 - 80000 + 80000 = 80000
  100000 - 25000        = 75000  (opening balance correction, Q-10)
```

### 12.4 Limitations

- No Android device, emulator, `adb`, or Android SDK was available in this environment.
- No Web runtime test was performed for this document; the design relies on the previously documented spike verification.
- No automated test framework exists in the repository, so this task could not run a test suite.
- The Expo SQLite bundle's exact SQLite version/feature set was not executed here; the in-memory CLI is not proof of platform support.
- The backend database was intentionally not inspected.
- `STRICT`, `GLOB`, WAL, `busy_timeout`, and trigger support remain **Assumption/verify** items for implementation.
- The correction section records approved business rules and a **proposed** schema. The SQL passed the in-memory checks above, but no correction UI, repository method, or production migration exists. No production database contains `REVERSAL`/`ADJUSTMENT` rows.
- Superseded wording that called correction “Open, not part of v1” was removed; the policy and D-26/D-27/D-28/D-29/Q-10 are decided, while the schema and UI remain proposed.
- Q-10's timing/entry point for opening balances and the correction workflow for an opening balance entered on the wrong customer remain open; D-29 itself is decided and the in-memory tests enforce it.
- The demo-consistency triggers were tested in the in-memory harness but are optional pending D-16. The cleanup pre-check is mandatory even if they are enabled.

---

## 13. Change log

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-04 | Initial proposed production database design: current-state findings, ER diagram, `customers` and `ledger_entries` schema, derived balance view, optional immutability triggers, ledger examples, transaction/integrity rules, index strategy, migration strategy, `LocalDatabase` compatibility analysis, risks/open decisions, and proposed implementation sequence. Design only; no code or database changes. |
| 0.2 | 2026-12-04 | Owner-review refinement. Verified SQLite date normalization and hardened the `transaction_date` check with `typeof` + `GLOB`; fixed the empty-database summary `NULL` with `COALESCE`; expanded atomic demo create/cleanup rules and added optional demo-consistency triggers; expanded the correction/reversal policy and added D-24–D-26; added empty-database, demo-cleanup, rollback, and date test results. Still design only; no code, dependency, migration, or database change. |
| 0.3 | 2026-12-05 | Recorded the owner-approved correction policy: no direct edit/delete; `REVERSAL` for unpaid debt; `ADJUSTMENT` for paid debt, wrong payments, wrong reversals, and wrong adjustments; reason and reference required. Added `corrects_entry_id`, `correction_reason`, and `effect_direction`; the two new entry types; the `idx_ledger_corrects_entry` and `ux_ledger_reversal_per_entry` indexes; and the reversal/adjustment guards. Updated the ER diagram, balance view, worked examples, write path, validation, diagnostic queries, migration lists, API/type analysis, risks, decisions (D-27/D-28), implementation sequence, and in-memory verification, including the `defer_foreign_keys` demo-cleanup fix. Removed the superseded “correction is Open, not part of v1” wording. Policy approved; schema, SQL, and UI remain proposed and unimplemented. No code, dependency, migration, or database change. |
| 0.4 | 2026-12-05 | Integrated the latest owner decisions. **D-26:** both `REVERSAL` and `ADJUSTMENT` use the actual correction date. **D-27:** v1 does not allocate payments to debts; the customer-level reversal check is documented as a temporary technical limitation, not a permanent business rule. **D-28:** an entry with an `ADJUSTMENT` cannot be `REVERSAL`ed; added the check to the reversal guard. **Q-10:** opening balances are corrected with a linked `ADJUSTMENT`; a wrong nominal is never fixed by editing/deleting, and an opening with an adjustment cannot be reversed. Updated the approved-decision table, reversal eligibility rules, adjustment rules, opening-balance section, date rules, invariants, diagnostic queries, migration cases, correction methods, risks, decisions (D-02, D-03, D-25–D-29), open questions, implementation gates, and in-memory verification. Added a documentation-reconciliation note for PRD/ARCHITECTURE/SQLITE-FEASIBILITY. Still design only; no code, dependency, migration, or database change. |
| 0.5 | 2026-12-05 | Finalized **D-29**: an `OPENING_BALANCE` is never reversed directly in v1, even when it has no payment and no adjustment. Restricted `REVERSAL` to `DEBT` in the schema rules and both trigger copies, and added an explicit opening-balance rejection message. Every opening-balance correction is a linked `ADJUSTMENT` with a mandatory reason and the correction date. Updated the entry-type table, reversal eligibility, correction rules, opening-balance section, invariants, diagnostic query 13a, migration verification cases, correction-method descriptions, risks, decisions (D-25, D-28, D-29), open questions, implementation gates, and verification notes. Preserved D-26, D-27, D-28, and Q-10. Still design only; no code, dependency, migration, or database change. |
