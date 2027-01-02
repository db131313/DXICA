import Link from "next/link";

export default function TermsPage() {
  return (
    <main className="legal">
      <h1>Terms</h1>
      <p>DXICA lets you search public sources, style the results, and publish a page of links. You are responsible for what you publish and for having the right to show it.</p>
      <p>Free pages stay as published. Pro pages can update themselves and use your own domain. We may remove a page after a report.</p>
      <p>DXICA uses YouTube API Services. By using YouTube content here you agree to the <a href="https://www.youtube.com/t/terms">YouTube Terms of Service</a>.</p>
      <p><Link href="/">Back</Link></p>
    </main>
  );
}
