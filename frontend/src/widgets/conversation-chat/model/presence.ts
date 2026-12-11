/** How often a typist tells the others, at most (the socket allows 20 frames in 10 s). */
export const TYPING_EVERY_MS = 3_000;
/** How long "is typing…" stays up after the last word from them. */
export const TYPING_SHOWN_MS = 5_000;
/** How often an open chat asks who's online. */
export const PRESENCE_EVERY_MS = 30_000;

/** "Ada is typing…", "Ada and Linus are typing…", "3 people are typing…". */
export function typingText(names: string[]): string | null {
  if (names.length === 0) return null;
  if (names.length === 1) return `${names[0]} is typing…`;
  if (names.length === 2) return `${names[0]} and ${names[1]} are typing…`;
  return `${names.length} people are typing…`;
}

/** A gate that lets one "typing" through per window. */
export function throttle(now: () => number, every = TYPING_EVERY_MS) {
  let last = -Infinity;
  return () => {
    const t = now();
    if (t - last < every) return false;
    last = t;
    return true;
  };
}
