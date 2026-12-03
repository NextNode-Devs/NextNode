import type { Page } from "@playwright/test";

/**
 * A new client with no projects gets the NN-50 guide over the dashboard the
 * first time. Specs that are about something else call this before signing
 * in, so the guide counts as already seen (client-guide.spec.ts covers it).
 */
export async function guideAlreadySeen(page: Page) {
  await page.addInitScript(() => {
    const getItem = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key: string) {
      return key.startsWith("nextnode:client-guide-seen:") ? "1" : getItem.call(this, key);
    };
  });
}
