---
name: vados-site
description: >
  Use when building, changing or publishing a static site with the @gklijs/vados
  swamp behavior: the order of a publish, broken link checks, page weight, events
  and agendas, rescheduling or cancelling an event, tags and topic pages, feeds,
  site search, contact forms, menu changes, and keeping pages out of menus or
  search engines. Triggers on "vados", "publish the site", "generate the site",
  "check links", "page weight", "add an event", "reschedule an event", "cancel an
  event", "ticket price", "agenda", "calendar", "tag a page", "topics", "atom
  feed", "site search", "contact form", "menu item", "noindex", "unlisted page".
---

# Vados sites

Use the `@gklijs/vados` methods together to change and publish a site. This needs
vados 0.8.1 on the worker for everything (0.5.0 for events, search and link checks,
0.6.0 for menu changes and `jobs`, 0.7.0 for contact forms, 0.8.0 for tags and the
newer event details, 0.8.1 for page weight, which crashes on accented text in
0.8.0). On an older binary, the newer methods and arguments fail with an unrecognized
subcommand or argument in `stderr`; run the `version` method and read its `stdout`
before blaming the input.

`vados init` is interactive and isn't wrapped. Run it by hand once to scaffold a
new site, then use the methods.

## Read the result of every run

A method finishes as `succeeded` whenever vados could be started, **even if vados
itself failed**. Only when vados can't be started at all, such as when the binary
isn't on the worker, does the method fail. Whether vados succeeded is only in the
result data:

```bash
swamp data query 'behavior("my-site") && name == "generate"' --select content
```

Look at `succeeded` and at both `stdout` and `stderr`: `check` and the link check
report problems on `stdout`. For `check` and `generate`, `errors` and `warnings`
count what vados reported, link check included; they're left out when vados
didn't finish. An `exitCode` of 2 with "unrecognized subcommand" or "unexpected
argument" means the worker's vados is too old: `stderr` then names its version. An
`exitCode` of 124 means the run was stopped by the `timeout` global argument, not
that vados found a problem. An `exitCode` of 101 with `panicked` in `stderr` is a
crash in vados itself: tell the user, quoting `stderr`, instead of changing their
content to get around it.

Methods that add something (`page_new`, `menu_add_item`, `social_add`, `image_add`)
refuse a duplicate, so running one again records a failure that changed nothing.
Before treating that as a problem, read the output: "a page already exists",
"already in the main menu" or "already registered" means an earlier run did the job. vados checks everything before
it writes, so a refused run never leaves a half-made change. To find the data name of another method's run:

```bash
swamp data query "modelName == 'my-site'" --select name
```

## Publish in this order

1. `check`: stop if `succeeded` is false. It only fails on errors, so read the
   warnings in `stdout` too.
2. `generate` with `checkLinks: true`: stop if `succeeded` is false. The site is
   already written to the destination by then, so don't deploy that directory.

To check a site that's already generated, run `check` with `output` set to its
directory. Add `external: true` only when asked to check other sites: problems
there are only ever warnings, and the requests can take a long time. The `timeout`
global argument defaults to 300000 ms and allows at most 3600000 ms: raise it for
the first `generate` of a site with many images, which has to make every image
variant, AVIF ones included (about 4 to 20 CPU seconds a photo). Later runs reuse
them. A behavior made before vados 0.8.0 may still set `timeout: 60000` itself,
which is too short for that first run.

`check` with `output` and `weight: true` reports in `stdout` what a first visit to
each page downloads, heaviest first, with a CO2 estimate. Use it when asked about
page weight, speed or sustainability. To make pages lighter, suggest fewer or
smaller images and less third-party content; `pageWeightBudget` in `main.json`
makes heavier pages a warning.

`check` warns about readability and accessibility too: vague link text, skipped
heading levels, alt text that says nothing, very long sentences or paragraphs.
Offer to fix those in the user's content, but don't rewrite their words unasked.

To publish, run the `@gklijs/vados-publish` workflow this extension installs,
with the behavior's name as `site`. It runs both steps and stops at the first one
vados fails:

```bash
swamp workflow run @gklijs/vados-publish --input site=my-site
```

When it fails, read the failed method's result, as above. To build a workflow of
your own, `dependsOn: succeeded` isn't enough, for the reason above. Add an assert
step after each method, as `@gklijs/vados-publish` does:

```yaml
jobs:
  - name: publish
    description: Check, then generate
    steps:
      - name: check
        description: Validate the source and image trees
        task:
          type: behavior
          behavior: my-site
          methodName: check
          inputs: {}
      - name: check-passed
        description: Stop when vados check found errors
        dependsOn:
          - step: check
            condition:
              type: succeeded
        task:
          type: assert
          expr: >-
            data.latest("my-site", "check").attributes.succeeded == true
          message: vados check found errors
      - name: generate
        description: Publish the site and check its links
        dependsOn:
          - step: check-passed
            condition:
              type: succeeded
        task:
          type: behavior
          behavior: my-site
          methodName: generate
          inputs:
            checkLinks: true
      - name: generate-passed
        description: Stop when generating or the link check failed
        dependsOn:
          - step: generate
            condition:
              type: succeeded
        task:
          type: assert
          expr: >-
            data.latest("my-site", "generate").attributes.succeeded == true
          message: vados generate or its link check failed
```

Deploy steps go after `generate-passed`. To also stop on warnings, assert on
`data.latest("my-site", "check").attributes.warnings == 0`.

## Events

A page has to exist before it can be an event, so run `page_new` first.

**Never invent event details.** Pass only what the user or a source confirmed, and
leave out the rest, so it shows as "not confirmed". A missing `cost` doesn't mean
free, and a registration link isn't a `virtualUrl`.

**`start` and `end` need the UTC offset that `timeZone` really shows on that date.**
Work it out for that date instead of using today's offset: Amsterdam is `+01:00` in
December but `+02:00` in July. A wrong offset is refused.

**Give search engines the details in the form they read.** When the address is
known in parts, pass `street`, `postalCode`, `locality`, `region` and `country`
instead of one line of `address` (never both). When the price is known, pass
`price` as a number (`0` when confirmed free) with its `currency`, such as `EUR`,
and keep `cost` for what readers see, such as "€12.50, students €8". `availability`
(`in-stock`, `sold-out`, `pre-order`), `validFrom` (when registration opens, with the
right offset like `start`), `performers` and `organiserUrl` are optional too. The
same rule applies: only what's confirmed.

**`page_set_event` replaces the whole event.** Details left out are removed, so to
change one detail, first read the page's `page.json`, then pass every detail it
already has along with the change:

```bash
swamp behavior run @gklijs/vados page_set_event my-site --input '{
  "path": "/agenda/jam",
  "start": "2026-12-06T14:00:00+01:00",
  "timeZone": "Europe/Amsterdam",
  "venue": "Hall",
  "attendance": "in-person",
  "status": "rescheduled"
}'
```

**To reschedule or cancel, keep the page's path.** The path is the event's identity,
for search engines and for calendars, so a new path counts as a new event. Set `status` to `rescheduled`, `postponed` or
`cancelled` rather than removing the page.

**Leave `sequence` alone.** vados raises it whenever an event changes, which is how
calendar subscribers pick up the change. Set it only to repair a wrong value.

Use `page_enable_agenda` to list events on a page, soonest first. Without `from` it
lists the events below that page. Calendar files need a `siteUrl` in `main.json`;
`check` warns about events without one.

Events hosted on Luma use `page_luma_event`. They only join agendas and calendars
when given `start` and `timeZone`.

## Tags

`page_new` takes `tags`; `page_add_tag` adds tags to an existing page, keeping the
ones it has, and `page_remove_tag` removes them. Each tag gets a page at
`/topics/<tag>` (moved with `tags.path` in `main.json`), and `/topics` lists them
all. Tags differing only in case or accents are one tag. Reuse the spelling the
site already has: read other pages' `tags` before adding a new one, because `check`
warns about tags written differently or differing only by a final `s`.

## Site settings without a method

vados has no command for these `main.json` settings, so edit the file and run
`check` afterwards: `colors` (hex `primary`, `link`, `info`, `success`, `warning`,
`danger`), `readingTime`, `comfortableTypography`, `pageWeightBudget`,
`speculationRules`, `viewTransitions`, `tags.path`, and an `author` with
`"type": "organization"`, `logo` and `parentOrganization`. The
[configuration reference](https://vados.gklijs.tech/configuration) describes each.

A site made by an earlier `vados init` may still compile Bulma with npm and Sass.
It keeps working; moving it to `colors.primary` is the user's call, as
[The stylesheet](https://vados.gklijs.tech/guides/look-and-feel#the-stylesheet)
explains. A site with a strict Content-Security-Policy needs it updated for vados
0.8.0's speculation rules; point the user to
[Hosting](https://vados.gklijs.tech/guides/publishing#hosting) rather than turning
`speculationRules` off unasked.

## Unlisted or noindex

These answer different questions, and are often confused:

| Setting           | Set with           | Effect                                                                                   |
| ----------------- | ------------------ | ---------------------------------------------------------------------------------------- |
| `"listed": false` | Edit `page.json`   | In no menu, side tile, feed or sitemap. Search engines can still find it through a link. |
| `noindex`         | `page_set_noindex` | Kept out of search results, the sitemap and site search. Still in menus and side tiles.  |

- For a page people should only reach through a link you give them, use
  `"listed": false`. It isn't private: anyone with the address can open it.
- For a page people may browse to but that's no use in search results, such as a
  confirmation page, use `noindex`. `check` warns when such a page is still listed;
  that's sometimes intended, so read the warning instead of always "fixing" it.
- A 404 page uses both.

## Feeds and search

**Feeds, agendas and search skip unlisted pages** unless `includeUnlisted` is set.
Search also always skips `noindex` pages, whatever `includeUnlisted` says.

- `page_enable_feed` lists dated children, so give posts a `date`. It needs
  `siteUrl` once if `main.json` has none yet. `check` warns about a feed with no
  entries.
- `page_new` under a parent with `childOrder` set to a date order uses today when
  `date` is left out. Pass `date` when publishing something older.
- `search_enable` covers every listed page unless `from` narrows it, and adds a menu
  entry unless `noMenu` is set.

**Settings left out stay as they were, so these methods can't clear one.** Running
`search_enable` with no `from`, or `includeUnlisted: false`, doesn't undo an earlier
`from` or `includeUnlisted`. To clear a setting, edit `main.json` or the page's
`page.json`.

`navbar_set` also keeps what isn't given. `spare_tile_set` replaces the whole list
of links, each written as `/url=Title`.

## Menu

`menu_add_item` appends an entry. `menu_update_item` and `menu_remove_item` find
one by a substring of its URL; when several match, the run fails until `index`
picks one, so read `menu.json` first. `menu_update_item` keeps what isn't given;
use `clearTitle` (so the entry shows its page's own title) or `clearIcon` to
remove one, and `position` to move it.

## Contact form

`contact_enable` publishes a form at `/contact`, adds it to the main menu, and adds
a thank-you page. The first run needs `backend`:

- `netlify`: Netlify Forms. Only works on a site hosted on Netlify.
- `cloudflare`: a Worker next to the static files. vados writes
  `worker/contact.js` next to the source tree, unless it exists, and when the
  Wrangler configuration isn't ready, prints the settings to add in `stdout`. Pass
  them on to the user: they need the user's own addresses, and the Turnstile secret
  is set with `npx wrangler secret put TURNSTILE_SECRET_KEY`, never in a file.
- `custom`: a form service of the user's own at an `https://` `endpoint`, with the
  `honeypotField` and `hiddenFields` that service expects.

Ask the user which backend fits where the site is hosted instead of choosing one.
Running it again changes the form and keeps every setting left out. A social link
to `/contact` (with `icon`, `brandColor` and `label`) gives the form an envelope
next to the other social icons. `contact_disable` removes the form but not the
Worker.
