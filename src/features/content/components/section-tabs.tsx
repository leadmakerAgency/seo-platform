import {
  CalendarDays,
  ImageIcon,
  MessageSquareText,
  Newspaper,
  Settings2,
  type IconComponent,
} from "@/components/icons"

import type { ContentTab } from "../constants"

/** Icon and one-line description per Content section, for the shared section tabs. */
export const CONTENT_TAB_META: Record<ContentTab, { icon: IconComponent; description: string }> = {
  calendar: { icon: CalendarDays, description: "The month's posts and articles on a calendar" },
  posts: { icon: MessageSquareText, description: "Social and Google Business posts" },
  articles: { icon: Newspaper, description: "Blog articles for the client's website" },
  media: { icon: ImageIcon, description: "Pictures saved for posts and articles" },
  settings: { icon: Settings2, description: "Approval, AI voice, labels and saved text" },
}
