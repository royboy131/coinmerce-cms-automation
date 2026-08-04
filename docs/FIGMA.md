# Figma integration for news images

Two modes:

1. **Inspiration from all examples + AI generation** (recommended): the script uses every frame in your Figma file (or a chosen page) as inspiration, describes the style with GPT-4 Vision, then generates a **new image per article** with DALL·E 3 so quality stays high and each article gets a unique image.
2. **Single template + overlay**: one Figma frame is exported and the article title/category are overlaid with sharp (no DALL·E).

## Mode 1: All examples + AI (inspiration from entire Figma file)

Use this to “inspire” from all your existing designs and let AI create a new image per article.

1. Put your **news header examples** as top-level **Frames** in a Figma file (one frame per example).
2. Set in `.env`:
   - `FIGMA_ACCESS_TOKEN` – personal access token
   - `FIGMA_FILE_KEY` – file key from the design URL
   - `OPENAI_API_KEY` – for Vision + DALL·E 3
   - **Do not set** `FIGMA_NODE_ID` (leave it empty or omit it).
3. Optionally set `FIGMA_PAGE_NAME` to only use frames from a page whose name contains that string (e.g. `News templates`).

Flow per run:

- The script loads the file structure, collects all **FRAME** node IDs (optionally filtered by page).
- Exports those frames as PNGs and sends them to **GPT-4 Vision** to get a short style description.
- That description is cached for the run; for **each article** it calls **DALL·E 3** with that style + article title + category and saves the generated image.

So you get inspiration from **all** examples in the file and a **new** AI-generated image per article.

## Mode 2: Single template + overlay

Use one frame as a fixed template and overlay title/category (no DALL·E).

1. Design **one** frame in Figma (e.g. 1200×630).
2. Set `FIGMA_ACCESS_TOKEN`, `FIGMA_FILE_KEY`, and `FIGMA_NODE_ID` (from the design URL: `?node-id=123-456` → `FIGMA_NODE_ID=123:456`).
3. For each article the script exports that node, overlays title and category with sharp, and uploads the result.

See “Text overlay” below for customising the overlay.

## Getting Figma credentials

### Personal access token

1. Figma → Settings → Account → Personal access tokens.
2. Create a token and copy it as `FIGMA_ACCESS_TOKEN` (never commit it).

### File key and node ID from the Figma URL

URL form:

```text
https://www.figma.com/design/<FILE_KEY>/<FILE_NAME>?node-id=123-456
```

- **File key**: string between `/design/` and the next `/`.
- **Node ID** (only for Mode 2): `node-id` value with hyphen replaced by colon, e.g. `123:456`.

## Text overlay (Mode 2)

The overlay is drawn in `src/imageGenerator.js` (sharp + SVG): title (bold, multi-line) and category at the bottom, with a dark gradient. To change layout or styling, edit `buildTextOverlaySvg` and the composite position in `generateArticleImageFromFigma`.

## API reference

- [Figma REST API – Get file](https://www.figma.com/developers/api#get-files-endpoint)
- [Figma REST API – Get images](https://www.figma.com/developers/api#get-images-endpoint)
- [OpenAI Images (DALL·E 3)](https://platform.openai.com/docs/api-reference/images)
- [OpenAI Chat (Vision)](https://platform.openai.com/docs/guides/vision)
