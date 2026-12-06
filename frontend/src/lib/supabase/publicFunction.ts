import { FunctionsHttpError } from "@supabase/supabase-js";
import { supabase } from "./client";

/** An error whose message the server wrote for the visitor (in Dutch) — safe and useful to show as-is. */
export class UserFacingError extends Error {}

/**
 * Calls one of the public Edge Functions (contact, order). When the function
 * refuses with a 4xx and a message ("Dat e-mailadres ziet er niet geldig
 * uit.", "De controle tegen spam is mislukt…"), that message is thrown as a
 * UserFacingError so the form can show it, instead of a generic failure.
 */
export async function invokePublicFunction(name: string, body: Record<string, unknown>): Promise<void> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    if (error instanceof FunctionsHttpError && error.context.status < 500) {
      const payload = await error.context.json().catch(() => null);
      if (typeof payload?.error === "string") throw new UserFacingError(payload.error);
    }
    throw error;
  }
  if (data?.error) throw new Error(data.error);
}

/** The message to show a visitor for a failed send: the server's own words when it gave any, else `fallback`. */
export function visitorErrorMessage(error: unknown, fallback: string): string {
  return error instanceof UserFacingError ? error.message : fallback;
}
