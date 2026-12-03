import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RealtimeProvider, useRealtime } from "./use-realtime";

const auth = vi.hoisted(() => ({ getToken: async () => "tok", isSignedIn: true }));
vi.mock("@clerk/nextjs", () => ({ useAuth: () => auth }));

const sockets: { close: ReturnType<typeof vi.fn> }[] = [];
class FakeSocket {
  close = vi.fn();
  constructor() {
    sockets.push(this);
  }
}

const seen: Record<string, unknown> = {};
function Probe({ name }: { name: string }) {
  const { connection } = useRealtime();
  return <i ref={() => void (seen[name] = connection)} />;
}

describe("RealtimeProvider", () => {
  beforeEach(() => {
    sockets.length = 0;
    vi.stubGlobal("WebSocket", FakeSocket);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("reuses the socket of a provider above it, which alone closes it", () => {
    const tree = (inner: boolean) => (
      <RealtimeProvider>
        <Probe name="page" />
        {inner ? (
          <RealtimeProvider>
            <Probe name="bell" />
          </RealtimeProvider>
        ) : null}
      </RealtimeProvider>
    );
    const { rerender, unmount } = render(tree(true));
    expect(sockets).toHaveLength(1);
    expect(seen.bell).toBe(seen.page);
    rerender(tree(false));
    expect(sockets[0].close).not.toHaveBeenCalled();
    unmount();
    expect(sockets[0].close).toHaveBeenCalledTimes(1);
  });

  it("opens its own socket when nothing above it has one", () => {
    render(
      <RealtimeProvider>
        <Probe name="bell" />
      </RealtimeProvider>,
    );
    expect(sockets).toHaveLength(1);
    expect(seen.bell).not.toBeNull();
  });
});
