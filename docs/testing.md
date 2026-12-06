# Testing and release verification

Use Node.js 22 and the committed `package-lock.json`. Run tests as an ordinary user against disposable synthetic fixtures. A source build, container health, HTTP reachability and authenticated end-to-end behavior are separate checks.

## Static, unit/API, Python and font checks

```bash
npm ci
npm run check
python3 -B -m unittest discover -s tests -p 'test_*.py'
python3 -B -m unittest discover -s tests/server -p 'test_*.py'
python3 -B scripts/check-font-assets.py
npm audit --omit=dev --audit-level=high
git diff --check
```

`npm run check` runs both TypeScript projects, Vitest and the Vite/server production build. It does not run Python, browser or container checks. Both Python discovery roots are required; permission tests must run without root privileges. Python `-B` avoids disposable bytecode caches.

The latest verified v0.2.2 source baseline contains 28 Vitest files / 410 passing tests, 20 passing top-level Python tests and 24 passing server Python tests. Both TypeScript projects and the production build passed. Record the exact source revision and actual results whenever these checks are repeated; counts are evidence, not a reason to skip or weaken tests.

Vitest covers authentication/roles/origin, session expiry and the expiry index, schema 1→2 migration, dual-address validation and legacy compatibility, SSRF/CIDR/IPv6 boundaries, security/cache headers, static traversal rejection, same-service health-check coalescing, bounded import target deduplication, atomic import rollback, directory ordering, request/session locks and administrator-only export/import round-trips (including internal-only and ungrouped services).

The font audit verifies six families and sixteen source WOFF2 assets (26,589,976 bytes), their pinned hashes, licenses and declared Unicode ranges. Optional `--binary` and `--source-dir` checks validate binary cmap/names/weight and pinned upstream sources; they require the documented additional tooling/source files. The normal audit alone does not claim those optional checks ran. Production emits fourteen external WOFF2 files and embeds two small extended shards in CSS; final-image checks must decode and hash those data URLs as well. See [font provenance and commands](homepage-fonts.md).

## Chromium baseline

```bash
npx playwright install --with-deps chromium
E2E_ARTIFACT_ROOT=artifacts/baseline npm run test:e2e
```

`playwright.config.ts` owns loopback port 4173, rebuilds the checkout and starts a disposable memory-database server. One worker avoids shared fixture races. `PLAYWRIGHT_CHROMIUM_PATH` may select an installed compatible Chromium; otherwise Playwright uses its managed browser. The baseline excludes `audit-ui.spec.ts`.

Browser suites cover:

- `panel.spec.ts`, `website-navigation.spec.ts` and `overview.spec.ts`: authentication, management routes, services/groups, exact form labels, native dialogs, keyboard focus, themes, favorites, command search, dual-address navigation and fallback, 320px layouts and large text.
- `home-font-settings.spec.ts`: all six presets, real font loading, preview/save/persistence, operator/viewer boundaries, authentication cache, interface-wide scope, loading failure and retry, narrow layouts and enlarged text.
- `home-schedule.spec.ts` and `tasks.spec.ts`: embedded schedules, task-center navigation, demo/unconfigured/live states, freshness, errors and unknown execution evidence.
- `auth-error.spec.ts`, `auth-validation.spec.ts` and `login-username.spec.ts`: the shared 10-second pre-login deadline, retryable failures, proxy-origin errors, exact passwords, input normalization and optional login aliases.
- `integrations.spec.ts`: read-only adapters, bounded responses, stale/failure/unconfigured states and role boundaries.

Form help belongs outside the associated `label`; `aria-describedby` links each input to its help text. Address and sorting controls must retain their exact accessible names, distinct accessible descriptions, 16px input text and principal control sizes of at least 44px.

## Independent Chromium and Firefox audit

```bash
npx playwright install --with-deps chromium firefox
chromium_path=$(node -e 'console.log(require("@playwright/test").chromium.executablePath())')
E2E_ARTIFACT_ROOT=artifacts/audit \
  PLAYWRIGHT_CHROMIUM_PATH="$chromium_path" \
  npx playwright test --config playwright.audit-ui.config.ts
E2E_ARTIFACT_ROOT=artifacts/audit \
  AUDIT_BROWSER=firefox AUDIT_REUSE_BUILD=true \
  npx playwright test --config playwright.audit-ui.config.ts
```

The audit owns loopback port 4274 and a separate memory database/build. It runs `audit-ui.spec.ts`, `home-schedule.spec.ts` and `home-font-settings.spec.ts`. Run engines sequentially. Reuse a build only when it matches the exact source under test; source changes require rebuilding.

Coverage includes isolated real CRUD/import rollback, roles, session/request ordering, failure versus empty data, native dialogs/drawers, route focus, keyboard, reduced motion, both themes, 320px layouts, 200% text, uninterrupted long names and bounded capacity fixtures. Font checks distinguish a CSS family string from an actual loaded/rendered face. Firefox evidence does not claim Chromium's per-node platform-font inspection.

Current suite discovery finds 81 baseline cases across ten files and 92 audit cases across three files. These are discovery counts, not passing browser-test counts; the current source checks did not execute a browser engine. Browser test discovery/typechecking is not browser execution. Historical browser acceptance predates later source changes; rerun the current checkout before claiming current browser acceptance. If browser engines are unavailable, report that limit explicitly. A successful Chromium baseline does not imply the independent audit or Firefox passed.

## Container build and backup/restore smoke

```bash
docker build --build-arg APP_VERSION=0.2.2 -t nexus-panel:0.2.2 .
LOGIN_USERNAME= LOGIN_USER_ID= bash scripts/compose-smoke.sh nexus-panel:0.2.2
bash scripts/package-release.sh release
```

Container build and disposable Compose smoke/backup-restore checks have passed for the v0.2.2 baseline. Rebuild and rerun them for the final release source. `compose-smoke.sh` creates isolated projects/volumes and synthetic credentials. It verifies anonymous protection, administrator bootstrap/password login, directory and explicit health checks, default font and `xing`/`brush` persistence, restart, whole-volume backup/new-volume restore, safe unconfigured defaults and explicit demo mode. Its `down -v` cleanup applies only to temporary projects.

Packaging tests use a synthetic Docker CLI to verify archive layout, complete documentation, licenses, image naming, checksum generation and failure cleanup; they do not prove a real image was exported. Inspect the real archive separately. The tag-triggered `.github/workflows/release.yml` workflow validates versions, runs the baseline Chromium suite and source checks, builds and smoke-tests the image, then packages it with `docs/releases/v0.2.2.md` as release notes. The independent browser audit remains a separate gate.

For an existing installation, preserve the Compose project, volume, private environment, input mounts and resource/security limits. Take a consistent private backup, compare schema/integrity and expected data/settings before and after upgrade, verify Docker health and version, then test authenticated reads and served HTML/JS/CSS/font assets. Anonymous protected reads must return 401. See [deployment and recovery](deployment.md).

## Verification boundaries and evidence handling

Record actual test counts, failures, runtime/browser versions and source identity. Keep reports, screenshots/traces, temporary databases, private configurations and deployment-specific backups out of source control and release bundles. Clean only the current task's disposable resources.

Fixture or short-run success does not prove physical-device/remote-client acceptance, long-term capacity, complete task coverage, external-job execution or universal credential detection. API health does not prove an upstream service or scheduled job succeeded. Never describe a test as passed based only on discovery, a prior build or a healthy deployed process.
