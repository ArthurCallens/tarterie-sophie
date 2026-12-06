// The only way a customer's order gets into the database. Before this, the
// storefront inserted straight into `orders` with the public anon key, which
// meant anyone could write *any* column — including status 'archived' with a
// price (instantly counted as income in Boekhouding) — and every insert made
// Sophie's own Outlook mail a confirmation to whatever address was typed in,
// with no spam protection at all.
//
// This function:
//  1. runs the shared bot check (../_shared/botCheck.ts),
//  2. accepts only the fields a customer fills in, length-capped and
//     validated — status is always 'pending', and the price is recalculated
//     here from the line items rather than trusted from the browser,
//  3. rate-limits per e-mail address and overall, so a bot that gets past the
//     bot check still can't turn Sophie's mailbox into a spam cannon,
//  4. inserts with the service role. Migration 0019 then removes the public
//     insert policy, so this is the only way in.
//
// The existing AFTER INSERT trigger (0013) still sends the confirmation and
// "new order" mails, exactly as before.
//
// Deploy with: supabase functions deploy submit-order
// (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are injected by the runtime.)

import { CAPTCHA_FAILED_MESSAGE, checkBot } from "../_shared/botCheck.ts";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const MAX_ORDERS_PER_EMAIL_PER_DAY = 5;
const MAX_ORDERS_PER_HOUR = 30;
const MAX_ITEMS = 30;
const MAX_PHOTOS_PER_ITEM = 10;
const ITEM_CATEGORIES = new Set(["klassieker", "klein-gebak", "custom"]);

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...CORS_HEADERS },
  });
}

class InvalidInput extends Error {}

function text(value: unknown, max: number, { required = true } = {}): string | null {
  if (value === null || value === undefined || (typeof value === "string" && value.trim() === "")) {
    if (required) throw new InvalidInput("Niet alle verplichte velden zijn ingevuld.");
    return null;
  }
  if (typeof value !== "string") throw new InvalidInput("Ongeldige invoer.");
  const trimmed = value.trim();
  if (trimmed.length > max) throw new InvalidInput("Een van de velden is te lang.");
  return trimmed;
}

function int(value: unknown, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new InvalidInput("Ongeldig aantal.");
  }
  return value;
}

function money(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 10000) {
    throw new InvalidInput("Ongeldige prijs.");
  }
  return Math.round(value * 100) / 100;
}

/** Today in Belgium, as YYYY-MM-DD — what the date picker's `min` is based on. */
function todayInBrussels(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Brussels" }).format(new Date());
}

function parseItems(value: unknown, photoUrlPrefix: string) {
  if (!Array.isArray(value) || value.length === 0) throw new InvalidInput("Kies minstens één taart.");
  if (value.length > MAX_ITEMS) throw new InvalidInput("Te veel items in één bestelling.");

  return value.map((raw) => {
    if (typeof raw !== "object" || raw === null) throw new InvalidInput("Ongeldige bestellijn.");
    const item = raw as Record<string, unknown>;
    const category = item.category;
    if (typeof category !== "string" || !ITEM_CATEGORIES.has(category)) throw new InvalidInput("Ongeldige categorie.");
    const quantity = int(item.quantity, 1, 1000);
    const unitPrice = money(item.unitPrice);

    let imageUrls: string[] | undefined;
    if (item.imageUrls !== undefined) {
      if (!Array.isArray(item.imageUrls) || item.imageUrls.length > MAX_PHOTOS_PER_ITEM) {
        throw new InvalidInput("Te veel foto's.");
      }
      // Only photos uploaded to our own inspiration-photo bucket — never an
      // arbitrary link that would end up shown in Sophie's dashboard.
      imageUrls = item.imageUrls.map((url) => {
        if (typeof url !== "string" || !url.startsWith(photoUrlPrefix) || url.length > 500) {
          throw new InvalidInput("Ongeldige foto.");
        }
        return url;
      });
    }

    return {
      id: text(item.id, 100)!,
      category,
      label: text(item.label, 300)!,
      quantity,
      unitPrice,
      lineTotal: Math.round(quantity * unitPrice * 100) / 100,
      ...(imageUrls && imageUrls.length > 0 ? { imageUrls } : {}),
    };
  });
}

async function countOrders(supabaseUrl: string, serviceRoleKey: string, filter: string): Promise<number> {
  const response = await fetch(`${supabaseUrl}/rest/v1/orders?select=id&${filter}`, {
    method: "HEAD",
    headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}`, Prefer: "count=exact" },
  });
  // Content-Range looks like "*/12" (or "0-11/12").
  const total = Number(response.headers.get("content-range")?.split("/")[1]);
  return Number.isFinite(total) ? total : 0;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS_HEADERS });
  if (req.method !== "POST") return json({ error: "Methode niet toegestaan." }, 405);

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) ?? {};
  } catch {
    return json({ error: "Ongeldige aanvraag." }, 400);
  }

  const verdict = await checkBot(body, req);
  if (verdict === "bot") return json({ ok: true });
  if (verdict === "captcha_failed") return json({ error: CAPTCHA_FAILED_MESSAGE }, 400);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) return json({ error: "Server niet correct geconfigureerd." }, 500);

  let order;
  try {
    const email = text(body.customer_email, 200)!.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new InvalidInput("Dat e-mailadres ziet er niet geldig uit.");

    const pickupDate = text(body.pickup_date, 10)!;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(pickupDate) || Number.isNaN(Date.parse(pickupDate))) {
      throw new InvalidInput("Ongeldige afhaaldatum.");
    }
    if (pickupDate < todayInBrussels()) throw new InvalidInput("De afhaaldatum ligt in het verleden.");

    const allergens = body.allergens ?? [];
    if (!Array.isArray(allergens) || allergens.length > 20) throw new InvalidInput("Ongeldige allergenen.");

    const items = parseItems(body.items, `${supabaseUrl}/storage/v1/object/public/order-references/`);

    order = {
      status: "pending",
      customer_name: text(body.customer_name, 120)!,
      customer_email: email,
      customer_phone: text(body.customer_phone, 40)!,
      occasion: text(body.occasion, 200)!,
      servings: int(body.servings, 1, 10000),
      flavor: text(body.flavor, 5000)!,
      allergens: allergens.map((a) => text(a, 40)!),
      pickup_date: pickupDate,
      message: text(body.message, 5000, { required: false }),
      reference_photo_urls: [],
      items,
      price: Math.round(items.reduce((sum, item) => sum + item.lineTotal, 0) * 100) / 100,
    };
  } catch (err) {
    if (err instanceof InvalidInput) return json({ error: err.message }, 400);
    throw err;
  }

  const dayAgo = new Date(Date.now() - 24 * 3600_000).toISOString();
  const hourAgo = new Date(Date.now() - 3600_000).toISOString();
  const [sameEmailCount, lastHourCount] = await Promise.all([
    countOrders(
      supabaseUrl,
      serviceRoleKey,
      `customer_email=eq.${encodeURIComponent(order.customer_email)}&created_at=gte.${encodeURIComponent(dayAgo)}`,
    ),
    countOrders(supabaseUrl, serviceRoleKey, `created_at=gte.${encodeURIComponent(hourAgo)}`),
  ]);
  if (sameEmailCount >= MAX_ORDERS_PER_EMAIL_PER_DAY || lastHourCount >= MAX_ORDERS_PER_HOUR) {
    return json(
      { error: "Er zijn net veel bestellingen binnengekomen. Probeer het later opnieuw, of mail rechtstreeks naar Sophie." },
      429,
    );
  }

  const insert = await fetch(`${supabaseUrl}/rest/v1/orders`, {
    method: "POST",
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    },
    body: JSON.stringify(order),
  });
  if (!insert.ok) {
    console.error("Order insert failed", insert.status, await insert.text());
    return json({ error: "Kon de bestelling niet opslaan." }, 500);
  }

  return json({ ok: true });
});
