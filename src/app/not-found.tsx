import Link from "next/link";

export default function NotFound() {
  return (
    <main className="legal">
      <h1>Not found</h1>
      <p><Link href="/">Back to DXICA</Link></p>
    </main>
  );
}
