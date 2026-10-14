# @gklijs/vados

A swamp extension that wraps the [Vados](https://github.com/gklijs/vados) static site generator CLI, making it easy to generate, validate, and manage static site content from swamp workflows.

Vados is a Rust tool that generates static HTML sites from a file-tree structure using [Bulma](https://bulma.io/) CSS. This extension provides typed swamp methods for each `vados` subcommand, so you can run checks, generate sites, and manage content without memorizing flag names — all with structured output resources you can query downstream via CEL.

## Installation

```bash
swamp extension pull @gklijs/vados
```

## Usage

Create a behavior with `type: @gklijs/vados` and call methods directly:

```bash
swamp behavior create @gklijs/vados my-site
```

### Check (validate without writing)

Validates your source and image trees for missing alt text, broken references, and other issues — exits non-zero on errors only:

```bash
swamp behavior run @gklijs/vados check my-site
```

### Generate (publish a site)

Reads the source and image trees and publishes a complete site to the destination directory:

```bash
swamp behavior run @gklijs/vados generate my-site \
  --input '{"destination": "dist"}'
```

### Page management

Create a new page with a title, optional content file, and optional hero image (`imageRef` attaches an existing image as the page hero):

```bash
swamp behavior run @gklijs/vados page_new my-site \
  --input '{"path": "/blog/hello-world", "title": "Hello World", "content": "hello.md"}'
```

Attach an image to an existing page — either register a new one or reuse a declared image by reference. The first image attached becomes the page hero unless `as` overrides the role:

```bash
swamp behavior run @gklijs/vados page_add_image my-site \
  --input '{"path": "/team", "existingReference": "/team/alice", "as": "hero"}'

swamp behavior run @gklijs/vados page_add_image my-site \
  --input '{"path": "/team", "dir": "team", "fileName": "bob.jpg", "altText": "Bob smiling", "as": "notification", "side": "left", "caption": "Bob at the offsite"}'
```

### Image management

Register an image with alt text (required by `vados check`). `dir` is optional — omit it for the image root:

```bash
swamp behavior run @gklijs/vados image_add my-site \
  --input '{"dir": "team", "fileName": "alice.jpg", "altText": "Alice smiling"}'
```

### Social links

Add a social link — recognized providers use `provider` + `handle`:

```bash
swamp behavior run @gklijs/vados social_add my-site \
  --input '{"provider": "github", "handle": "gklijs"}'
```

For unrecognized providers, use `url` with `icon`, `brandColor`, and `label`:

```bash
swamp behavior run @gklijs/vados social_add my-site \
  --input '{"url": "https://bsky.app/profile/gklijs", "icon": "bluesky", "label": "Bluesky"}'
```

Update or remove an existing link by matching a substring of its url (`index` disambiguates when several match):

```bash
swamp behavior run @gklijs/vados social_update my-site \
  --input '{"match": "bsky.app", "url": "https://bsky.app/profile/other", "icon": "bluesky", "label": "Bluesky"}'

swamp behavior run @gklijs/vados social_remove my-site \
  --input '{"match": "bsky.app"}'
```

### Menu items

Append an entry to the main menu (`title` required for external URLs):

```bash
swamp behavior run @gklijs/vados menu_add_item my-site \
  --input '{"url": "/blog", "title": "Blog"}'
```

### Footer

Replace the site-wide footer content reference:

```bash
swamp behavior run @gklijs/vados footer_set my-site \
  --input '{"content": "footer.md"}'
```

### Luma events

Link a Luma event to a page (event ID must be of the form `evt-...`). `display` is one of `event-page` (default), `register-button`, or `both`:

```bash
swamp behavior run @gklijs/vados page_luma_event my-site \
  --input '{"path": "/events", "eventId": "evt-AbC123", "title": "Spring jam", "display": "both"}'
```

## Global arguments

| Argument | Default | Description |
|---|---|---|
| `vadosBin` | `vados` | Path to the vados binary |
| `source` | `root` | Source tree directory (main.json, menu.json, page.json) |
| `imgSource` | `imgroot` | Image source tree directory (images.json) |
| `destination` | `public` | Output directory (used by `generate`) |
| `timeout` | `60000` | Command execution timeout in milliseconds |

## Methods

| Method | Description |
|---|---|
| `check` | Validate the source tree without writing anything |
| `generate` | Publish a complete site to the destination directory |
| `page_new` | Create a new page.json for a path not yet in the tree |
| `page_add_image` | Attach an image to an existing page as hero or notification |
| `image_add` | Register one image with required alt text |
| `social_add` | Add a social link (recognized or unrecognized provider) |
| `social_update` | Replace an existing social link |
| `social_remove` | Remove an existing social link |
| `menu_add_item` | Append an entry to the main menu |
| `footer_set` | Replace the site-wide footer content reference |
| `page_luma_event` | Link a Luma event to a page |

## Results

Each method writes a `result` resource with:

- `command` — the full `vados` subcommand executed
- `exitCode` — process exit code (0 = success)
- `stdout` / `stderr` — captured output
- `durationMs` — wall-clock execution time
- `succeeded` — whether the command succeeded
- `ranAt` — ISO timestamp

Example CEL reference after a `generate` run:
```cel
data.latest("result", "generate").attributes.exitCode
data.latest("result", "generate").attributes.stdout
data.latest("result", "generate").attributes.durationMs
```

## Development

```bash
deno test vados_test.ts
swamp extension quality manifest.yaml
swamp extension push manifest.yaml --dry-run
```

`swamp extension quality` and `push` resolve the extension through a swamp repository; run them inside one or pass `--repo-dir`.

## License

MIT
