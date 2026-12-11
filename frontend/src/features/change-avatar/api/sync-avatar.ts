import type { ApiResult } from "@/shared/api/types";

type Poster = { post<T>(path: string, body?: unknown): Promise<ApiResult<T>> };

/** Tells NextNode the picture changed; it reads the new one from the sign-in service itself. */
export function syncAvatar(api: Poster): Promise<ApiResult<{ avatar_url: string | null }>> {
  return api.post<{ avatar_url: string | null }>("/api/me/avatar/");
}
