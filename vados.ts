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

const GlobalArgsSchema = z.object({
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

const VadosResultSchema = z.object({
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

const CheckArgsSchema = z.object({});

const GenerateArgsSchema = z.object({});

const PageNewArgsSchema = z.object({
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
    "Existing image reference (e.g. '/team/alice') to attach as the page hero",
  ),
  asHero: z.boolean().optional().describe(
    "Mark the image as the page hero (default: first attached image is hero)",
  ),
  asNotification: z.boolean().optional().describe(
    "Mark the image as a notification image",
  ),
});

const ImageAddArgsSchema = z.object({
  dir: z.string().min(1).describe(
    "Image directory name to register under (e.g. 'team')",
  ),
  fileName: z.string().min(1).describe(
    "Image file name (e.g. 'alice.jpg')",
  ),
  altText: z.string().min(1).describe(
    "Alt text describing the image (required by vados check)",
  ),
});

const SocialAddArgsSchema = z.object({
  provider: z.string().optional().describe(
    "Social provider name for recognized providers (github, linkedin, facebook, youtube, twitter)",
  ),
  handle: z.string().optional().describe(
    "Username/handle on the provider (used with --provider)",
  ),
  url: z.string().url().optional().describe(
    "Full URL for an unrecognized provider (use with --icon, --brand-color, --label)",
  ),
  icon: z.string().optional().describe("Icon name for unrecognized providers"),
  brandColor: z.string().optional().describe(
    "Hex color for unrecognized providers",
  ),
  label: z.string().optional().describe("Accessible label for the social link"),
});

const MenuAddItemArgsSchema = z.object({
  url: z.string().min(1).describe(
    "Menu item URL (external 'https://...' requires --title; internal '/path' uses the page's own title)",
  ),
  title: z.string().optional().describe(
    "Menu item title (required for external URLs, optional for internal)",
  ),
});

const FooterSetArgsSchema = z.object({
  content: z.string().min(1).describe(
    "Footer content file path (e.g. 'footer.md')",
  ),
});

const LumaEventArgsSchema = z.object({
  path: z.string().min(1).describe(
    "Page path to attach the Luma event to (e.g. '/events')",
  ),
  eventId: z.string().min(1).describe(
    "Luma event ID (must be of the form 'evt-...')",
  ),
  title: z.string().min(1).describe(
    "Event title (shown as link text and accessible name)",
  ),
  display: z.enum(["eventPage", "registerButton", "both"])
    .default("eventPage")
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

/**
 * Runs the vados binary with the given subcommand and flags.
 * Captures stdout, stderr, exit code, and timing.
 *
 * @param ctx - swamp method context (global args, logger, resource writer)
 * @param subcommand - the vados subcommand to run (e.g. "check", "generate")
 * @param extraArgs - additional CLI flags to pass to vados
 * @param instanceName - resource instance name for the result
 */
async function executeVados(
  ctx: MethodContext,
  subcommand: string,
  extraArgs: string[],
  instanceName: string,
): Promise<Result> {
  const { vadosBin, timeout } = ctx.globalArgs;
  const start = Date.now();

  // swamp-quality-ignore deno-command
  const cmd = new Deno.Command(vadosBin, {
    args: [subcommand, ...extraArgs],
    output: "piped",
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

  ctx.logger.info(
    `vados ${subcommand} ${
      succeeded ? "succeeded" : `failed (exit ${exitCode})`
    }`,
    { subcommand, exitCode, durationMs },
  );

  const handle = await ctx.writeResource("result", instanceName, {
    command: `vados ${subcommand} ${extraArgs.join(" ")}`.trim(),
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
  return await executeVados(
    ctx,
    "check",
    [
      "--source",
      ctx.globalArgs.source,
      "--img-source",
      ctx.globalArgs.imgSource,
    ],
    "check",
  );
}

/** Generates a complete site from the vados source tree into the destination. */
async function doGenerate(
  _args: Record<string, never>,
  ctx: MethodContext,
): Promise<Result> {
  return await executeVados(
    ctx,
    "generate",
    [
      "--source",
      ctx.globalArgs.source,
      "--img-source",
      ctx.globalArgs.imgSource,
      "--destination",
      ctx.globalArgs.destination,
    ],
    "generate",
  );
}

/** Creates a new page.json for a path not yet in the source tree. */
async function doPageNew(
  args: z.infer<typeof PageNewArgsSchema>,
  ctx: MethodContext,
): Promise<Result> {
  const extraArgs: string[] = ["new", "--source", ctx.globalArgs.source];
  extraArgs.push("--path", args.path);
  extraArgs.push("--title", args.title);
  if (args.content) {
    extraArgs.push("--content", args.content);
  }
  if (args.imageRef) {
    extraArgs.push(
      "--img-source",
      ctx.globalArgs.imgSource,
      "--image",
      args.imageRef,
    );
    if (args.asHero) {
      extraArgs.push("--as", "hero");
    }
    if (args.asNotification) {
      extraArgs.push("--as", "notification");
    }
  }
  return await executeVados(ctx, "page", extraArgs, `page-${args.path}`);
}

/** Registers one image in an images.json, creating the file if needed. */
async function doImageAdd(
  args: z.infer<typeof ImageAddArgsSchema>,
  ctx: MethodContext,
): Promise<Result> {
  return await executeVados(
    ctx,
    "image",
    [
      "add",
      "--img-source",
      ctx.globalArgs.imgSource,
      "--dir",
      args.dir,
      "--file-name",
      args.fileName,
      "--alt-text",
      args.altText,
    ],
    `image-${args.fileName}`,
  );
}

/** Adds a social link to the site. */
async function doSocialAdd(
  args: z.infer<typeof SocialAddArgsSchema>,
  ctx: MethodContext,
): Promise<Result> {
  const extraArgs: string[] = ["add", "--source", ctx.globalArgs.source];
  if (args.provider) {
    extraArgs.push("--provider", args.provider);
    extraArgs.push("--handle", args.handle ?? "");
  }
  if (args.url) {
    extraArgs.push("--url", args.url);
    if (args.icon) {
      extraArgs.push("--icon", args.icon);
    }
    if (args.brandColor) {
      extraArgs.push("--brand-color", args.brandColor);
    }
    if (args.label) {
      extraArgs.push("--label", args.label);
    }
  }
  return await executeVados(ctx, "social", extraArgs, "social-add");
}

/** Appends an entry to the main menu. */
async function doMenuAddItem(
  args: z.infer<typeof MenuAddItemArgsSchema>,
  ctx: MethodContext,
): Promise<Result> {
  const extraArgs: string[] = [
    "add-item",
    "--source",
    ctx.globalArgs.source,
    "--url",
    args.url,
  ];
  if (args.title) {
    extraArgs.push("--title", args.title);
  }
  return await executeVados(ctx, "menu", extraArgs, "menu-add");
}

/** Replaces the site-wide footer content reference. */
async function doFooterSet(
  args: z.infer<typeof FooterSetArgsSchema>,
  ctx: MethodContext,
): Promise<Result> {
  return await executeVados(
    ctx,
    "footer",
    ["set", "--source", ctx.globalArgs.source, "--content", args.content],
    "footer-set",
  );
}

/** Links a Luma event to a page. */
async function doLumaEvent(
  args: z.infer<typeof LumaEventArgsSchema>,
  ctx: MethodContext,
): Promise<Result> {
  const extraArgs: string[] = [
    "add-luma-event",
    "--source",
    ctx.globalArgs.source,
    "--path",
    args.path,
    "--event-id",
    args.eventId,
    "--title",
    args.title,
    "--display",
    args.display,
  ];
  if (args.buttonLabel) {
    extraArgs.push("--button-label", args.buttonLabel);
  }
  return await executeVados(ctx, "page", extraArgs, `luma-${args.eventId}`);
}

/**
 * Swamp behavior type wrapping the Vados static site generator CLI.
 * Provides typed methods for vados check, generate, page creation, image
 * registration, social links, menu items, footer, and Luma events. Each
 * method spawns the vados binary, captures output, and writes a structured
 * result resource for downstream workflow steps.
 */
export const behavior = {
  type: "@gklijs/vados" as const,
  version: "2026.10.14.2",
  globalArguments: GlobalArgsSchema,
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
        "Create a new page.json for a path not yet in the source tree (with optional content and image)",
      arguments: PageNewArgsSchema,
      execute: doPageNew,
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
    menu_add_item: {
      description:
        "Append one entry to the main menu (--title required for external URLs)",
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
