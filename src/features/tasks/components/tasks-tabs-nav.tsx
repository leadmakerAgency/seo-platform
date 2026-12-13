import { CircleCheck, Clock, Inbox, UserRound, Users, type IconComponent } from "@/components/icons"

import { SectionTabs, type SectionTab } from "@/components/common/section-tabs"
import type { TaskCounts } from "../queries"
import type { TaskView } from "../search-params"

type TasksTab = TaskView | "requests"

/** Name, icon and one-line description per Tasks section, for the shared section tabs. */
export const TASKS_TAB_META: Record<
  TasksTab,
  { label: string; short: string; icon: IconComponent; description: string }
> = {
  mine: {
    label: "My tasks",
    short: "Mine",
    icon: UserRound,
    description: "Open tasks assigned to you",
  },
  team: { label: "Whole team", short: "Team", icon: Users, description: "Everyone's open tasks" },
  waiting: {
    label: "Waiting on client",
    short: "Waiting",
    icon: Clock,
    description: "On hold until the client answers",
  },
  done: { label: "Done", short: "Done", icon: CircleCheck, description: "Finished tasks" },
  requests: {
    label: "Client requests",
    short: "Requests",
    icon: Inbox,
    description: "What we asked clients for",
  },
}

/** One Tasks tab for SectionTabs: a link (`href`) or an in-place filter (`onClick`). */
export function tasksTab(
  key: TasksTab,
  to: { href: string } | { onClick: () => void },
  count?: number,
): SectionTab<TasksTab> {
  const { label, short, icon, description } = TASKS_TAB_META[key]
  return {
    key,
    label,
    short,
    icon,
    description,
    count,
    countLabel: key === "requests" ? "open requests" : "open tasks",
    ...to,
  }
}

/**
 * The Tasks tab bar as plain links, for pages next to /tasks (Client requests).
 * /tasks itself renders the same bar in TasksView, where the task tabs filter in place.
 */
export function TasksTabsNav({
  active,
  counts,
  requestCount,
}: {
  active: TasksTab
  counts?: TaskCounts
  requestCount: number
}) {
  return (
    <SectionTabs
      label="Which tasks"
      active={active}
      tabs={[
        tasksTab("mine", { href: "/tasks?view=mine" }, counts?.mineOpen),
        tasksTab("team", { href: "/tasks?view=team" }, counts?.teamOpen),
        tasksTab("waiting", { href: "/tasks?view=waiting" }, counts?.waiting),
        tasksTab("done", { href: "/tasks?view=done" }),
        tasksTab("requests", { href: "/tasks/requests" }, requestCount),
      ]}
    />
  )
}
