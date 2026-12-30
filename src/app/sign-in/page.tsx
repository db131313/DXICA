"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

export default function SignInPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"in" | "up">("in");
  const [error, setError] = useState("");
  const router = useRouter();

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-6">
      <h1 className="text-2xl">{mode === "in" ? "Sign in" : "Create account"}</h1>
      <form
        className="mt-6 grid gap-3"
        onSubmit={async (event) => {
          event.preventDefault();
          const result =
            mode === "in"
              ? await authClient.signIn.email({ email, password })
              : await authClient.signUp.email({ email, password, name: email.split("@")[0] ?? "DXICA" });
          if (result.error) {
            setError(result.error.message ?? "Could not continue.");
            return;
          }
          router.push("/settings");
        }}
      >
        <input className="border-b border-[var(--line)] bg-transparent py-2" placeholder="Email" value={email} onChange={(event) => setEmail(event.target.value)} />
        <input className="border-b border-[var(--line)] bg-transparent py-2" placeholder="Password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} />
        <button className="btn-primary rounded-[var(--radius)] px-3 py-2" type="submit">
          {mode === "in" ? "Sign in" : "Create account"}
        </button>
      </form>
      <button className="mt-4 text-sm" onClick={() => setMode(mode === "in" ? "up" : "in")}>
        {mode === "in" ? "Create account" : "Sign in"}
      </button>
      {error ? <p className="mt-3 text-sm">{error}</p> : null}
      {process.env.NODE_ENV === "production" ? null : (
        <p className="mt-6 text-xs text-[var(--muted)]">Demo: demo@dxica.local / demo-dxica</p>
      )}
    </main>
  );
}
