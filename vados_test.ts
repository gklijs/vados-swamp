// vados_test.ts
/**
 * Tests for the Vados swamp extension.
 * Covers argument schema validation and command-argument building against
 * the real exported schemas and builders — all pure logic, no network or
 * subprocess.
 *
 * @module
 */
import { assertEquals, assertThrows } from "jsr:@std/assert@1.0.6";
import {
  createModelTestContext,
  withMockedCommand,
} from "jsr:@swamp-club/swamp-testing@0.20261011.51";
import {
  behavior,
  buildCheckArgs,
  buildFooterSetArgs,
  buildGenerateArgs,
  buildImageAddArgs,
  buildLumaEventArgs,
  buildMenuAddItemArgs,
  buildPageAddImageArgs,
  buildPageNewArgs,
  buildSocialAddArgs,
  buildSocialRemoveArgs,
  buildSocialUpdateArgs,
  FooterSetArgsSchema,
  GlobalArgsSchema,
  ImageAddArgsSchema,
  LumaEventArgsSchema,
  MenuAddItemArgsSchema,
  PageAddImageArgsSchema,
  PageNewArgsSchema,
  SocialAddArgsSchema,
  SocialRemoveArgsSchema,
  SocialUpdateArgsSchema,
  VadosResultSchema,
} from "./vados.ts";

const ROOTS = { source: "root", imgSource: "imgroot" };

Deno.test("GlobalArgsSchema applies correct defaults", () => {
  const parsed = GlobalArgsSchema.parse({});
  assertEquals(parsed.vadosBin, "vados");
  assertEquals(parsed.source, "root");
  assertEquals(parsed.imgSource, "imgroot");
  assertEquals(parsed.destination, "public");
  assertEquals(parsed.timeout, 60000);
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
  assertEquals(buildCheckArgs(ROOTS), [
    "check",
    "--source",
    "root",
    "--img-source",
    "imgroot",
  ]);
  assertEquals(
    buildGenerateArgs({ ...ROOTS, destination: "public" }),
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
