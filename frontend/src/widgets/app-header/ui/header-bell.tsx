import { getViewer, routeFor } from "@/entities/viewer";
import { NotificationBell } from "@/features/notification-bell";
import { RealtimeProvider } from "@/shared/api/realtime";

/**
 * The notification bell for people with an account; nobody else has
 * notifications, and the socket refuses them. The viewer is read once per
 * request (shared with the page). If it can't be read, the bell still shows
 * and says for itself whether notifications load.
 *
 * On a page that already has a socket, this provider reuses it.
 */
export async function HeaderBell() {
  const route = routeFor(await getViewer());
  if (route.kind === "sign-in" || route.kind === "onboarding") return null;
  return (
    <RealtimeProvider>
      <NotificationBell audience={route.kind === "dashboard" ? route.viewer.account.role : undefined} />
    </RealtimeProvider>
  );
}
