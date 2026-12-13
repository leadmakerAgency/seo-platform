import {
  Gauge,
  Link2,
  ListTodo,
  MessageCircleQuestion,
  MessagesSquare,
  Settings2,
  Trophy,
  type IconComponent,
} from "@/components/icons"

import type { AivTab } from "../config"

/** Icon and one-line description per AI visibility section, for the shared section tabs. */
export const AIV_TAB_META: Record<AivTab, { icon: IconComponent; description: string }> = {
  overview: { icon: Gauge, description: "How often AI answers name the client" },
  prompts: { icon: MessageCircleQuestion, description: "What we ask the AI platforms" },
  chats: { icon: MessagesSquare, description: "What each platform answered" },
  brands: { icon: Trophy, description: "The client and who shows up beside it" },
  sources: { icon: Link2, description: "The sites the answers lean on" },
  actions: { icon: ListTodo, description: "What to do to show up more" },
  settings: { icon: Settings2, description: "Countries, platforms and budget" },
}
