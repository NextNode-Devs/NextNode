import { redirect } from "next/navigation";

/** The notification options moved onto the one Settings page; old links still land there. */
export default function Page() {
  redirect("/settings#notifications");
}
