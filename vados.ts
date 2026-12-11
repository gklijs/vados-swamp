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
 * Example CEL reference after a `generate` run on a behavior named `my-site`:
 *   data.latest("my-site", "generate").attributes.succeeded
 *   data.latest("my-site", "generate").attributes.exitCode
 *   data.latest("my-site", "generate").attributes.stdout
 *
 * Requires vados 0.5.0 or later for the event, agenda, noindex, search,
 * spare tile, navbar and link-check arguments, vados 0.6.0 for `jobs`,
 * menu_update_item, menu_remove_item and the newer social providers, and
 * vados 0.7.0 for the contact form and social links to the site's own pages.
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
  timeout: z.number().int().min(1000).max(600000).default(60000).describe(
    "Command execution timeout in milliseconds (at most 600000, for a first generate of an image-heavy site)",
  ),
});

/** Structured result written after every vados invocation: exit code, output, duration, and success flag. */
export const VadosResultSchema = z.object({
  command: z.string().describe(
    "The full vados subcommand that was executed",
  ),
  exitCode: z.number().describe(
    "Process exit code (0 = success, 124 = stopped by the timeout)",
  ),
  stdout: z.string().describe("Standard output from vados"),
  stderr: z.string().describe("Standard error from vados"),
  durationMs: z.number().describe("Wall-clock execution time in milliseconds"),
  succeeded: z.boolean().describe(
    "True when exit code is 0",
  ),
  ranAt: z.string().describe("ISO timestamp of when the command ran"),
});

/** Arguments for `check`: optionally also check the links of a site already generated. Needs vados 0.5.0 for `output`. */
export const CheckArgsSchema = z.object({
  output: z.string().min(1).optional().describe(
    "Also check the links of a site already generated in this directory (no network access)",
  ),
  external: z.boolean().optional().describe(
    "With output, also ask other sites whether linked pages exist (only ever warnings)",
  ),
}).superRefine((args, ctx) => {
  if (args.external && args.output === undefined) {
    ctx.addIssue({
      code: "custom",
      path: ["external"],
      message: "external requires output",
    });
  }
});

/** Arguments for `generate`: optionally fail on broken links in the generated site. Needs vados 0.5.0 for `checkLinks`, 0.6.0 for `jobs`. */
export const GenerateArgsSchema = z.object({
  jobs: z.number().int().min(1).optional().describe(
    "Maximum generation workers (defaults to the available CPUs); 1 for serial work (vados 0.6.0)",
  ),
  checkLinks: z.boolean().optional().describe(
    "Check the links of the generated site, and fail if any are broken (no network access)",
  ),
  external: z.boolean().optional().describe(
    "With checkLinks, also ask other sites whether linked pages exist (only ever warnings)",
  ),
}).superRefine((args, ctx) => {
  if (args.external && !args.checkLinks) {
    ctx.addIssue({
      code: "custom",
      path: ["external"],
      message: "external requires checkLinks",
    });
  }
});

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
  date: z.string().regex(
    /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/,
    "must be YYYY-MM-DD or YYYY-MM-DDTHH:MM",
  ).optional().describe(
    "Publication date, YYYY-MM-DD or YYYY-MM-DDTHH:MM (defaults to today when the parent page orders its children by date)",
  ),
  childOrder: z.enum(["order", "date-desc", "date-asc"]).optional().describe(
    "How the new page orders its own children (e.g. 'date-desc' for a blog)",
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

/** Providers vados recognizes from `--provider` (vados 0.6.0 added everything after twitter). */
export const SOCIAL_PROVIDERS = [
  "github",
  "linkedin",
  "facebook",
  "youtube",
  "twitter",
  "bluesky",
  "instagram",
  "threads",
  "tiktok",
  "twitch",
  "discord",
  "reddit",
  "gitlab",
  "codeberg",
  "stackoverflow",
  "medium",
  "spotify",
  "soundcloud",
  "vimeo",
  "pinterest",
  "telegram",
  "whatsapp",
  "signal",
  "email",
  "mastodon",
] as const;

/** A social link's target: a full URL with a scheme, or a page of the site itself such as '/contact' (vados 0.7.0). */
const socialUrl = z.string().refine(
  (value) => /^\/[^/]/.test(value) || value === "/" || URL.canParse(value),
  "must be a full URL (e.g. 'https://...' or 'mailto:...') or a site page starting with '/'",
);

/** Fields that name a social link: provider+handle for recognized providers, or url for anything else. */
export const SocialLinkFields = {
  provider: z.enum(SOCIAL_PROVIDERS).optional().describe(
    "A provider vados recognizes, used with handle (mastodon takes 'user@instance', email an address)",
  ),
  handle: z.string().optional().describe(
    "Username/handle on the provider (used with provider)",
  ),
  url: socialUrl.optional().describe(
    "Full URL for an unrecognized provider, or a page of the site itself such as '/contact' (vados 0.7.0); use with icon, brandColor and label",
  ),
  icon: z.string().optional().describe("Icon name for unrecognized providers"),
  brandColor: z.string().optional().describe(
    "Hex color for unrecognized providers (e.g. '#ffffff')",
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

/** Fields that select one main-menu entry by a substring of its URL. */
const MenuMatchFields = {
  match: z.string().min(1).describe(
    "Substring of the menu entry's URL to match",
  ),
  index: z.number().int().min(0).optional().describe(
    "Zero-based index among the matching entries, when more than one matches",
  ),
};

/** Arguments for `menu_update_item`: change the given fields of a main-menu entry, keeping the others. Needs vados 0.6.0. */
export const MenuUpdateItemArgsSchema = z.object({
  ...MenuMatchFields,
  url: z.string().min(1).optional().describe("The entry's new URL"),
  title: z.string().min(1).optional().describe("The entry's new title"),
  icon: z.string().min(1).optional().describe(
    "The entry's new icon (Material Design Icons name)",
  ),
  clearTitle: z.boolean().optional().describe(
    "Remove the title, so the entry shows its page's own title (internal URLs only)",
  ),
  clearIcon: z.boolean().optional().describe("Remove the icon"),
  position: z.number().int().min(0).optional().describe(
    "Zero-based position the entry moves to in the full main menu",
  ),
}).superRefine((args, ctx) => {
  if (args.title !== undefined && args.clearTitle) {
    ctx.addIssue({
      code: "custom",
      path: ["clearTitle"],
      message: "Give title or clearTitle, not both",
    });
  }
  if (args.icon !== undefined && args.clearIcon) {
    ctx.addIssue({
      code: "custom",
      path: ["clearIcon"],
      message: "Give icon or clearIcon, not both",
    });
  }
  const changes = [
    args.url,
    args.title,
    args.icon,
    args.clearTitle || undefined,
    args.clearIcon || undefined,
    args.position,
  ];
  if (changes.every((change) => change === undefined)) {
    ctx.addIssue({
      code: "custom",
      path: ["url"],
      message:
        "Give something to change: url, title, icon, clearTitle, clearIcon or position",
    });
  }
});

/** Arguments for `menu_remove_item`: remove a main-menu entry. Needs vados 0.6.0. */
export const MenuRemoveItemArgsSchema = z.object({ ...MenuMatchFields });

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
  start: z.string().min(1).optional().describe(
    "When it starts, with a UTC offset; lists it in agendas and calendars. Needs timeZone (vados 0.5.0)",
  ),
  end: z.string().min(1).optional().describe(
    "When it ends, with a UTC offset. Needs start (vados 0.5.0)",
  ),
  timeZone: z.string().min(1).optional().describe(
    "The IANA zone it happens in (e.g. 'Europe/Amsterdam'). Needs start (vados 0.5.0)",
  ),
}).superRefine((args, ctx) => {
  if (args.start !== undefined && args.timeZone === undefined) {
    ctx.addIssue({
      code: "custom",
      path: ["timeZone"],
      message: "timeZone is required together with start",
    });
  }
  if (
    args.start === undefined &&
    (args.end !== undefined || args.timeZone !== undefined)
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["start"],
      message: "start is required together with end or timeZone",
    });
  }
});

/** Fields that select pages for a feed, agenda or search. */
export const PageSelectionFields = {
  from: z.array(z.string().min(1)).optional().describe(
    "Select pages below these paths instead of the default (e.g. ['/blog', '/agenda'])",
  ),
  depth: z.number().int().min(0).optional().describe(
    "How many levels below the selected pages to look",
  ),
  includeUnlisted: z.boolean().optional().describe(
    'Also select pages with "listed": false, which are skipped otherwise',
  ),
};

/** Arguments for `page_enable_feed`: publish an Atom feed of a page's dated children. */
export const PageEnableFeedArgsSchema = z.object({
  path: z.string().min(1).describe(
    "The page whose children the feed lists (e.g. '/blog')",
  ),
  title: z.string().optional().describe(
    "Feed title (defaults to the site title plus the page's)",
  ),
  limit: z.number().int().min(1).optional().describe(
    "How many of the newest pages the feed holds (defaults to 20)",
  ),
  siteUrl: z.string().min(1).optional().describe(
    "Where the site is published (e.g. 'https://example.com'), written to main.json. Required when main.json has no siteUrl yet",
  ),
  ...PageSelectionFields,
  summariesOnly: z.boolean().optional().describe(
    "Entries carry their summary instead of their full content",
  ),
});

/** Arguments for `page_set_event`: make a page an event, replacing any event it has as a whole. */
export const PageSetEventArgsSchema = z.object({
  path: z.string().min(1).describe(
    "The event page's path. Keep it when rescheduling or cancelling: it is the event's identity",
  ),
  start: z.string().min(1).describe(
    "Start with the UTC offset timeZone really shows on that date (e.g. '2026-11-05T14:00:00-05:00')",
  ),
  timeZone: z.string().min(1).describe(
    "The IANA zone the event happens in (e.g. 'America/New_York')",
  ),
  end: z.string().min(1).optional().describe(
    "End with the UTC offset timeZone really shows on that date",
  ),
  attendance: z.enum(["online", "in-person", "mixed"]).optional().describe(
    "How people attend; shown as not confirmed when left out",
  ),
  status: z.enum(["scheduled", "cancelled", "postponed", "rescheduled"])
    .optional().describe("The event's status"),
  organiser: z.string().min(1).optional().describe(
    "Who organises it; shown as not confirmed when left out",
  ),
  venue: z.string().min(1).optional().describe(
    "Where it happens; shown as not confirmed when left out",
  ),
  address: z.string().min(1).optional().describe(
    "The venue's address; shown as not confirmed when left out",
  ),
  cost: z.string().min(1).optional().describe(
    "What it costs; shown as not confirmed when left out, which never means free",
  ),
  registrationUrl: z.string().min(1).optional().describe(
    "Where to register",
  ),
  virtualUrl: z.string().min(1).optional().describe(
    "Where to attend online; never taken from registrationUrl",
  ),
  sequence: z.number().int().min(0).optional().describe(
    "Override the calendar sequence, which vados otherwise raises when the event changes",
  ),
});

/** Arguments for `page_enable_agenda`: list events on a page. */
export const PageEnableAgendaArgsSchema = z.object({
  path: z.string().min(1).describe(
    "The page that shows the agenda (e.g. '/agenda')",
  ),
  ...PageSelectionFields,
});

/** Arguments for `page_set_noindex`: keep a page out of search results and the sitemap, or undo that. */
export const PageSetNoindexArgsSchema = z.object({
  path: z.string().min(1).describe(
    "The page to keep out of search results and the sitemap",
  ),
  off: z.boolean().optional().describe(
    "Let search engines index the page again",
  ),
});

/** Arguments for `search_enable`: publish a site search at /search. */
export const SearchEnableArgsSchema = z.object({
  ...PageSelectionFields,
  noMenu: z.boolean().optional().describe(
    "Leave the search out of the main menu",
  ),
});

/** Arguments for `spare_tile_set`: replace the block of links shown in cells child tiles leave over. */
export const SpareTileSetArgsSchema = z.object({
  title: z.string().min(1).optional().describe("The block's title"),
  links: z.array(
    z.string().regex(/.=./, "must be of the form '/url=Title'"),
  ).min(1).describe("The links, each as '/url=Title'"),
});

/** Arguments for `spare_tile_remove` — nothing beyond the global arguments. */
export const SpareTileRemoveArgsSchema = z.object({});

/** Arguments for `navbar_set`: change the given navbar settings, leaving the others as they are. */
export const NavbarSetArgsSchema = z.object({
  theme: z.enum(["light", "dark"]).optional().describe(
    "What sits on the navbar, for a colour your stylesheet recolours to the opposite brightness",
  ),
  dropdownLimit: z.number().int().min(1).optional().describe(
    "How many children a dropdown lists before a 'more' link",
  ),
}).superRefine((args, ctx) => {
  if (args.theme === undefined && args.dropdownLimit === undefined) {
    ctx.addIssue({
      code: "custom",
      path: ["theme"],
      message: "Give theme, dropdownLimit or both",
    });
  }
});

/** Fields a contact form can ask for, in the order given. */
export const CONTACT_FIELDS = [
  "name",
  "firstName",
  "lastName",
  "email",
  "phone",
  "subject",
  "message",
] as const;

/** Arguments for `contact_enable`: publish a contact form, or change one. Settings left out stay as they are. Needs vados 0.7.0. */
export const ContactEnableArgsSchema = z.object({
  backend: z.enum(["netlify", "cloudflare", "custom"]).optional().describe(
    "Where submissions go. Needed the first time; left out, the current backend stays",
  ),
  page: z.string().min(1).optional().describe(
    "The page showing the form (defaults to '/contact')",
  ),
  fields: z.array(z.enum(CONTACT_FIELDS)).min(1).optional().describe(
    "The form's fields, in order (defaults to name, email and message)",
  ),
  successPage: z.string().min(1).optional().describe(
    "The page visitors see after sending",
  ),
  noMenu: z.boolean().optional().describe(
    "Leave the form's page out of the main menu",
  ),
  name: z.string().min(1).optional().describe(
    "netlify: the form's name in Netlify's dashboard",
  ),
  endpoint: z.string().min(1).optional().describe(
    "custom: the form service's https:// address (required for custom). cloudflare: the path the Worker answers (defaults to '/api/contact')",
  ),
  honeypotField: z.string().min(1).optional().describe(
    "custom: the hidden spam-trap field the form service expects",
  ),
  hiddenFields: z.array(
    z.string().regex(/^[^=]+=/, "must be of the form 'name=value'"),
  ).optional().describe(
    "custom: hidden fields, each as 'name=value' (e.g. '_next=https://example.com/contact/thanks')",
  ),
  turnstileSiteKey: z.string().min(1).optional().describe(
    "cloudflare: the site key of your Turnstile widget",
  ),
}).superRefine((args, ctx) => {
  if (args.backend === undefined) {
    return;
  }
  const onlyFor: [keyof typeof args, string[]][] = [
    ["name", ["netlify"]],
    ["endpoint", ["custom", "cloudflare"]],
    ["honeypotField", ["custom"]],
    ["hiddenFields", ["custom"]],
    ["turnstileSiteKey", ["cloudflare"]],
  ];
  for (const [field, backends] of onlyFor) {
    if (args[field] !== undefined && !backends.includes(args.backend)) {
      ctx.addIssue({
        code: "custom",
        path: [field],
        message: `${field} is only for ${backends.join(" and ")}`,
      });
    }
  }
  if (args.backend === "custom" && args.endpoint !== undefined) {
    if (!args.endpoint.startsWith("https://")) {
      ctx.addIssue({
        code: "custom",
        path: ["endpoint"],
        message: "a custom endpoint must be a full https:// address",
      });
    }
  }
});

/** Arguments for `contact_disable` — nothing beyond the global arguments. */
export const ContactDisableArgsSchema = z.object({});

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

/** Exit code recorded when vados is stopped by the timeout, as GNU `timeout` reports it. */
export const TIMEOUT_EXIT_CODE = 124;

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
  args: z.infer<typeof CheckArgsSchema>,
  opts: { source: string; imgSource: string },
): string[] {
  const parts = ["check", "--source", opts.source];
  parts.push("--img-source", opts.imgSource);
  if (args.output) {
    parts.push("--output", args.output);
  }
  if (args.external) {
    parts.push("--external");
  }
  return parts;
}

/** Builds the vados subcommand and flags for a `generate` run. */
export function buildGenerateArgs(
  args: z.infer<typeof GenerateArgsSchema>,
  opts: { source: string; imgSource: string; destination: string },
): string[] {
  const parts = ["generate", "--source", opts.source];
  parts.push("--img-source", opts.imgSource);
  parts.push("--destination", opts.destination);
  if (args.jobs !== undefined) {
    parts.push("--jobs", String(args.jobs));
  }
  if (args.checkLinks) {
    parts.push("--check-links");
  }
  if (args.external) {
    parts.push("--external");
  }
  return parts;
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
  if (args.date) {
    parts.push("--date", args.date);
  }
  if (args.childOrder) {
    parts.push("--child-order", args.childOrder);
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

/** Builds the vados subcommand and flags for a `menu update-item` run. */
export function buildMenuUpdateItemArgs(
  args: z.infer<typeof MenuUpdateItemArgsSchema>,
  opts: { source: string },
): string[] {
  const parts: string[] = ["menu", "update-item", "--source", opts.source];
  parts.push("--match", args.match);
  if (args.index !== undefined) {
    parts.push("--index", String(args.index));
  }
  if (args.url) {
    parts.push("--url", args.url);
  }
  if (args.title) {
    parts.push("--title", args.title);
  }
  if (args.icon) {
    parts.push("--icon", args.icon);
  }
  if (args.clearTitle) {
    parts.push("--clear-title");
  }
  if (args.clearIcon) {
    parts.push("--clear-icon");
  }
  if (args.position !== undefined) {
    parts.push("--position", String(args.position));
  }
  return parts;
}

/** Builds the vados subcommand and flags for a `menu remove-item` run. */
export function buildMenuRemoveItemArgs(
  args: z.infer<typeof MenuRemoveItemArgsSchema>,
  opts: { source: string },
): string[] {
  const parts: string[] = ["menu", "remove-item", "--source", opts.source];
  parts.push("--match", args.match);
  if (args.index !== undefined) {
    parts.push("--index", String(args.index));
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
  if (args.start) {
    parts.push("--start", args.start);
  }
  if (args.end) {
    parts.push("--end", args.end);
  }
  if (args.timeZone) {
    parts.push("--time-zone", args.timeZone);
  }
  return parts;
}

/** Builds the flags that select pages for a feed, agenda or search. */
function pageSelectionFlags(
  args: { from?: string[]; depth?: number; includeUnlisted?: boolean },
): string[] {
  const parts: string[] = [];
  for (const from of args.from ?? []) {
    parts.push("--from", from);
  }
  if (args.depth !== undefined) {
    parts.push("--depth", String(args.depth));
  }
  if (args.includeUnlisted) {
    parts.push("--include-unlisted");
  }
  return parts;
}

/** Builds the vados subcommand and flags for a `page enable-feed` run. */
export function buildPageEnableFeedArgs(
  args: z.infer<typeof PageEnableFeedArgsSchema>,
  opts: { source: string },
): string[] {
  const parts = ["page", "enable-feed", "--source", opts.source];
  parts.push("--path", args.path);
  if (args.title) {
    parts.push("--title", args.title);
  }
  if (args.limit !== undefined) {
    parts.push("--limit", String(args.limit));
  }
  if (args.siteUrl) {
    parts.push("--site-url", args.siteUrl);
  }
  parts.push(...pageSelectionFlags(args));
  if (args.summariesOnly) {
    parts.push("--summaries-only");
  }
  return parts;
}

/** Builds the vados subcommand and flags for a `page set-event` run. */
export function buildPageSetEventArgs(
  args: z.infer<typeof PageSetEventArgsSchema>,
  opts: { source: string },
): string[] {
  const parts = ["page", "set-event", "--source", opts.source];
  parts.push("--path", args.path);
  parts.push("--start", args.start);
  parts.push("--time-zone", args.timeZone);
  const optional: [string, string | undefined][] = [
    ["--end", args.end],
    ["--attendance", args.attendance],
    ["--status", args.status],
    ["--organiser", args.organiser],
    ["--venue", args.venue],
    ["--address", args.address],
    ["--cost", args.cost],
    ["--registration-url", args.registrationUrl],
    ["--virtual-url", args.virtualUrl],
  ];
  for (const [flag, value] of optional) {
    if (value) {
      parts.push(flag, value);
    }
  }
  if (args.sequence !== undefined) {
    parts.push("--sequence", String(args.sequence));
  }
  return parts;
}

/** Builds the vados subcommand and flags for a `page enable-agenda` run. */
export function buildPageEnableAgendaArgs(
  args: z.infer<typeof PageEnableAgendaArgsSchema>,
  opts: { source: string },
): string[] {
  return [
    "page",
    "enable-agenda",
    "--source",
    opts.source,
    "--path",
    args.path,
    ...pageSelectionFlags(args),
  ];
}

/** Builds the vados subcommand and flags for a `page set-noindex` run. */
export function buildPageSetNoindexArgs(
  args: z.infer<typeof PageSetNoindexArgsSchema>,
  opts: { source: string },
): string[] {
  const parts = ["page", "set-noindex", "--source", opts.source];
  parts.push("--path", args.path);
  if (args.off) {
    parts.push("--off");
  }
  return parts;
}

/** Builds the vados subcommand and flags for a `search enable` run. */
export function buildSearchEnableArgs(
  args: z.infer<typeof SearchEnableArgsSchema>,
  opts: { source: string },
): string[] {
  const parts = ["search", "enable", "--source", opts.source];
  parts.push(...pageSelectionFlags(args));
  if (args.noMenu) {
    parts.push("--no-menu");
  }
  return parts;
}

/** Builds the vados subcommand and flags for a `spare-tile set` run. */
export function buildSpareTileSetArgs(
  args: z.infer<typeof SpareTileSetArgsSchema>,
  opts: { source: string },
): string[] {
  const parts = ["spare-tile", "set", "--source", opts.source];
  if (args.title) {
    parts.push("--title", args.title);
  }
  for (const link of args.links) {
    parts.push("--link", link);
  }
  return parts;
}

/** Builds the vados subcommand and flags for a `spare-tile remove` run. */
export function buildSpareTileRemoveArgs(
  opts: { source: string },
): string[] {
  return ["spare-tile", "remove", "--source", opts.source];
}

/** Builds the vados subcommand and flags for a `navbar set` run. */
export function buildNavbarSetArgs(
  args: z.infer<typeof NavbarSetArgsSchema>,
  opts: { source: string },
): string[] {
  const parts = ["navbar", "set", "--source", opts.source];
  if (args.theme) {
    parts.push("--theme", args.theme);
  }
  if (args.dropdownLimit !== undefined) {
    parts.push("--dropdown-limit", String(args.dropdownLimit));
  }
  return parts;
}

/** Builds the vados subcommand and flags for a `contact enable` run. */
export function buildContactEnableArgs(
  args: z.infer<typeof ContactEnableArgsSchema>,
  opts: { source: string },
): string[] {
  const parts = ["contact", "enable", "--source", opts.source];
  const single: [string, string | undefined][] = [
    ["--backend", args.backend],
    ["--page", args.page],
    ["--success-page", args.successPage],
    ["--name", args.name],
    ["--endpoint", args.endpoint],
    ["--honeypot-field", args.honeypotField],
    ["--turnstile-site-key", args.turnstileSiteKey],
  ];
  for (const [flag, value] of single) {
    if (value) {
      parts.push(flag, value);
    }
  }
  for (const field of args.fields ?? []) {
    parts.push("--field", field);
  }
  for (const hidden of args.hiddenFields ?? []) {
    parts.push("--hidden-field", hidden);
  }
  if (args.noMenu) {
    parts.push("--no-menu");
  }
  return parts;
}

/** Builds the vados subcommand and flags for a `contact disable` run. */
export function buildContactDisableArgs(
  opts: { source: string },
): string[] {
  return ["contact", "disable", "--source", opts.source];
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

  const signal = AbortSignal.timeout(timeout);
  // swamp-quality-ignore deno-command
  const cmd = new Deno.Command(vadosBin, {
    args,
    stdout: "piped",
    stderr: "piped",
    signal,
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
    if (!signal.aborted) {
      // vados never ran, so there is no vados result to record.
      const reason = err instanceof Deno.errors.NotFound
        ? `'${vadosBin}' was not found on the worker; install vados 0.7.0 or set the vadosBin global argument`
        : (err as Error).message;
      throw new Error(`Could not start vados ${commandName}: ${reason}`);
    }
    stderr =
      `vados ${commandName} was stopped after the ${timeout} ms timeout; raise the timeout global argument (at most 600000)`;
    exitCode = TIMEOUT_EXIT_CODE;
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
  args: z.infer<typeof CheckArgsSchema>,
  ctx: MethodContext,
): Promise<Result> {
  return await executeVados(ctx, buildCheckArgs(args, ctx.globalArgs), "check");
}

/** Generates a complete site from the vados source tree into the destination. */
async function doGenerate(
  args: z.infer<typeof GenerateArgsSchema>,
  ctx: MethodContext,
): Promise<Result> {
  return await executeVados(
    ctx,
    buildGenerateArgs(args, ctx.globalArgs),
    "generate",
  );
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

/** Changes the given fields of a main-menu entry. */
async function doMenuUpdateItem(
  args: z.infer<typeof MenuUpdateItemArgsSchema>,
  ctx: MethodContext,
): Promise<Result> {
  return await executeVados(
    ctx,
    buildMenuUpdateItemArgs(args, ctx.globalArgs),
    instanceName("menu-update", args.match),
  );
}

/** Removes a main-menu entry. */
async function doMenuRemoveItem(
  args: z.infer<typeof MenuRemoveItemArgsSchema>,
  ctx: MethodContext,
): Promise<Result> {
  return await executeVados(
    ctx,
    buildMenuRemoveItemArgs(args, ctx.globalArgs),
    instanceName("menu-remove", args.match),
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

/** Publishes an Atom feed of a page's dated children. */
async function doPageEnableFeed(
  args: z.infer<typeof PageEnableFeedArgsSchema>,
  ctx: MethodContext,
): Promise<Result> {
  return await executeVados(
    ctx,
    buildPageEnableFeedArgs(args, ctx.globalArgs),
    instanceName("feed", args.path),
  );
}

/** Makes a page an event, replacing any event it has. */
async function doPageSetEvent(
  args: z.infer<typeof PageSetEventArgsSchema>,
  ctx: MethodContext,
): Promise<Result> {
  return await executeVados(
    ctx,
    buildPageSetEventArgs(args, ctx.globalArgs),
    instanceName("event", args.path),
  );
}

/** Lists events on a page. */
async function doPageEnableAgenda(
  args: z.infer<typeof PageEnableAgendaArgsSchema>,
  ctx: MethodContext,
): Promise<Result> {
  return await executeVados(
    ctx,
    buildPageEnableAgendaArgs(args, ctx.globalArgs),
    instanceName("agenda", args.path),
  );
}

/** Keeps a page out of search results and the sitemap, or undoes that. */
async function doPageSetNoindex(
  args: z.infer<typeof PageSetNoindexArgsSchema>,
  ctx: MethodContext,
): Promise<Result> {
  return await executeVados(
    ctx,
    buildPageSetNoindexArgs(args, ctx.globalArgs),
    instanceName("noindex", args.path),
  );
}

/** Publishes a site search at /search. */
async function doSearchEnable(
  args: z.infer<typeof SearchEnableArgsSchema>,
  ctx: MethodContext,
): Promise<Result> {
  return await executeVados(
    ctx,
    buildSearchEnableArgs(args, ctx.globalArgs),
    "search-enable",
  );
}

/** Replaces the spare tile. */
async function doSpareTileSet(
  args: z.infer<typeof SpareTileSetArgsSchema>,
  ctx: MethodContext,
): Promise<Result> {
  return await executeVados(
    ctx,
    buildSpareTileSetArgs(args, ctx.globalArgs),
    "spare-tile-set",
  );
}

/** Removes the spare tile. */
async function doSpareTileRemove(
  _args: Record<string, never>,
  ctx: MethodContext,
): Promise<Result> {
  return await executeVados(
    ctx,
    buildSpareTileRemoveArgs(ctx.globalArgs),
    "spare-tile-remove",
  );
}

/** Changes the given navbar settings. */
async function doNavbarSet(
  args: z.infer<typeof NavbarSetArgsSchema>,
  ctx: MethodContext,
): Promise<Result> {
  return await executeVados(
    ctx,
    buildNavbarSetArgs(args, ctx.globalArgs),
    "navbar-set",
  );
}

/** Publishes a contact form, or changes one. */
async function doContactEnable(
  args: z.infer<typeof ContactEnableArgsSchema>,
  ctx: MethodContext,
): Promise<Result> {
  return await executeVados(
    ctx,
    buildContactEnableArgs(args, ctx.globalArgs),
    "contact-enable",
  );
}

/** Removes the contact form. */
async function doContactDisable(
  _args: Record<string, never>,
  ctx: MethodContext,
): Promise<Result> {
  return await executeVados(
    ctx,
    buildContactDisableArgs(ctx.globalArgs),
    "contact-disable",
  );
}

/**
 * Swamp behavior type wrapping the Vados static site generator CLI.
 * Provides typed methods for vados check, generate, page creation, feeds,
 * events, agendas, noindex, image attachment and registration, social links,
 * menu items, footer, search, spare tile, navbar, contact form, and Luma
 * events. Each method spawns the vados binary, captures output, and writes
 * a structured result resource for downstream workflow steps.
 */
export const behavior = {
  type: "@gklijs/vados" as const,
  version: "2026.12.11.1",
  globalArguments: GlobalArgsSchema,
  upgrades: [
    {
      toVersion: "2026.10.14.10",
      description:
        "Version bump: fixed vados CLI flag mapping (page_new hero image, luma display values), added page_add_image/social_update/social_remove, stricter argument validation — no global-argument schema changes",
      upgradeAttributes: (old: Record<string, unknown>) => old,
    },
    {
      toVersion: "2026.11.02.1",
      description:
        "Version bump: vados 0.5.0 support — link checks, page_enable_feed, page_set_event, page_enable_agenda, page_set_noindex, search_enable, spare_tile_set/remove, navbar_set, page_new date/childOrder, Luma event times — no global-argument schema changes",
      upgradeAttributes: (old: Record<string, unknown>) => old,
    },
    {
      toVersion: "2026.12.11.1",
      description:
        "Version bump: vados 0.6.0 and 0.7.0 support — contact_enable/disable, menu_update_item/remove_item, generate jobs, every recognized social provider, social links to the site's own pages, timeout up to 600000 ms; a vados binary that can't be started now fails the method, and a timed-out run records exit code 124 — existing global arguments stay valid",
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
        "Run vados check — validate the source and image trees without writing anything, and optionally the links of a site already generated",
      arguments: CheckArgsSchema,
      execute: doCheck,
    },
    generate: {
      description:
        "Run vados generate — publish a complete site from the source tree into the destination directory, optionally failing on broken links and limiting workers with jobs",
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
        "Add a social link — provider+handle for a provider vados recognizes (github, linkedin, bluesky, mastodon, email and more), or url with icon, brandColor and label for anything else, including a site page such as '/contact'",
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
    menu_update_item: {
      description:
        "Change the given fields of a main-menu entry (matched by url substring), keeping the others; can clear title or icon and move it (vados 0.6.0)",
      arguments: MenuUpdateItemArgsSchema,
      execute: doMenuUpdateItem,
    },
    menu_remove_item: {
      description:
        "Remove a main-menu entry (matched by url substring) (vados 0.6.0)",
      arguments: MenuRemoveItemArgsSchema,
      execute: doMenuRemoveItem,
    },
    footer_set: {
      description: "Replace the site-wide footer content reference",
      arguments: FooterSetArgsSchema,
      execute: doFooterSet,
    },
    page_luma_event: {
      description:
        "Link a Luma event (eventId like 'evt-...') to a page, with display mode, button label and optional times for agendas",
      arguments: LumaEventArgsSchema,
      execute: doLumaEvent,
    },
    page_enable_feed: {
      description:
        "Publish an Atom feed of a page's dated children (siteUrl required when main.json has none)",
      arguments: PageEnableFeedArgsSchema,
      execute: doPageEnableFeed,
    },
    page_set_event: {
      description:
        "Make a page an event, replacing any event it has as a whole. Details left out show as not confirmed; a change raises the calendar sequence (vados 0.5.0)",
      arguments: PageSetEventArgsSchema,
      execute: doPageSetEvent,
    },
    page_enable_agenda: {
      description: "List events on a page, soonest first (vados 0.5.0)",
      arguments: PageEnableAgendaArgsSchema,
      execute: doPageEnableAgenda,
    },
    page_set_noindex: {
      description:
        "Keep a page out of search results and the sitemap, or undo that with off (vados 0.5.0)",
      arguments: PageSetNoindexArgsSchema,
      execute: doPageSetNoindex,
    },
    search_enable: {
      description:
        "Publish a site search at /search, with an entry in the main menu unless noMenu is set (vados 0.5.0)",
      arguments: SearchEnableArgsSchema,
      execute: doSearchEnable,
    },
    spare_tile_set: {
      description:
        "Replace the block of links shown in the cells child tiles leave over (vados 0.5.0)",
      arguments: SpareTileSetArgsSchema,
      execute: doSpareTileSet,
    },
    spare_tile_remove: {
      description: "Remove the spare tile (vados 0.5.0)",
      arguments: SpareTileRemoveArgsSchema,
      execute: doSpareTileRemove,
    },
    navbar_set: {
      description:
        "Change the navbar theme and dropdown limit, leaving anything not given as it is (vados 0.5.0)",
      arguments: NavbarSetArgsSchema,
      execute: doNavbarSet,
    },
    contact_enable: {
      description:
        "Publish a contact form (at /contact with a menu entry unless told otherwise) sending to Netlify Forms, a Cloudflare Worker or a form service of your own; run again to change it, settings left out stay (vados 0.7.0)",
      arguments: ContactEnableArgsSchema,
      execute: doContactEnable,
    },
    contact_disable: {
      description:
        "Remove the contact form; a Cloudflare Worker is left where it is (vados 0.7.0)",
      arguments: ContactDisableArgsSchema,
      execute: doContactDisable,
    },
  },
};
