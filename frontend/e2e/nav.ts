import type { Locator, Page } from "@playwright/test";

/** Tailwind's `md`: the sidebar sits beside the page from here up. */
const MD = 768;

/**
 * The app's sidebar navigation, wherever it is at this width: beside the page
 * from `md` (768 px) up, behind the top bar's menu button on a phone. Decided
 * by the viewport, not by whether the menu button has rendered yet (it
 * streams in after the page, so an instant visibility check can miss it).
 */
export async function mainNav(page: Page): Promise<Locator> {
  if ((page.viewportSize()?.width ?? 1280) < MD) {
    await page.getByRole("button", { name: "Open menu" }).click();
    return page.getByRole("dialog").getByRole("navigation", { name: "Main" });
  }
  return page.locator("aside").getByRole("navigation", { name: "Main" });
}

/** The sidebar's "Contact support" button, opening the phone menu first when that's where it is. */
export async function supportButton(page: Page): Promise<Locator> {
  return (await mainNav(page)).getByRole("button", { name: "Contact support" });
}
