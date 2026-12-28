import "server-only";

// Emails Tikka itself sends to owners (sign-in emails are Supabase's). Through Resend, off until
// RESEND_API_KEY is set. Only for things an owner must not miss, like files about to be deleted: phone
// alerts reach only the owners who turned them on. Never throws.

export const emailConfigured = () => !!process.env.RESEND_API_KEY;

const safe = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export async function sendEmail(m: { to: string; subject: string; body: string; button: { label: string; url: string } }): Promise<boolean> {
  if (!emailConfigured()) return false;
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM || "Tikka <hello@usetikka.com>",
        to: [m.to],
        subject: m.subject,
        text: `${m.body}\n\n${m.button.label}: ${m.button.url}`,
        html: `<p>${safe(m.body)}</p><p><a href="${safe(m.button.url)}">${safe(m.button.label)}</a></p>`,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) console.error("[email]", r.status);
    return r.ok;
  } catch {
    return false;
  }
}
