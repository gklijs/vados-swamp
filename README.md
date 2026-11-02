# @gklijs/vados

A swamp extension that wraps the [Vados](https://github.com/gklijs/vados) static site generator CLI, making it easy to generate, validate, and manage static site content from swamp workflows.

Vados is a Rust tool that generates static HTML sites from a file-tree structure using [Bulma](https://bulma.io/) CSS. This extension provides typed swamp methods for each `vados` subcommand, so you can run checks, generate sites, and manage content without memorizing flag names — all with structured output resources you can query downstream via CEL.

## Installation

```bash
swamp extension pull @gklijs/vados
```

The `vados` binary must be on the worker. **The extension needs vados 0.5.0 or later** for link checks, events, agendas, noindex, search, spare tiles, the navbar, Luma event times and the feed's selection flags. The other methods keep working on older versions.

This also installs the `vados-site` skill, which teaches agents how to use the methods together: the order of a publish, handling events, and when to use `listed` or `noindex`.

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

Set `output` to also check the links of a site already generated there. `external` also asks other sites, as warnings only:

```bash
swamp behavior run @gklijs/vados check my-site \
  --input '{"output": "public", "external": true}'
```

### Generate (publish a site)

Reads the source and image trees and publishes a complete site to the destination directory:

```bash
swamp behavior run @gklijs/vados generate my-site \
  --input '{"destination": "dist", "checkLinks": true}'
```

`checkLinks` fails the run if the generated site has broken links. `external` also asks other sites, as warnings only.

A failed vados run still finishes the swamp method: read `succeeded` in the [result](#results) to see whether it worked.

### Page management

Create a new page with a title, optional content file, and optional hero image (`imageRef` attaches an existing image as the page hero):

```bash
swamp behavior run @gklijs/vados page_new my-site \
  --input '{"path": "/blog/hello-world", "title": "Hello World", "content": "hello.md", "date": "2026-11-02"}'
```

`date` is `YYYY-MM-DD` or `YYYY-MM-DDTHH:MM`. `childOrder` (`order`, `date-desc` or `date-asc`) sets how the new page orders its own children, for example for a blog.

Attach an image to an existing page — either register a new one or reuse a declared image by reference. The first image attached becomes the page hero unless `as` overrides the role:

```bash
swamp behavior run @gklijs/vados page_add_image my-site \
  --input '{"path": "/team", "existingReference": "/team/alice", "as": "hero"}'

swamp behavior run @gklijs/vados page_add_image my-site \
  --input '{"path": "/team", "dir": "team", "fileName": "bob.jpg", "altText": "Bob smiling", "as": "notification", "side": "left", "caption": "Bob at the offsite"}'
```

Keep a page out of search results and the sitemap, or undo that with `off`:

```bash
swamp behavior run @gklijs/vados page_set_noindex my-site \
  --input '{"path": "/check-your-email"}'
```

### Feeds

Publish an Atom feed of a page's dated children. `siteUrl` is required if `main.json` has none yet. `from`, `depth`, `includeUnlisted` and `summariesOnly` choose what it holds:

```bash
swamp behavior run @gklijs/vados page_enable_feed my-site \
  --input '{"path": "/blog", "title": "News", "limit": 10, "siteUrl": "https://example.com"}'
```

### Events

Make an existing page an event. `start` needs the UTC offset that `timeZone` really shows on that date. Details left out show as "not confirmed":

```bash
swamp behavior run @gklijs/vados page_set_event my-site \
  --input '{"path": "/agenda/jam", "start": "2026-11-05T14:00:00+01:00", "timeZone": "Europe/Amsterdam", "venue": "Hall", "attendance": "in-person"}'
```

This replaces the page's whole event, so pass every detail again when changing one. Optional details are `end`, `attendance`, `status`, `organiser`, `venue`, `address`, `cost`, `registrationUrl`, `virtualUrl` and `sequence`.

List events on a page, soonest first, with `from`, `depth` and `includeUnlisted` to choose which:

```bash
swamp behavior run @gklijs/vados page_enable_agenda my-site \
  --input '{"path": "/agenda"}'
```

### Site search

Publish a search at `/search`. `from`, `depth`, `includeUnlisted` and `noMenu` are all optional:

```bash
swamp behavior run @gklijs/vados search_enable my-site \
  --input '{"from": ["/blog", "/agenda"], "noMenu": true}'
```

### Navbar and spare tile

Change the navbar theme or dropdown limit, leaving anything not given as it is:

```bash
swamp behavior run @gklijs/vados navbar_set my-site \
  --input '{"theme": "dark", "dropdownLimit": 8}'
```

Set the block of links shown in the cells child tiles leave over, or remove it with `spare_tile_remove`:

```bash
swamp behavior run @gklijs/vados spare_tile_set my-site \
  --input '{"title": "More", "links": ["/topics=All topics", "/feed.xml=Subscribe"]}'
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

Add `start` and `timeZone`, and optionally `end`, to list the event in agendas and calendars.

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
| `check` | Validate the source tree without writing anything, and optionally the links of a generated site |
| `generate` | Publish a complete site to the destination directory, optionally failing on broken links |
| `page_new` | Create a new page.json for a path not yet in the tree |
| `page_add_image` | Attach an image to an existing page as hero or notification |
| `page_enable_feed` | Publish an Atom feed of a page's dated children |
| `page_set_event` | Make a page an event, replacing any event it has (vados 0.5.0) |
| `page_enable_agenda` | List events on a page (vados 0.5.0) |
| `page_set_noindex` | Keep a page out of search results and the sitemap (vados 0.5.0) |
| `image_add` | Register one image with required alt text |
| `social_add` | Add a social link (recognized or unrecognized provider) |
| `social_update` | Replace an existing social link |
| `social_remove` | Remove an existing social link |
| `menu_add_item` | Append an entry to the main menu |
| `footer_set` | Replace the site-wide footer content reference |
| `page_luma_event` | Link a Luma event to a page |
| `search_enable` | Publish a site search at `/search` (vados 0.5.0) |
| `spare_tile_set` | Replace the block of links for cells child tiles leave over (vados 0.5.0) |
| `spare_tile_remove` | Remove the spare tile (vados 0.5.0) |
| `navbar_set` | Change the navbar theme and dropdown limit (vados 0.5.0) |

## Results

Each method writes a `result` resource with:

- `command` — the full `vados` subcommand executed
- `exitCode` — process exit code (0 = success)
- `stdout` / `stderr` — captured output
- `durationMs` — wall-clock execution time
- `succeeded` — whether the command succeeded
- `ranAt` — ISO timestamp

A method finishes successfully even when vados fails, so a workflow should assert on `succeeded` before continuing. The `vados-site` skill has a complete example.

Example CEL reference after a `generate` run on a behavior named `my-site`:
```cel
data.latest("my-site", "generate").attributes.succeeded
data.latest("my-site", "generate").attributes.exitCode
data.latest("my-site", "generate").attributes.stdout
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
