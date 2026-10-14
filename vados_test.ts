// vados_test.ts
/**
 * Tests for the Vados swamp extension.
 * Covers argument schema validation, result schema parsing, and
 * command-argument building — all pure logic, no network or subprocess.
 *
 * @module
 */
import { assertEquals, assertThrows } from "jsr:@std/assert@1.0.6";
import { z } from "npm:zod@4.4.3";

const GlobalArgsSchema = z.object({
  vadosBin: z.string().default("vados"),
  source: z.string().default("root"),
  imgSource: z.string().default("imgroot"),
  destination: z.string().default("public"),
  timeout: z.number().int().min(1000).max(120000).default(60000),
});

const PageNewArgsSchema = z.object({
  path: z.string().min(1).describe("Page URL path"),
  title: z.string().min(1).describe("Page title"),
  content: z.string().optional(),
  imageRef: z.string().optional(),
  asHero: z.boolean().optional(),
  asNotification: z.boolean().optional(),
});

const SocialAddArgsSchema = z.object({
  provider: z.string().optional(),
  handle: z.string().optional(),
  url: z.string().url().optional(),
  icon: z.string().optional(),
  brandColor: z.string().optional(),
  label: z.string().optional(),
});

const MenuAddItemArgsSchema = z.object({
  url: z.string().min(1),
  title: z.string().optional(),
});

const VadosResultSchema = z.object({
  command: z.string(),
  exitCode: z.number(),
  stdout: z.string(),
  stderr: z.string(),
  durationMs: z.number(),
  succeeded: z.boolean(),
  ranAt: z.string(),
});

/** Builds the vados subcommand and flags for a page new operation. */
function buildPageNewArgs(
  args: z.infer<typeof PageNewArgsSchema>,
  opts: { source: string; imgSource: string },
): string[] {
  const parts: string[] = ["new", "--source", opts.source];
  parts.push("--path", args.path);
  parts.push("--title", args.title);
  if (args.content) {
    parts.push("--content", args.content);
  }
  if (args.imageRef) {
    parts.push("--img-source", opts.imgSource, "--image", args.imageRef);
    if (args.asHero) {
      parts.push("--as", "hero");
    }
    if (args.asNotification) {
      parts.push("--as", "notification");
    }
  }
  return parts;
}

/** Builds the vados subcommand and flags for a social add operation. */
function buildSocialAddArgs(
  args: z.infer<typeof SocialAddArgsSchema>,
  opts: { source: string },
): string[] {
  const parts: string[] = ["add", "--source", opts.source];
  if (args.provider) {
    parts.push("--provider", args.provider);
    parts.push("--handle", args.handle ?? "");
  }
  if (args.url) {
    parts.push("--url", args.url);
    if (args.icon) {
      parts.push("--icon", args.icon);
    }
    if (args.brandColor) {
      parts.push("--brand-color", args.brandColor);
    }
    if (args.label) {
      parts.push("--label", args.label);
    }
  }
  return parts;
}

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
  assertEquals(parsed.asHero, undefined);
});

Deno.test("PageNewArgsSchema accepts inline image options", () => {
  const parsed = PageNewArgsSchema.parse({
    path: "/team",
    title: "Team",
    content: "team.md",
    imageRef: "/team/alice",
    asHero: true,
    asNotification: false,
  });
  assertEquals(parsed.content, "team.md");
  assertEquals(parsed.imageRef, "/team/alice");
  assertEquals(parsed.asHero, true);
});

Deno.test("PageNewArgsSchema rejects empty path", () => {
  assertThrows(
    () => PageNewArgsSchema.parse({ path: "", title: "Test" }),
    Error,
  );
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

Deno.test("SocialAddArgsSchema accepts empty args (no required fields)", () => {
  const parsed = SocialAddArgsSchema.parse({});
  assertEquals(parsed.provider, undefined);
  assertEquals(parsed.url, undefined);
});

Deno.test("SocialAddArgsSchema rejects invalid URL", () => {
  assertThrows(
    () => SocialAddArgsSchema.parse({ url: "not-a-url" }),
    Error,
  );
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

Deno.test("buildPageNewArgs builds correct argument array", () => {
  const args = buildPageNewArgs(
    { path: "/blog/post1", title: "My Post" },
    { source: "root", imgSource: "imgroot" },
  );
  assertEquals(args[0], "new");
  assertEquals(args[1], "--source");
  assertEquals(args[2], "root");
  assertEquals(args[3], "--path");
  assertEquals(args[4], "/blog/post1");
  assertEquals(args[5], "--title");
  assertEquals(args[6], "My Post");
});

Deno.test("buildPageNewArgs includes optional flags when set", () => {
  const args = buildPageNewArgs(
    {
      path: "/team",
      title: "Team",
      content: "team.md",
      imageRef: "/team/alice",
      asHero: true,
    },
    { source: "root", imgSource: "imgroot" },
  );
  assertEquals(args.includes("--content"), true);
  assertEquals(args.includes("team.md"), true);
  assertEquals(args.includes("/team/alice"), true);
  assertEquals(args.includes("--as"), true);
  assertEquals(args.includes("hero"), true);
});

Deno.test("buildSocialAddArgs builds provider+handle args", () => {
  const args = buildSocialAddArgs(
    { provider: "github", handle: "gklijs" },
    { source: "root" },
  );
  assertEquals(args[0], "add");
  assertEquals(args.includes("--provider"), true);
  assertEquals(args.includes("github"), true);
  assertEquals(args.includes("--handle"), true);
  assertEquals(args.includes("gklijs"), true);
});

Deno.test("buildSocialAddArgs builds url-based args", () => {
  const args = buildSocialAddArgs(
    {
      url: "https://example.com",
      icon: "globe",
      label: "Example",
    },
    { source: "root" },
  );
  assertEquals(args.includes("--url"), true);
  assertEquals(args.includes("https://example.com"), true);
  assertEquals(args.includes("--icon"), true);
  assertEquals(args.includes("globe"), true);
  assertEquals(args.includes("--label"), true);
  assertEquals(args.includes("Example"), true);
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
