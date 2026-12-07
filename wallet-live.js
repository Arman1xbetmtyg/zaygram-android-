function syncCoins() {
  document.getElementById("headerCoinBalance").textContent = AppState.coinBalance.toLocaleString();
  document.getElementById("giftModalBalance").textContent = AppState.coinBalance.toLocaleString();
  document.getElementById("walletCoinDisplay").textContent = `${AppState.coinBalance.toLocaleString()} Coins`;
  document.getElementById("cashBalanceDisplay").textContent = `$${Number(AppState.cashBalance).toFixed(2)}`;
  document.getElementById("creatorDiamondsDisplay").textContent = `${AppState.creatorDiamonds.toLocaleString()} Diamonds`;
  document.getElementById("creatorEstUsd").textContent = `$${(AppState.creatorDiamonds * 0.005).toFixed(2)}`;
}

function renderGiftCatalog() {
  const cats = ["All", "Classic", "Neon", "Luxury", "VIP", "Cosmic"];
  document.getElementById("giftCategoryBar").innerHTML = cats.map(c => `
    <button type="button" class="gift-cat-btn ${AppState.giftCategory === c ? "active" : ""}" data-gcat="${c}">${c}</button>
  `).join("");

  const q = AppState.giftSearch.toLowerCase();
  const filtered = GIFT_ITEMS.filter(g => {
    const matchCat = AppState.giftCategory === "All" || g.category === AppState.giftCategory;
    const matchText = !q || g.name.toLowerCase().includes(q) || String(g.coins).includes(q);
    return matchCat && matchText;
  });

  document.getElementById("giftCountBadge").textContent = `${filtered.length} / ${GIFT_ITEMS.length} Gifts`;
  document.getElementById("giftGrid").innerHTML = filtered.slice(0, 120).map(g => `
    <div class="gift-card" data-coins="${g.coins}" data-name="${g.name}">
      <span class="gift-emoji">${g.emoji}</span>
      <span class="gift-name">${g.name}</span>
      <span class="gift-cost">&#9672; ${g.coins.toLocaleString()}</span>
    </div>
  `).join("");
}

function openGiftModal() {
  syncCoins();
  renderGiftCatalog();
  openModal("giftModal");
}

function openWalletModal(initialTab = "wallet") {
  syncCoins();
  if (typeof ZaygramPayments !== "undefined") {
    ZaygramPayments.renderPackagesGrid();
    ZaygramPayments.renderProvidersGrid();
    ZaygramPayments.loadHistory();
  }
  renderTxList();
  renderWithdrawals();
  switchWalletTab(initialTab);
  openModal("walletModal");
}

function switchWalletTab(tabName) {
  document.querySelectorAll("[data-wtab]").forEach(b => b.classList.toggle("active", b.dataset.wtab === tabName));
  document.querySelectorAll(".wallet-tab-pane").forEach(p => p.style.display = "none");
  const pane = document.getElementById(`walletPane_${tabName}`);
  if (pane) pane.style.display = "block";
}

function renderTxList() {
  document.getElementById("txList").innerHTML = AppState.transactions.slice(0, 6).map(t => `
    <div class="tx-item"><span>${t.label}</span><strong>${t.amount}</strong></div>
  `).join("");
}

function renderWithdrawals() {
  const el = document.getElementById("withdrawalHistoryList");
  if (!el) return;
  el.innerHTML = AppState.withdrawals.map(w => `
    <div class="tx-item">
      <span>${w.method}</span>
      <strong>${w.amount} <small style="color:#ff85cb;">(${w.status})</small></strong>
    </div>
  `).join("");
}

const liveChatBox = document.getElementById("liveChatBox");
function appendLiveChat(user, text) {
  const div = document.createElement("div");
  div.className = "live-msg";
  div.innerHTML = `<strong>${user}</strong>${text}`;
  liveChatBox.appendChild(div);
  liveChatBox.scrollTop = liveChatBox.scrollHeight;
}
