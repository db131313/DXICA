import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { requireDb } from "./db/holder";
import * as schema from "./db/schema";
import { appUrl, authSecret, env, featureFlags } from "./env";
import { originForDomain } from "./hosts";
import { sendEmail } from "./services/email";

function createAuth() {
  const flags = featureFlags();
  return betterAuth({
    secret: authSecret(),
    baseURL: env().BETTER_AUTH_URL ?? appUrl(),
    database: drizzleAdapter(requireDb(), { provider: "pg", schema, camelCase: true }),
    emailAndPassword: {
      enabled: true,
      sendResetPassword: async ({ user, url }) => {
        await sendEmail(user.email, "Reset your DXICA password", `Open this link to choose a new password: ${url}`);
      },
    },
    socialProviders: flags.google
      ? {
          google: {
            clientId: env().GOOGLE_CLIENT_ID!,
            clientSecret: env().GOOGLE_CLIENT_SECRET!,
          },
        }
      : undefined,
    trustedOrigins: [appUrl(), originForDomain(env().APP_DOMAIN ?? "localhost:3000"), "http://localhost:3000", "http://127.0.0.1:3000"],
    advanced: {
      cookiePrefix: "dxica",
      defaultCookieAttributes: {
        sameSite: "lax",
        httpOnly: true,
        path: "/",
      },
    },
    plugins: [nextCookies()],
  });
}

const globalForAuth = globalThis as unknown as { dxicaAuth?: ReturnType<typeof createAuth> };

export function getAuth() {
  if (!globalForAuth.dxicaAuth) {
    globalForAuth.dxicaAuth = createAuth();
  }
  return globalForAuth.dxicaAuth;
}

export const auth = new Proxy({} as ReturnType<typeof createAuth>, {
  get(_target, prop, receiver) {
    const instance = getAuth();
    const value = Reflect.get(instance, prop, receiver);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});
