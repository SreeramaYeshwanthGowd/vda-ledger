import { redirect } from "next/navigation";

// /tax is the blink's address (see /actions.json). Opened in a plain browser, it shows the blink's preview.
export default function TaxPage() {
  redirect("/blink");
}
