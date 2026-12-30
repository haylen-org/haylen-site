# Build and publish

The website is entirely static. Node.js 22 compiles its HTML and Tailwind CSS 4. GitHub Actions invokes the upstream Haylen command line to produce each sample, then uploads the entire `dist/` directory to a Cloudflare Pages Direct Upload project.

## Local website

```sh
npm install
npm run playground:examples -- --engine-dir ../haylen
npm run build
npx playwright install chromium firefox webkit
npm test
npm run preview
```

The preview uses Wrangler, including the actual Cloudflare headers and redirects. The website builds without Python or native tools. It needs only the Playground examples, which `playground:examples` copies from the samples of a Git checkout of Haylen. Samples without compiled assets have a source link and a pending web status.

## Complete release with every sample

```sh
npm ci
npm run demos:build -- --engine-dir ../haylen --jobs 3
npm run playground:runtime -- --engine-dir ../haylen
npm run playground:examples -- --engine-dir ../haylen
HAYLEN_REQUIRE_ALL_DEMOS=1 HAYLEN_REQUIRE_PLAYGROUND_RUNTIME=1 npm run build
npx playwright install chromium firefox webkit
npm test
```

The upstream `haylen` command runs through [uv](https://docs.astral.sh/uv), which installs the Python and packages that the engine locks. It also needs CMake, Ninja and a C++20 compiler, and it downloads its pinned Emscripten and shader compiler into the engine's `.tools/`. Linux builds use Clang, lld and LLVM. The workflow installs these tools and the native libraries the desktop SDK needs. The site's runtime and tests use Node.js 22; there are no Python site scripts.

`demos:build` discovers the current `haylen.json` projects in the engine's `samples/`, reconciles names and categories into the single catalogue at `src/data/samples.json`, and preserves the curated descriptions and images of known projects. New projects in supported categories get their own entry and source link automatically. Unsupported categories fail explicitly. `--only games/tiny-island` is available for focused local builds; production requires every discovered sample.

Apps never compile the engine, so the orchestrator first installs the engine SDKs with `haylen sdk build`: the web SDK, with the player and the Emscripten package that release runtimes link, and the desktop SDK of this machine, whose content tool builds protected releases. Then it runs `haylen app build <sample> --target web --config Release --json` for each sample and copies the site folder that the JSON result names, after Haylen's own verification passed.

The default native configuration is **Release**. The Tests sample exceeds Pages' 25 MiB individual-file limit as a development ZIP. Haylen's web content profile sets no shard target, so the orchestrator starts the same command with that profile's target set to **2 MiB** in memory; a shard holds at most twice its target plus one record, which stays under the limit. The engine source files remain unchanged. Every copied file is checked against the actual 25 MiB limit. No content is removed, externally hosted or replaced by a fake demo.

The content tool of the desktop SDK creates disposable keys for these public samples under `.cache/sample-keys/`, which the orchestrator passes as `HAYLEN_KEYS_DIR`, so the Haylen tooling never writes keys into the user's configuration folder; no raw key files enter `dist/`, Git or the delivery ZIPs. Supply `HAYLEN_KEYS_DIR` with existing engine keys to retain stable release identities between deployments. Temporary public demo releases do not promise content-update compatibility across builds.

The orchestrator compresses each validated module to `haylen.wasm.gz` and sets the upstream loader configuration to `wasmEncoding: "gzip"` with the encoded byte count. The browser decompresses the original module before startup. The compressed files count toward the Pages per-file limit.

Native output is staged under `.cache/web-demos-staging/`. A complete successful batch is promoted to `.cache/web-demos/`. A failure exits nonzero and never publishes a partial manifest. The site builder validates HTML entry points, complete WASM modules, file sizes, file counts and catalogue membership before rendering links.

The complete deployed tree is:

```text
dist/
  index.html
  about/index.html
  demos/index.html
  playground/
    index.html
    editor.js
    editor.css
    runtime.html
    runtime-host.js
    examples.json
    example-codes/
    runtime/
    sw.js
  llms.txt
  examples/
    games/tiny-island.zip
    apps/photo-social.zip
    …
  404.html
  favicon.svg
  assets/
  _headers
  _redirects
  robots.txt
  sitemap.xml
  web-demos/
    manifest.json
    games/tiny-island/index.html
    games/taskbar-quest/index.html
    apps/music-streaming/index.html
    apps/photo-social/index.html
    apps/ride-hailing/index.html
    apps/car-dashboard/index.html
    apps/smart-home/index.html
    tests/index.html
    cpp/embedding/index.html
    cpp/marble-isles/index.html
```

Each demo directory also contains its actual WASM, loader, protected content, plugins and other generated assets. The loader downloads the files that `config.json` names, and the runtime then brings the content that the app needs before it starts and the shaders of the graphics API of the browser, behind the same bar, and the rest once the app asks for it. It asks for byte ranges and also takes the whole shard, which Cloudflare Pages answers for an uncached `.hpak` file and Wrangler's preview for every file, so the shards stay small. Demo buttons point **directly to that directory's `index.html`**, with the `arguments` of the sample's catalogue entry as `?argument=` in the address, which reach the app as launch arguments, and open a separate tab with `noopener noreferrer`, keeping the gallery open. No iframe, application server or client-side route is required.

## GitHub → Cloudflare Pages

Create a Cloudflare Pages **Direct Upload** project. Keep this workflow as the single publisher for that project; disable any separate automatic Pages Git deployment.

Configure these values in the website's GitHub repository:

| Kind               | Name                       | Value                                                               |
| ------------------ | -------------------------- | ------------------------------------------------------------------- |
| Secret             | `CLOUDFLARE_API_TOKEN`     | Token with Cloudflare Pages edit permission for the account.        |
| Secret             | `CLOUDFLARE_ACCOUNT_ID`    | Cloudflare account ID.                                              |
| Variable or secret | `CLOUDFLARE_PAGES_PROJECT` | Exact name of the Direct Upload project; variable takes precedence. |
| Optional variable  | `CLOUDFLARE_MAX_FILES`     | File-count allowance for the actual Pages plan; defaults to 20000.  |

Push to `main` or run **Publish** manually. Pull requests check out the samples of Haylen `main`, stage the examples and run the page-opening smoke checks without production uploads. Production validates configuration, checks out Haylen `main`, compiles every sample, stages the editable player and the examples, validates the complete static output and uploads **all of `dist/` once**. It does not run games or native browser tests. Publication requires `CLOUDFLARE_PAGES_PROJECT`; missing credentials, a failed build, missing artifacts or exceeded hosting limits stop the upload.

The workflow keeps every job in one file. **Verify** checks the site and names the commit of Haylen that the run builds. **Web SDK** and **Desktop SDK** compile the engine at the same time, on the newest Ubuntu, whose Clang the engine needs. Seven **Samples** jobs install both SDKs, compile a seventh of the samples each with `--installed-sdks --part <number>/7` and keep them as the artifacts `compiled-demos-<number>` for three days. **Deploy** joins the parts with `npm run demos:join` and publishes, so a failed Deploy runs again without compiling anything. When Deploy failed after the samples compiled, start **Publish** by hand with the ID of that run in `demos`, and Deploy takes its samples, its SDKs and its commit of Haylen. A run that took its SDKs from another run needs the ID of that one in `sdks` too. When only the tooling or the samples of Haylen changed, start **Publish** by hand with the ID of an earlier run of the last three days in `sdks`, and every job installs the SDKs of that run. Haylen checks that they come from the engine sources of the checkout. The fastest way to publish a new commit of Haylen is the ID of a run of its workflow CI in `engine`: every job installs the web SDK and the Linux SDK that this run built, which it keeps for a day, and works on its commit, so nothing compiles the engine again. When a later commit changed only the samples or the docs, name it in `commit` too, and every job works on it with the SDKs of that run. A later start that names the samples of such a run in `demos` names the run of the CI in `engine` too. The input `rehearsal` does everything but the deployment, and a run on another branch than `main` never deploys. When only the site changed, name an earlier run in `site`, and Deploy publishes the compiled samples, the player and the examples of that run with the new pages in a few minutes. The actions under `.github/actions/` prepare Node and npm, configure Ubuntu mirrors, and install the Haylen toolchain and the SDKs.

The manifest records the checked-out engine commit in CI. `main` intentionally tracks the latest engine; upstream API changes can require maintenance. Compilation and static validation do not prove native startup or gameplay. Screenshots from the basic website/editor checks are retained as workflow artifacts.

The `/web-demos/*` headers retain cross-origin isolation for native sample pages. The current single-thread Haylen web player does not require SharedArrayBuffer or isolation. All native resources are served from the same static origin. Browser capabilities and hardware still govern WebGPU, WebGL2 and audio availability.

## Local browser playground

`/playground/` contains the editor. Its Lua/JSON syntax highlighting, project tree, file/folder operations, drag-and-drop imports, image previews, ZIP imports/exports and IndexedDB saves run locally. Play/Pause/Stop, hot reload and diagnostics talk to the actual editable Haylen player in a disposable iframe. The IDE has generic panels and never supplies game controls. Keyboard, pointer and touch input are implemented by the imported project. The activity rail toggles explorer, code, preview and console, while closing an editor tab preserves its file. Project ZIP import replaces the complete workspace after confirmation.

The Import menu opens a project ZIP from a local file, a URL or a QR code scanned with the device camera. The scanner runs in the browser and accepts direct HTTP or HTTPS ZIP URLs and `haylen-runner://open/url/…` links, whose address is percent-encoded. The editor shows the scanned address before downloading and asks before replacing the workspace. The camera requires browser permission and a secure context. A server on another origin must allow the Playground origin through CORS, and the browser applies its mixed-content rules to HTTP links. The website uses no camera or download service.

After installing the web SDK upstream (`haylen sdk build --target web`, which `demos:build` also runs), run `npm run playground:runtime -- --engine-dir ../haylen`. The command stages the scripts of both hostings of the player, `haylen.js` for the page mode and `haylen-page.js` with `haylen-worker.js` for the Worker mode, the audio worklet, the content store worker, the shader packages of 3D in `haylen-shaders/` and the gzip module under ignored `.cache/web-player/`. It validates the full decoded WASM and version 6 of the editor contract in each script, with the console, the inspector, the debugger, the statistics, the plugins and the heartbeat and end of the Worker mode, and records the decoded digest, Git revision and SDK source revision. A web SDK built before the engine offered one of them fails the command with the name of what it lacks. It does not rebuild or patch the engine. The site builder injects this player into `dist/playground/runtime/`. The preview refuses a player of another contract version, so the website and the player of its version always deploy together, as the workflow does. Production sets `HAYLEN_REQUIRE_PLAYGROUND_RUNTIME=1` and fails when it is missing or invalid; a website-only build retains editing/export with Play disabled.

The engine part of a plugin is compiled C++, which only the dynamic player of the web SDK loads. `haylen sdk build --target web --dynamic-runtime` adds that player to the SDK, `playground:runtime` then stages it into ignored `.cache/web-player-dynamic/`, and the site publishes it in `dist/playground/dynamic-runtime/`. It is optional: without it the playground runs a plugin without its engine part and says so in the console. A project without engine parts never downloads it, and the offline cache leaves it out. The production workflow does not build it.

The production workflow stages the player and the examples after sample compilation, validates its static bundle and publishes it in the same `dist/` upload. No extra Cloudflare service, API key, database or application server is needed.

The browser service worker caches only the playground, its runtime/shared assets and the ZIP, picture and QR image of every example. Wait for **Available offline** before disconnecting. First visits still require a download. Updates activate when old playground tabs close or through the update button in Help; they do not force-reload unsaved work. Files are local to this domain and browser profile. Export ZIPs as backups; clearing browser storage can remove the workspace and offline cache. Use one editing tab per workspace.

The preview talks to the player through Haylen's versioned editor contract. Each project is limited to 1,000 files and 64 MiB in the player as in the editor, and its saved data stays in a storage namespace apart from the gallery samples. The preview recovers ordinary Lua errors, and in development the player stops Lua code that runs past its execution budget with an error and a way to restart. Where the browser offers the animation frames of workers and an `OffscreenCanvas` with WebGPU or WebGL2, as Chromium and Safari do, the player runs in the Worker mode of the engine: the project runs in a dedicated worker, so a finalizer that never ends or a native loop holds only that worker. The preview then watches the heartbeat of the worker, says that the project is not answering after two seconds of silence and offers Stop project, which ends the worker at once. Other browsers run the player on the page, where such a project holds the tab until it reloads, so the preview is no hard sandbox there. The page starts empty, and the `run` of the project answers with the error that stopped its start, which the console shows once with its file and line.

The plugins of a project run their Lua and their web part: before the first run the preview hands the player their web modules through the request `plugins` of the contract, with the parameters of `haylen.json` over the defaults of each `plugin.json`, and the service worker serves the files of each web module from the open project, so a module imports the files of its folder. An engine part runs where the playground has the dynamic player and the project holds the plugin as `haylen plugin package --target web` packages it, since the browser compiles no C++. The console names each plugin that runs without its engine part and why. The parts of plugins for other systems, and C++ code, still use Haylen's normal toolchain.

The Debugger tab uses the same contract. A log point writes a message to the console each time its line runs, with an optional condition and hit count. It stays with its line while the file changes, saves with the workspace and tells why the player refused it. With **Keep the stack and the values of errors** on, the tab shows the last error with its frames and the values of each one, and the project runs slower. **Evaluate** runs a line of Lua in the chosen frame, or over the globals. A page cannot stop at a line, so there are no breakpoints or steps, which Haylen offers on your computer. Where the player has no debugger, the tab shows the reason that the player gives.

Run `npm run test:browser` for simple page-opening smoke checks. These do not execute games or app flows.

## Playground examples

The examples are Haylen's own Lua samples, the same projects as Web demos, with the same names, descriptions and pictures. `src/data/samples.json` is the one catalogue of both. The site keeps no example project of its own.

```sh
npm run playground:examples -- --engine-dir ../haylen
```

The command copies each example from the samples of a Git checkout of Haylen into ignored `.cache/playground-examples/`. It copies exactly what a Haylen package carries: `haylen.json`, the Lua modules under `source/`, the assets under `content/` and, for every plugin that `haylen.json` lists, its `plugin.json` and `source/`, with the folder of the web module of a plugin that has a web part and the scripts of the plugin folder that it adds to the page, which the preview runs. The player loads compiled shaders alone, so an example carries the `.shader` file that the web build of the sample made in place of each `.glsl` source under `content/shaders/`. Run `demos:build` first; without it the examples are staged without those shaders, which only the checks of the site accept. It takes only the files that Git tracks and records the engine revision. Stage the examples from the same checkout as the player, because each sample is written for the player of its revision, and the build fails when the two revisions differ.

A sample becomes an example unless its catalogue entry has a `playgroundExclusion` with the reason. The C++ samples are left out because C++ apps need the Haylen toolchain to compile. The test project is left out because it holds more than 1,500 files and folders, past the 1,000 that a Playground project can hold. They all stay in Web demos. The command fails on a C++ app or a sample past the project limits that has no exclusion, so no sample is left out in silence. `playgroundDefault` marks the example of new workspaces, Haylen Photos. Existing saved projects are restored unchanged.

The build packs each example into `/examples/<category>/<sample>.zip`, such as `/examples/games/tiny-island.zip`, and writes its QR code and the catalogue of the Examples menu. The same staging takes `docs/llms.txt` of the engine, the short guide for an AI that writes Haylen apps, which the site serves at `/llms.txt`. The menu shows each example with its Web demos picture. Loading an example downloads that ZIP and checks it like an imported ZIP. Switching projects confirms replacement and preserves a chance to export the current files first.

Each example has a **QR code** button. Open **Scan a QR code** in Haylen Runner and scan the dialog to open the example on your device. The code encodes the canonical HTTPS address of the project ZIP. **Download ZIP** in the dialog downloads the same project. **Copy ZIP URL** on each example copies that same canonical address to the clipboard, so it can be pasted into Haylen Runner or shared, and the button shows **Copied** for two seconds.

Help shows the build date and time in the browser's local time; its tooltip contains the exact UTC timestamp. Build details have no permanent bar in the editor. Online reloads revalidate IDE files with the server. Without a connection, the service worker falls back to a complete cached build. When a new offline build is ready, Update playground in Help saves the workspace, activates that build and reloads the page. It does not replace saved project files. The Auto update checkbox controls hot reload of the running project. Load an example again through Examples to receive its latest source.

Preview controls offer Fit, smartphone (390 × 844), tablet (768 × 1024) and desktop (1280 × 800) viewports. The existing app frame resizes without restarting and scales to fit the editor. Rotate swaps the viewport width and height without restarting the app. Choosing a preset restores its default orientation. These controls do not emulate physical device hardware. Hiding the console gives its space to the preview.

## Search and social previews

The confirmed production origin is **https://haylenengine.com**, configured in `src/data/site.json`. The build generates absolute canonical and social URLs, unique page metadata, safely serialized Schema.org JSON-LD, `sitemap.xml` and the sitemap declaration in `robots.txt`. The social cover is a local PNG with measured dimensions. Gallery search/filter URLs share the canonical `/demos/` URL. The sitemap lists Home, About, Demos, Playground, Runner, and the Runner privacy policy and terms of use. The 404, native sample responses and playground player/frame are excluded from indexing.

Attach the domain to this Pages project and use HTTPS. After deployment, verify the domain in [Google Search Console](https://search.google.com/search-console) and submit `https://haylenengine.com/sitemap.xml`. Neither the build nor this repository submits it automatically. Inspect the public page URLs with URL Inspection. Sitemaps and structured data help discovery and interpretation, but do not guarantee indexing, rich results or rankings. For domain changes, update the single site configuration and configure a permanent redirect at Cloudflare from the old domain.

References: [Google canonical URLs](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls), [Google sitemaps](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap), [Open Graph](https://ogp.me/), [Schema.org SoftwareSourceCode](https://schema.org/SoftwareSourceCode).

The basic browser suite runs Chromium, Firefox and WebKit. On macOS the Firefox configuration uses isolated app-data directories under `.cache/firefox/`, avoiding access to personal browser data. The hero uses standard CSS/SVG animation with reduced-motion and no-JavaScript fallbacks. Tailwind CSS 4 requires modern browser versions ([compatibility](https://tailwindcss.com/docs/compatibility)); do not claim support for every historical browser version.

References: [Cloudflare limits](https://developers.cloudflare.com/pages/platform/limits/), [Direct Upload with CI](https://developers.cloudflare.com/pages/how-to/use-direct-upload-with-continuous-integration/), [Haylen distribution](https://github.com/haylen-org/haylen/blob/main/docs/tools/distribution.md), [Haylen protected content](https://github.com/haylen-org/haylen/blob/main/docs/content/content.md).

## Static sample startup

For Lua and C++ sample pages, the site builder includes every protected-content shard in the download list in `config.json`. The upstream loader receives the original release bytes before startup and decompresses the WebAssembly module before instantiating it. Transparent sample pages use the dark background of the website.
