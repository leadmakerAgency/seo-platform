import {
  ChartNoAxesColumn,
  ClipboardCheck,
  FileText,
  Globe,
  House,
  Inbox,
  LayoutDashboard,
  Library,
  Link2,
  ListChecks,
  type IconComponent,
  NotebookPen,
  Plug,
  Radar,
  Repeat,
  Star,
  Users,
  Wallet,
} from "@/components/icons"

import type { AppRole } from "@/lib/roles"

/**
 * One place that defines every page: its route, icon, who can open it and
 * whether it is built yet. Shipping a page = set `comingSoon: false`.
 */
export type NavItem = {
  id: string
  title: string
  icon: IconComponent
  roles: readonly AppRole[]
  comingSoon: boolean
  /** One line shown on the Coming soon page: what this page will do. */
  summary: string
}

export type AgencyNavItem = NavItem & { href: string }
export type ClientSection = NavItem & { segment: string }

const ALL: readonly AppRole[] = ["admin", "manager", "va", "writer", "viewer"]

export const AGENCY_NAV: AgencyNavItem[] = [
  {
    id: "dashboard",
    title: "Dashboard",
    href: "/dashboard",
    icon: LayoutDashboard,
    roles: ["admin", "manager", "viewer"],
    comingSoon: false,
    summary: "Every SEO client on one page, with what needs attention first.",
  },
  {
    id: "tasks",
    title: "Tasks",
    href: "/tasks",
    icon: ListChecks,
    roles: ["admin", "manager", "va", "writer"],
    comingSoon: false,
    summary:
      "All manual work in one list. One task can cover many clients, ticked off one client at a time.",
  },
  {
    id: "content",
    title: "Content",
    href: "/content",
    icon: NotebookPen,
    roles: ["admin", "manager", "writer", "viewer"],
    comingSoon: false,
    summary: "This month's articles and posts for every client: what is done, what is on the way and what waits on a client.",
  },
  {
    id: "weekly-links",
    title: "Weekly links",
    href: "/weekly-links",
    icon: Repeat,
    roles: ["admin", "manager", "va", "viewer"],
    comingSoon: false,
    summary: "This week's backlinks for every client: what is done, who works on it and which links are gone.",
  },
  {
    id: "backlink-catalog",
    title: "Backlink catalog",
    href: "/backlink-catalog",
    icon: Library,
    roles: ["admin", "manager", "va", "viewer"],
    comingSoon: false,
    summary:
      "The agency's list of trusted backlink sites that VAs pick from on each client's Manual Search tab.",
  },
  {
    id: "team",
    title: "Team",
    href: "/team",
    icon: Users,
    roles: ["admin"],
    comingSoon: false,
    summary: "Invite team members, set their roles and see the activity log.",
  },
  {
    id: "costs",
    title: "Costs",
    href: "/costs",
    icon: Wallet,
    roles: ["admin"],
    comingSoon: false,
    summary: "What each client costs us each month: DataForSEO, Claude, Zernio, paid links and fixed bills.",
  },
]

/** Pages inside a client: /clients/[clientSlug]/[segment]. "" is the overview. */
export const CLIENT_SECTIONS: ClientSection[] = [
  {
    id: "overview",
    segment: "",
    title: "Overview",
    icon: House,
    roles: ALL,
    comingSoon: false,
    summary:
      "Who the client is, where they show up (website, map pack, AI answers) and this month's work.",
  },
  {
    id: "onboarding",
    segment: "onboarding",
    title: "Onboarding",
    icon: ClipboardCheck,
    roles: ["admin", "manager", "viewer"],
    comingSoon: false,
    summary:
      "The link a new client fills in: business details, Google and social accounts, reporting access, website and logins.",
  },
  {
    id: "client-tasks",
    segment: "tasks",
    title: "Client tasks",
    icon: ListChecks,
    roles: ["admin", "manager", "va", "writer"],
    comingSoon: false,
    summary: "Every task that includes this client, including tasks shared with other clients.",
  },
  {
    id: "client-requests",
    segment: "requests",
    title: "Client requests",
    icon: Inbox,
    roles: ALL,
    comingSoon: false,
    summary:
      "Codes, files, approvals and answers we need from the client, sent through their link.",
  },
  {
    id: "rankings",
    segment: "rankings",
    title: "Rankings",
    icon: ChartNoAxesColumn,
    roles: ALL,
    comingSoon: false,
    summary:
      "Where the tracked keywords rank on Google, Google Maps and Bing each week, and better keywords to track.",
  },
  {
    id: "on-page-seo",
    segment: "on-page-seo",
    title: "WordPress On-Page SEO",
    icon: Globe,
    roles: ALL,
    comingSoon: false,
    summary:
      "Every page and post of the client's WordPress site with its SEO title and description, what to fix, and edits sent straight to the site.",
  },
  {
    id: "ai-visibility",
    segment: "ai-visibility",
    title: "AI visibility",
    icon: Radar,
    roles: ["admin", "manager", "va", "viewer"],
    comingSoon: false,
    summary:
      "How ChatGPT, Gemini, Google AI, Claude and Perplexity talk about this business and its competitors, and what to fix.",
  },
  {
    id: "backlinks",
    segment: "backlinks",
    title: "Backlinks",
    icon: Link2,
    roles: ["admin", "manager", "va", "viewer"],
    comingSoon: false,
    summary:
      "Directories, chambers, associations and local blogs to get listed on, found by Google searches and reviewed by the team.",
  },
  {
    id: "content",
    segment: "content",
    title: "Content",
    icon: NotebookPen,
    roles: ["admin", "manager", "writer", "viewer"],
    comingSoon: false,
    summary: "Plan, schedule and publish the client's social posts and blog articles.",
  },
  {
    id: "reviews",
    segment: "reviews",
    title: "Reviews",
    icon: Star,
    roles: ["admin", "manager", "va", "viewer"],
    comingSoon: false,
    summary: "Review requests after each job, private feedback alerts and AI-drafted replies.",
  },
  {
    id: "connections",
    segment: "connections",
    title: "Connections",
    icon: Plug,
    roles: ["admin", "manager"],
    comingSoon: false,
    summary:
      "The client's Google Business Profile and social accounts, connected through Zernio, and whether each one still works.",
  },
  {
    id: "report",
    segment: "report",
    title: "Monthly report",
    icon: FileText,
    roles: ["admin", "manager", "viewer"],
    comingSoon: false,
    summary: "The report the client receives each month, checked here and sent as a PDF.",
  },
]

export function canAccess(item: NavItem, role: AppRole) {
  return item.roles.includes(role)
}

export function clientHref(slug: string, segment = "") {
  return segment ? `/clients/${slug}/${segment}` : `/clients/${slug}`
}

export function findClientSection(segment: string) {
  return CLIENT_SECTIONS.find((s) => s.segment === segment)
}

export function findAgencyItem(id: string) {
  return AGENCY_NAV.find((item) => item.id === id)
}

/** Where a role lands after sign-in: the first agency page it can open. */
export function homeHref(role: AppRole) {
  return AGENCY_NAV.find((item) => canAccess(item, role))?.href ?? "/no-access"
}
