import Link from "next/link";

export default function PrivacyPage() {
  return (
    <main className="legal">
      <h1>Privacy</h1>
      <p>A search before signup is stored against a signed cookie. Refreshing the browser returns to a clean home page. The home page can offer a Continue link that opens the saved draft. Unclaimed drafts are deleted after 7 days.</p>
      <p>An account stores your email, pages, and billing status. We do not sell this data. Reports can include the page address and the reason you send.</p>
      <p><Link href="/">Back</Link></p>
    </main>
  );
}
