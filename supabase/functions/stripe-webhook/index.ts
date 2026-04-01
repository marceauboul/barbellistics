import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// No CORS — this endpoint is called by Stripe servers, not browsers.

async function verifyStripeSignature(
  body: string,
  signature: string,
  secret: string
): Promise<boolean> {
  // Parse the Stripe-Signature header
  const parts: Record<string, string> = {};
  for (const pair of signature.split(",")) {
    const [k, v] = pair.split("=");
    if (k && v) parts[k.trim()] = v;
  }

  const timestamp = parts["t"];
  const expectedSig = parts["v1"];
  if (!timestamp || !expectedSig) return false;

  // Reject timestamps older than 5 minutes (replay protection)
  const age = Math.floor(Date.now() / 1000) - parseInt(timestamp);
  if (isNaN(age) || age > 300 || age < -60) return false;

  // Compute HMAC-SHA256(secret, "timestamp.body")
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signed = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(`${timestamp}.${body}`)
  );
  const computedSig = Array.from(new Uint8Array(signed))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  // Constant-time comparison to prevent timing attacks
  if (computedSig.length !== expectedSig.length) return false;
  let mismatch = 0;
  for (let i = 0; i < computedSig.length; i++) {
    mismatch |= computedSig.charCodeAt(i) ^ expectedSig.charCodeAt(i);
  }
  return mismatch === 0;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  try {
    const WEBHOOK_SECRET = Deno.env.get("STRIPE_WEBHOOK_SECRET");
    console.log("stripe-webhook: WEBHOOK_SECRET exists:", !!WEBHOOK_SECRET);
    if (!WEBHOOK_SECRET) {
      console.error("stripe-webhook: STRIPE_WEBHOOK_SECRET not set!");
      return new Response("Server misconfigured", { status: 500 });
    }

    const signature = req.headers.get("stripe-signature");
    if (!signature) {
      console.error("stripe-webhook: Missing stripe-signature header");
      return new Response("Missing signature", { status: 400 });
    }

    const body = await req.text();
    console.log("stripe-webhook: body length:", body.length);

    const valid = await verifyStripeSignature(body, signature, WEBHOOK_SECRET);
    console.log("stripe-webhook: signature valid:", valid);
    if (!valid) {
      console.error("stripe-webhook: signature verification failed");
      return new Response("Invalid signature", { status: 400 });
    }

    // ── Process event ──
    const event = JSON.parse(body);
    console.log("stripe-webhook: event.type:", event.type);
    console.log("stripe-webhook: event.id:", event.id);

    const serviceClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );
    console.log("stripe-webhook: SERVICE_ROLE_KEY exists:", !!Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));

    const obj = event.data?.object;
    if (!obj) {
      console.log("stripe-webhook: no data.object in event, skipping");
      return new Response(JSON.stringify({ received: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    console.log("stripe-webhook: obj.id:", obj.id);
    console.log("stripe-webhook: obj.customer:", obj.customer);
    console.log("stripe-webhook: obj.status:", obj.status);

    switch (event.type) {
      case "customer.subscription.created":
      case "customer.subscription.updated": {
        const customerId = obj.customer;
        const status = obj.status;
        const priceId = obj.items?.data?.[0]?.price?.id;
        const periodEnd = new Date(obj.current_period_end * 1000).toISOString();
        const cancelAtEnd = obj.cancel_at_period_end;

        console.log("stripe-webhook: processing subscription event", {
          customerId, status, priceId, periodEnd, cancelAtEnd,
          subscriptionId: obj.id,
        });

        // Determine plan type from price ID
        const PRICE_MONTHLY = Deno.env.get("STRIPE_PRICE_MONTHLY");
        console.log("stripe-webhook: STRIPE_PRICE_MONTHLY:", PRICE_MONTHLY);
        const planType = priceId === PRICE_MONTHLY ? "monthly" : "yearly";

        const updateData = {
          stripe_subscription_id: obj.id,
          status,
          price_id: priceId,
          plan_type: planType,
          current_period_end: periodEnd,
          cancel_at_period_end: cancelAtEnd,
          updated_at: new Date().toISOString(),
        };
        console.log("stripe-webhook: update data:", JSON.stringify(updateData));

        // First try update
        const { data: updateResult, error: updateError } = await serviceClient
          .from("subscriptions")
          .update(updateData)
          .eq("stripe_customer_id", customerId)
          .select();

        console.log("stripe-webhook: update result:", JSON.stringify(updateResult));
        console.log("stripe-webhook: update error:", JSON.stringify(updateError));

        // If no rows were updated, log for debugging
        if (!updateResult || updateResult.length === 0) {
          console.log("stripe-webhook: update matched 0 rows for customer:", customerId);

          const { data: existing, error: selectError } = await serviceClient
            .from("subscriptions")
            .select("*")
            .eq("stripe_customer_id", customerId);

          console.log("stripe-webhook: existing rows for customer:", JSON.stringify(existing));
          console.log("stripe-webhook: select error:", JSON.stringify(selectError));
        }

        break;
      }

      case "customer.subscription.deleted": {
        console.log("stripe-webhook: processing subscription.deleted for customer:", obj.customer);
        const { error } = await serviceClient
          .from("subscriptions")
          .update({
            status: "canceled",
            cancel_at_period_end: false,
            updated_at: new Date().toISOString(),
          })
          .eq("stripe_customer_id", obj.customer);

        if (error) {
          console.error("stripe-webhook: failed to mark subscription canceled:", error);
        }
        break;
      }

      case "invoice.payment_failed": {
        console.log("stripe-webhook: processing invoice.payment_failed for customer:", obj.customer);
        const { error } = await serviceClient
          .from("subscriptions")
          .update({
            status: "past_due",
            updated_at: new Date().toISOString(),
          })
          .eq("stripe_customer_id", obj.customer);

        if (error) {
          console.error("stripe-webhook: failed to mark subscription past_due:", error);
        }
        break;
      }

      default:
        console.log("stripe-webhook: unhandled event type:", event.type);
    }

    // Always return 200 to Stripe to acknowledge receipt
    return new Response(JSON.stringify({ received: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });

  } catch (err) {
    console.error("stripe-webhook CAUGHT ERROR:", err?.message || err);
    console.error("stripe-webhook error stack:", err?.stack);
    // Return 500 so Stripe retries — transient DB errors or bugs should not be silently swallowed.
    // Stripe retries with exponential backoff for up to 3 days, giving time to fix issues.
    return new Response(JSON.stringify({ error: "Internal processing error" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
});
