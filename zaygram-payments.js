// ============================================================================
// ZAYGRAM COMPLETE PAYMENT & WALLET CONTROLLER
// ============================================================================
const ZaygramPayments = {
  supabase: null,
  packages: [
    { id: "pkg-100", package_name: "Starter", coin_amount: 100, bonus_coins: 0, price_cents: 99, is_vip: false },
    { id: "pkg-500", package_name: "Popular", coin_amount: 500, bonus_coins: 50, price_cents: 499, is_vip: false },
    { id: "pkg-1000", package_name: "Silver", coin_amount: 1000, bonus_coins: 150, price_cents: 999, is_vip: false },
    { id: "pkg-2000", package_name: "Gold", coin_amount: 2000, bonus_coins: 500, price_cents: 1999, is_vip: false },
    { id: "pkg-5000", package_name: "Diamond", coin_amount: 5000, bonus_coins: 1500, price_cents: 4999, is_vip: false },
    { id: "pkg-10000", package_name: "VIP Elite", coin_amount: 10000, bonus_coins: 3500, price_cents: 8999, is_vip: true }
  ],
  config: {
    active_mode: "test",
    evc_merchant_number: "252610000000",
    zaad_merchant_number: "252630000000",
    edahab_merchant_number: "252650000000",
    bank_name: "Premier Bank / Salaama Bank",
    bank_account_name: "ZAYGRAM DIGITAL LTD",
    bank_account_number: "0100-984321-001",
    bank_swift: "PRBKSOSM",
    btc_address: "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh",
    usdt_trc20_address: "TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE",
    usdt_erc20_address: "0x71C7656EC7ab88b098defB751B7401B5f6d8976F",
    eth_address: "0x71C7656EC7ab88b098defB751B7401B5f6d8976F"
  },
  selectedPackage: null,
  selectedProvider: "evc_plus",
  activeOrder: null,
  isAdmin: false,

  PROVIDERS: [
    { id: "evc_plus", name: "Hormuud EVC Plus", group: "mobile", badge: "📱" },
    { id: "zaad", name: "Telesom ZAAD", group: "mobile", badge: "📲" },
    { id: "edahab", name: "Somtel eDahab", group: "mobile", badge: "💳" },
    { id: "bank_transfer", name: "Bank Transfer", group: "bank", badge: "🏦" },
    { id: "usdt_trc20", name: "USDT (TRC20)", group: "crypto", badge: "₮" },
    { id: "usdt_erc20", name: "USDT (ERC20)", group: "crypto", badge: "Ξ" },
    { id: "bitcoin", name: "Bitcoin (BTC)", group: "crypto", badge: "₿" },
    { id: "ethereum", name: "Ethereum (ETH)", group: "crypto", badge: "♦" }
  ],

  async init(supabaseClient = null) {
    this.supabase = supabaseClient || window.supabaseClient || null;
    this.selectedPackage = this.packages[1] || this.packages[0];
    this.renderPackagesGrid();
    this.renderProvidersGrid();

    if (!this.supabase) return;

    await Promise.all([
      this.loadConfig(),
      this.loadPackages(),
      this.syncWalletFromServer(),
      this.checkAdminStatus()
    ]);

    this.subscribeRealtimeWallet();
  },

  configureSupabase(url, anonKey) {
    if (!window.supabase || !url || !anonKey) return false;
    localStorage.setItem("zaygram_sb_url", url);
    localStorage.setItem("zaygram_sb_key", anonKey);
    const client = window.supabase.createClient(url, anonKey);
    window.supabaseClient = client;
    this.init(client);
    return true;
  },

  async loadConfig() {
    if (!this.supabase) return;
    const { data } = await this.supabase.from("payment_config").select("*").eq("id", 1).maybeSingle();
    if (data) this.config = data;
  },

  async loadPackages() {
    if (!this.supabase) return;
    const { data } = await this.supabase
      .from("coin_packages")
      .select("*")
      .eq("is_active", true)
      .order("sort_order", { ascending: true });
    if (data && data.length) {
      this.packages = data;
      this.selectedPackage = data[1] || data[0];
      this.renderPackagesGrid();
    }
  },

  async checkAdminStatus() {
    if (!this.supabase) return;
    const { data } = await this.supabase.rpc("is_zaygram_admin");
    this.isAdmin = Boolean(data);
    const adminTabBtn = document.getElementById("zayAdminTabBtn");
    if (adminTabBtn) adminTabBtn.style.display = this.isAdmin ? "inline-block" : "none";
  },

  async syncWalletFromServer() {
    if (!this.supabase) return;
    const { data: { user } } = await this.supabase.auth.getUser();
    if (!user) return;

    const { data: wallet } = await this.supabase
      .from("zaygram_wallets")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle();

    if (wallet && typeof AppState !== "undefined") {
      AppState.coinBalance = Number(wallet.coin_balance);
      if (typeof syncCoins === "function") syncCoins();
      if (typeof persistState === "function") persistState();
    }
  },

  subscribeRealtimeWallet() {
    if (!this.supabase) return;
    this.supabase
      .channel("zaygram-wallet-updates")
      .on("postgres_changes", { event: "*", schema: "public", table: "zaygram_wallets" }, (payload) => {
        if (payload.new && typeof AppState !== "undefined") {
          AppState.coinBalance = Number(payload.new.coin_balance);
          if (typeof syncCoins === "function") syncCoins();
          if (typeof showToast === "function") {
            showToast(`Z-Coins Balance Updated: ${payload.new.coin_balance.toLocaleString()} Z`);
          }
        }
      })
      .subscribe();
  },

  renderPackagesGrid() {
    const container = document.getElementById("coinPackages");
    if (!container) return;

    container.className = "zay-pkg-grid";
    container.innerHTML = this.packages.map(pkg => {
      const isSelected = this.selectedPackage?.id === pkg.id;
      const usd = (pkg.price_cents / 100).toFixed(2);
      return `
        <div class="zay-pkg-card ${pkg.is_vip ? "vip-card" : ""} ${isSelected ? "selected" : ""}"
             onclick="ZaygramPayments.selectPackage('${pkg.id}')">
          ${pkg.bonus_coins > 0 ? `<span class="pkg-bonus-tag">+${Number(pkg.bonus_coins).toLocaleString()} BONUS</span>` : ""}
          <div class="zcoin-badge" style="justify-content:center; font-size:15px;">
            <span class="zcoin-icon">Z</span> ${Number(pkg.coin_amount).toLocaleString()}
          </div>
          <div style="font-size:11px; color:#ff85cb; margin:3px 0;">${pkg.package_name}</div>
          <strong style="font-size:14px;">$${usd}</strong>
        </div>
      `;
    }).join("");
  },

  selectPackage(pkgId) {
    this.selectedPackage = this.packages.find(p => p.id === pkgId);
    this.renderPackagesGrid();
  },

  renderProvidersGrid() {
    const el = document.getElementById("zayProviderGrid");
    if (!el) return;
    el.innerHTML = this.PROVIDERS.map(p => `
      <button type="button" class="provider-btn ${this.selectedProvider === p.id ? "active" : ""}"
              onclick="ZaygramPayments.selectProvider('${p.id}')">
        <span>${p.badge}</span>
        <span>${p.name}</span>
      </button>
    `).join("");
  },

  selectProvider(providerId) {
    this.selectedProvider = providerId;
    this.renderProvidersGrid();
  },

  async createOrder() {
    if (!this.selectedPackage) return showToast("Select a Z-Coin package first");
    if (!this.supabase) {
      return showToast("Connect Supabase Backend in Settings -> Cloud DB to create verified orders.");
    }

    const { data: { user } } = await this.supabase.auth.getUser();
    if (!user) {
      return showToast("Please sign in with Supabase Auth to purchase Z-Coins.");
    }

    const { data: order, error } = await this.supabase.rpc("create_zaygram_payment", {
      p_package_id: this.selectedPackage.id,
      p_provider: this.selectedProvider
    });

    if (error) return showToast(error.message);
    this.activeOrder = order;
    this.renderCheckoutScreen(order);
  },

  renderCheckoutScreen(order) {
    const pane = document.getElementById("zayCheckoutScreen");
    if (!pane) return;

    const usd = (order.amount_cents / 100).toFixed(2);
    const cfg = this.config || {};
    let destination = "";
    let instructions = "";

    if (order.provider === "evc_plus") {
      destination = cfg.evc_merchant_number;
      instructions = `Dial *712*${destination}*${usd}# or enter your Hormuud number below for USSD verification.`;
    } else if (order.provider === "zaad") {
      destination = cfg.zaad_merchant_number;
      instructions = `Dial *880*${destination}*${usd}# or enter your Telesom number below.`;
    } else if (order.provider === "edahab") {
      destination = cfg.edahab_merchant_number;
      instructions = `Dial *110*${destination}*${usd}# or enter your Somtel number below.`;
    } else if (order.provider === "bank_transfer") {
      destination = `${cfg.bank_name} • Acct: ${cfg.bank_account_number} (${cfg.bank_account_name})`;
      instructions = `Transfer exact $${usd} USD and include Payment Reference ${order.payment_reference} in the bank memo.`;
    } else if (order.provider === "usdt_trc20") {
      destination = cfg.usdt_trc20_address;
      instructions = `Send exactly ${usd} USDT via TRON (TRC20) network.`;
    } else if (order.provider === "usdt_erc20") {
      destination = cfg.usdt_erc20_address;
      instructions = `Send exactly ${usd} USDT via Ethereum (ERC20) network.`;
    } else if (order.provider === "bitcoin") {
      destination = cfg.btc_address;
      instructions = `Send $${usd} equivalent in BTC to the Bitcoin address below.`;
    } else if (order.provider === "ethereum") {
      destination = cfg.eth_address;
      instructions = `Send $${usd} equivalent in ETH to the Ethereum address below.`;
    }

    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(destination)}`;
    const isMobileMoney = ["evc_plus", "zaad", "edahab"].includes(order.provider);

    pane.style.display = "block";
    pane.innerHTML = `
      <div class="qr-checkout-box">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span class="mode-pill ${order.payment_mode}">${order.payment_mode} MODE</span>
          <span class="status-badge status-${order.status}">${order.status}</span>
        </div>
        <h4 style="margin-top:8px;">Pay $${usd} USD</h4>
        <div class="zcoin-badge" style="justify-content:center; margin:4px 0;">
          <span class="zcoin-icon">Z</span> Receiving ${Number(order.coins_to_credit).toLocaleString()} Z-Coins
        </div>
        <div class="qr-frame"><img src="${qrUrl}" alt="Payment QR" width="150" height="150" /></div>
        <p style="font-size:11.5px; color:var(--text-muted); margin-bottom:6px;">${instructions}</p>

        <div class="copy-box">
          <span><strong>Ref:</strong> ${order.payment_reference}</span>
          <button type="button" class="glass-pill-mini" onclick="navigator.clipboard.writeText('${order.payment_reference}'); showToast('Reference copied')">Copy</button>
        </div>
        <div class="copy-box">
          <span>${destination}</span>
          <button type="button" class="glass-pill-mini" onclick="navigator.clipboard.writeText('${destination}'); showToast('Address copied')">Copy</button>
        </div>

        ${isMobileMoney ? `
          <input type="tel" id="zayPayerPhone" placeholder="Enter your phone (e.g. 25261XXXXXXX)" class="zay-input" />
          <button type="button" class="glass-primary-btn full-w" onclick="ZaygramPayments.triggerMobileMoneyPush()">
            Send USSD Push & Verify
          </button>
        ` : `
          <input type="text" id="zayTxProofInput" placeholder="${order.provider === "bank_transfer" ? "Enter Bank Receipt / Transaction ID" : "Paste Blockchain TxID / Hash"}" class="zay-input" />
          <button type="button" class="glass-primary-btn full-w" onclick="ZaygramPayments.submitAndVerifyProof()">
            Verify Payment
          </button>
        `}
      </div>
    `;
  },

  async triggerMobileMoneyPush() {
    const phone = document.getElementById("zayPayerPhone")?.value?.trim();
    if (!phone) return showToast("Enter your mobile money phone number");

    showToast("Requesting gateway approval...");
    const { data, error } = await this.supabase.functions.invoke("verify-payment", {
      body: { order_id: this.activeOrder.id, action: "initiate_ussd", phone_number: phone }
    });

    if (error || data?.error) {
      return showToast(data?.error || error.message);
    }
    if (data?.status === "paid") {
      await this.syncWalletFromServer();
      this.renderConfirmationScreen(this.activeOrder);
    }
  },

  async submitAndVerifyProof() {
    const ref = document.getElementById("zayTxProofInput")?.value?.trim();
    if (!ref) return showToast("Enter transaction ID or hash");

    const { error: proofErr } = await this.supabase.rpc("submit_payment_proof", {
      p_order_id: this.activeOrder.id,
      p_provider_reference: ref
    });
    if (proofErr) return showToast(proofErr.message);

    if (this.activeOrder.provider === "bank_transfer") {
      showToast("Bank proof submitted! Awaiting admin verification.");
      this.activeOrder.status = "processing";
      this.renderCheckoutScreen(this.activeOrder);
      return;
    }

    showToast("Verifying blockchain confirmations...");
    const { data, error } = await this.supabase.functions.invoke("verify-payment", {
      body: { order_id: this.activeOrder.id, tx_reference: ref }
    });

    if (error || data?.error) return showToast(data?.error || error.message);
    if (data?.status === "paid") {
      await this.syncWalletFromServer();
      this.renderConfirmationScreen(this.activeOrder);
    } else {
      showToast(data?.message || "Awaiting confirmations");
    }
  },

  renderConfirmationScreen(order) {
    const pane = document.getElementById("zayCheckoutScreen");
    if (!pane) return;
    pane.innerHTML = `
      <div class="qr-checkout-box" style="border-color:#34d399;">
        <div style="font-size:38px;">✅</div>
        <h3 style="color:#34d399; margin:6px 0;">Payment Verified!</h3>
        <p style="font-size:12px; color:var(--text-muted);">Order ${order.payment_reference}</p>
        <div class="zcoin-badge" style="justify-content:center; font-size:18px; margin:12px 0;">
          <span class="zcoin-icon">Z</span> +${Number(order.coins_to_credit).toLocaleString()} Z-Coins Credited
        </div>
        <button type="button" class="glass-primary-btn full-w" onclick="document.getElementById('zayCheckoutScreen').style.display='none'">
          Done
        </button>
      </div>
    `;
  },

  async loadHistory() {
    if (!this.supabase) return;
    const [{ data: orders }, { data: txs }] = await Promise.all([
      this.supabase.from("payment_orders").select("*").order("created_at", { ascending: false }).limit(20),
      this.supabase.from("zaygram_transactions").select("*").order("created_at", { ascending: false }).limit(20)
    ]);

    const payList = document.getElementById("zayPaymentHistoryList");
    if (payList && orders) {
      payList.innerHTML = orders.length ? orders.map(o => `
        <div class="tx-item">
          <div>
            <strong>${o.provider.toUpperCase()}</strong> • <small>${o.payment_reference}</small><br/>
            <span class="status-badge status-${o.status}">${o.status}</span>
          </div>
          <div style="text-align:right;">
            <strong>$${(o.amount_cents / 100).toFixed(2)}</strong><br/>
            <small class="zcoin-badge">+${o.coins_to_credit} Z</small>
          </div>
        </div>
      `).join("") : `<small style="color:var(--text-muted);">No payment orders yet.</small>`;
    }

    const txList = document.getElementById("txList");
    if (txList && txs && txs.length) {
      txList.innerHTML = txs.map(t => `
        <div class="tx-item">
          <span>${t.description}</span>
          <strong class="zcoin-badge">${t.coins > 0 ? "+" : ""}${t.coins} Z</strong>
        </div>
      `).join("");
    }
  },

  async renderAdminDashboard() {
    if (!this.isAdmin || !this.supabase) return;
    const container = document.getElementById("walletPane_admin");
    if (!container) return;

    const { data: orders } = await this.supabase
      .from("payment_orders")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(50);

    const paidOrders = (orders || []).filter(o => o.status === "paid");
    const totalRevenueUsd = paidOrders.reduce((sum, o) => sum + o.amount_cents, 0) / 100;
    const pendingCount = (orders || []).filter(o => ["pending", "processing"].includes(o.status)).length;

    container.innerHTML = `
      <div class="admin-kpi-grid">
        <div class="admin-kpi">
          <small>Verified Revenue</small>
          <h4 style="color:#34d399;">$${totalRevenueUsd.toFixed(2)}</h4>
        </div>
        <div class="admin-kpi">
          <small>Pending / Processing</small>
          <h4 style="color:#fbbf24;">${pendingCount} Orders</h4>
        </div>
      </div>

      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
        <span class="section-label">Gateway Mode: ${this.config?.active_mode?.toUpperCase()}</span>
        <button type="button" class="glass-pill-mini" onclick="ZaygramPayments.toggleGatewayMode()">
          Switch to ${this.config?.active_mode === "live" ? "TEST" : "LIVE"} Mode
        </button>
      </div>

      <div class="section-label">Manage Payments & Bank / Crypto Verification</div>
      <div style="max-height:280px; overflow-y:auto;">
        ${(orders || []).map(o => `
          <div class="tx-item" style="flex-direction:column; align-items:stretch; gap:6px;">
            <div style="display:flex; justify-content:space-between;">
              <strong>${o.provider.toUpperCase()} • $${(o.amount_cents / 100).toFixed(2)}</strong>
              <span class="status-badge status-${o.status}">${o.status}</span>
            </div>
            <small>Ref: ${o.payment_reference} | Proof: ${o.provider_reference || "None"}</small>
            <div style="display:flex; gap:6px;">
              ${["pending", "processing"].includes(o.status) ? `
                <button type="button" class="glass-pill-mini" style="background:#059669;"
                        onclick="ZaygramPayments.adminVerify('${o.id}', 'approve')">Approve & Credit</button>
                <button type="button" class="glass-pill-mini" style="background:#dc2626;"
                        onclick="ZaygramPayments.adminVerify('${o.id}', 'reject')">Reject</button>
              ` : ""}
              ${o.status === "paid" ? `
                <button type="button" class="glass-pill-mini" style="background:#7c3aed;"
                        onclick="ZaygramPayments.adminRefund('${o.id}')">Refund</button>
              ` : ""}
            </div>
          </div>
        `).join("")}
      </div>
    `;
  },

  async toggleGatewayMode() {
    const nextMode = this.config?.active_mode === "live" ? "test" : "live";
    const { error } = await this.supabase.from("payment_config").update({ active_mode: nextMode }).eq("id", 1);
    if (error) return showToast(error.message);
    await this.loadConfig();
    showToast(`Switched to ${nextMode.toUpperCase()} mode`);
    this.renderAdminDashboard();
  },

  async adminVerify(orderId, action) {
    const { error } = await this.supabase.rpc("admin_verify_order", {
      p_order_id: orderId,
      p_action: action
    });
    if (error) return showToast(error.message);
    showToast(`Order ${action}d`);
    this.renderAdminDashboard();
  },

  async adminRefund(orderId) {
    const reason = prompt("Enter refund reason:");
    if (!reason) return;
    const { error } = await this.supabase.rpc("admin_refund_order", {
      p_order_id: orderId,
      p_reason: reason
    });
    if (error) return showToast(error.message);
    showToast("Refund processed & Z-Coins reversed");
    this.renderAdminDashboard();
  }
};

window.addEventListener("DOMContentLoaded", () => {
  const savedUrl = localStorage.getItem("zaygram_sb_url");
  const savedKey = localStorage.getItem("zaygram_sb_key");
  if (savedUrl && savedKey && window.supabase) {
    window.supabaseClient = window.supabase.createClient(savedUrl, savedKey);
  }
  ZaygramPayments.init(window.supabaseClient || null);
});
