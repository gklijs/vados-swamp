// vados_test.ts
/**
 * Tests for the Vados swamp extension.
 * Covers argument schema validation and command-argument building against
 * the real exported schemas and builders — all pure logic, no network or
 * subprocess.
 *
 * @module
 */
import {
  assertEquals,
  assertRejects,
  assertStringIncludes,
  assertThrows,
} from "jsr:@std/assert@1.0.6";
import {
  createModelTestContext,
  withMockedCommand,
} from "jsr:@swamp-club/swamp-testing@0.20261011.51";
import {
  behavior,
  buildCheckArgs,
  buildContactDisableArgs,
  buildContactEnableArgs,
  buildFooterSetArgs,
  buildGenerateArgs,
  buildImageAddArgs,
  buildLumaEventArgs,
  buildMenuAddItemArgs,
  buildMenuRemoveItemArgs,
  buildMenuUpdateItemArgs,
  buildNavbarSetArgs,
  buildPageAddImageArgs,
  buildPageAddTagArgs,
  buildPageEnableAgendaArgs,
  buildPageEnableFeedArgs,
  buildPageNewArgs,
  buildPageRemoveTagArgs,
  buildPageSetEventArgs,
  buildPageSetNoindexArgs,
  buildSearchEnableArgs,
  buildSocialAddArgs,
  buildSocialRemoveArgs,
  buildSocialUpdateArgs,
  buildSpareTileRemoveArgs,
  buildSpareTileSetArgs,
  buildVersionArgs,
  CheckArgsSchema,
  ContactEnableArgsSchema,
  countFindings,
  flagValue,
  FooterSetArgsSchema,
  GenerateArgsSchema,
  GlobalArgsSchema,
  ImageAddArgsSchema,
  isUnknownToVados,
  LumaEventArgsSchema,
  MenuAddItemArgsSchema,
  MenuRemoveItemArgsSchema,
  MenuUpdateItemArgsSchema,
  NavbarSetArgsSchema,
  PageAddImageArgsSchema,
  PageAddTagArgsSchema,
  PageEnableAgendaArgsSchema,
  PageEnableFeedArgsSchema,
  PageNewArgsSchema,
  PageRemoveTagArgsSchema,
  PageSetEventArgsSchema,
  SearchEnableArgsSchema,
  SocialAddArgsSchema,
  SocialRemoveArgsSchema,
  SocialUpdateArgsSchema,
  SpareTileSetArgsSchema,
  SUPPORTED_VADOS,
  TIMEOUT_EXIT_CODE,
  VadosResultSchema,
} from "./vados.ts";

const ROOTS = { source: "root", imgSource: "imgroot" };

Deno.test("GlobalArgsSchema applies correct defaults", () => {
  const parsed = GlobalArgsSchema.parse({});
  assertEquals(parsed.vadosBin, "vados");
  assertEquals(parsed.source, "root");
  assertEquals(parsed.imgSource, "imgroot");
  assertEquals(parsed.destination, "public");
  assertEquals(parsed.timeout, 300000);
});

Deno.test("PageNewArgsSchema requires path and title", () => {
  assertThrows(
    () => PageNewArgsSchema.parse({ url: "/test" }),
    Error,
  );
  assertThrows(
    () => PageNewArgsSchema.parse({ path: "/test" }),
    Error,
  );
});

Deno.test("PageNewArgsSchema accepts minimal args", () => {
  const parsed = PageNewArgsSchema.parse({
    path: "/blog/post1",
    title: "My Post",
  });
  assertEquals(parsed.path, "/blog/post1");
  assertEquals(parsed.title, "My Post");
  assertEquals(parsed.content, undefined);
  assertEquals(parsed.imageRef, undefined);
  assertEquals(parsed.order, undefined);
});

Deno.test("PageNewArgsSchema accepts content, hero image, and extras", () => {
  const parsed = PageNewArgsSchema.parse({
    path: "/team",
    title: "Team",
    content: "team.md",
    imageRef: "/team/alice",
    subTitle: "The people",
    icon: "account-group",
    summary: "Who we are",
    order: 2,
  });
  assertEquals(parsed.content, "team.md");
  assertEquals(parsed.imageRef, "/team/alice");
  assertEquals(parsed.subTitle, "The people");
  assertEquals(parsed.icon, "account-group");
  assertEquals(parsed.summary, "Who we are");
  assertEquals(parsed.order, 2);
});

Deno.test("PageNewArgsSchema rejects empty path", () => {
  assertThrows(
    () => PageNewArgsSchema.parse({ path: "", title: "Test" }),
    Error,
  );
});

Deno.test("PageAddImageArgsSchema accepts a new image with alt text", () => {
  const parsed = PageAddImageArgsSchema.parse({
    path: "/team",
    dir: "team",
    fileName: "alice.jpg",
    altText: "Alice smiling",
  });
  assertEquals(parsed.fileName, "alice.jpg");
  assertEquals(parsed.altText, "Alice smiling");
});

Deno.test("PageAddImageArgsSchema accepts an existing reference", () => {
  const parsed = PageAddImageArgsSchema.parse({
    path: "/team",
    existingReference: "/team/alice",
    as: "hero",
  });
  assertEquals(parsed.existingReference, "/team/alice");
  assertEquals(parsed.as, "hero");
});

Deno.test("PageAddImageArgsSchema rejects both naming modes at once", () => {
  assertThrows(
    () =>
      PageAddImageArgsSchema.parse({
        path: "/team",
        existingReference: "/team/alice",
        fileName: "alice.jpg",
        altText: "Alice smiling",
      }),
    Error,
  );
});

Deno.test("PageAddImageArgsSchema rejects neither naming mode", () => {
  assertThrows(
    () => PageAddImageArgsSchema.parse({ path: "/team" }),
    Error,
  );
});

Deno.test("PageAddImageArgsSchema rejects altText with existing reference", () => {
  assertThrows(
    () =>
      PageAddImageArgsSchema.parse({
        path: "/team",
        existingReference: "/team/alice",
        altText: "Alice smiling",
      }),
    Error,
  );
});

Deno.test("PageAddImageArgsSchema requires altText for a new image", () => {
  assertThrows(
    () =>
      PageAddImageArgsSchema.parse({
        path: "/team",
        fileName: "alice.jpg",
      }),
    Error,
  );
});

Deno.test("PageAddImageArgsSchema rejects unknown role or side", () => {
  assertThrows(
    () =>
      PageAddImageArgsSchema.parse({
        path: "/team",
        existingReference: "/team/alice",
        as: "Hero",
      }),
    Error,
  );
  assertThrows(
    () =>
      PageAddImageArgsSchema.parse({
        path: "/team",
        existingReference: "/team/alice",
        side: "top",
      }),
    Error,
  );
});

Deno.test("ImageAddArgsSchema requires fileName and altText, dir optional", () => {
  assertThrows(
    () => ImageAddArgsSchema.parse({ fileName: "alice.jpg" }),
    Error,
  );
  const parsed = ImageAddArgsSchema.parse({
    fileName: "alice.jpg",
    altText: "Alice smiling",
  });
  assertEquals(parsed.dir, undefined);
  assertEquals(parsed.altText, "Alice smiling");
});

Deno.test("SocialAddArgsSchema accepts provider+handle", () => {
  const parsed = SocialAddArgsSchema.parse({
    provider: "github",
    handle: "gklijs",
  });
  assertEquals(parsed.provider, "github");
  assertEquals(parsed.handle, "gklijs");
  assertEquals(parsed.url, undefined);
});

Deno.test("SocialAddArgsSchema accepts url+icon+label", () => {
  const parsed = SocialAddArgsSchema.parse({
    url: "https://bsky.app/profile/gklijs",
    icon: "bluesky",
    brandColor: "#1DA1F2",
    label: "Bluesky",
  });
  assertEquals(parsed.url, "https://bsky.app/profile/gklijs");
  assertEquals(parsed.icon, "bluesky");
});

Deno.test("SocialAddArgsSchema rejects provider without handle", () => {
  assertThrows(
    () => SocialAddArgsSchema.parse({ provider: "github" }),
    Error,
  );
});

Deno.test("SocialAddArgsSchema rejects handle without provider", () => {
  assertThrows(
    () => SocialAddArgsSchema.parse({ handle: "gklijs" }),
    Error,
  );
});

Deno.test("SocialAddArgsSchema rejects provider and url together", () => {
  assertThrows(
    () =>
      SocialAddArgsSchema.parse({
        provider: "github",
        handle: "gklijs",
        url: "https://example.com",
      }),
    Error,
  );
});

Deno.test("SocialAddArgsSchema rejects empty args", () => {
  assertThrows(
    () => SocialAddArgsSchema.parse({}),
    Error,
  );
});

Deno.test("SocialAddArgsSchema rejects invalid URL", () => {
  assertThrows(
    () => SocialAddArgsSchema.parse({ url: "not-a-url" }),
    Error,
  );
});

Deno.test("SocialUpdateArgsSchema requires match and a link", () => {
  assertThrows(
    () => SocialUpdateArgsSchema.parse({ match: "example.com" }),
    Error,
  );
  const parsed = SocialUpdateArgsSchema.parse({
    match: "example.com",
    index: 1,
    url: "https://example.org",
  });
  assertEquals(parsed.match, "example.com");
  assertEquals(parsed.index, 1);
});

Deno.test("SocialRemoveArgsSchema requires match", () => {
  assertThrows(
    () => SocialRemoveArgsSchema.parse({}),
    Error,
  );
  const parsed = SocialRemoveArgsSchema.parse({ match: "example.com" });
  assertEquals(parsed.match, "example.com");
});

Deno.test("MenuAddItemArgsSchema requires url", () => {
  assertThrows(
    () => MenuAddItemArgsSchema.parse({ title: "Test" }),
    Error,
  );
});

Deno.test("MenuAddItemArgsSchema accepts internal url without title", () => {
  const parsed = MenuAddItemArgsSchema.parse({ url: "/about" });
  assertEquals(parsed.url, "/about");
  assertEquals(parsed.title, undefined);
});

Deno.test("MenuAddItemArgsSchema requires title for external url", () => {
  assertThrows(
    () => MenuAddItemArgsSchema.parse({ url: "https://example.com" }),
    Error,
  );
  const parsed = MenuAddItemArgsSchema.parse({
    url: "https://example.com",
    title: "Example",
    icon: "globe",
  });
  assertEquals(parsed.title, "Example");
});

Deno.test("FooterSetArgsSchema requires content", () => {
  assertThrows(
    () => FooterSetArgsSchema.parse({}),
    Error,
  );
  const parsed = FooterSetArgsSchema.parse({ content: "footer.md" });
  assertEquals(parsed.content, "footer.md");
});

Deno.test("LumaEventArgsSchema requires an evt-... event id", () => {
  assertThrows(
    () =>
      LumaEventArgsSchema.parse({
        path: "/events",
        eventId: "abc",
        title: "Jam",
      }),
    Error,
  );
  const parsed = LumaEventArgsSchema.parse({
    path: "/events",
    eventId: "evt-AbC123",
    title: "Jam",
  });
  assertEquals(parsed.eventId, "evt-AbC123");
  assertEquals(parsed.display, "event-page");
});

Deno.test("LumaEventArgsSchema accepts all display values", () => {
  for (const display of ["event-page", "register-button", "both"]) {
    const parsed = LumaEventArgsSchema.parse({
      path: "/events",
      eventId: "evt-a1",
      title: "Jam",
      display,
    });
    assertEquals(parsed.display, display);
  }
  assertThrows(
    () =>
      LumaEventArgsSchema.parse({
        path: "/events",
        eventId: "evt-a1",
        title: "Jam",
        display: "eventPage",
      }),
    Error,
  );
});

Deno.test("buildCheckArgs and buildGenerateArgs build correct argument arrays", () => {
  assertEquals(buildCheckArgs({}, ROOTS), [
    "check",
    "--source",
    "root",
    "--img-source",
    "imgroot",
  ]);
  assertEquals(
    buildGenerateArgs({}, { ...ROOTS, destination: "public" }),
    [
      "generate",
      "--source",
      "root",
      "--img-source",
      "imgroot",
      "--destination",
      "public",
    ],
  );
});

Deno.test("buildCheckArgs and buildGenerateArgs add link-check flags", () => {
  assertEquals(
    buildCheckArgs({ output: "public", external: true }, ROOTS),
    [
      "check",
      "--source",
      "root",
      "--img-source",
      "imgroot",
      "--output",
      "public",
      "--external",
    ],
  );
  assertEquals(
    buildGenerateArgs(
      { checkLinks: true, external: true },
      { ...ROOTS, destination: "public" },
    ),
    [
      "generate",
      "--source",
      "root",
      "--img-source",
      "imgroot",
      "--destination",
      "public",
      "--check-links",
      "--external",
    ],
  );
});

Deno.test("external requires a link check, as vados does", () => {
  assertThrows(() => CheckArgsSchema.parse({ external: true }), Error);
  assertThrows(() => GenerateArgsSchema.parse({ external: true }), Error);
  CheckArgsSchema.parse({ output: "public", external: true });
  GenerateArgsSchema.parse({ checkLinks: true, external: true });
});

Deno.test("PageNewArgsSchema validates date and childOrder", () => {
  const base = { path: "/blog", title: "Blog" };
  PageNewArgsSchema.parse({ ...base, date: "2026-11-02" });
  PageNewArgsSchema.parse({ ...base, date: "2026-11-02T09:30" });
  assertThrows(
    () => PageNewArgsSchema.parse({ ...base, date: "2 November" }),
    Error,
  );
  assertThrows(
    () => PageNewArgsSchema.parse({ ...base, childOrder: "dateDesc" }),
    Error,
  );
});

Deno.test("buildPageNewArgs passes date and childOrder", () => {
  const args = buildPageNewArgs(
    {
      path: "/blog",
      title: "Blog",
      date: "2026-11-02",
      childOrder: "date-desc",
    },
    ROOTS,
  );
  assertEquals(args.slice(-4), [
    "--date",
    "2026-11-02",
    "--child-order",
    "date-desc",
  ]);
});

Deno.test("buildPageEnableFeedArgs repeats from and maps every flag", () => {
  const parsed = PageEnableFeedArgsSchema.parse({
    path: "/blog",
    title: "News",
    limit: 10,
    siteUrl: "https://example.com",
    from: ["/a", "/b"],
    depth: 0,
    includeUnlisted: true,
    summariesOnly: true,
  });
  assertEquals(buildPageEnableFeedArgs(parsed, ROOTS), [
    "page",
    "enable-feed",
    "--source",
    "root",
    "--path",
    "/blog",
    "--title",
    "News",
    "--limit",
    "10",
    "--site-url",
    "https://example.com",
    "--from",
    "/a",
    "--from",
    "/b",
    "--depth",
    "0",
    "--include-unlisted",
    "--summaries-only",
  ]);
  assertThrows(
    () => PageEnableFeedArgsSchema.parse({ path: "/blog", limit: 0 }),
    Error,
  );
});

Deno.test("PageSetEventArgsSchema requires path, start and timeZone", () => {
  assertThrows(
    () =>
      PageSetEventArgsSchema.parse({
        path: "/jam",
        start: "2026-11-05T14:00:00+01:00",
      }),
    Error,
  );
  assertThrows(
    () =>
      PageSetEventArgsSchema.parse({
        path: "/jam",
        timeZone: "Europe/Amsterdam",
      }),
    Error,
  );
  assertThrows(
    () =>
      PageSetEventArgsSchema.parse({
        path: "/jam",
        start: "2026-11-05T14:00:00+01:00",
        timeZone: "Europe/Amsterdam",
        attendance: "inPerson",
      }),
    Error,
  );
});

Deno.test("buildPageSetEventArgs leaves out details that aren't given", () => {
  assertEquals(
    buildPageSetEventArgs({
      path: "/jam",
      start: "2026-11-05T14:00:00+01:00",
      timeZone: "Europe/Amsterdam",
    }, ROOTS),
    [
      "page",
      "set-event",
      "--source",
      "root",
      "--path",
      "/jam",
      "--start",
      "2026-11-05T14:00:00+01:00",
      "--time-zone",
      "Europe/Amsterdam",
    ],
  );
});

Deno.test("buildPageSetEventArgs maps every detail", () => {
  assertEquals(
    buildPageSetEventArgs({
      path: "/jam",
      start: "2026-11-05T14:00:00+01:00",
      timeZone: "Europe/Amsterdam",
      end: "2026-11-05T15:00:00+01:00",
      attendance: "in-person",
      status: "rescheduled",
      organiser: "Group",
      venue: "Hall",
      address: "Street 1",
      cost: "5 euro",
      registrationUrl: "https://example.com/register",
      virtualUrl: "https://example.com/live",
      sequence: 0,
    }, ROOTS).slice(10),
    [
      "--end",
      "2026-11-05T15:00:00+01:00",
      "--attendance",
      "in-person",
      "--status",
      "rescheduled",
      "--organiser",
      "Group",
      "--venue",
      "Hall",
      "--address",
      "Street 1",
      "--cost",
      "5 euro",
      "--registration-url",
      "https://example.com/register",
      "--virtual-url",
      "https://example.com/live",
      "--sequence",
      "0",
    ],
  );
});

Deno.test("buildPageEnableAgendaArgs selects pages", () => {
  const parsed = PageEnableAgendaArgsSchema.parse({
    path: "/agenda",
    from: ["/events"],
    depth: 1,
    includeUnlisted: true,
  });
  assertEquals(buildPageEnableAgendaArgs(parsed, ROOTS), [
    "page",
    "enable-agenda",
    "--source",
    "root",
    "--path",
    "/agenda",
    "--from",
    "/events",
    "--depth",
    "1",
    "--include-unlisted",
  ]);
});

Deno.test("buildPageSetNoindexArgs passes off only when set", () => {
  const base = [
    "page",
    "set-noindex",
    "--source",
    "root",
    "--path",
    "/thanks",
  ];
  assertEquals(buildPageSetNoindexArgs({ path: "/thanks" }, ROOTS), base);
  assertEquals(
    buildPageSetNoindexArgs({ path: "/thanks", off: true }, ROOTS),
    [...base, "--off"],
  );
});

Deno.test("buildSearchEnableArgs needs no arguments and maps all of them", () => {
  assertEquals(buildSearchEnableArgs(SearchEnableArgsSchema.parse({}), ROOTS), [
    "search",
    "enable",
    "--source",
    "root",
  ]);
  assertEquals(
    buildSearchEnableArgs(
      { from: ["/blog"], depth: 2, includeUnlisted: true, noMenu: true },
      ROOTS,
    ).slice(4),
    ["--from", "/blog", "--depth", "2", "--include-unlisted", "--no-menu"],
  );
});

Deno.test("SpareTileSetArgsSchema needs links of the form /url=Title", () => {
  assertThrows(() => SpareTileSetArgsSchema.parse({ links: [] }), Error);
  assertThrows(
    () => SpareTileSetArgsSchema.parse({ links: ["/topics"] }),
    Error,
  );
});

Deno.test("buildSpareTileSetArgs repeats link; remove takes only the source", () => {
  assertEquals(
    buildSpareTileSetArgs(
      { title: "More", links: ["/topics=All topics", "/feed.xml=Subscribe"] },
      ROOTS,
    ),
    [
      "spare-tile",
      "set",
      "--source",
      "root",
      "--title",
      "More",
      "--link",
      "/topics=All topics",
      "--link",
      "/feed.xml=Subscribe",
    ],
  );
  assertEquals(buildSpareTileRemoveArgs(ROOTS), [
    "spare-tile",
    "remove",
    "--source",
    "root",
  ]);
});

Deno.test("NavbarSetArgsSchema needs a setting to change", () => {
  assertThrows(() => NavbarSetArgsSchema.parse({}), Error);
  assertThrows(() => NavbarSetArgsSchema.parse({ dropdownLimit: 0 }), Error);
  assertEquals(
    buildNavbarSetArgs({ theme: "dark", dropdownLimit: 8 }, ROOTS),
    [
      "navbar",
      "set",
      "--source",
      "root",
      "--theme",
      "dark",
      "--dropdown-limit",
      "8",
    ],
  );
});

Deno.test("LumaEventArgsSchema ties start and timeZone together", () => {
  const base = { path: "/events", eventId: "evt-a", title: "A" };
  const start = "2026-11-05T14:00:00+01:00";
  assertThrows(() => LumaEventArgsSchema.parse({ ...base, start }), Error);
  assertThrows(
    () => LumaEventArgsSchema.parse({ ...base, timeZone: "Europe/Amsterdam" }),
    Error,
  );
  assertThrows(() => LumaEventArgsSchema.parse({ ...base, end: start }), Error);
  const parsed = LumaEventArgsSchema.parse({
    ...base,
    start,
    end: "2026-11-05T15:00:00+01:00",
    timeZone: "Europe/Amsterdam",
  });
  assertEquals(buildLumaEventArgs(parsed, ROOTS).slice(-6), [
    "--start",
    start,
    "--end",
    "2026-11-05T15:00:00+01:00",
    "--time-zone",
    "Europe/Amsterdam",
  ]);
});

Deno.test("buildPageNewArgs builds correct argument array", () => {
  const args = buildPageNewArgs(
    PageNewArgsSchema.parse({ path: "/blog/post1", title: "My Post" }),
    ROOTS,
  );
  assertEquals(args, [
    "page",
    "new",
    "--source",
    "root",
    "--path",
    "/blog/post1",
    "--title",
    "My Post",
  ]);
});

Deno.test("buildPageNewArgs includes optional flags when set", () => {
  const args = buildPageNewArgs(
    PageNewArgsSchema.parse({
      path: "/team",
      title: "Team",
      content: "team.md",
      imageRef: "/team/alice",
      subTitle: "The people",
      icon: "account-group",
      summary: "Who we are",
      order: 2,
    }),
    ROOTS,
  );
  assertEquals(args, [
    "page",
    "new",
    "--source",
    "root",
    "--path",
    "/team",
    "--title",
    "Team",
    "--content",
    "team.md",
    "--img-source",
    "imgroot",
    "--image",
    "/team/alice",
    "--sub-title",
    "The people",
    "--icon",
    "account-group",
    "--summary",
    "Who we are",
    "--order",
    "2",
  ]);
});

Deno.test("buildPageAddImageArgs builds new-image and existing-reference forms", () => {
  const fresh = buildPageAddImageArgs(
    PageAddImageArgsSchema.parse({
      path: "/team",
      dir: "team",
      fileName: "alice.jpg",
      altText: "Alice smiling",
      as: "notification",
      caption: "Alice at the offsite",
      side: "left",
    }),
    ROOTS,
  );
  assertEquals(fresh, [
    "page",
    "add-image",
    "--source",
    "root",
    "--img-source",
    "imgroot",
    "--path",
    "/team",
    "--file-name",
    "alice.jpg",
    "--dir",
    "team",
    "--alt-text",
    "Alice smiling",
    "--as",
    "notification",
    "--caption",
    "Alice at the offsite",
    "--side",
    "left",
  ]);

  const existing = buildPageAddImageArgs(
    PageAddImageArgsSchema.parse({
      path: "/team",
      existingReference: "/team/alice",
      as: "hero",
    }),
    ROOTS,
  );
  assertEquals(existing, [
    "page",
    "add-image",
    "--source",
    "root",
    "--img-source",
    "imgroot",
    "--path",
    "/team",
    "--existing-reference",
    "/team/alice",
    "--as",
    "hero",
  ]);
});

Deno.test("buildImageAddArgs builds correct argument array", () => {
  const withDir = buildImageAddArgs(
    ImageAddArgsSchema.parse({
      dir: "team",
      fileName: "alice.jpg",
      altText: "Alice smiling",
      title: "Alice",
    }),
    { imgSource: "imgroot" },
  );
  assertEquals(withDir, [
    "image",
    "add",
    "--img-source",
    "imgroot",
    "--dir",
    "team",
    "--file-name",
    "alice.jpg",
    "--alt-text",
    "Alice smiling",
    "--title",
    "Alice",
  ]);

  const rootDir = buildImageAddArgs(
    ImageAddArgsSchema.parse({
      fileName: "logo.png",
      altText: "Site logo",
    }),
    { imgSource: "imgroot" },
  );
  assertEquals(rootDir, [
    "image",
    "add",
    "--img-source",
    "imgroot",
    "--file-name",
    "logo.png",
    "--alt-text",
    "Site logo",
  ]);
});

Deno.test("buildSocialAddArgs builds provider+handle args", () => {
  const args = buildSocialAddArgs(
    SocialAddArgsSchema.parse({ provider: "github", handle: "gklijs" }),
    { source: "root" },
  );
  assertEquals(args, [
    "social",
    "add",
    "--source",
    "root",
    "--provider",
    "github",
    "--handle",
    "gklijs",
  ]);
});

Deno.test("buildSocialAddArgs builds url-based args", () => {
  const args = buildSocialAddArgs(
    SocialAddArgsSchema.parse({
      url: "https://example.com",
      icon: "globe",
      label: "Example",
    }),
    { source: "root" },
  );
  assertEquals(args, [
    "social",
    "add",
    "--source",
    "root",
    "--url",
    "https://example.com",
    "--icon",
    "globe",
    "--label",
    "Example",
  ]);
});

Deno.test("buildSocialUpdateArgs and buildSocialRemoveArgs include match and index", () => {
  const update = buildSocialUpdateArgs(
    SocialUpdateArgsSchema.parse({
      match: "example.com",
      index: 1,
      url: "https://example.org",
    }),
    { source: "root" },
  );
  assertEquals(update, [
    "social",
    "update",
    "--source",
    "root",
    "--match",
    "example.com",
    "--index",
    "1",
    "--url",
    "https://example.org",
  ]);

  const remove = buildSocialRemoveArgs(
    SocialRemoveArgsSchema.parse({ match: "example.com" }),
    { source: "root" },
  );
  assertEquals(remove, [
    "social",
    "remove",
    "--source",
    "root",
    "--match",
    "example.com",
  ]);
});

Deno.test("buildMenuAddItemArgs builds correct argument array", () => {
  const args = buildMenuAddItemArgs(
    MenuAddItemArgsSchema.parse({ url: "/blog", title: "Blog", icon: "post" }),
    { source: "root" },
  );
  assertEquals(args, [
    "menu",
    "add-item",
    "--source",
    "root",
    "--url",
    "/blog",
    "--title",
    "Blog",
    "--icon",
    "post",
  ]);
});

Deno.test("buildFooterSetArgs builds correct argument array", () => {
  const args = buildFooterSetArgs(
    FooterSetArgsSchema.parse({ content: "footer.md" }),
    { source: "root" },
  );
  assertEquals(args, [
    "footer",
    "set",
    "--source",
    "root",
    "--content",
    "footer.md",
  ]);
});

Deno.test("buildLumaEventArgs builds correct argument array", () => {
  const args = buildLumaEventArgs(
    LumaEventArgsSchema.parse({
      path: "/events",
      eventId: "evt-AbC123",
      title: "Spring jam",
      display: "both",
      buttonLabel: "Sign up",
    }),
    { source: "root" },
  );
  assertEquals(args, [
    "page",
    "add-luma-event",
    "--source",
    "root",
    "--path",
    "/events",
    "--event-id",
    "evt-AbC123",
    "--title",
    "Spring jam",
    "--display",
    "both",
    "--button-label",
    "Sign up",
  ]);
});

Deno.test("VadosResultSchema validates successful result", () => {
  const result = VadosResultSchema.parse({
    command: "vados check --source root",
    exitCode: 0,
    stdout: "",
    stderr: "",
    durationMs: 1234,
    succeeded: true,
    ranAt: "2026-10-14T12:00:00Z",
  });
  assertEquals(result.exitCode, 0);
  assertEquals(result.succeeded, true);
});

Deno.test("VadosResultSchema validates failed result", () => {
  const result = VadosResultSchema.parse({
    command: "vados check --source root",
    exitCode: 1,
    stdout: "",
    stderr: "Error: invalid source path",
    durationMs: 500,
    succeeded: false,
    ranAt: "2026-10-14T12:00:00Z",
  });
  assertEquals(result.exitCode, 1);
  assertEquals(result.succeeded, false);
  assertEquals(result.stderr, "Error: invalid source path");
});

Deno.test("VadosResultSchema rejects missing required field", () => {
  assertThrows(
    () => VadosResultSchema.parse({ exitCode: 0, stdout: "" }),
    Error,
  );
});

type ExecuteContext = Parameters<typeof behavior.methods.check.execute>[1];

function contextFor(
  options?: Parameters<typeof createModelTestContext>[0],
) {
  const created = createModelTestContext(options);
  return {
    ...created,
    context: created.context as unknown as ExecuteContext,
  };
}

const GLOBAL_ARGS = GlobalArgsSchema.parse({});

Deno.test("check method runs vados and writes a result resource", async () => {
  const { context, getWrittenResources } = contextFor({
    globalArgs: GLOBAL_ARGS,
    methodName: "check",
  });
  const { result, calls } = await withMockedCommand(
    [{ stdout: "check passed\n", code: 0 }],
    () => behavior.methods.check.execute({}, context),
  );
  assertEquals(calls.length, 1);
  assertEquals(calls[0].command, "vados");
  assertEquals(calls[0].args, [
    "check",
    "--source",
    "root",
    "--img-source",
    "imgroot",
  ]);
  const written = getWrittenResources();
  assertEquals(written.length, 1);
  assertEquals(written[0].specName, "result");
  assertEquals(written[0].name, "check");
  assertEquals(written[0].data.succeeded, true);
  assertEquals(written[0].data.exitCode, 0);
  assertEquals(written[0].data.stdout, "check passed\n");
  assertEquals(result.dataHandles.length, 1);
});

Deno.test("generate method records failures without throwing", async () => {
  const { context, getWrittenResources } = contextFor({
    globalArgs: { ...GLOBAL_ARGS, destination: "dist" },
    methodName: "generate",
  });
  const { calls } = await withMockedCommand(
    [{ stdout: "", stderr: "source tree missing", code: 1 }],
    () => behavior.methods.generate.execute({}, context),
  );
  assertEquals(calls[0].args, [
    "generate",
    "--source",
    "root",
    "--img-source",
    "imgroot",
    "--destination",
    "dist",
  ]);
  const written = getWrittenResources();
  assertEquals(written[0].name, "generate");
  assertEquals(written[0].data.succeeded, false);
  assertEquals(written[0].data.exitCode, 1);
  assertEquals(written[0].data.stderr, "source tree missing");
});

Deno.test("page_new method sanitizes the instance name and quotes args", async () => {
  const { context, getWrittenResources } = contextFor({
    globalArgs: GLOBAL_ARGS,
    methodName: "page_new",
  });
  const { calls } = await withMockedCommand(
    [{ stdout: "", code: 0 }],
    () =>
      behavior.methods.page_new.execute({
        path: "/blog/hello world",
        title: "Hello World",
      }, context),
  );
  assertEquals(calls[0].args, [
    "page",
    "new",
    "--source",
    "root",
    "--path",
    "/blog/hello world",
    "--title",
    "Hello World",
  ]);
  const written = getWrittenResources();
  assertEquals(written[0].name, "page-blog-hello-world");
  assertEquals(
    written[0].data.command,
    'vados page new --source root --path "/blog/hello world" --title "Hello World"',
  );
});

Deno.test("social_add method passes provider+handle and records the run", async () => {
  const { context, getWrittenResources } = contextFor({
    globalArgs: GLOBAL_ARGS,
    methodName: "social_add",
  });
  const { calls } = await withMockedCommand(
    [{ stdout: "Added social link", code: 0 }],
    () =>
      behavior.methods.social_add.execute({
        provider: "github",
        handle: "gklijs",
      }, context),
  );
  assertEquals(calls[0].args, [
    "social",
    "add",
    "--source",
    "root",
    "--provider",
    "github",
    "--handle",
    "gklijs",
  ]);
  const written = getWrittenResources();
  assertEquals(written[0].name, "social-add");
  assertEquals(written[0].data.succeeded, true);
  assertEquals(
    written[0].data.command,
    "vados social add --source root --provider github --handle gklijs",
  );
});

Deno.test("new methods name their result after their target", async () => {
  const cases = [
    {
      method: behavior.methods.page_set_event,
      args: {
        path: "/agenda/jam",
        start: "2026-11-05T14:00:00+01:00",
        timeZone: "Europe/Amsterdam",
      },
      name: "event-agenda-jam",
    },
    {
      method: behavior.methods.page_enable_feed,
      args: { path: "/blog" },
      name: "feed-blog",
    },
    {
      method: behavior.methods.page_add_tag,
      args: { path: "/blog/post", tags: ["Rust"] },
      name: "tag-blog-post",
    },
    {
      method: behavior.methods.page_remove_tag,
      args: { path: "/blog/post", tags: ["Rust"] },
      name: "untag-blog-post",
    },
    { method: behavior.methods.version, args: {}, name: "version" },
    {
      method: behavior.methods.page_enable_agenda,
      args: { path: "/agenda" },
      name: "agenda-agenda",
    },
    {
      method: behavior.methods.page_set_noindex,
      args: { path: "/thanks" },
      name: "noindex-thanks",
    },
    { method: behavior.methods.search_enable, args: {}, name: "search-enable" },
    {
      method: behavior.methods.spare_tile_set,
      args: { links: ["/a=A"] },
      name: "spare-tile-set",
    },
    {
      method: behavior.methods.spare_tile_remove,
      args: {},
      name: "spare-tile-remove",
    },
    {
      method: behavior.methods.navbar_set,
      args: { theme: "dark" },
      name: "navbar-set",
    },
    {
      method: behavior.methods.menu_update_item,
      args: { match: "/blog", title: "Posts" },
      name: "menu-update-blog",
    },
    {
      method: behavior.methods.menu_remove_item,
      args: { match: "/blog" },
      name: "menu-remove-blog",
    },
    {
      method: behavior.methods.contact_enable,
      args: { backend: "netlify" },
      name: "contact-enable",
    },
    {
      method: behavior.methods.contact_disable,
      args: {},
      name: "contact-disable",
    },
  ];
  for (const { method, args, name } of cases) {
    const { context, getWrittenResources } = contextFor({
      globalArgs: GLOBAL_ARGS,
    });
    await withMockedCommand(
      [{ stdout: "", code: 0 }],
      // deno-lint-ignore no-explicit-any
      () => (method.execute as any)(method.arguments.parse(args), context),
    );
    assertEquals(getWrittenResources()[0].name, name);
  }
});

Deno.test("generate with checkLinks records broken links as a failed run", async () => {
  const { context, getWrittenResources } = contextFor({
    globalArgs: GLOBAL_ARGS,
    methodName: "generate",
  });
  const { calls } = await withMockedCommand(
    [{ stdout: "", stderr: "broken link", code: 1 }],
    () => behavior.methods.generate.execute({ checkLinks: true }, context),
  );
  assertEquals(calls[0].args.at(-1), "--check-links");
  assertEquals(getWrittenResources()[0].data.succeeded, false);
});

Deno.test("the last upgrade reaches the behavior's version", () => {
  assertEquals(behavior.upgrades.at(-1)?.toVersion, behavior.version);
});

Deno.test("GlobalArgsSchema allows a timeout up to an hour", () => {
  assertEquals(GlobalArgsSchema.parse({ timeout: 60000 }).timeout, 60000);
  assertEquals(
    GlobalArgsSchema.parse({ timeout: 3600000 }).timeout,
    3600000,
  );
  assertThrows(() => GlobalArgsSchema.parse({ timeout: 3600001 }), Error);
  assertThrows(() => GlobalArgsSchema.parse({ timeout: 999 }), Error);
});

Deno.test("buildGenerateArgs passes jobs, which must be at least 1", () => {
  assertEquals(
    buildGenerateArgs(GenerateArgsSchema.parse({ jobs: 2 }), {
      ...ROOTS,
      destination: "public",
    }),
    [
      "generate",
      "--source",
      "root",
      "--img-source",
      "imgroot",
      "--destination",
      "public",
      "--jobs",
      "2",
    ],
  );
  assertThrows(() => GenerateArgsSchema.parse({ jobs: 0 }), Error);
});

Deno.test("SocialAddArgsSchema knows every provider vados recognizes", () => {
  for (const provider of ["bluesky", "mastodon", "email", "codeberg"]) {
    SocialAddArgsSchema.parse({ provider, handle: "someone" });
  }
  assertThrows(
    () => SocialAddArgsSchema.parse({ provider: "myspace", handle: "x" }),
    Error,
  );
});

Deno.test("SocialAddArgsSchema accepts a site page or mailto as url", () => {
  const args = SocialAddArgsSchema.parse({
    url: "/contact",
    icon: "email",
    brandColor: "#ffffff",
    label: "Contact",
  });
  assertEquals(buildSocialAddArgs(args, ROOTS), [
    "social",
    "add",
    "--source",
    "root",
    "--url",
    "/contact",
    "--icon",
    "email",
    "--brand-color",
    "#ffffff",
    "--label",
    "Contact",
  ]);
  SocialAddArgsSchema.parse({ url: "mailto:me@example.org" });
  assertThrows(() => SocialAddArgsSchema.parse({ url: "//evil" }), Error);
  assertThrows(() => SocialAddArgsSchema.parse({ url: "contact" }), Error);
});

Deno.test("MenuUpdateItemArgsSchema needs a change and no conflicting clears", () => {
  assertThrows(() => MenuUpdateItemArgsSchema.parse({ match: "/blog" }), Error);
  assertThrows(
    () =>
      MenuUpdateItemArgsSchema.parse({
        match: "/blog",
        title: "Blog",
        clearTitle: true,
      }),
    Error,
  );
  assertThrows(
    () =>
      MenuUpdateItemArgsSchema.parse({
        match: "/blog",
        icon: "rss",
        clearIcon: true,
      }),
    Error,
  );
  MenuUpdateItemArgsSchema.parse({ match: "/blog", position: 0 });
  MenuUpdateItemArgsSchema.parse({ match: "/blog", clearIcon: true });
});

Deno.test("buildMenuUpdateItemArgs and buildMenuRemoveItemArgs map every flag", () => {
  assertEquals(
    buildMenuUpdateItemArgs(
      MenuUpdateItemArgsSchema.parse({
        match: "blog",
        index: 1,
        url: "/posts",
        icon: "rss",
        clearTitle: true,
        position: 0,
      }),
      ROOTS,
    ),
    [
      "menu",
      "update-item",
      "--source",
      "root",
      "--match",
      "blog",
      "--index",
      "1",
      "--url",
      "/posts",
      "--icon",
      "rss",
      "--clear-title",
      "--position",
      "0",
    ],
  );
  assertEquals(
    buildMenuUpdateItemArgs(
      MenuUpdateItemArgsSchema.parse({
        match: "blog",
        title: "Posts",
        clearIcon: true,
      }),
      ROOTS,
    ),
    [
      "menu",
      "update-item",
      "--source",
      "root",
      "--match",
      "blog",
      "--title",
      "Posts",
      "--clear-icon",
    ],
  );
  assertEquals(
    buildMenuRemoveItemArgs(
      MenuRemoveItemArgsSchema.parse({ match: "blog", index: 0 }),
      ROOTS,
    ),
    [
      "menu",
      "remove-item",
      "--source",
      "root",
      "--match",
      "blog",
      "--index",
      "0",
    ],
  );
  assertThrows(() => MenuRemoveItemArgsSchema.parse({}), Error);
  assertThrows(
    () => MenuRemoveItemArgsSchema.parse({ match: "blog", index: -1 }),
    Error,
  );
});

Deno.test("ContactEnableArgsSchema checks fields and backend-only settings", () => {
  ContactEnableArgsSchema.parse({});
  ContactEnableArgsSchema.parse({ fields: ["firstName", "email", "message"] });
  assertThrows(
    () => ContactEnableArgsSchema.parse({ fields: ["address"] }),
    Error,
  );
  assertThrows(
    () =>
      ContactEnableArgsSchema.parse({
        backend: "netlify",
        turnstileSiteKey: "key",
      }),
    Error,
  );
  assertThrows(
    () =>
      ContactEnableArgsSchema.parse({
        backend: "netlify",
        endpoint: "https://forms.example",
      }),
    Error,
  );
  assertThrows(
    () =>
      ContactEnableArgsSchema.parse({
        backend: "custom",
        endpoint: "http://forms.example",
      }),
    Error,
  );
  assertThrows(
    () =>
      ContactEnableArgsSchema.parse({
        backend: "custom",
        endpoint: "https://forms.example",
        hiddenFields: ["no-equals"],
      }),
    Error,
  );
  ContactEnableArgsSchema.parse({
    backend: "cloudflare",
    endpoint: "/api/form",
  });
});

Deno.test("buildContactEnableArgs repeats fields and hidden fields", () => {
  assertEquals(
    buildContactEnableArgs(
      ContactEnableArgsSchema.parse({
        backend: "custom",
        page: "/talk",
        fields: ["name", "email", "subject", "message"],
        successPage: "/talk/thanks",
        noMenu: true,
        endpoint: "https://forms.example/f/abc",
        honeypotField: "_gotcha",
        hiddenFields: ["_next=https://example.com/talk/thanks", "_lang=en"],
      }),
      ROOTS,
    ),
    [
      "contact",
      "enable",
      "--source",
      "root",
      "--backend",
      "custom",
      "--page",
      "/talk",
      "--success-page",
      "/talk/thanks",
      "--endpoint",
      "https://forms.example/f/abc",
      "--honeypot-field",
      "_gotcha",
      "--field",
      "name",
      "--field",
      "email",
      "--field",
      "subject",
      "--field",
      "message",
      "--hidden-field",
      "_next=https://example.com/talk/thanks",
      "--hidden-field",
      "_lang=en",
      "--no-menu",
    ],
  );
  assertEquals(
    buildContactEnableArgs(
      ContactEnableArgsSchema.parse({
        backend: "cloudflare",
        turnstileSiteKey: "0x4AAA",
      }),
      ROOTS,
    ),
    [
      "contact",
      "enable",
      "--source",
      "root",
      "--backend",
      "cloudflare",
      "--turnstile-site-key",
      "0x4AAA",
    ],
  );
  assertEquals(buildContactDisableArgs(ROOTS), [
    "contact",
    "disable",
    "--source",
    "root",
  ]);
});

/** Runs `fn` with `Deno.Command` replaced by one whose `output()` rejects as `fail` decides. */
async function withCommandOutput<T>(
  output: (options: { signal?: AbortSignal }) => Promise<Deno.CommandOutput>,
  fn: () => Promise<T>,
): Promise<T> {
  const original = Deno.Command;
  Object.defineProperty(Deno, "Command", {
    configurable: true,
    writable: true,
    value: class {
      #options: { signal?: AbortSignal };
      constructor(_command: string, options: { signal?: AbortSignal }) {
        this.#options = options;
      }
      output() {
        return output(this.#options);
      }
    },
  });
  try {
    return await fn();
  } finally {
    Object.defineProperty(Deno, "Command", {
      configurable: true,
      writable: true,
      value: original,
    });
  }
}

Deno.test("a missing vados binary fails the method instead of recording a result", async () => {
  const { context, getWrittenResources } = contextFor({
    globalArgs: { ...GLOBAL_ARGS, vadosBin: "/nowhere/vados" },
    methodName: "check",
  });
  const error = await withCommandOutput(
    () => Promise.reject(new Deno.errors.NotFound("No such file")),
    () =>
      assertRejects(() => behavior.methods.check.execute({}, context), Error),
  );
  assertStringIncludes(error.message, "'/nowhere/vados' was not found");
  assertEquals(getWrittenResources().length, 0);
});

/** What output() gives once the abort signal fires, given how the run ended. */
function outputAfterAbort(
  end: { code: number; signal: Deno.Signal | null },
  stderr = "",
) {
  return ({ signal }: { signal?: AbortSignal }) =>
    new Promise<Deno.CommandOutput>((resolve) =>
      signal!.addEventListener("abort", () =>
        resolve({
          ...end,
          success: end.code === 0,
          stdout: new TextEncoder().encode("warning half a list (/a)\n"),
          stderr: new TextEncoder().encode(stderr),
        }))
    );
}

Deno.test("a timed-out run is recorded as failed with exit code 124", async () => {
  const { context, getWrittenResources } = contextFor({
    globalArgs: { ...GLOBAL_ARGS, timeout: 1000 },
    methodName: "generate",
  });
  // Deno kills an aborted command and resolves; it doesn't reject.
  await withCommandOutput(
    outputAfterAbort({ code: 143, signal: "SIGTERM" }, "half a line"),
    () => behavior.methods.generate.execute({}, context),
  );
  const data = getWrittenResources()[0].data;
  assertEquals(data.succeeded, false);
  assertEquals(data.exitCode, TIMEOUT_EXIT_CODE);
  assertStringIncludes(
    String(data.stderr),
    "half a line\nvados generate was stopped after the 1000 ms timeout",
  );
  assertStringIncludes(String(data.stderr), "at most 3600000");
  assertEquals(data.stdout, "warning half a list (/a)\n");
  assertEquals(data.warnings, undefined, "a stopped run has nothing to count");
});

Deno.test("a run that ends by itself as the timeout fires keeps its result", async () => {
  const { context, getWrittenResources } = contextFor({
    globalArgs: { ...GLOBAL_ARGS, timeout: 1000 },
    methodName: "generate",
  });
  await withCommandOutput(
    outputAfterAbort({ code: 0, signal: null }),
    () => behavior.methods.generate.execute({}, context),
  );
  const data = getWrittenResources()[0].data;
  assertEquals([data.succeeded, data.exitCode], [true, 0]);
  assertEquals(data.stderr, "");
  assertEquals(data.warnings, 1);
});

Deno.test("CheckArgsSchema passes weight, which requires output", () => {
  assertEquals(
    buildCheckArgs(
      CheckArgsSchema.parse({ output: "public", weight: true }),
      ROOTS,
    ).slice(5),
    ["--output", "public", "--weight"],
  );
  assertThrows(() => CheckArgsSchema.parse({ weight: true }), Error);
  assertEquals(
    buildCheckArgs(
      CheckArgsSchema.parse({ output: "public", weight: false }),
      ROOTS,
    )
      .includes("--weight"),
    false,
  );
});

Deno.test("buildPageNewArgs repeats --tag for each tag", () => {
  assertEquals(
    buildPageNewArgs(
      PageNewArgsSchema.parse({
        path: "/blog/post",
        title: "Post",
        tags: ["Accessibility", " Events "],
      }),
      ROOTS,
    ).slice(-4),
    ["--tag", "Accessibility", "--tag", "Events"],
  );
  assertEquals(
    buildPageNewArgs({ path: "/a", title: "A" }, ROOTS).includes("--tag"),
    false,
  );
});

Deno.test("tags need a letter or digit", () => {
  for (const tags of [["!!"], [""], ["  "]]) {
    assertThrows(
      () => PageNewArgsSchema.parse({ path: "/a", title: "A", tags }),
      Error,
    );
    assertThrows(
      () => PageAddTagArgsSchema.parse({ path: "/a", tags }),
      Error,
    );
  }
  assertEquals(
    PageAddTagArgsSchema.parse({ path: "/a", tags: ["Één", "C#", "2026"] })
      .tags,
    ["Één", "C#", "2026"],
  );
});

Deno.test("page_add_tag and page_remove_tag need at least one tag", () => {
  assertThrows(() => PageAddTagArgsSchema.parse({ path: "/a", tags: [] }));
  assertThrows(() => PageRemoveTagArgsSchema.parse({ path: "/a", tags: [] }));
  assertThrows(() => PageAddTagArgsSchema.parse({ tags: ["Rust"] }));
});

Deno.test("buildPageAddTagArgs and buildPageRemoveTagArgs repeat --tag", () => {
  const args = { path: "/blog/post", tags: ["Rust", "Events"] };
  assertEquals(buildPageAddTagArgs(args, ROOTS), [
    "page",
    "add-tag",
    "--source",
    "root",
    "--path",
    "/blog/post",
    "--tag",
    "Rust",
    "--tag",
    "Events",
  ]);
  assertEquals(buildPageRemoveTagArgs(args, ROOTS).slice(0, 2), [
    "page",
    "remove-tag",
  ]);
  assertEquals(
    buildPageRemoveTagArgs(args, ROOTS).slice(2),
    buildPageAddTagArgs(args, ROOTS).slice(2),
  );
});

const EVENT = {
  path: "/agenda/jam",
  start: "2026-11-05T14:00:00+01:00",
  timeZone: "Europe/Amsterdam",
};

Deno.test("buildPageSetEventArgs maps the vados 0.8.0 details", () => {
  assertEquals(
    buildPageSetEventArgs(
      PageSetEventArgsSchema.parse({
        ...EVENT,
        organiser: "Group",
        organiserUrl: "https://example.com",
        performers: ["Alice", "Bob"],
        street: "Street 1",
        postalCode: "1234 AB",
        locality: "Utrecht",
        region: "Utrecht",
        country: "NL",
        cost: "12.50 euro",
        price: 12.5,
        currency: "EUR",
        availability: "sold-out",
        validFrom: "2026-10-01T09:00:00+02:00",
      }),
      ROOTS,
    ).slice(10),
    [
      "--organiser",
      "Group",
      "--organiser-url",
      "https://example.com",
      "--street",
      "Street 1",
      "--postal-code",
      "1234 AB",
      "--locality",
      "Utrecht",
      "--region",
      "Utrecht",
      "--country",
      "NL",
      "--cost",
      "12.50 euro",
      "--price",
      "12.5",
      "--currency",
      "EUR",
      "--availability",
      "sold-out",
      "--valid-from",
      "2026-10-01T09:00:00+02:00",
      "--performer",
      "Alice",
      "--performer",
      "Bob",
    ],
  );
});

Deno.test("buildPageSetEventArgs passes a free event's price of 0", () => {
  assertEquals(
    buildPageSetEventArgs(
      PageSetEventArgsSchema.parse({ ...EVENT, price: 0, currency: "EUR" }),
      ROOTS,
    ).slice(10),
    ["--price", "0", "--currency", "EUR"],
  );
});

Deno.test("PageSetEventArgsSchema refuses an address both as text and in parts", () => {
  assertThrows(
    () =>
      PageSetEventArgsSchema.parse({
        ...EVENT,
        address: "Street 1, Utrecht",
        locality: "Utrecht",
      }),
    Error,
    "not both",
  );
  PageSetEventArgsSchema.parse({ ...EVENT, address: "Street 1, Utrecht" });
  PageSetEventArgsSchema.parse({ ...EVENT, locality: "Utrecht" });
});

Deno.test("PageSetEventArgsSchema wants price and currency together", () => {
  assertThrows(
    () => PageSetEventArgsSchema.parse({ ...EVENT, price: 5 }),
    Error,
    "go together",
  );
  assertThrows(
    () => PageSetEventArgsSchema.parse({ ...EVENT, currency: "EUR" }),
    Error,
    "go together",
  );
  assertThrows(
    () =>
      PageSetEventArgsSchema.parse({ ...EVENT, price: -1, currency: "EUR" }),
    Error,
  );
  assertThrows(
    () =>
      PageSetEventArgsSchema.parse({ ...EVENT, price: 5, currency: "euro" }),
    Error,
    "ISO 4217",
  );
  assertThrows(
    () =>
      PageSetEventArgsSchema.parse({
        ...EVENT,
        availability: "available",
      }),
    Error,
  );
});

Deno.test("version method runs vados --version", async () => {
  const { context, getWrittenResources } = contextFor({
    globalArgs: GLOBAL_ARGS,
    methodName: "version",
  });
  const { calls } = await withMockedCommand(
    [{ stdout: "vados 0.8.0\n", code: 0 }],
    () => behavior.methods.version.execute({}, context),
  );
  assertEquals(buildVersionArgs(), ["--version"]);
  assertEquals(calls[0].args, ["--version"]);
  const written = getWrittenResources()[0];
  assertEquals(written.name, "version");
  assertEquals(written.data.stdout, "vados 0.8.0\n");
  assertEquals(written.data.command, "vados --version");
});

Deno.test("flagValue joins a value starting with - to its flag", () => {
  assertEquals(flagValue("--title", "Hello"), ["--title", "Hello"]);
  assertEquals(flagValue("--title", "-5 tips"), ["--title=-5 tips"]);
  assertEquals(flagValue("--match", "--x"), ["--match=--x"]);
  assertEquals(flagValue("--title", ""), ["--title", ""]);
  assertEquals(flagValue("--title", "a-b"), ["--title", "a-b"]);
});

Deno.test("builders keep a value starting with - from reading as a flag", () => {
  assertEquals(
    buildPageNewArgs(
      PageNewArgsSchema.parse({
        path: "/-draft",
        title: "-5 tips",
        tags: ["-rust"],
      }),
      { source: "-root", imgSource: "imgroot" },
    ),
    [
      "page",
      "new",
      "--source=-root",
      "--path",
      "/-draft",
      "--title=-5 tips",
      "--tag=-rust",
    ],
  );
  assertEquals(
    buildPageSetEventArgs(
      PageSetEventArgsSchema.parse({
        path: "/jam",
        start: "2026-11-05T14:00:00+01:00",
        timeZone: "Europe/Amsterdam",
        venue: "-Hall",
        performers: ["-Alice"],
      }),
      ROOTS,
    ).slice(10),
    ["--venue=-Hall", "--performer=-Alice"],
  );
});

const CHECK_OUTPUT = `warning sentence is very long (/a, 51 words)
error   content file does not exist (/b, x.md)
error   menu link matches no page (menu.json)
warning vague link text (/c, "here")

2 error(s), 2 warning(s)
check failed
`;

Deno.test("countFindings counts finding lines, not usage errors", () => {
  assertEquals(countFindings(CHECK_OUTPUT), { errors: 2, warnings: 2 });
  assertEquals(
    countFindings("error: unexpected argument '--weight' found\n"),
    { errors: 0, warnings: 0 },
  );
  assertEquals(countFindings(""), { errors: 0, warnings: 0 });
});

Deno.test("check and generate record how many errors and warnings vados found", async () => {
  const { context, getWrittenResources } = contextFor({
    globalArgs: GLOBAL_ARGS,
    methodName: "check",
  });
  await withMockedCommand(
    [{ stdout: CHECK_OUTPUT, code: 1 }],
    () => behavior.methods.check.execute({}, context),
  );
  const data = getWrittenResources()[0].data;
  assertEquals([data.errors, data.warnings], [2, 2]);
  VadosResultSchema.parse(data);

  const generated = contextFor({
    globalArgs: GLOBAL_ARGS,
    methodName: "generate",
  });
  await withMockedCommand(
    [{
      stdout: "",
      stderr:
        "error   content file does not exist (/b, x.md)\ngeneration failed: 1 problem(s)\n",
      code: 1,
    }],
    () => behavior.methods.generate.execute({}, generated.context),
  );
  const failed = generated.getWrittenResources()[0].data;
  assertEquals([failed.errors, failed.warnings], [1, 0]);
});

Deno.test("only check and generate, and only a finished run, get counts", async () => {
  const other = contextFor({ globalArgs: GLOBAL_ARGS, methodName: "page_new" });
  await withMockedCommand(
    [{ stdout: "warning something\n", code: 0 }],
    () =>
      behavior.methods.page_new.execute(
        { path: "/a", title: "A" },
        other.context,
      ),
  );
  assertEquals(other.getWrittenResources()[0].data.warnings, undefined);

  const crashed = contextFor({ globalArgs: GLOBAL_ARGS, methodName: "check" });
  await withMockedCommand(
    [{ stdout: "warning half a list (/a)\n", stderr: "panicked", code: 101 }],
    () => behavior.methods.check.execute({}, crashed.context),
  );
  assertEquals(crashed.getWrittenResources()[0].data.warnings, undefined);
});

Deno.test("isUnknownToVados spots an older vados refusing a command line", () => {
  assertEquals(
    isUnknownToVados(2, "error: unrecognized subcommand 'add-tag'"),
    true,
  );
  assertEquals(
    isUnknownToVados(2, "error: unexpected argument '--weight' found"),
    true,
  );
  assertEquals(isUnknownToVados(1, "error: unexpected argument"), false);
  assertEquals(isUnknownToVados(2, "error: invalid value"), false);
});

Deno.test("a command line vados doesn't know gets the worker's version", async () => {
  const { context, getWrittenResources } = contextFor({
    globalArgs: GLOBAL_ARGS,
    methodName: "page_add_tag",
  });
  const { calls } = await withMockedCommand(
    [
      {
        stdout: "",
        stderr: "error: unrecognized subcommand 'add-tag'\n",
        code: 2,
      },
      { stdout: "vados 0.7.0\n", code: 0 },
    ],
    () =>
      behavior.methods.page_add_tag.execute(
        { path: "/a", tags: ["Rust"] },
        context,
      ),
  );
  assertEquals(calls.length, 2);
  assertEquals(calls[1].args, ["--version"]);
  const data = getWrittenResources()[0].data;
  assertEquals(data.exitCode, 2);
  assertStringIncludes(String(data.stderr), "unrecognized subcommand");
  assertStringIncludes(String(data.stderr), "worker has vados 0.7.0");
  assertStringIncludes(
    String(data.stderr),
    `made for vados ${SUPPORTED_VADOS}`,
  );
});

Deno.test("other failures don't ask for the version", async () => {
  const { context } = contextFor({
    globalArgs: GLOBAL_ARGS,
    methodName: "page_add_tag",
  });
  const { calls } = await withMockedCommand(
    [{ stdout: "", stderr: "/a carries none of these tags\n", code: 1 }],
    () =>
      behavior.methods.page_remove_tag.execute(
        { path: "/a", tags: ["Rust"] },
        context,
      ),
  );
  assertEquals(calls.length, 1);
});
