# Launch Kit

Make one [profile card](https://composer-launch-kit.loftwah.workers.dev/profile.html), [app icons](https://composer-launch-kit.loftwah.workers.dev/?operation=icons), or the existing complete launch package. Five reusable treatments support exact text alone, a portrait, a banner or both. Inspect actual PNG bytes before deliberate profile adoption. See [profile cards and the local agent command](docs/profile-cards.md).

Prepare app icons and social artwork from a local PNG, JPEG or WebP, inspect the actual encoded outputs, and export a portable ZIP. Processing stays in the browser. No account, upload endpoint, image API, storage binding or analytics service.

`pnpm install --frozen-lockfile`, `pnpm exec playwright install chromium` (one-time browser dependency), `pnpm check`, `pnpm build`, `pnpm dev`. Use Node 22.12 or newer in the Node 22 line and pnpm 12.31.0. Authored strict TypeScript lives in `src/`; build output is readable ES modules in ignored `dist/modules/`. Native canvas PNG encoding, SHA-256 and a bounded ZIP STORE implementation need no runtime packages. Work is sequential and replace/cancel invalidates older results.

The fictional Night Signal sample was generated with Codex's built-in image generation on 23 October 2026. Its prompt and provenance are in `docs/sample.md`. It is independent of all approved Composer/Linkarooie identities. Space Grotesk: Florian Karsten, SIL OFL, licence retained alongside the local font.

## Outputs

16/32/48px favicon PNGs, 180px opaque Apple touch icon, 192/512px ordinary icons, separate opaque 192/512px maskable icons, 1200×630 social PNG, web manifest template, HTML snippet, versioned `launch-kit.json` with source digest/settings/output hashes and installation notes. Original source bytes are excluded. No ICO encoder or SVG input. Portable configuration reopening requires the explicitly selected original image to match its SHA-256. Pixel/PNG repeatability is scoped to the same browser engine/version and font; cross-engine container bytes are not promised.

Inspect `head.html` before merging and set its absolute deployed social-image URL. Review manifest scope/start_url against the intended app. Export requested, imported, applied, deployed and served inspection are distinct states. Package creation does not certify installability or native platform unfurls.

## Composer

An explicit Continue action downloads the ZIP and opens Composer's `/init/launch-kit` review. Select the local ZIP there; no original image is transferred automatically. Supported package validation is mirrored from the reviewed strict TypeScript contract; each application commits its own copy and release. Adopt selected fields into a separate local app draft, download its adoption record, then use the existing reviewed app-creation command. Existing owner projects are never overwritten. See Composer's current instructions for the actual supported target and release gates.

## Public origin

The standalone editor is served from `https://composer-launch-kit.loftwah.workers.dev/`, the supported public origin. Its public pages self-canonicalise there; `robots.txt` points at the matching `sitemap.xml`. No custom domain is configured for this deployment.

## Local checks and release

Use `pnpm check:types` for a fast check while editing. The strict TypeScript project also rejects unused locals and parameters, so `pnpm lint` runs the same check. Use `pnpm format:check` to find formatting differences without changing files. `pnpm check` runs the compiler check once, checks formatting and then builds and tests the editor.

Run `pnpm dev` for the local editor on port 4393. Run `pnpm generate-types` to check both configuration files and `pnpm build` for the production Build Output. Preview the upload with `pnpm exec cf deploy --mode production --prebuilt --no-provision --dry-run`. The pinned cf CLI owns development, build and upload. Wrangler bundles the static files from `dist`. The guard checks the generated production account, Worker settings and every packaged file against the tested build. To roll back a release, revert its source on main and run the same guarded release from the reviewed revert.

`pnpm deploy` requires a clean reviewed pushed main and the exact configured existing account. It runs audit and `pnpm check` (which builds inside `pnpm test`) once, reuses that exact checked tree only while its recorded manifest still matches, uploads the static assets, then verifies the served build identity and exact asset bytes. No GitHub Actions. The tool uses Workers static assets without a Worker script, database, bucket, queue, scheduled job or image processing service. Existing account costs remain independent.

Qualification-to-live time is recorded in a redacted `release-timing/v1` receipt under ignored `.release/timing/`. A run at or over 300 seconds still completes, then opens or updates one deduplicated `[DELIVERY SLA]` issue; a failed GitHub write is queued and never shown as delivered. Set `LAUNCH_KIT_FIRST_EDIT_AT` to an exact UTC `date -u +%Y-%m-%dT%H:%M:%SZ` value to add the opt-in first-edit gap. `node scripts/release-watchdog.mjs --repo loftwah/app-composer-launch-kit --check-stuck --retry-pending` reports stale runs and retries queued alerts.

[Security](SECURITY.md) · [Accessibility](ACCESSIBILITY.md) · [Contributing](CONTRIBUTING.md)

### Check a published card

In the package section, open **Get HTML for your site**. Enter the full public HTTPS page address. Include a trailing slash for a directory. The tags point to the folder containing that page. Put the PNGs and manifest there, check the manifest scope and copy the tags into the page head. The downloaded ZIP keeps its portable template.

To check an earlier release, reopen its full ZIP and enter the page address under **Is the saved card live?** You can do this without the source artwork. Link Check receives the page address, expected image address and SHA-256 fingerprint when you follow the link. Choose **Inspect page** to run the comparison. Recompression changes the bytes. A match describes the file Link Check fetched at that time. A social platform may still show an older copy.
