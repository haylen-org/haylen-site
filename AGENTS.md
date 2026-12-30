# Haylen website

## Purpose and public content

This repository is the static website for [Haylen](https://github.com/haylen-org/haylen), an open-source C++ and Lua engine for games and apps. It contains Home, About, Demos and a local browser Playground, plus a Runner product page with privacy and terms pages and a branded 404 page. Cloudflare Pages hosts the website, editable player and complete compiled WebAssembly sample folders.

Write new public copy in clear, common English. Refer to the language as C++ without a version number in public copy, metadata and artwork. Keep actual toolchain requirements in technical deployment documentation. Explain what a feature does before naming its implementation. Position Haylen as one engine for games and apps in 2D and in 3D. Describe graphics, physics, UI, audio, input, native plugins and supported platforms with specific examples. Do not add vague slogans, invented benchmarks, unsupported platform claims or claims of production certification. Preserve accurate API names such as `haylen.graphics2d` in working code.

Home presents engine features using original feature illustrations. Do not put sample screenshots, app artwork, sample cards or direct runnable sample links on Home. Keep those on Web demos and in the Playground examples. About explains the architecture, project structure, plugin system, platform graphics APIs and development workflow.

Keep public explanations focused on Haylen, without naming Varn. Use common prose for project settings, code and assets instead of mixing filesystem paths into sentences. Preserve exact paths in code examples, dedicated file labels, the editor tree and actionable validation errors where they are needed.

The README is a short project presentation, with the official mark and useful project links. Keep setup, deployment, troubleshooting and agent rules in their own files. Do not append task logs, old delivery reports or conversational history to project documentation.

## Runtime and architecture

- The website is entirely static HTML, CSS, SVG and browser JavaScript. It has no application server, API, database, framework hydration or deployed Cloudflare Worker.
- Node.js **22.x** is the only website build runtime. `.nvmrc` and `package.json` define it. Use npm and preserve `package-lock.json`.
- Tailwind CSS **4** is built through its local CLI. Do not use a development CDN or introduce Tailwind 3 configuration.
- Python belongs only to the upstream Haylen command line, which uv runs from the engine checkout. This website has no Python scripts, Pillow, Python site generator or Python test runner.
- Build output, dependencies, native artifacts, temporary sample keys and browser evidence stay outside Git.
- Availability is rendered into HTML at build time. Do not fetch a manifest after load to swap demo state or links.
- Keep initial content visible. Avoid reveal animations, theme flashes, remote font loading or effects that hide the page while JavaScript starts.
- The hero uses gentle continuous CSS/SVG motion without canvas, WebGL or an animation dependency. Keep the official logo intact and static. Ambient lights and orbits start only when JavaScript enables them. Keep the same CSS animation instances while paused outside the viewport or in hidden tabs, and resume their progress when visible. Handle `pageshow` and `pagehide` so returning through browser history resumes correctly. Respect `prefers-reduced-motion` and keep a static scene without JavaScript. Preserve the user-requested absence of animation play/pause controls. Never animate layout dimensions or hide content during startup.
- Keep the visual scene and C++/Lua blocks in separate grid rows. Orbital trails must end at their particles and fade behind the direction of travel. Keep all transformed artwork inside its scene at every breakpoint; do not cover buttons or fix overlaps by clipping. Center each wrapped row in the platform strip, including its heading and link on narrow screens. Platform grid icons and labels are centered within their cells.

## File map and ownership

| Path                                 | Responsibility                                                                                                                 |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `src/layout.html`                    | Shared document shell, metadata, header, navigation and footer.                                                                |
| `src/partials/`                      | Shared marketing header and footer, omitted from the standalone playground.                                                    |
| `src/pages/home.html`                | Engine overview, feature illustrations, plugins, platforms and setup links.                                                    |
| `src/pages/about.html`               | Architecture, native plugins, platform/API table, workflow and license.                                                        |
| `src/pages/demos.html`               | Search/filter UI and the build-rendered sample catalogue.                                                                      |
| `src/pages/runner.html`              | Runner overview, installation, local development and support links.                                                            |
| `src/pages/runner/`                  | Public Runner privacy policy and terms of use linked from app stores.                                                          |
| `src/pages/playground.html`          | Static editor shell, local project controls, game preview and help dialogs.                                                    |
| `src/playground/`                    | Browser editor, project/ZIP storage, private player bridge, runtime host and scoped styles.                                    |
| `src/public/playground/`             | Native canvas shell of the player frame.                                                                                       |
| `scripts/playground.mjs`             | Page-only bundles, license notices, player injection, offline cache and the plugin file route.                                 |
| `scripts/playground-examples.mjs`    | Staging of the sample packages as examples and of the guide `llms.txt`, their project archives and QR codes.                   |
| `scripts/playground-runtime.mjs`     | Official web SDK player staging, editor contract/WASM checks and provenance.                                                   |
| `src/data/samples.json`              | The single authoritative catalogue for sample metadata, gallery and Playground examples alike.                                 |
| `src/data/site.json`                 | Public site identity, confirmed canonical origin and social image metadata.                                                    |
| `src/tailwind.css`                   | Tailwind imports, explicit source detection and design tokens.                                                                 |
| `src/design.css`                     | Component styles, fixed dark theme, responsive layout, focus and reduced motion.                                               |
| `src/home.css`                       | Home-only editorial layout, capability grid, code example, plugin section and responsive artwork sizing.                       |
| `src/public/favicon.svg`             | Unchanged official Haylen symbol, also reused as the hero mark.                                                                |
| `src/public/assets/brand/logo.svg`   | Unchanged official light wordmark for the dark website.                                                                        |
| `src/public/assets/features/`        | Original SVG illustrations explaining engine feature groups.                                                                   |
| `src/public/assets/samples/`         | Reviewed browser captures of real sample builds; used on Web demos and for the Playground examples.                            |
| `src/public/assets/main.js`          | Mobile navigation, catalogue filters/URL state and keyboard table scrolling.                                                   |
| `src/public/assets/og-cover.png`     | Social preview of the current Home design.                                                                                     |
| `src/public/licenses/`               | Source asset license notices copied into the public output.                                                                    |
| `scripts/build.mjs`                  | Catalogue validation, static HTML rendering, native folder injection, icon/license rendering, CSS build and deployment limits. |
| `scripts/icons.mjs`                  | Build-time Lucide and Font Awesome SVG rendering. No icon-library browser runtime.                                             |
| `scripts/picture-addresses.mjs`      | The addresses of the sample previews and the social cover, which carry the hash of their content.                              |
| `scripts/seo.mjs`                    | HTTPS-origin validation, canonical URLs, structured data and sitemap generation.                                               |
| `scripts/build-web-demos.mjs`        | Upstream sample discovery, engine SDKs and orchestration of the real Haylen command line.                                      |
| `scripts/demo-artifacts.mjs`         | File traversal, WASM packaging, full validation and static-host preload integration.                                           |
| `tests/browser/site.spec.mjs`        | Minimal page-opening smoke checks for the public pages.                                                                        |
| `playwright.config.mjs`              | Website browser matrix and Wrangler preview lifecycle.                                                                         |
| `.github/workflows/deploy-pages.yml` | Verification plus one complete Cloudflare Pages Direct Upload publisher.                                                       |
| `.github/actions/`                   | Composite actions for Node dependencies, Ubuntu mirrors and the Haylen toolchain.                                              |
| `_headers`                           | Static response headers, including native demo cross-origin isolation.                                                         |
| `_redirects`                         | Canonical About and Web demos paths.                                                                                           |
| `robots.txt`                         | Crawler policy template; the build injects the canonical origin into its sitemap URL.                                          |
| `docs/deployment.md`                 | Local development, native builds, manual upload and GitHub/Cloudflare configuration.                                           |
| `docs/artwork.md`                    | Identity, illustration, screenshot and icon-library provenance.                                                                |
| `.cache/`                            | Ignored native output, staged examples, private sample keys, test fixtures and browser evidence.                               |
| `dist/`                              | Ignored complete static deployment.                                                                                            |
| `release/`                           | Ignored delivery ZIPs and checksums.                                                                                           |

## Templates and icons

The build reads page fragments and inserts them into the shared layout. Template variables use `{{UPPERCASE_NAME}}`. `replaceTokens` rejects unknown variables. Escape plain metadata before inserting it into HTML. Add new shared tokens in `scripts/build.mjs`; do not create a second renderer or duplicate sample metadata in a template.

UI icons come from `lucide-static`; platform and GitHub brand icons come from `@fortawesome/free-brands-svg-icons`. `scripts/icons.mjs` reads selected SVGs and returns `ICON_*` tokens. All icons have `aria-hidden="true"` and `focusable="false"`; their visible link text or accessible label supplies the meaning. Add icons to this allowlist rather than loading an entire sprite, font, JavaScript package or remote icon service in the browser. Preserve both packages' license notices in the deployed output.

Official Haylen SVGs must remain byte for byte intact. Do not regenerate them, convert them through Python or keep extra copies at repository root. Feature illustrations are editable SVG sources under `src/public/assets/features/`; they illustrate capabilities and must not be described as engine screenshots. Screenshot assets must come from real compiled Haylen output.

Home follows an editorial, technical direction. Keep typography and section hierarchy distinct, with four core-system diagrams followed by Lua/C++ development, native plugins and platform support. The neutral light plugin section is a fixed section treatment, not a theme switch. Technical diagrams use original editable SVGs. Their `-small.svg` compositions are selected with static `<picture>` sources so labels and connections remain legible on phones. Reserve the correct aspect ratio for each composition. Code examples use actual Haylen APIs and keep keyboard-scrollable code accessible. Home-only rules belong in `src/home.css`, imported after shared design styles. Remove superseded Home rules instead of stacking new overrides in `src/design.css`.

## Search and sharing

The production origin is `https://haylenengine.com`, defined once in `src/data/site.json`. Update that configuration for an intentional domain migration; do not derive canonical URLs from preview hosts or browser requests. Use unique page titles/descriptions and absolute canonical, Open Graph and Twitter image URLs. Gallery query parameters canonicalize to `/demos/`. Read image dimensions from the actual PNG. Serialize JSON-LD safely and describe real visible content without invented ratings, reviews or FAQ entries.

Generate `dist/sitemap.xml` with the four canonical public pages, including `/playground/`. Do not invent modification dates or add 404s, query combinations, native entry points or binary assets. The branded 404 has `noindex` and returns HTTP 404. Native sample/player/frame responses have `X-Robots-Tag: noindex, follow`; keep them crawlable so crawlers can read that directive. The gallery and playground editor remain indexable. Submit the sitemap to the domain's verified Search Console property separately; generated files do not prove indexing or ranking.

## Sample catalogue and generated output

A catalogue entry has:

- `path`: a unique `apps/<slug>`, `games/<slug>`, `cpp/<slug>` or `tests` path.
- `name`: the upstream app name.
- `category`: `Games`, `Apps`, `XR`, `Tests` or `C++`.
- `description`: a short plain-English explanation of the sample.
- `cover`: a validated lowercase theme key.
- Optional `image`: a local reviewed PNG, JPG or WebP filename in `assets/samples/`.
- Optional `playgroundDefault`: `true` on exactly one sample, the example that a new Playground workspace opens.
- Optional `playgroundExclusion`: a sentence with the reason a sample is not a Playground example. Every other sample is one.

The native orchestrator discovers upstream `haylen.json` projects, updates names/categories, preserves curated descriptions/images, adds new supported projects and removes entries for deleted projects. Unknown categories or invalid paths fail explicitly.

Native output is staged at `.cache/web-demos-staging/` and promoted to `.cache/web-demos/` only after a successful batch. Its manifest has `schemaVersion: 1` and a `samples` map keyed by catalogue path. An available entry requires actual engine-generated `index.html` and a fully valid `.wasm` module. The manifest records engine checkout provenance where Git metadata exists. Do not invent a commit for a tarball.

The site builder copies each entire verified folder to `dist/web-demos/<sample>/`, preserving its HTML, compressed runtime, scripts, plugins and content. Demo links point directly to `../web-demos/<sample>/index.html` and must have **`target="_blank" rel="noopener noreferrer"`**. Explain in the accessible label that a new tab opens. Keep Home/About/gallery navigation in the same tab. Cloudflare can canonicalize a real `index.html` URL to its containing directory; tests must check the explicit link and the served canonical URL separately.

Never mark a sample available based only on source code, an image, a manifest flag or a compiler exit code. Verify its output. Never silently omit a failed sample or a deployment file. `HAYLEN_REQUIRE_ALL_DEMOS=1` requires every catalogue sample before a production upload.

## Native packaging and static startup

Use the official Haylen command line, `haylen`, which uv runs from the engine checkout with the Python and packages that the engine locks. Apps never compile the engine: the orchestrator installs the web SDK and the desktop SDK of this machine with `haylen sdk build`, then builds each sample with `haylen app build <sample> --target web --config Release --json` and copies the site folder that the JSON result names. Release is the default. The upstream web content profile has no shard target, so the orchestrator starts that same command with `ContentProfile.SHARD_TARGETS["web"]` set to 2 MiB in memory, leaving room beneath Pages' 25 MiB file limit. Do not modify the engine source or manually split an opaque ZIP, WASM or protected-content file. Development ZIPs can exceed the hosting limit.

The desktop SDK is built with the `player` target on macOS and with `linux` or `windows` on those systems. The content tool is the `haylen-content` host tool that `build/sdk/desktop-release/haylen-sdk.json` lists for this machine's system and architecture, by the upstream names `macos`, `linux` or `windows` and `arm64` or `x86_64`. Check that the tool exists before creating sample keys, and preserve process errors in diagnostics.

Every app, Lua or C++, gets the same upstream loader and `config.json`. The loader downloads the files that `config.json` names, and the runtime then brings the content that the app needs before it starts and the shaders of the graphics API of the browser, behind the same bar, and the rest once the app asks for it. It asks for byte ranges and also takes the whole shard, which Cloudflare Pages answers for an uncached `.hpak` file and Wrangler's preview for every file, so the shards stay small. Package the WebAssembly module as a gzip file through the upstream loader configuration. Validate the full decoded module and the compressed file size, and keep the generated scripts and content shards intact. Fail explicitly if the loader format changes. Transparent sample pages receive a dark browser background.

Temporary keys for public demo releases belong in `.cache/sample-keys/` and never enter `dist/`, ZIPs or Git. The orchestrator creates them with the content tool and passes that folder as `HAYLEN_KEYS_DIR`, so the Haylen tooling never writes keys into the user's configuration folder. Use `HAYLEN_KEYS_DIR` when persistent engine release identities are intentionally supplied. Do not print keys or authentication tokens.

`filesUnder` rejects symlinks and unsupported entries. Validate complete WASM modules, not only their eight-byte header. Enforce **25 MiB per file** and the actual Pages plan's file-count allowance. The builder defaults to 20000 files; a browser drag-and-drop upload has a separate 1000-file limit. Every file must be included or the build must fail.

## Environment variables

| Variable                              | Owner and meaning                                                                         |
| ------------------------------------- | ----------------------------------------------------------------------------------------- |
| `HAYLEN_WEB_DEMOS_DIR`                | Site build input; defaults to `.cache/web-demos`.                                         |
| `HAYLEN_DIST_DIR`                     | Isolated test output; only `dist/` or a directory inside `.cache/` is permitted.          |
| `HAYLEN_REQUIRE_ALL_DEMOS=1`          | Require native output for every sample.                                                   |
| `HAYLEN_REQUIRE_PLAYGROUND_RUNTIME=1` | Require the verified editable player in `.cache/web-player/` for production.              |
| `CLOUDFLARE_MAX_FILES`                | File-count limit for the actual Pages plan; defaults to 20000.                            |
| `HAYLEN_KEYS_DIR`                     | Existing upstream content-key directory, when intentionally supplied.                     |
| `CPM_SOURCE_CACHE`                    | Upstream native dependency cache.                                                         |
| `CLOUDFLARE_API_TOKEN`                | GitHub secret used only by Wrangler publication.                                          |
| `CLOUDFLARE_ACCOUNT_ID`               | GitHub secret containing the target account ID.                                           |
| `CLOUDFLARE_PAGES_PROJECT`            | GitHub variable or secret with the Direct Upload project name; variable takes precedence. |

## Commands and test boundaries

Use Node.js 22 for all commands below:

```sh
npm install
npm run format:check
npm run playground:examples -- --engine-dir ../haylen
npm run build
npx playwright install chromium firefox webkit
npm test
npm run preview
```

Run `npm install`, `npm run build` and `npm test` after page or asset changes. The build needs the examples that `playground:examples` stages from a Git checkout of Haylen, which needs no Python or native tools. `npm ci` installs the lockfile in CI or an isolated checkout. `npm run format` formats maintained source; official/public SVGs and generated artifacts are excluded. The preview uses Wrangler and the compiled `dist/`, including real Cloudflare header/redirect behavior.

For a complete site with native samples:

```sh
npm run demos:build -- --engine-dir ../haylen --jobs 3
HAYLEN_REQUIRE_ALL_DEMOS=1 npm run build
npm test
```

The Haylen command line needs uv, CMake, Ninja and a C++20 compiler; uv installs its Python, and the tooling downloads its pinned Emscripten and shader compiler into the engine's `.tools/`. `--only games/tiny-island` supports focused local native builds; do not use it for a complete production upload. `--config Debug` is for native investigation and still must satisfy output limits.

Browser smoke checks only open Home, About, Demos and Playground, confirm HTTP 200 and a visible heading, reject JavaScript page errors and wait for the editor workspace to open. Reuse the browser matrix without adding interaction suites.

Keep automated browser checks to opening the public pages. Do not add tests for games, app flows, physics, combat, aiming, simulated controllers, animation geometry or frame matching. Build-time artifact validation and deployment limits remain mandatory.

Browser screenshots and traces belong in `.cache/browser-results/`, `.cache/playground-results/` or another ignored subdirectory of `.cache/`. Stop only preview/browser processes created for the current check.

## Deployment and delivery

Cloudflare Pages is the deployment target. The GitHub Actions workflow is the single publisher for site plus samples. Do not enable an additional native Pages Git auto-deployment for the same project, because it could replace the complete output with a website-only build. Pull requests run verification without production uploads. Production publication is enabled when `CLOUDFLARE_PAGES_PROJECT` is set; otherwise it is skipped with a setup notice. When enabled, production checks credentials, compiles every sample, builds and tests the complete site, then uploads all of `dist/` once. Missing token/account configuration or a failed native build must fail the enabled publication job. A new run cancels the older run for the same ref.

A manual browser upload ZIP must contain the **contents of `dist/` at its root**, with `index.html`, `_headers`, assets and `web-demos/` alongside each other. Do not put a `dist/` wrapper, source code, dependencies, caches or keys into that upload ZIP. Verify archive integrity and every demo entry point. Keep archives under ignored `release/` and make their names distinguishable from source archives.

## Playground architecture and boundaries

- The examples are the Lua samples of Haylen, taken unchanged. `src/data/samples.json` is their catalogue, with the gallery's name, category, description and picture, `playgroundDefault` on the example of new workspaces and `playgroundExclusion` with the reason on each sample that is not an example: C++ apps, which the Lua player cannot run, and the test project, whose files and folders pass the project limit. The site keeps no example project of its own and never copies or renames the art of a sample. `npm run playground:examples -- --engine-dir <checkout>` stages each example from the samples of a Git checkout of Haylen into ignored `.cache/playground-examples/`, with exactly what a Haylen package carries: `haylen.json`, `source/`, `content/` and the `plugin.json` and `source/` of every plugin that `haylen.json` lists, with the folder of the web module and the page scripts of the plugin folder of a plugin with a web part, from the files Git tracks. It refuses a C++ app and a sample that passes the project limits, which need a `playgroundExclusion`, and records the engine revision. The build fails when the staged examples do not match the catalogue or come from another revision than the player. `src/playground/examples.mjs` downloads the ZIP of an example and unpacks it with the import checks; switching examples confirms replacement and never merges files or overwrites a saved workspace on startup. New workspaces use Photo Social; saved projects are restored unchanged.
- `src/playground/preview-viewport.mjs` owns Fit, smartphone (390 × 844), tablet (768 × 1024) and desktop (1280 × 800) preview sizes. Resize the existing frame and scale its wrapper to fit the available space without restarting the project. Rotate swaps the current viewport width and height, including Fit, without replacing the app frame. Choosing a preset resets its orientation. These are viewport presets, not hardware emulation. The preview fills the panel space released when the console is hidden. Keep valid positive dimensions when a running preview is hidden.
- Hidden preview panels retain a positive canvas size outside the viewport. Do not hide a running native UI iframe with `display: none`, which gives its renderer an invalid viewport. Expanded preview stays visible across editor breakpoints.

- `src/pages/playground.html` is a generic IDE shell. Do not hardcode a game name, artwork, mechanics, input actions or game-specific help into it. Examples are ordinary editable project data. The activity rail can toggle explorer, code, preview and console. Keep its controls contiguous with 48 px targets. Closing a file preserves its canonical contents and the closed state. `workspace-layout.mjs` owns panel state, while `notifications.mjs` owns dismissible, transient notices. Native dialogs must retain explicit centered margins and accessible headings. File-path validation stays inside the dialog so the user can correct it. `src/playground/editor.mjs` joins the parts of the IDE and owns the open project and its file actions. `capabilities.mjs` checks once at open every browser feature that a control needs, and every control of a missing feature names it with `data-capability`, stays visible with `aria-disabled` and shows a short hint on hover, focus, tap and click. `code-editor.mjs` owns the CodeMirror states and diagnostics, `file-tree.mjs` the tree, `project-import.mjs` local imports, `workspace-store.mjs` saving, `preview-session.mjs` Play, Pause, Stop, Auto update and the events of the player, `console-panel.mjs` the console with its command line, `inspector-panel.mjs` the inspector, `stats-view.mjs` the statistics line, `log-points.mjs` the log points of the project, `debugger-panel.mjs` the Debugger tab and `plugin-list.mjs` the web and engine parts of plugins. The Debugger tab works through the debugging requests of the editor contract: log points that move with the lines of their file and save with the workspace, the stack of the last error with the values of each frame, and the evaluation of Lua. It has no breakpoints or steps, since a page cannot stop at a line, and it shows the reason of a player without a debugger. Keeping the stack of errors slows the project, so it is off until the person turns it on. `search-panel.mjs` supplies labeled find/replace controls through CodeMirror's public search API, which remains responsible for matching and document transactions. Its layout adapts to the code pane through a container query, including when other panels reduce the available width on desktop. `editor.css` styles only this page. These dependencies are bundled locally with esbuild, without a CDN, hydration or server.
- `src/playground/project.mjs` owns validated relative paths, atomic project operations, package limits and incremental IndexedDB persistence. File buffers are immutable after import. Candidate imports and moves preserve unchanged buffer references so hot reload and incremental saves do not mistake the whole project for edits. `archive.mjs` owns offline ZIP import/export and expansion checks. Never put user file names or file contents into `innerHTML`.
- `project-link-dialog.mjs` owns the import dialogs for URLs and scans. `qr-scanner.mjs` reads camera frames locally and stops the stream when the dialog closes or a code is read. Show the decoded HTTP or HTTPS address before fetching it. `project-download.mjs` bounds the streamed ZIP by the archive budget and validates it with the same unpacker as file import. Confirm workspace replacement before saving the imported project. Cross-origin downloads use the target server's CORS policy.
- The example picker shows each example with its gallery picture and opens a separate QR dialog for it. Generate project ZIPs and QR images at build time from the staged examples; the editor loads the same ZIP. Publish each ZIP at `/examples/<sample path>.zip` and encode its canonical HTTPS URL for Haylen Runner.
- `src/playground/runtime.mjs` is the disposable native host; `src/public/playground/runtime.html` supplies its canvas. `bridge.mjs` authenticates source, origin and session at startup, then transfers a private MessagePort for commands/events. This avoids lost window messages during WebKit focus transitions. Close ports and discard stale sessions on restart. Only this frame owns `Module.haylen`; the canonical files stay in the editor. The host is a classic script, so the import map of plugins precedes every module. It boots the player in the Worker mode of the engine (`hosting: 'worker'` with `haylen-page.js` and `runtimeUrl`) where `capabilities.mjs` found the animation frames of workers and an `OffscreenCanvas` with WebGPU or WebGL2, and in page mode elsewhere, with no package, `development: true`, a `projectBudget` equal to the editor limits and the `playground` storage namespace. It talks only through version 6 of the upstream editor contract, `Module.haylen.editor.request`: `hello` confirms the protocol and capabilities and reports the storage of the tab, the editor then sets its log points, `plugins` loads the web modules and engine parts, `loadZip` runs the project and answers with the error that stopped its start, which is shown once, `edit` applies atomic write/remove batches, `applyChanges` returns the reload report, `pause`/`resume` answer when done, `console` runs a command line, `inspect` lists values, and `setLogPoints`, `watchErrors`, `errorStack`, `scopes`, `variables` and `evaluate` debug. The request `plugins` loads no scripts of SDKs, so the host adds the ones that `web.script` names first. A project with an engine part boots the dynamic player where the site has it. Batches of changes run one at a time. In the Worker mode the host reads `heartbeat()` and tells the editor when the worker stays silent past two seconds, and Stop project calls `terminate()`. A player of another protocol fails with the sentence that names both versions. Text editing, focus and pointer handling belong to the upstream page side; do not patch them here. Do not execute project HTML/JavaScript in the parent. The engine decides which change restarts the app and says so in the reload report, so the editor never restarts it on its own or guesses from a file name. Fresh Play recreates the host, and so does a change of the web or engine parts of plugins, whose modules a page never unloads; ordinary hot reload retains it. Rejected files of a reload report reach the console and the editor diagnostics with their error records.
- `src/layout.html` keeps the shared document head. `src/partials/site-header.html` and `site-footer.html` supply marketing-page chrome through the same strict token renderer. Playground emits neither partial. Its dedicated editor fills the viewport, with panel scrolling and a Back to Home action that always confirms and saves before leaving. Expanded preview keeps the existing iframe in place and makes other panels inert; Escape restores the editor. Do not reparent a live iframe, which can reset its browsing context.
- `scripts/playground-runtime.mjs` stages the official web player that `build/sdk/web-release/haylen-sdk.json` names (install it upstream with `haylen sdk build --target web`) into ignored `.cache/web-player/`. Stage the scripts of both hostings (`haylen.js`, `haylen-page.js`, `haylen-worker.js`), the audio worklet, the content store worker, the shader packages of 3D in `haylen-shaders/` and the gzip module, with a provenance manifest that records the Git revision, SDK source revision and decoded module digest. Validate full WASM, file limits and the editor contract markers of each script, which include the console, the inspector, the statistics, the debugger, the plugins and the heartbeat and end of the Worker mode. When the web SDK holds the dynamic player (`haylen sdk build --target web --dynamic-runtime`), stage it into ignored `.cache/web-player-dynamic/`, which the build publishes as `playground/dynamic-runtime/` and keeps out of the offline cache. The website and a player of its contract version deploy together. A protected sample build is not an editable player. Do not change Haylen engine code in this site repository.
- `scripts/playground.mjs` bundles page-only assets, emits dependency notices, injects the verified player and generates the service worker/cache revision from actual output bytes. Production requires `HAYLEN_REQUIRE_PLAYGROUND_RUNTIME=1`; a website-only build keeps the editor usable but disables Play with an explanation.
- The service worker is a static browser asset scoped to `/playground/`, not a deployed Cloudflare Worker. Cache only the editor, example catalogue, the ZIP, picture and QR image of every example, shared branding/styles and generic player. Use canonical extensionless frame URLs so cached redirected responses cannot break navigation. Online requests revalidate against the network; offline/network-failure responses use the last completely cached build. Do not cache all sample folders or force-activate updates while projects are open. `src/playground/offline-cache.mjs` owns registration, readiness and the explicit Update playground action inside Help, which saves the project before activating a waiting worker and reloading. Report offline readiness only after all assets are cached. Help shows the actual build timestamp from `scripts/build.mjs`, localized in the browser with its UTC value in the tooltip. Do not add a permanent status bar for build details. Refreshing the IDE must preserve IndexedDB project files; loading a current example is a separate confirmed replacement.
- Playground copy explains actions in common English. Label hot reload as Auto update and explain its behavior in Help. Explain errors with a recovery action, preserving filenames and actual code diagnostics when needed to fix a project. Keep compiler/runtime implementation details in technical documentation rather than general Help or notices.
- Projects stay on the device. IndexedDB is a convenience, exported ZIPs are backups. Keep limits at 1,000 files/folders, 16 MiB/file, 64 MiB/project and 1 MiB/editable text unless deliberately reviewed. Do not silently omit files, overwrite conflicts or lose empty folders on ZIP export. The current workspace assumes one editing tab; it does not merge concurrent edits.
- In development the player stops Lua code that runs past its execution budget with an `executionBudget` error, and Play restarts the project. A finalizer that never ends or native work can still hold the thread of the player: in the Worker mode only the worker, which the heartbeat reveals and `terminate()` ends, and in page mode the tab. Do not claim hard isolation in page mode or use JavaScript timers as proof of cancellation. Ordinary Lua errors must leave controls/editing usable, and fresh Play must recover corrected code.
- Importing a complete ZIP replaces every prior file and folder after validation and confirmation. Never merge a project ZIP with the files it replaces. Verify the exported workspace contains only the imported package.
- `tests/browser/site.spec.mjs` is the only browser smoke suite. It does not run example projects. Do not add separate app or game test configurations.

```sh
npm run playground:runtime -- --engine-dir ../haylen
npm run playground:examples -- --engine-dir ../haylen
HAYLEN_REQUIRE_PLAYGROUND_RUNTIME=1 npm run build
```

Stage the player after compiling upstream web samples/player, and the examples from the same checkout. The website-only verification job checks out Haylen's samples and stages the examples, so it can test editing without native tools. Publication stages the player and the examples after compiling samples, verifies the complete playground, and uploads the same single static `dist/`.

## Git workflow and repository hygiene

The repository is `https://github.com/haylen-org/haylen-site`. Follow the user's direct-to-main workflow: **one commit per requested delivery, no PR, no release, no co-author trailers**. Use the configured human identity. Publish only when authorized by the session; a local commit alone does not authorize a push. Do not rewrite published history or amend a published commit without explicit authorization.

Before staging, inspect status and intended filenames. Stage explicit source/config/documentation paths. Review the staged diff, lockfile, file modes and `git diff --cached --check`. Verify the snapshot excludes `dist/`, `.cache/`, `.wrangler/`, `node_modules/`, `release/`, engine checkouts, logs, local environment files, keys, saved browser authentication and temporary editor files. `.gitignore` does not remove an already tracked file; inspect tracked paths separately.

Preserve source SVGs/screenshots, the lockfile, tests, documentation, workflow and shared editor/formatter settings. Use `git check-ignore -v --no-index -- <path>` for both ignored artifacts and retained source examples. Never hide all images, JSON/YAML or arbitrary archives through a broad extension rule. Do not print private configuration values during review. Verify the pushed commit/branch and report CI state separately from local test results.

## Web guidance and visual system

The project uses a fixed dark theme with neutral surfaces and Haylen blue/violet actions, alongside the unchanged multicolor mark. Keep green out of the IDE action and selection palette. Marketing feature groups use large illustrated rows and clear borders rather than repeated rounded cards. Keep public copy concrete and readable.

Keep the existing modern-browser support floor and use native dialogs, CSS grid, intrinsic sizing, visible focus and appropriate fallbacks. Test responsive layout immediately after viewport changes so correctness does not depend on delayed JavaScript media-query events. Keep agent instructions in this file; do not add local skill installations or skill lockfiles to the repository.
