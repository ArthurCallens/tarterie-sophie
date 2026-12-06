import { useRef, useState } from "react";
import { BotGuardFields } from "../components/ui/BotGuardFields";
import { TURNSTILE_SITE_KEY } from "./turnstile";

/** What every public form sends along so the Edge Function can tell people from bots (see backend/supabase/functions/_shared/botCheck.ts). */
export type BotProof = {
  website: string;
  elapsedMs: number;
  turnstileToken?: string;
};

/**
 * Spam protection for the public forms (contact, workshop signup, order).
 * Put `fields` inside the <form>, and spread `proof(formData)` into whatever
 * gets sent. Call `reset()` after a failed send: a Turnstile token works only
 * once, so a retry needs a fresh one.
 */
export function useBotGuard() {
  const startedAt = useRef(0);
  const [token, setToken] = useState<string | null>(null);
  const [widgetKey, setWidgetKey] = useState(0);

  const fields = (
    <BotGuardFields
      key={widgetKey}
      onMount={() => {
        // Only the very first mount starts the clock — a retry right after an
        // error must not look like a two-second bot submission.
        if (startedAt.current === 0) startedAt.current = Date.now();
      }}
      onToken={setToken}
    />
  );

  return {
    fields,
    /** True while Turnstile is on but hasn't produced a token yet (it usually takes a second or two). */
    waitingForCaptcha: Boolean(TURNSTILE_SITE_KEY) && token === null,
    proof(form: FormData): BotProof {
      return {
        website: String(form.get("website") ?? ""),
        elapsedMs: Date.now() - startedAt.current,
        ...(token ? { turnstileToken: token } : {}),
      };
    },
    reset() {
      setToken(null);
      setWidgetKey((key) => key + 1);
    },
  };
}

export const CAPTCHA_PENDING_MESSAGE = "Even geduld — we controleren nog of je geen robot bent. Probeer het zo opnieuw.";
