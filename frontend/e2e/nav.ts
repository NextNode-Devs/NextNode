import type { Locator, Page } from "@playwright/test";

/**
 * The app's sidebar navigation, wherever it is at this width: beside the page
 * from `md` (768 px) up, behind the top bar's menu button on a phone.
 */
export async function mainNav(page: Page): Promise<Locator> {
  const menu = page.getByRole("button", { name: "Open menu" });
  if (await menu.isVisible()) {
    await menu.click();
    return page.getByRole("dialog").getByRole("navigation", { name: "Main" });
  }
  return page.locator("aside").getByRole("navigation", { name: "Main" });
}

/** The sidebar's "Contact support" button, opening the phone menu first when that's where it is. */
export async function supportButton(page: Page): Promise<Locator> {
  return (await mainNav(page)).getByRole("button", { name: "Contact support" });
}
