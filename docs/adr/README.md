# Architecture Decision Records

One file per decision, numbered, never edited after acceptance — superseded by a new one.
The status line is the one part of an accepted ADR that changes — when a later ADR supersedes it.
Format: Context · Decision · Consequences · Status. Keep each under a page.

## Index

Status is copied verbatim from each file's status line.

| Number | Title | Status | File |
|---|---|---|---|
| ADR-0001 | Agency model, not a marketplace | accepted 2026-08-31; partially superseded by ADR-0006 (2026-12-09) | [`0001-agency-model-not-marketplace.md`](0001-agency-model-not-marketplace.md) |
| ADR-0002 | Monorepo with one data layer for web and admin | accepted 2026-08-31 | [`0002-monorepo-shared-data-layer.md`](0002-monorepo-shared-data-layer.md) |
| ADR-0003 | Record events before anything reads them | accepted 2026-08-31 | [`0003-events-before-screens.md`](0003-events-before-screens.md) |
| ADR-0004 | Money as integer cents with the FX rate frozen per deal | accepted 2026-08-31 | [`0004-money-in-cents-frozen-fx.md`](0004-money-in-cents-frozen-fx.md) |
| ADR-0005 | Tasks are files in the repo; one task = one prompt = one PR | accepted 2026-08-31 | [`0005-tasks-as-files-one-task-one-pr.md`](0005-tasks-as-files-one-task-one-pr.md) |
| ADR-0006 | Guide prepayment via Stripe Connect; FA as the guide's agent | accepted 2026-12-09 (tj). Partially supersedes ADR-0001. | [`0006-guide-prepayment-via-connect.md`](0006-guide-prepayment-via-connect.md) |
