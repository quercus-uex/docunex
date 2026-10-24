# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

DocUNEx prepares the paperwork for research-staff procedures (*trámites*) at the Universidad de
Extremadura (every entity carries `userId`; meant to be offered to UEx staff): upload documents and personal
data once, keep a catalog of CV merits, and generate the files to register in RedSara. Procedure kinds
(`PROCEDURE_KINDS` in `shared/src/procedures.ts`):

- `pci_application`: application for a PCI position: one numbered PDF (Annex III + CV + index sheet +
  separators + stamped supporting documents) that fits RedSara's 10 MB limit.
- `contract_formalization`: documentation to formalize the contract once selected: filled forms
  (formalization request, UEx degree authorization, incompatibility declaration, administrative data form nº
  11, Modelo 145) plus the user's documents, split into up to 5 files (signed request bundle, unsigned
  declaration, untouched electronic originals).

**Code is in English, UI text, comments and error messages are in Spanish.** Keep that split.

`PLAN.md` (implementation plan, authoritative over `PROPUESTA.md`) and `referencias/` (official templates and
instructions; `referencias/contratacion/` holds the contract forms) exist locally but are gitignored. Section
references like `§8` in code comments point to `PLAN.md`.

## Commands

Requires Node ≥ 24.11, pnpm 12, and PostgreSQL 18 (`pnpm db:up` via docker compose; it creates both the
`docunex` and `docunex_test` databases). Copy `apps/api/.env.example` to `apps/api/.env` first.

```bash
pnpm dev              # builds packages/shared + templates, then runs API (:3000), web (:5173) and package watchers
pnpm test             # unit tests in all packages (Vitest)
pnpm test:e2e         # API e2e tests against docunex_test (needs pnpm db:up)
pnpm typecheck
pnpm lint             # oxlint
pnpm format           # prettier (format:check to verify)
pnpm templates:preview  # renders sample PDFs into packages/templates/preview/
pnpm user:create      # create a user or reset a password
pnpm feedback:list    # read "¿Algo no funciona?" messages
pnpm storage:encrypt  # encrypt stored files in place (after enabling/rotating STORAGE_ENCRYPTION_KEY)
pnpm backup / pnpm restore <dir>   # scripts/backup.sh, scripts/restore.sh (see docs/despliegue.md)
```

Single test file / test name (run inside the package):

```bash
pnpm --filter @docunex/shared exec vitest run src/numbering.spec.ts
pnpm --filter @docunex/api exec vitest run src/pdf/pdf.spec.ts -t "name"
pnpm --filter @docunex/api exec vitest run --config vitest.config.e2e.ts test/merits.e2e-spec.ts
```

The API consumes `@docunex/shared` and `@docunex/templates` from their compiled `dist/`, so after changing
those packages outside `pnpm dev`, run `pnpm build:packages` before testing/typechecking the API. The web app
(Vite) resolves them from source via the `source` export condition.

Migrations: `pnpm --filter @docunex/api migration:generate src/database/migrations/<Name>`, then register the
class in `apps/api/src/database/migrations/index.ts`. Pending migrations run automatically on API startup
(`migrationsRun: true`; `synchronize` is off). New entities must be added to
`apps/api/src/database/entities.ts`.

## Architecture

pnpm monorepo, all ESM, TypeScript 6 strict (NestJS 12 CLI requires `~6.0`, not 7). In the API, relative
imports must use the `.js` extension.

- `packages/shared` — pure functions and Zod schemas shared by API and web: DTO schemas, the **merit catalog**
  (`merits/catalog.ts`, `cv-sections.ts`, `fields.ts`), validation rules (`validation.ts`), `DOC_nn`
  numbering (`numbering.ts`). Field builders (`text`, `date`, `select`, `onlyIf`…) produce both the Zod
  schema and UI metadata, so the web forms and API validation come from one definition. A merit *type* maps
  to its CV section via `cvSection(data)` (e.g. `article` → 4.c.3.a/b depending on `indexed`). Procedures:
  `procedures.ts` (kinds, statuses, DTOs, per-kind `data` schemas and document *slots*),
  `procedures/contract.ts` (contract requirements depend on the situation: `contractRequirements`,
  `formalizationChecklist`, `planContractFiles`), `procedures/contract-validation.ts`, `validation.ts` (PCI
  rules), `business-days.ts` (deadlines in *días hábiles*), `registry.ts` (RedSara destination per kind).
- `packages/templates` — `@react-pdf/renderer` components replicating the official templates (Annex III, CV,
  index sheet, separators; contract request, degree authorization, declaration in `contract/`), fed by typed
  models (`models.ts`, `cv/model.ts`, `contract/models.ts` built by `buildContractForms`), not entities. The
  administrative-data form and Modelo 145 are filled by drawing text over the official PDFs
  (`assets/forms/`, `official/overlay.ts`, pdf-lib + fontkit) with calibrated coordinates. The main entry is
  browser-safe (used for live previews in the web app); `@docunex/templates/node` exposes render wrappers for
  the API.
- `apps/api` — NestJS + TypeORM (snake_case naming strategy) + pg-boss.
  - A global `SessionGuard` requires a JWT session cookie on every route; opt out with `@Public()`. Global
    prefix `/api`. Request bodies are validated with `ZodValidationPipe` using schemas from `shared`.
    The JWT carries `ver`, checked against `users.session_version` (password change/reset bumps it).
  - Accounts (`auth/`, `account/`, `mail/`): sign-up limited to `ALLOWED_EMAIL_DOMAINS` with email
    verification, password reset, optional OIDC SSO (`OIDC_*`), in-memory rate limiting
    (`RateLimitService`, per process; set `TRUST_PROXY` behind a proxy). Responses never reveal
    whether an email exists. `MailService` sends via `SMTP_URL`; without it, it logs in development
    and keeps an `outbox` in tests. `GET /account/export` (zip) and `DELETE /account`: **every new
    user-owned table needs `ON DELETE CASCADE` and an entry in `AccountService.export`.**
  - Storage files are encrypted at rest (AES-256-GCM chunks, `storage/encryption.ts`) when
    `STORAGE_ENCRYPTION_KEY` is set (required in production); plaintext legacy files stay readable.
    Use only `StorageService`'s API.
  - `PROCESS_ROLE=all|api|worker`: `api` only enqueues; job processors and startup backfills run only
    where `jobs.processesJobs` is true. Generation progress crosses processes through Postgres
    LISTEN/NOTIFY (`PgNotifications`). In production the API also serves `apps/web/dist` with helmet
    security headers (CSP in `http/security.ts`: keep it in sync with what the web needs).
  - `JobsService` wraps pg-boss (schema `pgboss`, same DB). Queues have no retries: processors catch their own
    errors and record them on the entity status. Workers register in `onApplicationBootstrap` and run in the
    API process.
  - Upload flow: `documents` stores the original via `StorageService` (local FS under `STORAGE_DIR`), then the
    `document.normalize` job converts PDF/images to a normalized PDF (`status: processing → ready|error`) and
    analyzes it: `analyzeDocument` (`shared/src/document-analysis.ts`, regex scoring over the text of the first
    pages plus filename hints; text-less PDFs and images go through offline OCR in `documents/ocr.ts`,
    tesseract.js + bundled Spanish data) → `documents.analysis`, plus `fingerprint` (sha256 of
    `contentFingerprint`) to spot other versions. **DocUNEx suggests, the user accepts**: the DTO exposes
    `suggestion` (`documentSuggestion`, null once `reviewed_at` is set by any `PATCH` or
    `POST /documents/:id/suggestion/dismiss`), `detected` (NSS/DNI/expiry read in the text, checked
    against the profile and dates by validation) and `newerVersionId` (`newerVersions` over all the
    user's documents). Identity documents get `expiresAt` (validation warns when expired or expiring).
    `combine=true` merges several images/PDFs into one document inside the request. Nothing is
    applied automatically, and contract slots start empty (the web proposes `slotCandidates`). Startup
    backfills authenticity/analysis for older documents.
  - Merits can be imported from a FECYT CVN (`merits/cvn/`: CVN-XML in the PDF's `/Info /CVN-XML`,
    codes in `cvn-codes.ts`): `POST /merits/import/cvn` only returns proposals (`proposeMerit` in
    `shared/src/merits/import.ts`), `POST /merits/bulk` creates the accepted ones.
  - Small modules: `feedback/` ("¿Algo no funciona?", emailed to `SUPPORT_EMAIL`), `preferences/`
    (per-user UI preferences such as the dismissed welcome card).
  - Procedures (`procedures/`): one `procedures` table with `kind` and a `data` jsonb validated by the kind's
    schema; documents go in `procedure_documents` by `slot` (`requirements` for PCI; `identity`,
    `work_history`… for contracts); merits only for PCI.
  - Generation flow (`generation/`): `procedure.generate` job (concurrency 1) → `SnapshotService` freezes
    profile/merits/documents into `packages.snapshot` (a union by `kind`) → `validateSnapshot` → per kind:
    PCI `assembleWithinLimit` (render templates, assign `DOC_nn`, iterate index pagination until stable,
    merge with pdf-lib, stamp pages, write outlines; recompress images with mupdf/sharp if over the size
    target) + `checkPackage` self-check; contract `assembleContract` (fill forms, merge copies with
    `fitWithinLimit`, keep electronic originals byte-for-byte) → store each file in `package_files` and move
    the procedure to `generated`. Progress is pushed over SSE via the in-process `GenerationEvents` subject.
    Files are served at `/packages/:id/files/:index` and all together at `/packages/:id/zip`.
  - Procedure states: `draft → generated → registered → closed`. `registered`/`closed` are read-only.
    Each package keeps its own snapshot, so later edits don't change generated output.
  - E2E tests (`test/support/app.ts`) boot the full `AppModule`, truncate `users` (cascades), and use
    `loginAs` / `waitFor` helpers for authenticated agents and background jobs. They run serially.
- `apps/web` — React 19 SPA with Vite, Mantine, TanStack Query, react-hook-form + Zod resolvers, react-router.
  Each feature folder has an `api.ts` using the `api()` fetch wrapper (`src/api/client.ts`); Vite proxies
  `/api` to the API. The procedure wizard is `src/procedures/ProcedurePage.tsx`; its steps come from
  `src/procedures/kinds.tsx` (kind-specific steps in `pci/` and `contract/`, then the common review and
  submit steps in `steps/`; document slots use the checklist in `checklist/`, which proposes candidates
  with `slotCandidates` instead of filling slots silently). The FAQ in `src/help/faq.tsx` describes
  app behaviour and is shown per wizard step: update it when behaviour changes. To add a procedure kind: shared kind + data schema + slots +
  validation, an API snapshot/assembler branch, and its web steps.

## Conventions

- Prettier: single quotes, trailing commas, 100-char lines. oxlint forbids `any` (use a targeted
  `oxlint-disable-next-line` with justification if unavoidable).
- Env vars are validated with Zod in `apps/api/src/config/env.ts`; add new ones there.
