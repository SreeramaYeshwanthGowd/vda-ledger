import { redirect } from "next/navigation";

// /tax is the blink's address (see /actions.json). Opened in a plain browser, it goes to the app.
export default function TaxPage() {
  redirect("/");
}
