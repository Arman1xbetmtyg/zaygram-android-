import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const authHeader = req.headers.get("Authorization")!;
    const { data: { user }, error: authErr } = await supabaseAdmin.auth.getUser(
      authHeader.replace("Bearer ", "")
    );
    if (authErr || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: corsHeaders });
    }

    const { order_id, action, phone_number, tx_reference } = await req.json();

    const { data: order, error: orderErr } = await supabaseAdmin
      .from("payment_orders")
      .select("*")
      .eq("id", order_id)
      .eq("user_id", user.id)
      .single();

    if (orderErr || !order) {
      return new Response(JSON.stringify({ error: "Payment order not found" }), { status: 404, headers: corsHeaders });
    }
    if (order.status === "paid") {
      return new Response(JSON.stringify({ status: "paid", message: "Order already verified and credited" }), { headers: corsHeaders });
    }
    if (new Date(order.expires_at) < new Date()) {
      await supabaseAdmin.from("payment_orders").update({ status: "expired" }).eq("id", order.id);
      return new Response(JSON.stringify({ error: "Order expired" }), { status: 400, headers: corsHeaders });
    }

    const { data: cfg } = await supabaseAdmin.from("payment_config").select("*").eq("id", 1).single();
    const amountUsd = (order.amount_cents / 100).toFixed(2);

    if (["evc_plus", "zaad", "edahab"].includes(order.provider)) {
      if (action === "initiate_ussd") {
        const apiUrl = order.provider === "edahab"
          ? Deno.env.get("EDAHAB_API_URL")
          : Deno.env.get("WAAFIPAY_API_URL");

        if (!apiUrl) {
          return new Response(JSON.stringify({
            error: `${order.provider.toUpperCase()} Merchant API keys not configured on server.`
          }), { status: 503, headers: corsHeaders });
        }

        const gatewayRes = await fetch(apiUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            schemaVersion: "1.0",
            requestId: order.payment_reference,
            timestamp: new Date().toISOString(),
            channelName: "WEB",
            serviceName: "API_PURCHASE",
            serviceParams: {
              merchantUid: Deno.env.get("WAAFIPAY_MERCHANT_UID"),
              apiUserId: Deno.env.get("WAAFIPAY_API_USER_ID"),
              apiKey: Deno.env.get("WAAFIPAY_API_KEY"),
              paymentMethod: "MWALLET_ACCOUNT",
              payerInfo: { accountNo: phone_number },
              transactionInfo: {
                referenceId: order.payment_reference,
                invoiceId: order.id,
                amount: amountUsd,
                currency: "USD",
                description: `ZAYGRAM ${order.coins_to_credit} Z-Coins`
              }
            }
          })
        });

        const gwJson = await gatewayRes.json();
        if (gwJson.responseCode === "2001" && gwJson.params?.state === "APPROVED") {
          const { data: credited } = await supabaseAdmin.rpc("finalize_verified_payment", {
            p_order_id: order.id,
            p_provider_event_id: gwJson.params.transactionId,
            p_provider_reference: gwJson.params.transactionId,
            p_raw_payload: gwJson
          });
          return new Response(JSON.stringify({ status: "paid", result: credited }), { headers: corsHeaders });
        } else {
          await supabaseAdmin.from("payment_orders").update({
            status: "failed",
            failure_reason: gwJson.responseMsg || "Mobile money payment declined"
          }).eq("id", order.id);
          return new Response(JSON.stringify({ status: "failed", error: gwJson.responseMsg || "Payment declined" }), { status: 400, headers: corsHeaders });
        }
      }
    }

    if (["bitcoin", "usdt_trc20", "usdt_erc20", "ethereum"].includes(order.provider)) {
      const txHash = (tx_reference || order.provider_reference || "").trim();
      if (!txHash) {
        return new Response(JSON.stringify({ error: "Transaction hash (TxID) required" }), { status: 400, headers: corsHeaders });
      }

      let verified = false;
      let confirmations = 0;

      if (order.provider === "usdt_trc20") {
        const tronRes = await fetch(`https://api.trongrid.io/v1/transactions/${txHash}/events`, {
          headers: { "TRON-PRO-API-KEY": Deno.env.get("TRONGRID_API_KEY") || "" }
        });
        const tronData = await tronRes.json();
        const transfer = tronData?.data?.find((e: any) =>
          e.event_name === "Transfer" &&
          e.result?.to?.toLowerCase() === cfg.usdt_trc20_address?.toLowerCase()
        );
        if (transfer) {
          const paidUsdt = Number(transfer.result.value) / 1e6;
          if (paidUsdt >= Number(amountUsd) * 0.99) {
            verified = true;
            confirmations = 20;
          }
        }
      } else if (order.provider === "bitcoin") {
        const btcRes = await fetch(`https://blockstream.info/api/tx/${txHash}`);
        if (btcRes.ok) {
          const tx = await btcRes.json();
          const matchedOut = tx.vout?.find((o: any) => o.scriptpubkey_address === cfg.btc_address);
          if (matchedOut && tx.status?.confirmed) {
            verified = true;
            confirmations = 2;
          }
        }
      } else if (order.provider === "ethereum" || order.provider === "usdt_erc20") {
        const ethKey = Deno.env.get("ETHERSCAN_API_KEY") || "";
        const ethRes = await fetch(`https://api.etherscan.io/api?module=proxy&action=eth_getTransactionReceipt&txhash=${txHash}&apikey=${ethKey}`);
        const ethData = await ethRes.json();
        if (ethData?.result?.status === "0x1") {
          verified = true;
          confirmations = 12;
        }
      }

      if (!verified) {
        await supabaseAdmin.from("payment_orders").update({
          status: "processing",
          provider_reference: txHash,
          confirmations
        }).eq("id", order.id);

        return new Response(JSON.stringify({
          status: "processing",
          message: "Transaction submitted. Awaiting sufficient blockchain confirmations."
        }), { headers: corsHeaders });
      }

      const { data: credited } = await supabaseAdmin.rpc("finalize_verified_payment", {
        p_order_id: order.id,
        p_provider_event_id: `${order.provider}_${txHash}`,
        p_provider_reference: txHash,
        p_raw_payload: { confirmations, txHash }
      });

      return new Response(JSON.stringify({ status: "paid", result: credited }), { headers: corsHeaders });
    }

    return new Response(JSON.stringify({ status: order.status }), { headers: corsHeaders });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500, headers: corsHeaders });
  }
});
