import type { Database } from "@/lib/supabase/database.types"

export type AppRole = Database["public"]["Enums"]["app_role"]
export type MemberStatus = Database["public"]["Enums"]["member_status"]

export const ROLES: AppRole[] = ["admin", "manager", "va", "writer", "viewer"]

export const ROLE_LABELS: Record<AppRole, string> = {
  admin: "Admin",
  manager: "Account manager",
  va: "VA",
  writer: "Writer",
  viewer: "Read only",
}

export const ROLE_DESCRIPTIONS: Record<AppRole, string> = {
  admin: "Everything, including the team, roles and client deletion.",
  manager: "Runs a book of clients. Creates and assigns tasks, edits clients.",
  va: "Works through assigned tasks. Only sees the clients in their tasks.",
  writer: "Writes and edits articles. Only sees the clients in their tasks.",
  viewer: "Can look at clients and reports. Can't change anything.",
}

export const STATUS_LABELS: Record<MemberStatus, string> = {
  active: "Active",
  invited: "Invited",
  disabled: "Disabled",
}

/**
 * What each role may do in the UI. RLS in the database is the real gate;
 * this only decides what to show. Keep the two in sync.
 */
const PERMISSIONS = {
  "clients.create": ["admin", "manager"],
  "clients.update": ["admin", "manager"],
  "clients.delete": ["admin"],
  "clients.see_all": ["admin", "manager", "viewer"],
  "tasks.manage": ["admin", "manager"],
  "tasks.work": ["admin", "manager", "va", "writer"],
  "work.log": ["admin", "manager", "va", "writer"],
  "rankings.manage": ["admin", "manager"],
  "backlinks.discover": ["admin", "manager", "va"],
  "backlinks.strength": ["admin", "manager", "va"],
  "backlinks.review": ["admin", "manager", "va"],
  "backlinks.library": ["admin", "manager"],
  "backlinks.strategy": ["admin", "manager"],
  "backlinks.manual": ["admin", "manager", "va"],
  "backlinks.weekly": ["admin", "manager", "va"],
  "backlinks.catalog": ["admin", "manager"],
  "backlinks.undo_import": ["admin", "manager"],
  "backlinks.weekly_report": ["admin", "manager"],
  "ai_visibility.manage": ["admin", "manager"],
  "ai_visibility.work": ["admin", "manager", "va"],
  "ai_visibility.frequency": ["admin"],
  "content.write": ["admin", "manager", "writer"],
  "content.settings": ["admin", "manager"],
  "content.approve_skip": ["admin", "manager"],
  "requests.create": ["admin", "manager", "va", "writer"],
  "requests.manage": ["admin", "manager"],
  "connections.manage": ["admin", "manager"],
  "reviews.reply": ["admin", "manager", "va"],
  "reviews.request": ["admin", "manager", "va"],
  "reviews.settings": ["admin", "manager"],
  "reports.manage": ["admin", "manager"],
  "website.edit": ["admin", "manager", "writer"],
  "onboarding.manage": ["admin", "manager"],
  "vault.reveal": ["admin", "manager", "va", "writer"],
  "integrations.manage": ["admin"],
  "team.manage": ["admin"],
  "costs.view": ["admin"],
} as const satisfies Record<string, readonly AppRole[]>

export type Permission = keyof typeof PERMISSIONS

/** Plain-language labels for the Team page's permission matrix. */
export const PERMISSION_LABELS: Record<Permission, string> = {
  "clients.see_all": "See every client (others see only clients in their tasks)",
  "clients.create": "Add clients",
  "clients.update": "Edit clients",
  "clients.delete": "Delete clients",
  "tasks.manage": "Create, assign and delete tasks",
  "tasks.work": "Work on their tasks and tick clients off",
  "work.log":
    "Log work done outside the app on a client's Overview (VAs and writers: clients in their tasks)",
  "rankings.manage": "Choose tracked keywords, run keyword research and change ranking settings",
  "backlinks.discover":
    "Run Find places: Google searches for directories and listings (VAs: clients in their tasks)",
  "backlinks.strength": "Check the site strength of backlink places (VAs: clients in their tasks)",
  "backlinks.review": "Approve and reject backlink places (VAs: clients in their tasks)",
  "backlinks.library": "Edit or block a site in the directory library for every client",
  "backlinks.strategy": "Write each client's backlink strategy brief (topics, reach, buyers)",
  "backlinks.manual":
    "Pick catalog sites, add sites by hand and track each listing to Live (VAs: clients in their tasks)",
  "backlinks.weekly":
    "Add and review the sites a client posts on every week, and move places between One-time and Weekly (VAs: clients in their tasks)",
  "backlinks.catalog": "Edit, check and retire sites in the backlink catalog; accept VA suggestions",
  "backlinks.undo_import": "Undo a list of links that was added to a client's Link report",
  "backlinks.weekly_report": "Make, approve and email the weekly work report of a client's links",
  "ai_visibility.manage": "Set up AI visibility: brands, platforms, questions and checks",
  "ai_visibility.work": "Work AI visibility actions and send cited sites to Backlinks (VAs: clients in their tasks)",
  "ai_visibility.frequency": "Check a client's AI visibility more often than weekly, and set its budgets",
  "content.write":
    "Write, schedule and publish social posts and blog articles, and upload media (writers: clients in their tasks)",
  "content.settings": "Change a client's content settings: time zone, button link, WordPress blog or Git site, and defaults",
  "content.approve_skip": "Publish a post or article without waiting for the client's approval",
  "requests.create": "Ask clients for codes, files and approvals (VAs: clients in their tasks)",
  "requests.manage": "Turn on or replace a client's private link",
  "connections.manage": "Connect and disconnect a client's Google, social and website accounts (WordPress or a Git-based site)",
  "reviews.reply": "Draft and post replies to Google and Facebook reviews (VAs: clients in their tasks)",
  "reviews.request": "Send review requests and handle private feedback (VAs: clients in their tasks)",
  "reviews.settings": "Change a client's review links, message templates and intake link",
  "reports.manage":
    "Make, edit, approve and email the monthly client reports (everyone who can open a report can read it)",
  "website.edit":
    "Change SEO titles, meta descriptions and noindex on connected WordPress sites, and undo changes (writers: clients in their tasks)",
  "onboarding.manage": "Send onboarding links and apply what clients submit",
  "vault.reveal":
    "Open stored client logins (VAs and writers: clients in their tasks; every view is logged)",
  "integrations.manage": "Set up Zernio webhooks and hourly account checks",
  "team.manage": "Invite people and change roles",
  "costs.view": "See what each client costs us (DataForSEO, Claude, Zernio, paid links, fixed bills) and set fixed bills",
}

export function can(role: AppRole, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly AppRole[]).includes(role)
}
