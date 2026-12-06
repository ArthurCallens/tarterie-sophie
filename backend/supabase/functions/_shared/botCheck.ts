// Shared spam/bot check for the three public forms (contact, workshop signup,
// order). Every public Edge Function calls this before doing anything that
// ends up in someone's inbox.
//
// Three layers, cheapest first:
//  1. Honeypot — a `website` field hidden from people (off-screen, not
//     focusable). Form-filling bots fill every input they find; a person never
//     sees it, so anything in it means a bot.
//  2. Fill time — the browser reports how long the form was open before it
//     was sent. No person fills in even the two-field workshop form in under
//     two seconds; a bot does it instantly. A request without the field at all
//     didn't come from our own form (someone POSTing straight at the API).
//  3. Cloudflare Turnstile — only when TURNSTILE_SECRET_KEY is set as a
//     Supabase secret. Until then it is skipped entirely, so the forms keep
//     working before the Cloudflare keys exist. Set the frontend's
//     VITE_TURNSTILE_SITE_KEY (and redeploy the site) BEFORE setting this
//     secret, or every form submission will be refused as "captcha failed".
//
// Layers 1 and 2 answer "bot" and the caller pretends the submission worked
// (a bot that sees success doesn't adapt). Layer 3 answers "captcha_failed"
// and the caller shows a real error: a person can get that (e.g. a token that
// expired while they were typing) and needs to know to try again.

export type BotVerdict = "human" | "bot" | "captcha_failed";

const MIN_FILL_MS = 2000;
const TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export async function checkBot(body: Record<string, unknown>, req: Request): Promise<BotVerdict> {
  const { website, elapsedMs, turnstileToken } = body;

  if (typeof website === "string" && website.trim() !== "") return "bot";
  if (typeof elapsedMs !== "number" || !Number.isFinite(elapsedMs) || elapsedMs < MIN_FILL_MS) return "bot";

  const secret = Deno.env.get("TURNSTILE_SECRET_KEY");
  if (!secret) return "human";

  if (typeof turnstileToken !== "string" || turnstileToken === "") return "captcha_failed";

  const form = new FormData();
  form.append("secret", secret);
  form.append("response", turnstileToken);
  const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (ip) form.append("remoteip", ip);

  try {
    const response = await fetch(TURNSTILE_VERIFY_URL, { method: "POST", body: form });
    const result = await response.json();
    return result.success === true ? "human" : "captcha_failed";
  } catch {
    // Cloudflare unreachable — fail closed, the person sees "try again".
    return "captcha_failed";
  }
}

export const CAPTCHA_FAILED_MESSAGE =
  "De controle tegen spam is mislukt. Probeer het opnieuw, of mail rechtstreeks naar Sophie.";
