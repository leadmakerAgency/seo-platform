import type { Tone } from "@/components/common/status"
import type { ReportStatus } from "./types"

/** How each report status looks on the team page (docs/design-system.md, "Status map"). */
export const REPORT_STATUS_META: Record<ReportStatus | "none", { label: string; tone: Tone }> = {
  none: { label: "Not made yet", tone: "neutral" },
  generating: { label: "Making", tone: "info" },
  draft: { label: "Draft", tone: "warning" },
  approved: { label: "Approved", tone: "brand" },
  sending: { label: "Sending", tone: "info" },
  sent: { label: "Sent", tone: "success" },
  failed: { label: "Didn't finish", tone: "danger" },
}
