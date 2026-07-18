# Frontend Requirements & Architecture

**Update (2026-07-17): the real client-facing app is now built — `client-app/`, against the real `main-api`, not this mock.** Everything below this line describes the `client/` mock and the design decisions behind it, most of which `client-app` carries forward faithfully (Site-level V1 scope, Tea Withering/Blast Furnace device variants, the "not built this round" list is still accurate for `client-app` too). **One explicit override**: the "Tech Stack" section below says "Tailwind + shadcn/ui" — shadcn was eliminated entirely per later explicit user instruction, replaced by a hand-rolled component library ported from this mock's own `client/js/ui.js`/`theme-config.js` design system (used for both `client-app` and, retroactively, `internal-portal/frontend`). See `CLAUDE.md`'s Frontend section and `memory-bank/progress.md`'s 2026-07-17 entry for what was actually built.

Status: **Mock rebuilt for Site level only (2026-07-09).** `client/` now implements: Site Dashboard (home), Device Dashboard (shared shell + Tea Withering/Blast Furnace variants), standalone Alarms page, standalone Process Runs/Batch Comparison page, Reports page. One client (`Assam Tea Estates Pvt Ltd`), one mixed-type site (`Guwahati Factory` — 3 Tea Withering + 2 Blast Furnace devices), logged in as Site Manager. Region/Org dashboards, Admin Panel, Platform Admin/tenant-switching, and Gas Detection are all still unbuilt — deliberately out of scope for this pass (see "Open Items"). Next planned addition, per user instruction: a second client with Region level shipped, reachable via a different login on the same login page.

**Reference input, not a binding spec:** `Meridian_Information_Architecture_v1.1.docx` (user's Downloads folder), "Companion to: Meridian PRD v1.0". Extracted/read 2026-07-09. **This is a rough reference document, not a rulebook to build strictly against.** The actual process is: crude rough-thoughts doc (this IA docx) → implementation + experimentation (the `client/` mock, iterated freely, deviating from the doc whenever building/using it surfaces a better answer) → real, full documentation written only after the MVP is built. Treat everything below as the current working understanding, expected to change as building continues — not as requirements to satisfy exactly. The companion PRD v1.0 is not available either; where this doc or our own decisions fill gaps, it's marked **[placeholder]**.

Last updated: 2026-07-09

## Hierarchy & Terminology (renamed from earlier draft)

`Organisation (Tenant) → Region → Site → Device` — matches PRD §4.2. Renames from the prior draft: Zone → **Region**, Floor → **Site**, Machine → **Device**, Owner role → **Org Admin**. All existing mock code/data (`client/js/mock-data.js` etc.) uses the old names and needs renaming on rebuild.

A **Site is not assumed to be single-machine-type** — a site can run multiple machine types at once (e.g. one facility with both a blast furnace and a gas detection network). This explicitly invalidates the earlier "one machine type per floor" V1 simplification. Site-level views must default to universal KPIs (device count, alarms, uptime) computed across every device regardless of type, then break out per-machine-type detail as stacked sub-sections — not assume the whole page is one type.

## Shipped-Level Model — the most consequential change

**Site level is the only dashboard shipped for every client from day one**, and is the default home/landing level. Region and Organisation level are **on-demand, not default**: early demand is met first with custom calculated reports, then a bespoke per-org dashboard as demand grows, and only then a full standard page rollout. Region/Org level only aggregate Site-level data (no base telemetry of their own), which is why they can be deferred.

**A client's navigation only ever renders the levels actually shipped for them.** A level that hasn't been built for that client doesn't appear at all — not even greyed out. Breadcrumb likewise only shows shipped levels, from whichever is that client's top level down to Device. Within shipped levels, segments above a user's assigned scope render as plain non-clickable text for orientation (e.g. a Site Manager at a client with Region shipped sees their region name in the breadcrumb but can't click it).

**Decided for the mock rebuild:** build to real V1 scope — Site dashboard as the default home, Region/Org present only when explicitly flagged as shipped for that mock client, not universally navigable. This is a materially different assumption than the earlier mock, which rendered all four tiers uniformly.

## Roles (5, not 3+custom)

`Platform Admin, Org Admin, Regional Manager, Site Manager, Operator`. No role is hard-restricted to a single page — access is defined by the resources reachable, not a fixed level.

- **Platform Admin** — new concept not previously designed for. This is a role **inside Meridian itself** for Glance Studios staff: cross-tenant, read-only support access through Meridian's normal dashboard views (not the separate internal onboarding console), plus a "Switch tenant" control in the user menu. No Admin Panel access.
- **Org Admin** — replaces "Owner." Home: Organisation. Drills into all regions/sites/devices in their org.
- **Regional Manager** — Home: Region. Drills into all sites/devices in assigned region(s).
- **Site Manager** — Home: Site. Drills into all devices at assigned site(s).
- **Operator** — Home: Device. Their assigned device(s) only.

## Meridian vs. the Internal Onboarding Console — reconciled

Two related but distinct internal-tooling questions came up across design rounds; both are now resolved the same direction:

1. **Org/Region/Site/Device provisioning** — confirmed separate internal tool (per earlier discussion and IA §1.3). Not self-service, not in Meridian.
2. **Ongoing user management** (invite/edit role/deactivate) — the IA doc's §14 Admin Panel describes this as self-service *inside* Meridian for the top-level client admin. **Overridden per user instruction:** user management stays fully in the internal console too, same as provisioning — nothing user-management-related is client-facing in Meridian.

**Net effect:** the internal console owns *all* write access to org/region/site/device/user data. Meridian (client-facing) is read-only against that metadata everywhere, including inside its own Admin Panel.

## Admin Panel (Meridian-side, scoped down from IA §14)

Per the above, Meridian's Admin Panel is narrower than the source doc specifies:
- ~~Users tab~~ — **removed**. No invite/edit/deactivate in Meridian; that's internal-console-only.
- **Alarm Rules tab** — read-only list of alarm rules per device/machine type within scope (rules authored by Glance Studios in V1). Kept as-is from IA doc — informational only, no conflict.
- **Audit Log tab** — append-only log of exports and admin actions within scope (user, timestamp, scope, action, row count). Kept per user instruction ("show audit logs here").
- **Settings tab** — name, branding/logo, notification channel defaults, scoped to the level (site/region/org). Kept per user instruction ("site based settings or something").

Still sits at whichever level is the top of a client's shipped hierarchy (Site, Region, or Org), reused as one pattern with scope-only variation, gated to the role at that top level (Site Manager / Regional Manager / Org Admin).

## Global Navigation

Different model than the earlier mock's always-expanded org tree sidebar:

- **Left nav = fixed functional links**, not a hierarchy tree: Dashboard (home level), Alarms, Process Runs (hidden only if current scope has zero batch-oriented devices), Reports (Site Manager and above — not Operator), Admin (only the role sitting at the client's top shipped level).
- **Hierarchy navigation happens via**: breadcrumb (shipped levels only, scope-gated clickability), a **hierarchy switcher dropdown** next to the breadcrumb (jump to a sibling region/site/device without going back up — Regional Manager/Org Admin/Platform Admin only), and drilling into cards (region grid → site grid → device grid).
- **Notification bell** — recent alarm events *and* system notices (broader than alarms alone), scoped to the user's access.
- **Global critical alarm banner** — persistent, dismissible-but-recurring, shown at the top of the content area whenever a Critical-severity alarm is active anywhere in the user's scope. Distinct from the bell dropdown; click-through to the alarm.
- **User menu** — name, role badge, tenant name (Platform Admin only), "Switch tenant" (Platform Admin only), Logout.

## Site Dashboard (default home level, V1)

Universal shell + per-machine-type breakdown, not a single reused device-type page:
- Universal KPI strip (device count, devices online, active alarms, site uptime%) computed across all devices regardless of type.
- One per-machine-type KPI block per type present, stacked (single-type sites just show one block) — see machine-type KPI cards below.
- Device grid grouped by type, with filter chips per type actually present ("All", "Tea Withering", "Blast Furnace", "Gas Detection", …).
- Alarm feed (site-scoped, all types).
- Process Runs panel — shown only if the site has ≥1 batch-oriented device.
- Maintenance Windows panel — shown only if the site has ≥1 continuous-monitoring device. Both panels can coexist on a mixed-type site.
- Site trend chart with a machine-type selector when >1 type present — **metrics from different machine types are never overlaid on the same chart** (units/scales aren't comparable).
- CSV export (site-scoped, range + type), audit-logged.

## Device Dashboard — shared shell + 3 machine-type variants

Shared shell (all types): page header, active-alarm banner, time-series widget (multi-select metrics, date range, zoom-aware resolution, hover tooltips), type-specific KPI cards, device-scoped alarm feed, device info panel, CSV export (Site Manager and above, not Operator).

An individual device always belongs to exactly one machine type — the "sites can mix types" rule doesn't apply below Site level.

**Device taxonomy — batch-oriented vs continuous-monitoring.** Drives whether Process Runs (vs Maintenance Windows) applies, at every level from nav visibility down to the device dashboard's own panel.

| Machine Type | Category | KPI Block Cards | Type-specific widgets |
|---|---|---|---|
| Tea Withering | batch-oriented | Batches completed today; batch quality score (avg.) | Batch status card, recipe info panel, batch comparison tool (batch-relative time axis, Site Manager+), process run list |
| Blast Furnace | batch-oriented | Fuel efficiency (avg.); active smelting cycles | Multi-zone temperature view, fuel flow chart, cycle status card, process run list (no recipe/quality fields) |
| Gas Detection **[new]** | continuous-monitoring | Time since last critical alarm; sensors currently in calibration | Live concentration gauges (safe/warning/critical zones, WebSocket-updated), full-width SAFE/WARNING/CRITICAL status strip (largest element on page), real-time WebSocket alarm push banner (bypasses normal polling), maintenance window log (replaces process runs) |

**Gas Detection is entirely new** — doesn't exist in `mock-data-generator` config today. It's safety-critical and continuous-monitoring rather than batch-oriented, so its device dashboard layout is materially different (current-state-first, not history-first, per IA doc). **Exact metric names/units/thresholds are `[placeholder]`** pending the real PRD (TBD-04) — invent plausible ones (e.g. methane ppm, CO ppm) for the mock and flag them clearly as provisional.

## Alarms Page (standalone)

One reusable template at every hierarchy level, scope inherited from where it was opened. Filter bar: severity, status, date range, machine type (only shown when scope has >1 type), site/device filter (only above device level). Sortable alarm table. Acknowledge inline (Site Manager+; Operator view-only). Alarm detail modal: rule definition (metric/condition/threshold/duration), telemetry snapshot at trigger time, full ack/resolution history.

Not yet resolved (deferred earlier, still open): how resolution actually happens — auto-clear vs. manual, on-site — flagged previously in prior conversation, still applicable here.

## Process Runs / Batch Comparison Page (standalone)

Cross-device comparison at Site level and above. Lists only batch-oriented devices — continuous-monitoring devices (Gas Detection) are silently excluded, not shown empty. Not in nav at all for scopes with zero batch-oriented devices. Comparison tool overlays 2+ historical runs on a **batch-relative time axis** (aligned to elapsed time since batch start, not wall-clock) — a chart capability the current mock doesn't have (its multi-line chart plots wall-clock time only).

## Reports Page — client-facing UI widget only, not the Reports Engine

This section is scoped strictly to the Meridian frontend's own Reports page (IA §13): pick one device, pick one date (defaults yesterday), download that device's full raw (not aggregated) day of telemetry as CSV/Excel, audit-logged. Nothing else lives on this page in V1 — no report list, no scheduling, no aggregation.

**This is not the same component as the Reports Engine** (`memory-bank/progress.md` build-order item 10) — a separate backend/data-science service that generates custom aggregated reports per organisation on a schedule (e.g. weekly). The Reports Engine is untouched by anything in the IA doc; it's a different architecture component that likely feeds its own output into this Reports page (or elsewhere) once built, not something this page's narrow V1 scope replaces or forecloses.

## Auth & Session

Real IdP named: Keycloak/Authentik (thin client wrapper in Meridian). No self-service password reset — submits a request that Glance Studios staff action in the internal console; user is notified once done. Session-expiry modal on JWT/refresh-token expiry, prompts re-login without losing current page context.

## Time-series Resolution

Standardized ladder tied to zoom level: **raw → 5-min → hourly → daily**. Replaces the earlier mock's arbitrary 1H/6H/24H/7D fixed-point-count presets — should be redone against this ladder.

## Tech Stack — unchanged, reaffirmed

Nothing in the IA doc contradicts the earlier stack decision: Vite + React + TypeScript, React Router, TanStack Query, Apache ECharts, Tailwind + shadcn/ui, SSE for alarm push. Two separate frontend apps still holds (client-facing Meridian vs. internal console), and the internal console's scope just grew slightly (now also owns ongoing user management, not just provisioning).

## Open Items

- Companion **Meridian PRD v1.0 not available** — proceeding on IA doc text + judgment alone. Revisit auth specifics, export conventions, alarm rule structure, and especially **TBD-04 (exact per-machine-type metric names, including all of Gas Detection's)** if/when the PRD becomes available.
- Gas Detection metrics/thresholds used in any mock are `[placeholder]` until real values exist — not built into the Site-level mock at all this round, deliberately deferred.
- Alarm resolution mechanics (auto vs. manual, on-site process) — the Site-level mock's Alarms page now has a working client-side "Acknowledge" action, but full auto-resolve logic and the on-site question raised in an earlier design round are still open.
- **Not built this round:** Region/Org dashboards, hierarchy switcher, Admin Panel (any tabs), Platform Admin role / tenant-switching, session-expiry modal, real date-range/recipe filters on Alarms and Process Runs pages (both show a "not wired in this mock" note instead).
- **Simplification taken:** the Tea Withering device page's "batch comparison tool" links out to the Process Runs page's comparison tool (pre-filtered to that device) rather than duplicating the chart there — one implementation of the batch-relative overlay chart, not two.
