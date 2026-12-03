/** The socket frame for a new notification (backend `application/notifications`). */
import type { Frame } from "@/shared/api/realtime";

import { parseNotification, type AppNotification } from "./notification";

export const NOTIFICATION_CREATED = "notification.created";

/** Null for a frame without a usable notification: it is ignored, never trusted. */
export const parseNotificationCreated = (frame: Frame): AppNotification | null =>
  parseNotification(frame.notification);
