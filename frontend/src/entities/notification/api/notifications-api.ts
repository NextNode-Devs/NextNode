import type { ApiResult, BrowserApi } from "@/shared/api/browser-client";

import { parseNotification, type NotificationPage, type NotificationSettings } from "../model/notification";

type ApiGetter = { get<T>(path: string): Promise<ApiResult<T>> };

const BASE = "/api/notifications";

export type UnreadCount = { unread_count: number };

/** The newest 50, and how many are unread in all (which can be more than the list shows). */
export async function listNotifications(api: ApiGetter): Promise<ApiResult<NotificationPage>> {
  const result = await api.get<{ results: unknown[]; unread_count: number }>(`${BASE}/`);
  if (!result.ok) return result;
  const results = result.data.results.map(parseNotification).filter((item) => item !== null);
  return { ok: true, data: { results, unread_count: result.data.unread_count } };
}

export function markNotificationRead(api: BrowserApi, id: number): Promise<ApiResult<UnreadCount>> {
  return api.post<UnreadCount>(`${BASE}/${id}/read/`);
}

export function markAllNotificationsRead(api: BrowserApi): Promise<ApiResult<UnreadCount>> {
  return api.post<UnreadCount>(`${BASE}/read-all/`);
}

export function getNotificationSettings(api: ApiGetter): Promise<ApiResult<NotificationSettings>> {
  return api.get<NotificationSettings>(`${BASE}/settings/`);
}

/** Every category is sent, each with both channels: the server refuses a partial set. */
export function saveNotificationSettings(
  api: BrowserApi,
  settings: NotificationSettings,
): Promise<ApiResult<NotificationSettings>> {
  return api.put<NotificationSettings>(`${BASE}/settings/`, settings);
}
