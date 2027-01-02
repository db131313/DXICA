import Link from "next/link";

export default function PrivacyPage() {
  return (
    <main className="legal">
      <h1>Privacy</h1>
      <p>A search before signup is stored against a signed cookie. Refreshing the browser returns to a clean home page. The home page can offer a Continue link that opens the saved draft. Unclaimed drafts are deleted after 7 days.</p>
      <p>An account stores your email, pages, and billing status. We do not sell this data. Reports can include the page address and the reason you send.</p>
      <p>YouTube videos come from YouTube API Services. We only ask for public channel and video details, and renew or remove them within 30 days. The <a href="https://policies.google.com/privacy">Google Privacy Policy</a> applies to them. We do not sign in to your YouTube account or store anything from it.</p>
      <p>Opening a preview of a YouTube, Instagram, TikTok, X or Facebook post loads that network&apos;s own player in your browser. That network can then see your visit and set its own cookies, under its own privacy policy. Site icons are loaded from Google.</p>
      <p><Link href="/">Back</Link></p>
    </main>
  );
}
