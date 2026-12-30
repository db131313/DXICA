export default function BotPage() {
  return (
    <main className="mx-auto max-w-lg px-6 py-16 text-sm leading-6">
      <h1 className="text-2xl">DXICABot</h1>
      <p className="mt-4">DXICABot fetches public pages to build DXICA sites. It obeys robots.txt, identifies itself, and stays at one request per second per host.</p>
      <p className="mt-3">It never logs in, uses cookies, or bypasses blocks.</p>
    </main>
  );
}
