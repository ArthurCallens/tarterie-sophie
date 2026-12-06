import { useEffect, useRef } from "react";
import { TURNSTILE_SITE_KEY, loadTurnstile } from "../../lib/turnstile";

type BotGuardFieldsProps = {
  onMount: () => void;
  onToken: (token: string | null) => void;
};

/**
 * The invisible half of the spam protection, dropped inside a public form
 * (see useBotGuard). Renders:
 *  - a honeypot `website` input — off-screen, unreachable by keyboard and
 *    hidden from screen readers, so only a bot ever fills it in;
 *  - the Cloudflare Turnstile widget, only when VITE_TURNSTILE_SITE_KEY is
 *    set. "interaction-only" keeps it invisible unless Cloudflare actually
 *    wants the visitor to tick a box, which is rare.
 */
export function BotGuardFields({ onMount, onToken }: BotGuardFieldsProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  // Latest callbacks without re-rendering the widget whenever the parent re-renders.
  const onTokenRef = useRef(onToken);
  useEffect(() => {
    onTokenRef.current = onToken;
  });

  useEffect(() => {
    onMount();
    onTokenRef.current(null);
    // Once per mount on purpose: onMount starts the fill-time clock.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY) return;
    let widgetId: string | undefined;
    let cancelled = false;

    loadTurnstile()
      .then(() => {
        if (cancelled || !containerRef.current || !window.turnstile) return;
        widgetId = window.turnstile.render(containerRef.current, {
          sitekey: TURNSTILE_SITE_KEY!,
          appearance: "interaction-only",
          language: "nl",
          callback: (token: string) => onTokenRef.current(token),
          "expired-callback": () => onTokenRef.current(null),
          "error-callback": () => onTokenRef.current(null),
        });
      })
      .catch((err) => console.error(err));

    return () => {
      cancelled = true;
      if (widgetId !== undefined) window.turnstile?.remove(widgetId);
    };
  }, []);

  return (
    <>
      <div aria-hidden="true" style={{ position: "absolute", left: "-10000px", width: 1, height: 1, overflow: "hidden" }}>
        <label>
          Laat dit veld leeg
          <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>
      {TURNSTILE_SITE_KEY && <div ref={containerRef} className="mt-4" />}
    </>
  );
}
