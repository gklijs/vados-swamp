# @gklijs/vados

A swamp extension that wraps the [Vados](https://github.com/gklijs/vados) static
site generator CLI, making it easy to generate, validate, and manage static site
content from swamp workflows.

Vados is a Rust tool that generates static HTML sites from a file-tree structure
using [Bulma](https://bulma.io/) CSS. This extension provides typed swamp
methods for each `vados` subcommand, so you can run checks, generate sites, and
manage content without memorizing flag names — all with structured output
resources you can query downstream via CEL.

## Installation

```bash
swamp extension pull @gklijs/vados
```

The `vados` binary must be on the worker. **Use vados 0.8.1 or later** for
everything. Older versions run the methods they know:

| vados | Adds                                                                                                                                                                                                |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0.5.0 | Link checks, events, agendas, noindex, search, spare tiles, the navbar, Luma event times, the feed's selection flags                                                                                |
| 0.6.0 | `generate`'s `jobs`, `menu_update_item`, `menu_remove_item`, and 19 more social providers (Bluesky, Instagram, email, ...)                                                                          |
| 0.7.0 | `contact_enable`, `contact_disable`, and social links to the site's own pages, such as `/contact`                                                                                                   |
| 0.8.0 | `page_add_tag`, `page_remove_tag`, `page_new`'s `tags`, `check`'s `weight`, and `page_set_event`'s address parts, `price`, `currency`, `availability`, `validFrom`, `performers` and `organiserUrl` |
| 0.8.1 | A fix that lets `check`'s `weight` read pages with accented text, where 0.8.0 crashed                                                                                                               |

On an older binary, a newer method fails with an unrecognized subcommand or
argument in `stderr`, followed by the version of vados the worker has. The
`version` method records that version too.

This also installs the `@gklijs/vados-publish` workflow, and the `vados-site`
skill, which teaches agents how to use the methods together: the order of a
publish, handling events, contact forms, and when to use `listed` or `noindex`.

### Moving to vados 0.8.1

These changes came with 0.8.0; 0.8.1 only fixes bugs.

- **The first `generate` is much slower**: vados 0.8.0 also encodes every image
  as AVIF, about 4 to 20 CPU seconds a photo, once. The default `timeout` is now
  300000 ms (it was 60000), and it can go up to 3600000. A behavior that set
  `timeout` itself keeps its value, so raise it there for the first run.
- **Pages no longer load Bulma from a CDN.** vados compiles the stylesheet
  itself from `colors` in `main.json`. A site made by an earlier `vados init`
  keeps working, but can move its primary colour to `colors.primary` and drop
  npm and Sass, as
  [The stylesheet](https://vados.gklijs.tech/guides/look-and-feel#the-stylesheet)
  explains.
- **A strict Content-Security-Policy needs updating** for the speculation rules
  (and, on diagram pages, Mermaid's import map). See
  [Hosting](https://vados.gklijs.tech/guides/publishing#hosting).
- `check` warns about more things: vague link text, skipped heading levels, alt
  text that says nothing, very long sentences, and social icons with too little
  contrast. Warnings never fail it.

## Publishing with the workflow

The `@gklijs/vados-publish` workflow runs `check`, then `generate` with
`checkLinks`, and stops at the first step vados fails, without generating after
a failed check. Pass the name of your behavior as `site`:

```bash
swamp workflow run @gklijs/vados-publish --input site=my-site
```

When it succeeds, the site in the behavior's `destination` is ready to deploy. A
failed `generate-passed` step means the destination was written but has
problems, so don't deploy it. To add deploy steps, copy the workflow and add
them after `generate-passed`.

## Usage

Create a behavior with `type: @gklijs/vados` and call methods directly:

```bash
swamp behavior create @gklijs/vados my-site
```

### Check (validate without writing)

Validates your source and image trees for missing alt text, broken references,
and other issues — exits non-zero on errors only:

```bash
swamp behavior run @gklijs/vados check my-site
```

Set `output` to also check the links of a site already generated there.
`external` also asks other sites, as warnings only:

```bash
swamp behavior run @gklijs/vados check my-site \
  --input '{"output": "public", "external": true}'
```

With `output`, `weight` also reports in `stdout` what a first visit to each page
downloads, heaviest first, with the site's median page and an estimate of the
CO2 per visit (vados 0.8.1). Set `pageWeightBudget` (in bytes) in `main.json` to
have `check` with `output`, and `generate` with `checkLinks`, warn about heavier
pages:

```bash
swamp behavior run @gklijs/vados check my-site \
  --input '{"output": "public", "weight": true}'
```

### Generate (publish a site)

Reads the source and image trees and publishes a complete site to the
destination directory:

```bash
swamp behavior run @gklijs/vados generate my-site \
  --input '{"checkLinks": true}'
```

The site goes to the `destination` [global argument](#global-arguments).
`checkLinks` fails the run if the generated site has broken links. `external`
also asks other sites, as warnings only. `jobs` limits the number of workers (it
defaults to the available CPUs); `1` works serially.

A failed vados run still finishes the swamp method: read `succeeded` in the
[result](#results) to see whether it worked.

### Page management

Create a new page with a title, optional content file, and optional hero image
(`imageRef` attaches an existing image as the page hero):

```bash
swamp behavior run @gklijs/vados page_new my-site \
  --input '{"path": "/blog/hello-world", "title": "Hello World", "content": "hello.md", "date": "2026-11-02"}'
```

`date` is `YYYY-MM-DD` or `YYYY-MM-DDTHH:MM`. `childOrder` (`order`, `date-desc`
or `date-asc`) sets how the new page orders its own children, for example for a
blog. `tags` lists the topics the page is about (vados 0.8.0).

### Tags

Each tag gets a page at `/topics/<tag>` listing the pages carrying it, and
`/topics` lists every tag (`tags.path` in `main.json` moves them). Tags also go
into the site search, the structured data and feeds. Add tags to a page, keeping
the ones it has, or remove them however they're written (vados 0.8.0):

```bash
swamp behavior run @gklijs/vados page_add_tag my-site \
  --input '{"path": "/blog/hello-world", "tags": ["Accessibility", "Events"]}'

swamp behavior run @gklijs/vados page_remove_tag my-site \
  --input '{"path": "/blog/hello-world", "tags": ["events"]}'
```

`Rust` and `rust` are one tag. `page_remove_tag` fails when the page carries
none of the tags.

Attach an image to an existing page — either register a new one or reuse a
declared image by reference. The first image attached becomes the page hero
unless `as` overrides the role:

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

Publish an Atom feed of a page's dated children. `siteUrl` is required if
`main.json` has none yet. `from`, `depth`, `includeUnlisted` and `summariesOnly`
choose what it holds:

```bash
swamp behavior run @gklijs/vados page_enable_feed my-site \
  --input '{"path": "/blog", "title": "News", "limit": 10, "siteUrl": "https://example.com"}'
```

### Events

Make an existing page an event. `start` needs the UTC offset that `timeZone`
really shows on that date. Details left out show as "not confirmed":

```bash
swamp behavior run @gklijs/vados page_set_event my-site \
  --input '{"path": "/agenda/jam", "start": "2026-11-05T14:00:00+01:00", "timeZone": "Europe/Amsterdam", "venue": "Hall", "attendance": "in-person"}'
```

This replaces the page's whole event, so pass every detail again when changing
one. Optional details are `end`, `attendance`, `status`, `organiser`, `venue`,
`address`, `cost`, `registrationUrl`, `virtualUrl` and `sequence`.

vados 0.8.0 adds the details search engines read for event rich results: the
address in parts (`street`, `postalCode`, `locality`, `region`, `country`)
instead of one line of `address`, `price` (a number, `0` when free) together
with `currency` (such as `EUR`), `availability` (`in-stock`, `sold-out` or
`pre-order`), `validFrom` (when registration opens), `performers` and
`organiserUrl`. `cost` stays what readers see:

```bash
swamp behavior run @gklijs/vados page_set_event my-site \
  --input '{"path": "/agenda/jam", "start": "2027-03-05T14:00:00+01:00", "timeZone": "Europe/Amsterdam", "venue": "Hall", "street": "Street 1", "postalCode": "1234 AB", "locality": "Utrecht", "country": "NL", "cost": "€12.50", "price": 12.5, "currency": "EUR", "performers": ["Alice"]}'
```

List events on a page, soonest first, with `from`, `depth` and `includeUnlisted`
to choose which:

```bash
swamp behavior run @gklijs/vados page_enable_agenda my-site \
  --input '{"path": "/agenda"}'
```

### Site search

Publish a search at `/search`. `from`, `depth`, `includeUnlisted` and `noMenu`
are all optional:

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

Set the block of links shown in the cells child tiles leave over, or remove it
with `spare_tile_remove`:

```bash
swamp behavior run @gklijs/vados spare_tile_set my-site \
  --input '{"title": "More", "links": ["/topics=All topics", "/feed.xml=Subscribe"]}'
```

### Contact form

Publish a contact form at `/contact`, with a main menu entry and a thank-you
page. Choose where submissions go the first time with `backend`: `netlify`
(Netlify Forms), `cloudflare` (a Worker that checks Turnstile, rate-limits and
emails each message) or `custom` (a form service of your own, at an `https://`
`endpoint`):

```bash
swamp behavior run @gklijs/vados contact_enable my-site \
  --input '{"backend": "netlify", "fields": ["name", "email", "subject", "message"]}'
```

`fields` are chosen from `name`, `firstName`, `lastName`, `email`, `phone`,
`subject` and `message`, in the order given; the default is name, email and
message. `page`, `successPage` and `noMenu` change where the form and the
thank-you page are. Run it again to change the form: settings left out stay as
they are.

Backend settings: `name` for Netlify; `turnstileSiteKey` and `endpoint` (the
Worker's path, `/api/contact` by default) for Cloudflare; `endpoint`,
`honeypotField` and `hiddenFields` (each `name=value`) for a custom service:

```bash
swamp behavior run @gklijs/vados contact_enable my-site \
  --input '{"backend": "custom", "endpoint": "https://forms.example.com/f/abc", "honeypotField": "_gotcha", "hiddenFields": ["_next=https://example.com/contact/thanks"]}'
```

With `cloudflare`, vados also writes `worker/contact.js` next to the source
tree, unless it exists, and prints in `stdout` the Wrangler settings to add when
`wrangler.jsonc` isn't ready yet. `contact_disable` removes the form, but leaves
the Worker where it is.

### Image management

Register an image with alt text (required by `vados check`). `dir` is optional —
omit it for the image root:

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

Recognized providers are `github`, `linkedin`, `facebook`, `youtube`, `twitter`,
`bluesky`, `instagram`, `threads`, `tiktok`, `twitch`, `discord`, `reddit`,
`gitlab`, `codeberg`, `stackoverflow`, `medium`, `spotify`, `soundcloud`,
`vimeo`, `pinterest`, `telegram`, `whatsapp`, `signal`, `email` (the handle is
the address) and `mastodon` (the handle is `user@instance`).

For anything else, use `url` with `icon`, `brandColor`, and `label`. The url can
also be a page of the site itself, such as `/contact` for an envelope that opens
the contact form (vados 0.7.0):

```bash
swamp behavior run @gklijs/vados social_add my-site \
  --input '{"url": "/contact", "icon": "email", "brandColor": "#ffffff", "label": "Contact"}'
```

Update or remove an existing link by matching a substring of its url (`index`
disambiguates when several match):

```bash
swamp behavior run @gklijs/vados social_update my-site \
  --input '{"match": "bsky.app", "provider": "bluesky", "handle": "other.bsky.social"}'

swamp behavior run @gklijs/vados social_remove my-site \
  --input '{"match": "bsky.app"}'
```

### Menu items

Append an entry to the main menu (`title` required for external URLs):

```bash
swamp behavior run @gklijs/vados menu_add_item my-site \
  --input '{"url": "/blog", "title": "Blog"}'
```

Change an entry, matched by a substring of its URL, keeping what isn't given.
`clearTitle` and `clearIcon` remove those, and `position` moves the entry
(zero-based):

```bash
swamp behavior run @gklijs/vados menu_update_item my-site \
  --input '{"match": "/blog", "title": "Posts", "position": 0}'

swamp behavior run @gklijs/vados menu_remove_item my-site \
  --input '{"match": "/blog"}'
```

`index` (zero-based) picks one when several entries match.

### Footer

Replace the site-wide footer content reference:

```bash
swamp behavior run @gklijs/vados footer_set my-site \
  --input '{"content": "footer.md"}'
```

### Luma events

Link a Luma event to a page (event ID must be of the form `evt-...`). `display`
is one of `event-page` (default), `register-button`, or `both`:

```bash
swamp behavior run @gklijs/vados page_luma_event my-site \
  --input '{"path": "/events", "eventId": "evt-AbC123", "title": "Spring jam", "display": "both"}'
```

Add `start` and `timeZone`, and optionally `end`, to list the event in agendas
and calendars.

### Site settings

Some settings have no vados command, so no method either: edit `main.json` for
them. Those added in vados 0.8.0 are `colors` (the stylesheet's `primary`,
`link`, `info`, `success`, `warning` and `danger`, as hex), `readingTime`,
`comfortableTypography`, `pageWeightBudget`, `speculationRules`,
`viewTransitions`, `tags.path`, and `author`'s `"type": "organization"` with
`logo` and `parentOrganization`. The
[configuration reference](https://vados.gklijs.tech/configuration) describes
each one; run `check` after a change.

## Global arguments

| Argument      | Default   | Description                                                                      |
| ------------- | --------- | -------------------------------------------------------------------------------- |
| `vadosBin`    | `vados`   | Path to the vados binary                                                         |
| `source`      | `root`    | Source tree directory (main.json, menu.json, page.json)                          |
| `imgSource`   | `imgroot` | Image source tree directory (images.json)                                        |
| `destination` | `public`  | Output directory (used by `generate`)                                            |
| `timeout`     | `300000`  | Command execution timeout in milliseconds, at least `1000` and at most `3600000` |

## Methods

| Method               | Description                                                                                     |
| -------------------- | ----------------------------------------------------------------------------------------------- |
| `check`              | Validate the source tree without writing anything, and optionally the links of a generated site |
| `generate`           | Publish a complete site to the destination directory, optionally failing on broken links        |
| `page_new`           | Create a new page.json for a path not yet in the tree                                           |
| `page_add_image`     | Attach an image to an existing page as hero or notification                                     |
| `page_enable_feed`   | Publish an Atom feed of a page's dated children                                                 |
| `page_set_event`     | Make a page an event, replacing any event it has (vados 0.5.0)                                  |
| `page_enable_agenda` | List events on a page (vados 0.5.0)                                                             |
| `page_set_noindex`   | Keep a page out of search results and the sitemap (vados 0.5.0)                                 |
| `page_add_tag`       | Tag a page with topics, keeping the tags it has (vados 0.8.0)                                   |
| `page_remove_tag`    | Remove tags from a page (vados 0.8.0)                                                           |
| `image_add`          | Register one image with required alt text                                                       |
| `social_add`         | Add a social link (recognized or unrecognized provider)                                         |
| `social_update`      | Replace an existing social link                                                                 |
| `social_remove`      | Remove an existing social link                                                                  |
| `menu_add_item`      | Append an entry to the main menu                                                                |
| `menu_update_item`   | Change an entry of the main menu (vados 0.6.0)                                                  |
| `menu_remove_item`   | Remove an entry from the main menu (vados 0.6.0)                                                |
| `footer_set`         | Replace the site-wide footer content reference                                                  |
| `page_luma_event`    | Link a Luma event to a page                                                                     |
| `search_enable`      | Publish a site search at `/search` (vados 0.5.0)                                                |
| `spare_tile_set`     | Replace the block of links for cells child tiles leave over (vados 0.5.0)                       |
| `spare_tile_remove`  | Remove the spare tile (vados 0.5.0)                                                             |
| `navbar_set`         | Change the navbar theme and dropdown limit (vados 0.5.0)                                        |
| `contact_enable`     | Publish a contact form, or change it (vados 0.7.0)                                              |
| `contact_disable`    | Remove the contact form (vados 0.7.0)                                                           |
| `version`            | Record the version of the vados binary on the worker                                            |

## Results

Each method writes a `result` resource with:

- `command` — the full `vados` subcommand executed
- `exitCode` — process exit code (0 = success, 124 = stopped by the timeout, 101
  = vados crashed, which is a vados bug)
- `stdout` / `stderr` — captured output
- `durationMs` — wall-clock execution time
- `succeeded` — whether the command succeeded
- `ranAt` — ISO timestamp
- `errors` / `warnings` — for `check` and `generate` only: how many errors and
  warnings vados reported, link check included. Left out when vados didn't
  finish (a timeout, a crash or a usage error)

A method finishes successfully even when vados fails, so a workflow should
assert on `succeeded` before continuing. The method itself fails only when vados
can't be started, for example when `vadosBin` isn't on the worker. A run stopped
by the `timeout` is recorded with `exitCode` 124. The `vados-site` skill has a
complete example.

Example CEL reference after a `generate` run on a behavior named `my-site`:

```cel
data.latest("my-site", "generate").attributes.succeeded
data.latest("my-site", "generate").attributes.exitCode
data.latest("my-site", "generate").attributes.stdout
data.latest("my-site", "check").attributes.warnings == 0
```

## Development

```bash
deno test vados_test.ts
swamp extension quality manifest.yaml
swamp extension push manifest.yaml --dry-run
```

`swamp extension quality` and `push` resolve the extension through a swamp
repository; run them inside one or pass `--repo-dir`.

## License

MIT
