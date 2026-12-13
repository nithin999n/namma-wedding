import { redirect } from "next/navigation";

/** Matches moved to /matches; keep old links (and emails already sent) working. */
export default function OldMatchesPage() {
  redirect("/matches");
}
