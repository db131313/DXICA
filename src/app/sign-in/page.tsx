"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

export default function SignInPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const router = useRouter();

  return (
    <main className="legal">
      <h1>Sign in</h1>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          const result = await authClient.signIn.email({ email, password });
          if (result.error) {
            setError(result.error.message ?? "Could not sign in.");
            return;
          }
          router.push("/");
        }}
      >
        <label className="field">Email<input value={email} onChange={(event) => setEmail(event.target.value)} /></label>
        <label className="field">Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
        <button className="pill dark" type="submit">Sign in</button>
      </form>
      {error ? <p>{error}</p> : null}
      <p><Link href="/">Back</Link></p>
    </main>
  );
}
