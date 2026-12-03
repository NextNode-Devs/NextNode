/** Client stars (NN-44, #187): clients star developer projects to show demand.
 * Developers see the count, never who starred. */

export type StarState = { star_count: number; starred_by_me: boolean };

/** `POST|DELETE /api/projects/{id}/star/`. */
export type StarResult = StarState & { project_id: number };

const clients = (n: number) => `${n} ${n === 1 ? "client" : "clients"}`;

/** The project page's count line. The viewer's own star is part of `count`. */
export function starCountText({ star_count: count, starred_by_me: mine }: StarState): string {
  if (count <= 0) return "No client stars yet";
  if (!mine) return `Starred by ${clients(count)}`;
  const others = count - 1;
  if (others === 0) return "Starred by you";
  return `Starred by you and ${others} other ${others === 1 ? "client" : "clients"}`;
}

/** A search or dashboard card; null at 0 so an unstarred idea shows nothing. */
export function cardStarText(count: number): string | null {
  return count > 0 ? `${count} client ${count === 1 ? "star" : "stars"}` : null;
}
