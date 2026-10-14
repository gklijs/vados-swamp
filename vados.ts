// vados.ts
/**
 * Wraps the Vados static site generator CLI for use in swamp workflows.
 *
 * Vados (https://github.com/gklijs/vados) is a Rust tool that generates
 * static HTML sites from a file-tree structure, using Bulma CSS. This
 * extension provides typed swamp methods for each vados subcommand,
 * so you can run checks, generate sites, and manage content from swamp
 * workflows or the CLI without memorizing flag names.
 *
 * Each method spawns the `vados` binary with the appropriate subcommand and
 * flags, captures stdout/stderr/exit-code, and writes a structured result
 * resource that downstream workflow steps can query via CEL expressions.
 *
 * Example CEL reference after a `generate` run:
 *   data.latest("result", "generate").attributes.exitCode
 *   data.latest("result", "generate").attributes.stdout
 *   data.latest("result", "generate").attributes.durationMs
 *
 * @module
 */
import { z } from "npm:zod@4.4.3";

/** Global settings shared by every method: binary path, tree locations, and execution timeout. */
export const GlobalArgsSchema = z.object({
  vadosBin: z.string().default("vados").describe(
    "Path to the vados binary on the worker (defaults to 'vados' on PATH)",
  ),
  source: z.string().default("root").describe(
    "Path to the source tree directory (main.json, menu.json, page.json files)",
  ),
  imgSource: z.string().default("imgroot").describe(
    "Path to the image source tree directory (images.json files)",
  ),
  destination: z.string().default("public").describe(
    "Path to the output directory (used by generate)",
  ),
  timeout: z.number().int().min(1000).max(120000).default(60000).describe(
    "Command execution timeout in milliseconds",
  ),
});

/** Structured result written after every vados invocation: exit code, output, duration, and success flag. */
export const VadosResultSchema = z.object({
  command: z.string().describe(
    "The full vados subcommand that was executed",
  ),
  exitCode: z.number().describe("Process exit code (0 = success)"),
  stdout: z.string().describe("Standard output from vados"),
  stderr: z.string().describe("Standard error from vados"),
  durationMs: z.number().describe("Wall-clock execution time in milliseconds"),
  succeeded: z.boolean().describe(
    "True when exit code is 0",
  ),
  ranAt: z.string().describe("ISO timestamp of when the command ran"),
});

/** Arguments for `check` — nothing beyond the global arguments. */
export const CheckArgsSchema = z.object({});

/** Arguments for `generate` — nothing beyond the global arguments. */
export const GenerateArgsSchema = z.object({});

/** Arguments for `page_new`: create a page at a path not yet in the source tree. `imageRef` becomes the page's hero image. */
export const PageNewArgsSchema = z.object({
  path: z.string().min(1).describe(
    "URL path for the new page (e.g. '/blog/my-post')",
  ),
  title: z.string().min(1).describe(
    "Page title (rendered as the <h1> heading)",
  ),
  content: z.string().optional().describe(
    "Content file path (.md/.html) or inline HTML for the page body",
  ),
  imageRef: z.string().optional().describe(
    "Existing image reference (e.g. '/team/alice') to attach as the page hero image",
  ),
  subTitle: z.string().optional().describe("Optional page sub-title"),
  icon: z.string().optional().describe(
    "Optional page icon (Material Design Icons name)",
  ),
  summary: z.string().optional().describe("Optional page summary"),
  order: z.number().int().optional().describe(
    "Optional ordering hint among sibling pages",
  ),
});

/** Arguments for `page_add_image`: attach a freshly registered or already declared image to an existing page. */
export const PageAddImageArgsSchema = z.object({
  path: z.string().min(1).describe(
    "Page to attach the image to (e.g. '/blog/my-post')",
  ),
  dir: z.string().optional().describe(
    "Image directory name, relative to the image source (omit for the image root)",
  ),
  fileName: z.string().optional().describe(
    "Image file name to register as a new image (mutually exclusive with existingReference)",
  ),
  existingReference: z.string().optional().describe(
    "Already-declared image reference key (e.g. '/team/alice'), instead of registering a new one",
  ),
  as: z.enum(["hero", "notification"]).optional().describe(
    "Override the automatic role choice: 'hero' or 'notification' (default: first attached image is hero)",
  ),
  altText: z.string().optional().describe(
    "Alt text for a newly registered image (required with fileName; not accepted with existingReference)",
  ),
  caption: z.string().optional().describe(
    "Caption shown for the attachment (notification images only)",
  ),
  side: z.enum(["left", "right"]).optional().describe(
    "Which side a notification is added to (default: right)",
  ),
}).superRefine((args, ctx) => {
  const hasNew = args.fileName !== undefined;
  const hasExisting = args.existingReference !== undefined;
  if (hasNew === hasExisting) {
    ctx.addIssue({
      code: "custom",
      path: ["fileName"],
      message:
        "Give either existingReference, or fileName (with optional dir and altText) for a new image — not both, not neither",
    });
    return;
  }
  if (hasExisting && args.altText !== undefined) {
    ctx.addIssue({
      code: "custom",
      path: ["altText"],
      message:
        "altText is not accepted with existingReference; the declared image keeps its own alt text. Use caption to override what is shown here",
    });
  }
  if (hasNew && args.altText === undefined) {
    ctx.addIssue({
      code: "custom",
      path: ["altText"],
      message: "altText is required when registering a new image",
    });
  }
});

/** Arguments for `image_add`: register one image in an images.json, creating the file if needed. */
export const ImageAddArgsSchema = z.object({
  dir: z.string().optional().describe(
    "Image directory name to register under (e.g. 'team'; omit for the image root)",
  ),
  fileName: z.string().min(1).describe(
    "Image file name (e.g. 'alice.jpg')",
  ),
  altText: z.string().min(1).describe(
    "Alt text describing the image (required by vados check)",
  ),
  title: z.string().optional().describe(
    "Optional human-readable image title",
  ),
});

/** Fields that name a social link: provider+handle for recognized providers, or url for anything else. */
export const SocialLinkFields = {
  provider: z.string().optional().describe(
    "Social provider name for recognized providers (github, linkedin, facebook, youtube, twitter)",
  ),
  handle: z.string().optional().describe(
    "Username/handle on the provider (used with --provider)",
  ),
  url: z.url().optional().describe(
    "Full URL for an unrecognized provider (use with --icon, --brand-color, --label)",
  ),
  icon: z.string().optional().describe("Icon name for unrecognized providers"),
  brandColor: z.string().optional().describe(
    "Hex color for unrecognized providers",
  ),
  label: z.string().optional().describe("Accessible label for the social link"),
};

type SocialLinkArgs = {
  provider?: string;
  handle?: string;
  url?: string;
};

/** Enforces the two mutually exclusive ways to name a social link: provider+handle, or url. */
function refineSocialLink(
  args: SocialLinkArgs,
  ctx: z.RefinementCtx,
): void {
  const hasProvider = args.provider !== undefined;
  const hasUrl = args.url !== undefined;
  if (hasProvider && hasUrl) {
    ctx.addIssue({
      code: "custom",
      path: ["url"],
      message: "Give either provider+handle, or url, not both",
    });
    return;
  }
  if (!hasProvider && !hasUrl) {
    ctx.addIssue({
      code: "custom",
      path: ["provider"],
      message: "Give either provider+handle, or url",
    });
    return;
  }
  if (hasProvider && args.handle === undefined) {
    ctx.addIssue({
      code: "custom",
      path: ["handle"],
      message: "handle is required together with provider",
    });
  }
  if (!hasProvider && args.handle !== undefined) {
    ctx.addIssue({
      code: "custom",
      path: ["handle"],
      message: "handle requires provider (or use url instead)",
    });
  }
}

/** Arguments for `social_add`: add a social link via provider+handle or via url. */
export const SocialAddArgsSchema = z.object({ ...SocialLinkFields })
  .superRefine(refineSocialLink);

/** Arguments for `social_update`: replace an existing social link, matched by a substring of its url. */
export const SocialUpdateArgsSchema = z.object({
  match: z.string().min(1).describe(
    "Substring of the existing link's url to match",
  ),
  index: z.number().int().optional().describe(
    "Disambiguate when more than one link matches (ranked among the matches)",
  ),
  ...SocialLinkFields,
}).superRefine(refineSocialLink);

/** Arguments for `social_remove`: remove a social link, matched by a substring of its url. */
export const SocialRemoveArgsSchema = z.object({
  match: z.string().min(1).describe(
    "Substring of the existing link's url to match",
  ),
  index: z.number().int().optional().describe(
    "Disambiguate when more than one link matches (ranked among the matches)",
  ),
});

/** Arguments for `menu_add_item`: append one entry to the main menu. */
export const MenuAddItemArgsSchema = z.object({
  url: z.string().min(1).describe(
    "Menu item URL (external 'https://...' requires title; internal '/path' uses the page's own title)",
  ),
  title: z.string().optional().describe(
    "Menu item title (required for external URLs, optional for internal)",
  ),
  icon: z.string().optional().describe(
    "Optional menu item icon (Material Design Icons name)",
  ),
}).superRefine((args, ctx) => {
  if (args.url.startsWith("https://") && args.title === undefined) {
    ctx.addIssue({
      code: "custom",
      path: ["title"],
      message: "title is required for an external (https://) menu URL",
    });
  }
});

/** Arguments for `footer_set`: replace the site-wide footer content reference. */
export const FooterSetArgsSchema = z.object({
  content: z.string().min(1).describe(
    "Footer content file path (e.g. 'footer.md') or inline HTML",
  ),
});

/** Arguments for `page_luma_event`: link a Luma event to an existing page. */
export const LumaEventArgsSchema = z.object({
  path: z.string().min(1).describe(
    "Page path to attach the Luma event to (e.g. '/events')",
  ),
  eventId: z.string().min(1).regex(
    /^evt-/,
    "must be a Luma event ID of the form 'evt-...'",
  ).describe(
    "Luma event ID (must be of the form 'evt-...')",
  ),
  title: z.string().min(1).describe(
    "Event title (shown as link text and accessible name)",
  ),
  display: z.enum(["event-page", "register-button", "both"])
    .default("event-page")
    .describe("How to display the Luma event on the page"),
  buttonLabel: z.string().optional().describe(
    "Text for the register button (defaults to 'Register')",
  ),
});

interface MethodContext {
  globalArgs: z.infer<typeof GlobalArgsSchema>;
  logger: { info: (msg: string, props?: Record<string, unknown>) => void };
  writeResource: (spec: string, instance: string, data: unknown) => Promise<{
    name: string;
    spec: string;
    instance: string;
  }>;
}

type Result = {
  dataHandles: { spec: string; instance: string; name: string }[];
};

/** Quotes an argument for the human-readable command record when it contains spaces or quotes. */
function quoteCommandArg(arg: string): string {
  return /[\s"']/.test(arg) ? JSON.stringify(arg) : arg;
}

/** Builds a resource instance name from a free-form value, replacing characters that are not instance-safe. */
function instanceName(prefix: string, value: string): string {
  const slug = value.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  return slug ? `${prefix}-${slug}` : prefix;
}

/** Builds the vados subcommand and flags for a `check` run. */
export function buildCheckArgs(
  opts: { source: string; imgSource: string },
): string[] {
  return ["check", "--source", opts.source, "--img-source", opts.imgSource];
}

/** Builds the vados subcommand and flags for a `generate` run. */
export function buildGenerateArgs(
  opts: { source: string; imgSource: string; destination: string },
): string[] {
  return [
    "generate",
    "--source",
    opts.source,
    "--img-source",
    opts.imgSource,
    "--destination",
    opts.destination,
  ];
}

/** Builds the vados subcommand and flags for a `page new` run. */
export function buildPageNewArgs(
  args: z.infer<typeof PageNewArgsSchema>,
  opts: { source: string; imgSource: string },
): string[] {
  const parts: string[] = ["page", "new", "--source", opts.source];
  parts.push("--path", args.path);
  parts.push("--title", args.title);
  if (args.content) {
    parts.push("--content", args.content);
  }
  if (args.imageRef) {
    parts.push("--img-source", opts.imgSource, "--image", args.imageRef);
  }
  if (args.subTitle) {
    parts.push("--sub-title", args.subTitle);
  }
  if (args.icon) {
    parts.push("--icon", args.icon);
  }
  if (args.summary) {
    parts.push("--summary", args.summary);
  }
  if (args.order !== undefined) {
    parts.push("--order", String(args.order));
  }
  return parts;
}

/** Builds the vados subcommand and flags for a `page add-image` run. */
export function buildPageAddImageArgs(
  args: z.infer<typeof PageAddImageArgsSchema>,
  opts: { source: string; imgSource: string },
): string[] {
  const parts: string[] = ["page", "add-image", "--source", opts.source];
  parts.push("--img-source", opts.imgSource);
  parts.push("--path", args.path);
  if (args.existingReference) {
    parts.push("--existing-reference", args.existingReference);
  }
  if (args.fileName) {
    parts.push("--file-name", args.fileName);
  }
  if (args.dir) {
    parts.push("--dir", args.dir);
  }
  if (args.altText) {
    parts.push("--alt-text", args.altText);
  }
  if (args.as) {
    parts.push("--as", args.as);
  }
  if (args.caption) {
    parts.push("--caption", args.caption);
  }
  if (args.side) {
    parts.push("--side", args.side);
  }
  return parts;
}

/** Builds the vados subcommand and flags for an `image add` run. */
export function buildImageAddArgs(
  args: z.infer<typeof ImageAddArgsSchema>,
  opts: { imgSource: string },
): string[] {
  const parts: string[] = ["image", "add", "--img-source", opts.imgSource];
  if (args.dir) {
    parts.push("--dir", args.dir);
  }
  parts.push("--file-name", args.fileName);
  parts.push("--alt-text", args.altText);
  if (args.title) {
    parts.push("--title", args.title);
  }
  return parts;
}

/** Builds the flags that name a social link (provider+handle or url). */
function socialLinkFlags(args: z.infer<typeof SocialAddArgsSchema>): string[] {
  const parts: string[] = [];
  if (args.provider) {
    parts.push("--provider", args.provider);
  }
  if (args.handle) {
    parts.push("--handle", args.handle);
  }
  if (args.url) {
    parts.push("--url", args.url);
  }
  if (args.icon) {
    parts.push("--icon", args.icon);
  }
  if (args.brandColor) {
    parts.push("--brand-color", args.brandColor);
  }
  if (args.label) {
    parts.push("--label", args.label);
  }
  return parts;
}

/** Builds the vados subcommand and flags for a `social add` run. */
export function buildSocialAddArgs(
  args: z.infer<typeof SocialAddArgsSchema>,
  opts: { source: string },
): string[] {
  return ["social", "add", "--source", opts.source, ...socialLinkFlags(args)];
}

/** Builds the vados subcommand and flags for a `social update` run. */
export function buildSocialUpdateArgs(
  args: z.infer<typeof SocialUpdateArgsSchema>,
  opts: { source: string },
): string[] {
  const parts: string[] = ["social", "update", "--source", opts.source];
  parts.push("--match", args.match);
  if (args.index !== undefined) {
    parts.push("--index", String(args.index));
  }
  return [...parts, ...socialLinkFlags(args)];
}

/** Builds the vados subcommand and flags for a `social remove` run. */
export function buildSocialRemoveArgs(
  args: z.infer<typeof SocialRemoveArgsSchema>,
  opts: { source: string },
): string[] {
  const parts: string[] = ["social", "remove", "--source", opts.source];
  parts.push("--match", args.match);
  if (args.index !== undefined) {
    parts.push("--index", String(args.index));
  }
  return parts;
}

/** Builds the vados subcommand and flags for a `menu add-item` run. */
export function buildMenuAddItemArgs(
  args: z.infer<typeof MenuAddItemArgsSchema>,
  opts: { source: string },
): string[] {
  const parts: string[] = ["menu", "add-item", "--source", opts.source];
  parts.push("--url", args.url);
  if (args.title) {
    parts.push("--title", args.title);
  }
  if (args.icon) {
    parts.push("--icon", args.icon);
  }
  return parts;
}

/** Builds the vados subcommand and flags for a `footer set` run. */
export function buildFooterSetArgs(
  args: z.infer<typeof FooterSetArgsSchema>,
  opts: { source: string },
): string[] {
  return ["footer", "set", "--source", opts.source, "--content", args.content];
}

/** Builds the vados subcommand and flags for a `page add-luma-event` run. */
export function buildLumaEventArgs(
  args: z.infer<typeof LumaEventArgsSchema>,
  opts: { source: string },
): string[] {
  const parts: string[] = ["page", "add-luma-event", "--source", opts.source];
  parts.push("--path", args.path);
  parts.push("--event-id", args.eventId);
  parts.push("--title", args.title);
  parts.push("--display", args.display);
  if (args.buttonLabel) {
    parts.push("--button-label", args.buttonLabel);
  }
  return parts;
}

/**
 * Runs the vados binary with the given full argument array.
 * Captures stdout, stderr, exit code, and timing.
 *
 * @param ctx - swamp method context (global args, logger, resource writer)
 * @param args - full argument array, starting with the vados subcommand
 * @param instance - resource instance name for the result
 */
async function executeVados(
  ctx: MethodContext,
  args: string[],
  instance: string,
): Promise<Result> {
  const commandName = args[1] && !args[1].startsWith("-")
    ? `${args[0]} ${args[1]}`
    : args[0];
  const { vadosBin, timeout } = ctx.globalArgs;
  const start = Date.now();

  ctx.logger.info("Running vados {command}", { command: commandName });

  // swamp-quality-ignore deno-command
  const cmd = new Deno.Command(vadosBin, {
    args,
    stdout: "piped",
    stderr: "piped",
    signal: AbortSignal.timeout(timeout),
  });

  let stdout = "";
  let stderr = "";
  let exitCode = 0;

  try {
    const result = await cmd.output();
    stdout = new TextDecoder().decode(result.stdout);
    stderr = new TextDecoder().decode(result.stderr);
    exitCode = result.code;
  } catch (err) {
    stderr = (err as Error).message;
    exitCode = 1;
  }

  const durationMs = Date.now() - start;
  const succeeded = exitCode === 0;

  ctx.logger.info("vados {command} {outcome}", {
    command: commandName,
    outcome: succeeded ? "succeeded" : "failed",
    exitCode,
    durationMs,
  });

  const handle = await ctx.writeResource("result", instance, {
    command: `vados ${args.map(quoteCommandArg).join(" ")}`,
    exitCode,
    stdout,
    stderr,
    durationMs,
    succeeded,
    ranAt: new Date().toISOString(),
  });

  return { dataHandles: [handle] };
}

/** Validates a vados source tree without writing anything. */
async function doCheck(
  _args: Record<string, never>,
  ctx: MethodContext,
): Promise<Result> {
  return await executeVados(ctx, buildCheckArgs(ctx.globalArgs), "check");
}

/** Generates a complete site from the vados source tree into the destination. */
async function doGenerate(
  _args: Record<string, never>,
  ctx: MethodContext,
): Promise<Result> {
  return await executeVados(ctx, buildGenerateArgs(ctx.globalArgs), "generate");
}

/** Creates a new page.json for a path not yet in the source tree. */
async function doPageNew(
  args: z.infer<typeof PageNewArgsSchema>,
  ctx: MethodContext,
): Promise<Result> {
  return await executeVados(
    ctx,
    buildPageNewArgs(args, ctx.globalArgs),
    instanceName("page", args.path),
  );
}

/** Attaches an image to an existing page as hero or notification. */
async function doPageAddImage(
  args: z.infer<typeof PageAddImageArgsSchema>,
  ctx: MethodContext,
): Promise<Result> {
  return await executeVados(
    ctx,
    buildPageAddImageArgs(args, ctx.globalArgs),
    instanceName("page-image", args.path),
  );
}

/** Registers one image in an images.json, creating the file if needed. */
async function doImageAdd(
  args: z.infer<typeof ImageAddArgsSchema>,
  ctx: MethodContext,
): Promise<Result> {
  return await executeVados(
    ctx,
    buildImageAddArgs(args, ctx.globalArgs),
    instanceName("image", `${args.dir ?? ""}-${args.fileName}`),
  );
}

/** Adds a social link to the site. */
async function doSocialAdd(
  args: z.infer<typeof SocialAddArgsSchema>,
  ctx: MethodContext,
): Promise<Result> {
  return await executeVados(
    ctx,
    buildSocialAddArgs(args, ctx.globalArgs),
    "social-add",
  );
}

/** Replaces an existing social link with a new one. */
async function doSocialUpdate(
  args: z.infer<typeof SocialUpdateArgsSchema>,
  ctx: MethodContext,
): Promise<Result> {
  return await executeVados(
    ctx,
    buildSocialUpdateArgs(args, ctx.globalArgs),
    instanceName("social-update", args.match),
  );
}

/** Removes an existing social link. */
async function doSocialRemove(
  args: z.infer<typeof SocialRemoveArgsSchema>,
  ctx: MethodContext,
): Promise<Result> {
  return await executeVados(
    ctx,
    buildSocialRemoveArgs(args, ctx.globalArgs),
    instanceName("social-remove", args.match),
  );
}

/** Appends an entry to the main menu. */
async function doMenuAddItem(
  args: z.infer<typeof MenuAddItemArgsSchema>,
  ctx: MethodContext,
): Promise<Result> {
  return await executeVados(
    ctx,
    buildMenuAddItemArgs(args, ctx.globalArgs),
    "menu-add",
  );
}

/** Replaces the site-wide footer content reference. */
async function doFooterSet(
  args: z.infer<typeof FooterSetArgsSchema>,
  ctx: MethodContext,
): Promise<Result> {
  return await executeVados(
    ctx,
    buildFooterSetArgs(args, ctx.globalArgs),
    "footer-set",
  );
}

/** Links a Luma event to a page. */
async function doLumaEvent(
  args: z.infer<typeof LumaEventArgsSchema>,
  ctx: MethodContext,
): Promise<Result> {
  return await executeVados(
    ctx,
    buildLumaEventArgs(args, ctx.globalArgs),
    instanceName("luma", args.eventId),
  );
}

/**
 * Swamp behavior type wrapping the Vados static site generator CLI.
 * Provides typed methods for vados check, generate, page creation, image
 * attachment and registration, social links, menu items, footer, and Luma
 * events. Each method spawns the vados binary, captures output, and writes
 * a structured result resource for downstream workflow steps.
 */
export const behavior = {
  type: "@gklijs/vados" as const,
  version: "2026.10.14.10",
  globalArguments: GlobalArgsSchema,
  upgrades: [
    {
      toVersion: "2026.10.14.10",
      description:
        "Version bump: fixed vados CLI flag mapping (page_new hero image, luma display values), added page_add_image/social_update/social_remove, stricter argument validation — no global-argument schema changes",
      upgradeAttributes: (old: Record<string, unknown>) => old,
    },
  ],
  resources: {
    result: {
      description:
        "Structured output from a vados CLI subcommand — exit code, stdout/stderr, duration, and success flag",
      schema: VadosResultSchema,
      lifetime: "4h" as const,
      garbageCollection: 50,
    },
  },
  methods: {
    check: {
      description:
        "Run vados check — validate the source and image trees without writing anything",
      arguments: CheckArgsSchema,
      execute: doCheck,
    },
    generate: {
      description:
        "Run vados generate — publish a complete site from the source tree into the destination directory",
      arguments: GenerateArgsSchema,
      execute: doGenerate,
    },
    page_new: {
      description:
        "Create a new page.json for a path not yet in the source tree (with optional content and hero image)",
      arguments: PageNewArgsSchema,
      execute: doPageNew,
    },
    page_add_image: {
      description:
        "Attach an image to an existing page as its hero or as a notification — freshly registered or already declared",
      arguments: PageAddImageArgsSchema,
      execute: doPageAddImage,
    },
    image_add: {
      description:
        "Register one image in an images.json, creating the file if the directory has none yet",
      arguments: ImageAddArgsSchema,
      execute: doImageAdd,
    },
    social_add: {
      description:
        "Add a social link — use provider+handle for recognized providers (github, linkedin, facebook, youtube, twitter) or url for unrecognized ones",
      arguments: SocialAddArgsSchema,
      execute: doSocialAdd,
    },
    social_update: {
      description:
        "Replace an existing social link (matched by url substring) with a new provider+handle or url link",
      arguments: SocialUpdateArgsSchema,
      execute: doSocialUpdate,
    },
    social_remove: {
      description: "Remove an existing social link (matched by url substring)",
      arguments: SocialRemoveArgsSchema,
      execute: doSocialRemove,
    },
    menu_add_item: {
      description:
        "Append one entry to the main menu (title required for external URLs)",
      arguments: MenuAddItemArgsSchema,
      execute: doMenuAddItem,
    },
    footer_set: {
      description: "Replace the site-wide footer content reference",
      arguments: FooterSetArgsSchema,
      execute: doFooterSet,
    },
    page_luma_event: {
      description:
        "Link a Luma event (eventId like 'evt-...') to a page, with display mode and button label",
      arguments: LumaEventArgsSchema,
      execute: doLumaEvent,
    },
  },
};
