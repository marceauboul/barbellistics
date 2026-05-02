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
    if (!WEBHOOK_SECRET) {
      console.error("stripe-webhook: STRIPE_WEBHOOK_SECRET not set");
      return new Response("Server misconfigured", { status: 500 });
    }

    const signature = req.headers.get("stripe-signature");
    if (!signature) {
      console.error("stripe-webhook: Missing stripe-signature header");
      return new Response("Missing signature", { status: 400 });
    }

    const body = await req.text();

    const valid = await verifyStripeSignature(body, signature, WEBHOOK_SECRET);
    if (!valid) {
      console.error("stripe-webhook: signature verification failed");
      return new Response("Invalid signature", { status: 400 });
    }

    // ── Process event ──
    const event = JSON.parse(body);
    console.log("stripe-webhook: processing", event.type, event.id);

    const serviceClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const obj = event.data?.object;
    if (!obj) {
      return new Response(JSON.stringify({ received: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Status ranking: higher = "better" subscription state
    const STATUS_RANK: Record<string, number> = {
      active: 4, trialing: 3, past_due: 2, unpaid: 1, canceled: 0, inactive: 0,
    };

    // Convert a unix timestamp (or null/undefined/NaN) to an ISO string, or null if not valid.
    const toIsoOrNull = (ts: number | null | undefined): string | null => {
      if (ts == null || !Number.isFinite(ts)) return null;
      const d = new Date(ts * 1000);
      return isNaN(d.getTime()) ? null : d.toISOString();
    };

    switch (event.type) {
      case "customer.subscription.created":
      case "customer.subscription.updated": {
        const customerId = obj.customer;
        const subId = obj.id;
        const status = obj.status;
        const item0 = obj.items?.data?.[0];
        const priceId = item0?.price?.id;
        // Stripe API versions from ~2026 moved current_period_start/end from the root
        // onto the subscription item. Read item-level first, fall back to legacy root,
        // then to trial_* so trialing subs still record a usable period boundary.
        const periodStart = toIsoOrNull(item0?.current_period_start)
          ?? toIsoOrNull(obj.current_period_start)
          ?? toIsoOrNull(obj.trial_start);
        const periodEnd = toIsoOrNull(item0?.current_period_end)
          ?? toIsoOrNull(obj.current_period_end)
          ?? toIsoOrNull(obj.trial_end)
          ?? toIsoOrNull(obj.billing_cycle_anchor);
        const cancelAtEnd = obj.cancel_at_period_end;

        // Determine plan type from price ID
        const PRICE_MONTHLY = Deno.env.get("STRIPE_PRICE_MONTHLY");
        const planType = priceId === PRICE_MONTHLY ? "monthly" : "yearly";

        const updateData = {
          stripe_subscription_id: subId,
          status,
          price_id: priceId,
          plan_type: planType,
          current_period_start: periodStart,
          current_period_end: periodEnd,
          cancel_at_period_end: cancelAtEnd,
          updated_at: new Date().toISOString(),
        };

        // Check what's currently stored to avoid overwriting a better subscription
        const { data: existing } = await serviceClient
          .from("subscriptions")
          .select("stripe_subscription_id, status")
          .eq("stripe_customer_id", customerId)
          .maybeSingle();

        // Always update if: no existing row, same subscription ID, or incoming status is better
        const shouldUpdate =
          !existing ||
          existing.stripe_subscription_id === subId ||
          (STATUS_RANK[status] ?? 0) > (STATUS_RANK[existing.status] ?? 0);

        if (shouldUpdate) {
          const { data: updateResult, error: updateError } = await serviceClient
            .from("subscriptions")
            .update(updateData)
            .eq("stripe_customer_id", customerId)
            .select();

          if (updateError) {
            console.error("stripe-webhook: update error:", updateError.message);
          }

          // If no rows were updated, log for debugging (customer not yet in subscriptions table)
          if (!updateResult || updateResult.length === 0) {
            console.warn("stripe-webhook: update matched 0 rows — customer may not exist yet");
          }
        } else {
          console.log(
            "stripe-webhook: ignoring update for sub", subId,
            "(status:", status, ") — tracked sub", existing.stripe_subscription_id,
            "has better status:", existing.status
          );
        }

        break;
      }

      case "customer.subscription.deleted": {
        // Only cancel if the deleted subscription matches the one we're tracking.
        // This prevents cancelling a duplicate subscription from revoking access
        // when the primary subscription is still active.
        const { data: deleted, error } = await serviceClient
          .from("subscriptions")
          .update({
            status: "canceled",
            cancel_at_period_end: false,
            updated_at: new Date().toISOString(),
          })
          .eq("stripe_customer_id", obj.customer)
          .eq("stripe_subscription_id", obj.id)
          .select();

        if (!error && (!deleted || deleted.length === 0)) {
          console.log(
            "stripe-webhook: deleted event for non-tracked subscription",
            obj.id, "— ignored"
          );
        }
        if (error) {
          console.error("stripe-webhook: failed to mark subscription canceled:", error.message);
        }
        break;
      }

      case "invoice.payment_failed": {
        // Scope to the specific subscription if the invoice references one
        const subId = obj.subscription;
        let query = serviceClient
          .from("subscriptions")
          .update({
            status: "past_due",
            updated_at: new Date().toISOString(),
          })
          .eq("stripe_customer_id", obj.customer);

        if (subId) {
          query = query.eq("stripe_subscription_id", subId);
        }

        const { error } = await query;

        if (error) {
          console.error("stripe-webhook: failed to mark subscription past_due:", error.message);
        }
        break;
      }

      case "invoice.paid": {
        // Belt-and-suspenders reconciliation: a paid invoice means the subscription is active
        // for the covered period. If a prior customer.subscription.updated failed, this path
        // still puts the DB back in sync. Skips one-time/non-subscription invoices.
        const subId = obj.subscription ?? obj.lines?.data?.[0]?.subscription;
        if (!subId) {
          console.log("stripe-webhook: invoice.paid without subscription — ignored", obj.id);
          break;
        }

        const line = obj.lines?.data?.[0];
        const periodStart = toIsoOrNull(obj.period_start)
          ?? toIsoOrNull(line?.period?.start);
        const periodEnd = toIsoOrNull(obj.period_end)
          ?? toIsoOrNull(line?.period?.end);

        const { data: existing } = await serviceClient
          .from("subscriptions")
          .select("status, stripe_subscription_id")
          .eq("stripe_customer_id", obj.customer)
          .maybeSingle();

        // Don't clobber a more-accurate state (canceled, past_due) from a paid invoice of a
        // different, older subscription. Only reconcile when the invoice matches the tracked sub
        // or the tracked status would improve to active.
        const tracksThisSub = existing?.stripe_subscription_id === subId;
        const shouldReconcile = !existing || tracksThisSub ||
          (STATUS_RANK["active"] > (STATUS_RANK[existing.status] ?? 0));

        if (shouldReconcile) {
          const patch: Record<string, unknown> = {
            status: "active",
            updated_at: new Date().toISOString(),
          };
          if (periodStart) patch.current_period_start = periodStart;
          if (periodEnd) patch.current_period_end = periodEnd;
          // Only overwrite stripe_subscription_id if the row doesn't already track one
          // (avoids stomping on the primary sub when a duplicate invoice arrives).
          if (!existing?.stripe_subscription_id) patch.stripe_subscription_id = subId;

          const { error } = await serviceClient
            .from("subscriptions")
            .update(patch)
            .eq("stripe_customer_id", obj.customer);

          if (error) {
            console.error("stripe-webhook: invoice.paid update error:", error.message);
          } else {
            console.log(
              "stripe-webhook: invoice.paid reconciled customer", obj.customer,
              "sub", subId, "period_end", periodEnd
            );
          }
        }
        break;
      }

      case "customer.subscription.trial_will_end": {
        // Fires ~3 days before a trial converts. No DB change — log with context so it's
        // easy to spot in edge function logs and later wire to a reminder email.
        const { data: row } = await serviceClient
          .from("subscriptions")
          .select("user_id")
          .eq("stripe_customer_id", obj.customer)
          .maybeSingle();
        console.log(
          "stripe-webhook: trial_will_end sub", obj.id,
          "customer", obj.customer,
          "user_id", row?.user_id ?? "unknown",
          "trial_end", toIsoOrNull(obj.trial_end)
        );
        break;
      }

      default:
        console.log("stripe-webhook: unhandled event type:", event.type);
    }

    // Always return 200 to Stripe to acknowledge receipt
    // Sync contact to Resend (fire-and-forget — don't block Stripe response)
    const userId = await (async () => {
      try {
        const { data } = await serviceClient
          .from("subscriptions")
          .select("user_id")
          .eq("stripe_customer_id", obj.customer)
          .maybeSingle();
        return data?.user_id;
      } catch { return null; }
    })();
    if (userId) {
      fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/sync-resend`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ user_id: userId }),
      }).catch((e) => console.error("sync-resend call failed:", e));
    }

    return new Response(JSON.stringify({ received: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });

  } catch (err) {
    console.error("stripe-webhook error:", err instanceof Error ? err.message : err);
    // Return 500 so Stripe retries — transient DB errors or bugs should not be silently swallowed.
    // Stripe retries with exponential backoff for up to 3 days, giving time to fix issues.
    return new Response(JSON.stringify({ error: "Internal processing error" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
});
