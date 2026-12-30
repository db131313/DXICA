import { allowLocalServices, env, isProduction } from "../env";

export async function sendEmail(to: string, subject: string, text: string): Promise<void> {
  const key = env().RESEND_API_KEY;
  if (!key) {
    if (isProduction()) {
      console.error("DXICA: email is disabled because RESEND_API_KEY is missing.");
      return;
    }
    if (!allowLocalServices()) return;
    console.log(`[email] to=${to} subject=${subject}\n${text}`);
    return;
  }
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: env().EMAIL_FROM ?? "DXICA <hello@localhost>",
      to: [to],
      subject,
      text,
    }),
  });
  if (!response.ok) {
    console.error("DXICA: email send failed", await response.text());
  }
}
