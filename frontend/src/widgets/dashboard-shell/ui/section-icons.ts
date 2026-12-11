import { FolderKanbanIcon, MailIcon, SendIcon, UserRoundIcon, type LucideIcon } from "lucide-react";

import type { SectionId } from "@/entities/viewer";

export const SECTION_ICONS: Record<SectionId, LucideIcon> = {
  invitations: MailIcon,
  applications: SendIcon,
  "my-projects": FolderKanbanIcon,
  portfolio: UserRoundIcon,
};
