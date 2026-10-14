# @gklijs/vados

A swamp extension that wraps the [Vados](https://github.com/gklijs/vados) static site generator CLI, making it easy to generate, validate, and manage static site content from swamp workflows.

Vados is a Rust tool that generates static HTML sites from a file-tree structure using [Bulma](https://bulma.io/) CSS. This extension provides typed swamp methods for each `vados` subcommand, so you can run checks, generate sites, and manage content without memorizing flag names — all with structured output resources you can query downstream via CEL.

## Installation

```bash
swamp datastore setup extension @gklijs/vados
```

## Usage

Create a model with `type: @gklijs/vados` and call methods directly:

```bash
swamp model create @gklijs/vados my-site
```

### Check (validate without writing)

Validates your source and image trees for missing alt text, broken references, and other issues — exits non-zero on errors only:

```bash
swamp model call @gklijs/vados my-site check
```

### Generate (publish a site)

Reads the source and image trees and publishes a complete site to the destination directory:

```bash
swamp model call @gklijs/vados my-site generate \
  --config '{"destination": "dist"}'
```

### Page management

Create a new page with a title, optional content file, and optional hero image:

```bash
swamp model call @gklijs/vados my-site page_new \
  --config '{"path": "/blog/hello-world", "title": "Hello World", "content": "hello.md"}'
```

### Image management

Register an image with alt text (required by `vados check`):

```bash
swamp model call @gklijs/vados my-site image_add \
  --config '{"dir": "team", "fileName": "alice.jpg", "altText": "Alice smiling"}'
```

### Social links

Add a social link — recognized providers use `provider` + `handle`:

```bash
swamp model call @gklijs/vados my-site social_add \
  --config '{"provider": "github", "handle": "gklijs"}'
```

For unrecognized providers, use `url` with `icon`, `brandColor`, and `label`:

```bash
swamp model call @gklijs/vados my-site social_add \
  --config '{"url": "https://bsky.app/profile/gklijs", "icon": "bluesky", "label": "Bluesky"}'
```

### Menu items

Append an entry to the main menu (`title` required for external URLs):

```bash
swamp model call @gklijs/vados my-site menu_add_item \
  --config '{"url": "/blog", "title": "Blog"}'
```

### Footer

Replace the site-wide footer content reference:

```bash
swamp model call @gklijs/vados my-site footer_set \
  --config '{"content": "footer.md"}'
```

### Luma events

Link a Luma event to a page (event ID must be of the form `evt-...`):

```bash
swamp model call @gklijs/vados my-site page_luma_event \
  --config '{"path": "/events", "eventId": "evt-AbC123", "title": "Spring jam"}'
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
| `image_add` | Register one image with required alt text |
| `social_add` | Add a social link (recognized or unrecognized provider) |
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

## License

MIT
