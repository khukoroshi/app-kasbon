# AGENTS.md — Warung Kasbon

Instructions for AI coding agents working in this repository. Read this file before changing code. If a task conflicts with these rules, stop and ask the project owner.

## 1. Project Overview

Warung Kasbon is a bookkeeping application for a small family warung (shop). Its core purpose is to record customer credit purchases (**kasbon**), payments, and outstanding balances accurately. The long-term goal is to support related operational work such as inventory, expenses, and reporting.

The project also serves as:

- a real tool for the owner's family shop,
- a learning project for a beginner/intermediate developer,
- a portfolio project,
- a possible foundation for a future product.

The owner uses AI agents but wants to understand changes, commands, and decisions rather than blindly accepting generated work.

**Current state:** This is an early prototype. The UI and basic debt/payment flows exist, but durable local persistence is not implemented, sync is unsafe, and there are no automated tests. Do not describe planned or approved features as already implemented. Verify behavior in source code before making claims.

## 2. Repository Structure

This repository contains **two independent projects**. There is no root `package.json`, no root lockfile, and no pnpm workspace that installs both together.

```text
.
├── AGENTS.md                  # This file
├── README.md                  # Project overview; partly aspirational, verify against code
├── .gitignore
├── .npmrc
├── docs/                      # Project documentation (see §4)
│   ├── PROGRESS.md            # Status, roadmap, known issues
│   ├── PRD.md                 # Product requirements (Draft v0.1)
│   ├── ARCHITECTURE.md        # Current and target architecture
│   └── adr/ADR-001-local-storage.md
├── backend/                   # Node.js + TypeScript REST API
│   ├── src/
│   │   ├── server.ts          # Express entry point and routes
│   │   ├── config/database.ts # SQLite connection, schema creation, query helpers
│   │   ├── controllers/       # Request handlers (sync, dashboard summary)
│   │   ├── services/          # Sync business logic
│   │   └── types/             # Backend TypeScript models
│   ├── data/warung_cloud.db   # SQLite database file (currently tracked by Git)
│   ├── package.json
│   ├── pnpm-lock.yaml
│   ├── pnpm-workspace.yaml    # Build-permission settings only; not a workspace definition
│   └── tsconfig.json
└── mobile/                    # Expo / React Native app
    ├── App.tsx                # Root component, app state, custom screen switch
    ├── index.js               # registerRootComponent(App)
    ├── app.json               # Expo configuration
    ├── src/
    │   ├── components/        # FastNumpad, QuickChips
    │   ├── database/          # LocalDatabase (currently in-memory; see §3)
    │   ├── screens/           # Dashboard, QuickDebt, Payment
    │   ├── services/          # Sync client and WhatsApp helpers
    │   └── types/             # Mobile TypeScript models
    ├── package.json
    ├── pnpm-lock.yaml
    └── tsconfig.json
```

The `docs/` directory exists and is the home for project documentation. There are no native `android/` or `ios/` directories; this is an Expo managed-workflow project.

## 3. Technology Stack

### Verified existing stack

| Area | Technology |
|---|---|
| Package manager | pnpm, with separate lockfiles in `mobile/` and `backend/` |
| Mobile framework | Expo SDK 58 (`expo ~58.1.0`), React Native 0.88.1 |
| Mobile language | TypeScript (`strict: true`) |
| Mobile UI | React Native components and `StyleSheet`; no UI kit |
| Navigation | Custom state-based screen switch in `App.tsx`; no navigation library |
| State management | React `useState` and prop passing; no global state library |
| Web support | `react-dom` and `react-native-web`; no custom Metro config yet |
| Backend | Node.js + TypeScript, Express 4 |
| Backend database | SQLite via `sqlite3` |
| Backend security | No authentication; CORS is currently open |
| Tests / lint / format | No test, lint, or format scripts or configuration files exist |

### Current implementation status (verify before relying)

| Topic | Current status |
|---|---|
| Local persistence | **Not implemented.** `mobile/src/database/sqlite.ts` uses in-memory `Map` objects. Data is lost on app reload/process kill and Web refresh. |
| `expo-sqlite` | **Not installed.** It is the approved local persistence technology, not an implemented dependency. |
| Demo data | Currently seeded automatically when the in-memory store is empty. Approved direction is opt-in only. |
| Sync | Prototype/manual client exists but is unsafe and unverified. Approved direction is to keep sync disabled/gated. |
| Authentication | None in the backend. |
| Type checking | Run it per project. Verified 2026-12-01 at `ca9e556`: backend passes; mobile fails at `App.tsx:83` (`StatusBar` rejects `backgroundColor`). Re-check before relying on it. |

### Supported platforms

- **Android:** primary operational platform, tested through Expo Go.
- **Web:** supporting platform for development, demo, and portfolio use.
- **iOS:** scripts exist, but iOS is not the primary target and has not been verified.

## 4. Project Documentation

Project documentation lives in `docs/`. Read the documents relevant to the task before changing code.

### Existing documents

| Document | Role |
|---|---|
| [`docs/PROGRESS.md`](docs/PROGRESS.md) | Single source of truth for current status, completed tasks, known issues, blockers, and roadmap. Read it before planning work. |
| [`docs/PRD.md`](docs/PRD.md) | Product requirements, MVP scope, business rules, and open questions. **Status: Draft v0.1** until the owner approves it; proposed and open items are not final. |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Current and target architecture, data flows, security, testing, constraints, and open architecture questions. It separates Current/Approved/Target/Proposed/Open. |
| [`docs/adr/ADR-001-local-storage.md`](docs/adr/ADR-001-local-storage.md) | **Accepted** architecture decision for local storage, ledger, integer money, demo data, and sync gating. An ADR records a decision, not proof of implementation. |

`README.md` exists, but parts of it describe intended behavior (for example, automatic sync and a SQLite client) that the code does not implement. Treat the README as aspirational until verified.

### Planned or optional documents

Do not claim these exist until they are created:

- `docs/API.md` — backend endpoints and contracts.
- `docs/DATABASE.md` — schema, relationships, migrations, and data rules.
- `docs/AI-WORKFLOW.md` — how agents and the owner collaborate.
- `docs/PRODUCT.md` or `docs/DESIGN.md` — product/design decisions, if needed.

Do not duplicate detailed content across documents. Update the document that owns the topic. Do not create unrelated documentation during a scoped task.

## 5. Approved Architecture Decisions

These are **approved direction**, not proof of implementation. Verify the code before saying a decision is already implemented.

- **Local persistence:** `expo-sqlite` is the approved local persistence technology. It is not installed or implemented yet.
- **Primary platform:** Android is the primary operational platform.
- **Supporting platform:** Web supports development, demos, and portfolio use.
- **Behavior:** Offline-first is the intended application behavior.
- **API preservation:** Preserve the existing `LocalDatabase` API where practical to minimize screen changes.
- **Data access:** Raw SQL is preferred for now. No ORM has been approved.
- **Schema changes:** Use versioned database migrations.
- **Balances:** Customer balances should be derived from ledger transactions.
- **Money:** Store money as integer rupiah.
- **Opening balances:** Represent an opening balance as a dedicated ledger entry.
- **Overpayment:** Reject overpayment for the initial version.
- **Demo data:** Demo data is opt-in, not automatically inserted whenever the database is empty.
- **Sync:** Sync is disabled/gated until local persistence and backend correctness/security are addressed.

**Important:** Web SQLite compatibility and configuration must be verified against the actual project before implementation. Do not assume the current Web setup is sufficient.

## 6. Development Principles

- Prefer simple, maintainable solutions over clever or speculative ones.
- Avoid premature complexity. Do not design future modules before they are approved.
- Do not add features outside the approved task scope.
- Do not introduce unnecessary dependencies. Ask before adding any dependency.
- Preserve existing architecture where reasonable; do not rewrite unrelated code.
- Implement incrementally, in small verifiable steps.
- Protect data integrity and financial correctness above convenience.
- Never silently discard, overwrite, or reset user data.
- Do not use demo data as if it were real business data.
- Do not claim a feature is complete without verification.
- When something cannot be verified, say so clearly and label it unknown.

## 7. AI Agent Task Workflow

For every approved task:

1. Read this file, the task, the relevant documents in §4, and the relevant source files.
2. Check `git status` before making changes.
3. Identify assumptions, dependencies, risks, and the exact scope.
4. Explain the proposed plan when the task is complex or risky.
5. Implement only the approved task.
6. Run appropriate verification.
7. Review the complete diff.
8. Update relevant documentation if the task changes behavior, architecture, commands, configuration, API contracts, schema, or progress.
9. Commit the completed task according to §13.
10. Report the result to the owner.

For substantial tasks involving architecture, database changes, authentication, data migration, sync, security, or financial logic, present a plan and wait for owner review before implementing.

If the task is ambiguous, stop and ask. Do not guess at business rules.

## 8. Beginner-Friendly Mentoring

The owner wants to learn, not only receive generated code.

- Explain important technical decisions in clear language.
- Explain unfamiliar terminal commands before running them, especially commands that modify files, dependencies, Git state, databases, or system configuration.
- Prefer familiar, safe commands.
- Avoid chaining many unfamiliar commands into one opaque command.
- Explain what verification commands check and what their results mean.
- Point out what the owner should review.
- Do not overwhelm with detail, but do not hide important risks.
- When a change has trade-offs, state them plainly.

## 9. Financial Data Integrity

Treat kasbon, payments, balances, and future financial records as sensitive operational data.

- Preserve financial correctness.
- Do not use floating-point calculations for monetary storage. Use integer rupiah according to the approved architecture.
- Validate amounts, transaction types, and required fields.
- Prevent invalid payments and overpayment according to approved business rules.
- Use database transactions when multiple related operations must succeed or fail together.
- Do not delete financial history without explicit owner approval.
- Prefer auditable corrections (for example, reversals) over silently modifying or deleting historical records.
- Do not use real customer data in tests, examples, logs, screenshots, or documentation.
- Never claim bookkeeping data is safe without verifying persistence and backup behavior.
- Do not invent additional business rules without owner approval.

The existing backend schema uses `REAL` for amounts and recomputes balances. Do not extend that pattern into new work; the approved direction is integer rupiah and ledger-derived balances. Do not change the backend without an approved task.

## 10. Database and Migration Safety

For database-related tasks:

- Inspect the existing database implementation first.
- Never reset, drop, truncate, or delete user data without explicit approval.
- Do not create destructive migrations.
- Use versioned migrations and explain the versioning approach.
- Consider migration safety and rollback/recovery implications.
- Explain database changes in beginner-friendly language.
- Verify migrations against the intended environment.
- Do not assume test data is disposable unless the owner has explicitly established that.
- Be careful with `backend/data/warung_cloud.db`: it is currently tracked by Git and may contain data. Do not reset, delete, overwrite, or rewrite it without approval.
- Backend `pnpm dev` and `pnpm start` open the SQLite database and run schema initialization. Explain this before running them, and do not point them at real data without approval.

## 11. Security and Privacy

- Never expose secrets or credentials.
- Never read `.env` contents unless explicitly necessary and approved.
- Never commit secrets.
- Avoid logging sensitive customer or financial information.
- Verify authentication and authorization before exposing protected endpoints.
- Do not open services to external interfaces or modify network/security configuration without explicit approval.
- Treat CORS, authentication, authorization, and sync security as important.
- Avoid using real customer data in screenshots or test fixtures.
- The current backend has no authentication and uses open CORS. Do not assume it is safe to expose beyond a trusted local environment.

## 12. Testing and Verification

- Discover available scripts before assuming a test command exists.
- Run verification relevant to the task.
- Prefer targeted checks first, then broader verification when practical.
- Report every command executed and its outcome.
- Never claim tests passed if they were not run.
- Clearly distinguish automated tests, static checks, manual testing, and unverified assumptions.
- For platform-related changes, verify the affected platform when practical (Android and/or Web).

### Verified commands in this repository

Run commands from the relevant subdirectory.

| Command | Purpose | Side effects / notes |
|---|---|---|
| `pnpm install` | Install dependencies | Modifies `node_modules` and possibly the lockfile. Ask before running. |
| `pnpm start` (mobile) | Start Expo/Metro | Long-running; writes `.expo` cache; serves the app. |
| `pnpm android` (mobile) | Start Expo targeting Android | Same as above; requires a device/emulator or Expo Go. |
| `pnpm web` (mobile) | Start Expo targeting Web | Same as above; Web SQLite configuration is not yet set up. |
| `pnpm dev` (backend) | Start API with `tsx watch` | Opens/creates the SQLite database and initializes schema. Explain before running. |
| `pnpm build` (backend) | Compile TypeScript to `dist/` | Writes build output. |
| `pnpm start` (backend) | Run compiled server | Requires a prior build; opens the SQLite database. |
| `pnpm exec tsc --noEmit` (either project) | Type-check without emitting files | Use for verification; report the result honestly. |

There are currently **no** `test`, `lint`, or `format` scripts. Do not invent them. If a task requires them, propose adding the tooling as a separate approved task.

## 13. Git Workflow — Mandatory

Use a task-based Git checkpoint for every approved task.

Before starting:

- Check `git status`.
- The working tree must be clean.
- If pre-existing changes exist, stop and report them. Do not overwrite, discard, stash, or commit them without approval.

While working:

- Work only within the approved task scope.
- Review the complete diff before staging.
- Stage only files related to the current task.
- Commit each completed and verified task separately.
- Use a clear Conventional Commit-style message where practical, for example:
  - `docs: add project instructions for AI agents`
  - `fix(mobile): correct payment balance calculation`
  - `feat(backend): validate sync payloads`
- Do not push automatically.
- Do not use `git reset --hard`, `git clean`, `git commit --amend`, or history rewriting without explicit approval.
- If verification fails, do not commit an incomplete or failing task. Report the failure and the smallest next step.
- After a successful commit, report the commit hash and message.

## 14. Documentation Maintenance

- Update documentation when a task changes architecture, behavior, commands, configuration, API contracts, schema, or project progress.
- Keep `docs/PROGRESS.md` current when tasks, status, risks, blockers, or roadmap change.
- Keep `docs/PRD.md` in **Draft** until the owner explicitly approves it; do not present proposed or open items as approved.
- Record architecture changes in `docs/ARCHITECTURE.md`. Approved decisions belong in an ADR; do not silently change ADR-001.
- Keep documentation accurate to the implementation.
- Distinguish implemented features from planned features.
- Avoid creating duplicate or conflicting documentation.
- Do not invent API endpoints, scripts, schemas, features, or decisions.
- Do not create unrelated documentation files during a scoped task.

## 15. Scope and Approval

Agents must not independently:

- implement unrelated features,
- perform broad refactors,
- change architecture decisions,
- add or remove dependencies outside the task scope,
- modify deployment or production infrastructure,
- enable cloud sync,
- perform destructive data operations,
- change business rules,
- push changes to the remote,
- rewrite Git history.

Ask the project owner for approval when a task requires any of these actions. When in doubt, stop and ask rather than guessing.
