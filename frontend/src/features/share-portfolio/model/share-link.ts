/** Mirrors `/api/developers/me/portfolio/share/` (NN-47). Both are `null` when nothing is shared. */
export type ShareLink = { token: string | null; created_at: string | null };

/** The share card's data, as it loads. `denied`: the API refused (for example, a client account). */
export type ShareLoad =
  | { kind: "loading" }
  | { kind: "error"; message: string; denied: boolean }
  | { kind: "ready"; link: ShareLink };
