# Can the controls change an icon?

[Open Launch Kit](https://composer-launch-kit.loftwah.workers.dev/) · [Live identity](https://composer-launch-kit.loftwah.workers.dev/build.json) · [Five-second interaction](kit.webm) · [Solid](solid.jpg) · [Reopened favicon](reopen.jpg)

20 December 2026. The same 16 px favicon survived a switch from dark to light, from glass to Solid and from a checkerboard to each flat background. Each download matched the original bytes. An early build lost keyboard focus when applying a crop. Both Apply buttons now move focus to the proof and keep it there while files regenerate.

| View | Before 754d71e | After 1f4ff7f |
| --- | --- | --- |
| Chromium 1440 × 960, dark | [Artwork](before-desktop-kit-dark-nav.jpg) | [Artwork](final-desktop-kit-dark-nav.jpg) |
| WebKit 390 × 844, light | [Artwork](before-phone-kit-light-nav.jpg) | [Artwork](final-phone-kit-light-nav.jpg) |
| Layout, contrast and timing at 320, 390 and 1440 | [Baseline](before-result.json) | [Recheck](final-result.json) |

## What the editor covers

Launch Kit is public. The Maestro listing links directly to it. There is no mounted editor or account role switch. The sticky section links and appearance controls use regular glass when supported. Artwork, type, fields and comparison surfaces are opaque. The checkerboard belongs to the preview.

| Surface | Controls and states |
| --- | --- |
| Package and [icons](https://composer-launch-kit.loftwah.workers.dev/?operation=icons) | Skip, Apps search and filters, Help, profile, package and icon links, theme, Solid, section jumps, sample choices, upload and drop, source and status. Broken input leaves a way back. Busy work has Cancel. The package and icon downloads also worked offline after loading. |
| Artwork | Fit, zoom, focus, margin, transparency, background, ink, accent, Media Studio palette import, swatches and target. Rejected malformed JSON and applied a replacement swatch. Name, tagline, description and package settings feed the proof. |
| Frame and compare | Drag and keyboard adjustment, centre, zoom, space, undo, redo, crop choices, guide, direct export and apply. Escape returns to the opener. Checked Fill and a 300% hand crop after applying. |
| Previews and package | Surroundings, tab pair, tiny icons, safe circle, social image, warnings, file list and download at both ends. The install disclosure accepts a site address and offers HTML copy, save and a handoff for verification. No site was changed. |
| Saved kit | ZIP or settings input, output picker, backdrop, saved and current images, pixel differences, downloads, editor changes, live-page comparison link, original image and apply. An invalid file and the wrong original both preceded a successful reopen. |
| [Profile](https://composer-launch-kit.loftwah.workers.dev/profile?example=night-signal-artwork) | Name, handle, description, alt text, colours, portrait, banner, remove and crop controls, five treatments, compare, full and feed sizes, technical detail, instructions and recipe import. Includes busy, cancel, missing original and recovery states. PNG, recipe, profile data and optional private project use local files. The private path requires confirmation. Both browsers reopened a project and reproduced the 1200 × 630 PNG within that browser. PNG export worked offline after loading. |
| [Help](https://composer-launch-kit.loftwah.workers.dev/help) and [render host](https://composer-launch-kit.loftwah.workers.dev/render) | Help shares appearance and navigation. The local rendering host keeps its reading surface opaque and links back to the editor. Fresh offline navigation is outside this test. |

## How to repeat the check

Start in a fresh browser. Load a transparent image with alternating light and dark pixels. Compare Fill with the original fit, export the candidate, apply it and download the package. Change theme and Solid. Download again. Compare the PNG members individually. Reopen the ZIP in another fresh browser with the same original image.

The comparison and package each yielded the same nine PNGs in a 13-file archive. The ordinary favicon retained transparency. Apple and maskable outputs were opaque. The icon-only archive left out the social card. No image upload was observed. An independent replay using the built-in Night Signal example checked focus after both Apply actions, package membership, transparency and Solid at 1366 and 390 px.

For each dark package page the test scrolled eight pixels per animation frame for 60 frames. Median and 95th percentile intervals in milliseconds moved from 16.7 and 16.9 to 16.7 and 16.8 on desktop, from 15 and 23 to 16 and 19 on WebKit. No sampled interval exceeded 50 ms. These are short browser samples. The minimum observed contrast from computed text against rendered backgrounds was 5.61 to 1 on orange actions and 13.74 to 1 on sticky navigation above scrolled content.

Reduced transparency, increased contrast, forced colours and Solid each removed blur in Chromium. Solid preserved the artwork position. Checked keyboard return, accessibility names, reduced motion and doubled root text at 320 px. The Help page previously overflowed by 43 px. The recheck found no page overflow. Phone checks used emulation. Physical phones, spoken screen-reader output and human recognition remain separate reviews.

[Source](https://github.com/loftwah/app-composer-launch-kit/commit/1f4ff7f757158272636cd2e4af6480cebc09dddd) · [Release timing and both builds](https://github.com/loftwah/app-composer/issues/11#issuecomment-7882874973) · [Issue 68](https://github.com/loftwah/app-composer-launch-kit/issues/68)
