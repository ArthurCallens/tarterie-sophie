/** Cloudflare Turnstile site key. Empty = the forms run without the captcha layer (honeypot + fill time only). */
export const TURNSTILE_SITE_KEY: string | undefined = import.meta.env.VITE_TURNSTILE_SITE_KEY || undefined;

let turnstileScript: Promise<void> | null = null;

export function loadTurnstile(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  turnstileScript ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      turnstileScript = null; // allow a retry on the next mount
      reject(new Error("Kon Turnstile niet laden"));
    };
    document.head.appendChild(script);
  });
  return turnstileScript;
}
