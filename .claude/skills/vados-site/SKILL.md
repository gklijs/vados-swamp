---
name: vados-site
description: >
  Use when building, changing or publishing a static site with the @gklijs/vados
  swamp behavior: the order of a publish, broken link checks, events and agendas,
  rescheduling or cancelling an event, feeds, site search, and keeping pages out
  of menus or search engines. Triggers on "vados", "publish the site", "generate
  the site", "check links", "add an event", "reschedule an event", "cancel an
  event", "agenda", "calendar", "atom feed", "site search", "noindex", "unlisted page".
---

# Vados sites

Use the `@gklijs/vados` methods together to change and publish a site. This needs
vados 0.5.0 or later on the worker; on an older binary, the newer methods and
arguments fail with an unrecognized subcommand or argument in `stderr`.

`vados init` is interactive and isn't wrapped. Run it by hand once to scaffold a
new site, then use the methods.

## Read the result of every run

A method finishes as `succeeded` whenever vados could be started, **even if vados
itself failed**. Whether vados succeeded is only in the result data:

```bash
swamp data query 'behavior("my-site") && name == "generate"' --select content
```

Look at `succeeded` and at both `stdout` and `stderr`: `check` and the link check
report problems on `stdout`. To find the data name of another method's run:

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
global argument allows at most 120000 ms.

In a workflow, `dependsOn: succeeded` isn't enough, for the reason above. Add an
assert step after each method:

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

Deploy steps go after `generate-passed`.

## Events

A page has to exist before it can be an event, so run `page_new` first.

**Never invent event details.** Pass only what the user or a source confirmed, and
leave out the rest, so it shows as "not confirmed". A missing `cost` doesn't mean
free, and a registration link isn't a `virtualUrl`.

**`start` and `end` need the UTC offset that `timeZone` really shows on that date.**
Work it out for that date instead of using today's offset: Amsterdam is `+01:00` in
December but `+02:00` in July. A wrong offset is refused.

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
