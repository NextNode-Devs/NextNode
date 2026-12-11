import { describe, expect, it } from "vitest";

import { throttle, typingText } from "./presence";

describe("typingText", () => {
  it("names one or two typists and counts more", () => {
    expect(typingText([])).toBeNull();
    expect(typingText(["Ada"])).toBe("Ada is typing…");
    expect(typingText(["Ada", "Linus"])).toBe("Ada and Linus are typing…");
    expect(typingText(["Ada", "Linus", "Grace"])).toBe("3 people are typing…");
  });
});

describe("throttle", () => {
  it("lets one through per window", () => {
    let t = 0;
    const gate = throttle(() => t, 3000);
    expect(gate()).toBe(true);
    t = 1000;
    expect(gate()).toBe(false);
    t = 3000;
    expect(gate()).toBe(true);
  });
});
