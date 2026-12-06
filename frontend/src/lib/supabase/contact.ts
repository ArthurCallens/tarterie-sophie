import type { BotProof } from "../useBotGuard";
import { invokePublicFunction } from "./publicFunction";

export type ContactMessageInput = {
  name: string;
  email: string;
  /** Het bericht uit het contactformulier — weglaten bij een workshopinschrijving. */
  message?: string;
  /** Zet dit om een inschrijving voor een workshop door te sturen i.p.v. een vrije vraag. */
  workshopName?: string;
};

/**
 * Stuurt het contactformulier (/contact) of een workshopinschrijving
 * (/workshops) door naar Sophie via de `send-contact-message` Edge Function →
 * trigger.dev → Outlook. Gooit een fout als het versturen mislukt, zodat geen
 * van beide formulieren "verstuurd!" toont voor iets dat nooit is aangekomen.
 */
export async function sendContactMessage(input: ContactMessageInput, proof: BotProof): Promise<void> {
  await invokePublicFunction("send-contact-message", { ...input, ...proof });
}
