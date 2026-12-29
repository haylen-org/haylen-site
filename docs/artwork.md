# Identity, illustrations and icons

## Playground

The locally bundled CodeMirror editor, its language/highlight dependencies and fflate include their MIT notices in `dist/licenses/playground.txt`. esbuild also emits retained bundle notices. These packages do not load fonts, scripts or assets from a CDN.

The official Haylen symbol and wordmark are copied unchanged from [`haylen-org/haylen/extras/images`](https://github.com/haylen-org/haylen/tree/main/extras/images):

- `symbol.svg` → `src/public/favicon.svg`, also reused as the Home and About mark.
- `logo-h-dark.svg` → `src/public/assets/brand/logo.svg`.

The Home feature illustrations in `src/public/assets/features/` are original, editable technical SVG diagrams with a shared drawing scale, type hierarchy and restrained brand palette. They show a 2D sprite/light/frame composition, responsive interface constraints, joints and collision normals, named input bindings, the Lua/native plugin boundary and the edit/reload workflow. Static `<picture>` sources select dedicated `-small.svg` compositions on phones, with larger labels and simpler arrangements. These are authored vector diagrams, not imagegen artwork, engine screenshots or benchmark results. The separate `plugin-bridge.svg` remains the About architecture diagram. The Home's code example uses actual Haylen scene and graphics APIs.

The Web demos images are real browser captures of the corresponding Haylen WebAssembly projects. Files are named `<category>-<sample>-preview.png`, with `tests-preview.png` for the engine test app. Their authoritative references are the `image` fields in `src/data/samples.json`. Sample images appear on Web demos and in the Playground examples menu, never on Home. They are reviewed snapshots and may need to be refreshed when upstream sample interfaces change. The build gives each one, and the social preview, an address with the hash of its content, so a browser never shows an older copy of a picture that changed.

The Playground examples are Haylen's own samples, packed unchanged from the engine checkout with the art, fonts and license files of each sample. The site copies none of their art.

The store badges in `src/public/assets/stores/` are the official ones of Apple and Google, unchanged besides the clear margin of the Google Play file, and link to the store pages of Haylen Runner from its page.

UI icons use [Lucide Static](https://lucide.dev/guide/static), distributed under the ISC license. Platform and GitHub marks use [Font Awesome Free Brands](https://github.com/FortAwesome/Font-Awesome), with its package license retained. `scripts/icons.mjs` embeds only selected icons as inline SVG during the Node build; no icon font, CDN or icon-library JavaScript is loaded by the browser. License notices are included in `dist/licenses/`.

The hero is authored HTML, SVG and CSS. Its orbital paths, light trails and halos frame the unchanged, static official symbol. Ambient lights drift slowly and the orbits rotate continuously. The same CSS animations pause offscreen or in hidden tabs and resume when the hero becomes visible, including after history navigation. It has no animation controls, animation library, raster animation or WebGL context. The scene stays static with reduced motion or without JavaScript. The social preview is a 1200 × 630 browser capture of the Home hero, with the layout fitted to that share-card size and motion stopped. The unchanged Haylen MIT license is distributed at `src/public/licenses/haylen.txt`.

Capability descriptions follow the [Haylen README](https://github.com/haylen-org/haylen) and [plugin documentation](https://github.com/haylen-org/haylen/blob/main/docs/platform/plugins.md). Haylen draws in 2D and in 3D, and the demos show both.
