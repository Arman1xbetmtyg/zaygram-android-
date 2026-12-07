const toastEl = document.getElementById("toast");
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  clearTimeout(window._tt);
  window._tt = setTimeout(() => toastEl.classList.remove("show"), 2000);
}

function persistState() {
  PulseDB.saveAll(AppState);
}

function addNotification(type, text) {
  AppState.notifications.unshift({
    id: "n" + Date.now(),
    type,
    text,
    time: "Just now",
    unread: true
  });
  updateNotifBadge();
}

function updateNotifBadge() {
  const dot = document.getElementById("notifUnreadDot");
  if (!dot) return;
  const hasUnread = AppState.notifications.some(n => n.unread);
  dot.style.display = hasUnread ? "block" : "none";
}

function addAuditLog(event) {
  AppState.auditLogs.unshift({ event, time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) });
  if (AppState.auditLogs.length > 25) AppState.auditLogs.pop();
}

function openModal(id) { document.getElementById(id).classList.add("open"); }
function closeModal(id) { document.getElementById(id).classList.remove("open"); }

document.querySelectorAll("[data-close]").forEach(btn => {
  btn.addEventListener("click", () => closeModal(btn.dataset.close));
});

function switchView(id) {
  document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
  document.getElementById(id).classList.add("active");
  document.querySelectorAll(".dock-btn[data-nav]").forEach(b => b.classList.toggle("active", b.dataset.nav === id));
  if (id === "discoverView") renderDiscover();
  if (id === "inboxView") renderInbox();
  if (id === "profileView") renderProfile();
}

// Feed interactions
videoFeed.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-action]");
  if (!btn) return;
  const v = AppState.videos.find(item => item.id === btn.dataset.id);
  if (!v) return;

  const act = btn.dataset.action;
  if (act === "like") {
    v.liked = !v.liked;
    v.likesCount = (v.likesCount || 0) + (v.liked ? 1 : -1);
    if (v.liked) addNotification("like", `You liked ${v.user}'s post`);
    persistState();
    renderFeed();
  }
  if (act === "save") {
    v.saved = !v.saved;
    persistState();
    renderFeed();
    showToast(v.saved ? "Saved" : "Unsaved");
  }
  if (act === "lock") {
    v.locked = !v.locked;
    addAuditLog(`Video ${v.id} ${v.locked ? "locked" : "unlocked"}`);
    persistState();
    renderFeed();
    showToast(v.locked ? "Locked to Private Vault" : "Unlocked");
  }
  if (act === "follow") {
    v.following = !v.following;
    if (v.following) addNotification("follow", `You followed ${v.user}`);
    persistState();
    renderFeed();
    showToast(v.following ? `Following ${v.user}` : `Unfollowed ${v.user}`);
  }
  if (act === "comment") { openComments(v.id); }
  if (act === "gift") { openGiftModal(); }
  if (act === "share") {
    v.sharesCount = (v.sharesCount || 0) + 1;
    persistState();
    renderFeed();
    showToast("Link copied!");
  }
});

// Top tabs
document.querySelectorAll(".tab-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    AppState.activeTab = btn.dataset.tab;
    switchView("feedView");
    renderFeed();
  });
});

// Navigation
document.querySelectorAll(".dock-btn[data-nav]").forEach(btn => btn.addEventListener("click", () => switchView(btn.dataset.nav)));
document.getElementById("topSearchBtn").addEventListener("click", () => switchView("discoverView"));
document.getElementById("searchInput").addEventListener("input", (e) => renderDiscover(e.target.value));

document.getElementById("trendingTags").addEventListener("click", (e) => {
  const chip = e.target.closest(".tag-chip");
  if (!chip) return;
  const inp = document.getElementById("searchInput");
  inp.value = chip.dataset.tag;
  renderDiscover(chip.dataset.tag);
});

document.getElementById("discoverGrid").addEventListener("click", (e) => {
  const tile = e.target.closest("[data-jump-video]");
  if (!tile) return;
  AppState.activeTab = "foryou";
  document.querySelectorAll(".tab-btn").forEach(b => b.classList.toggle("active", b.dataset.tab === "foryou"));
  switchView("feedView");
  renderFeed();
});

// Comments
document.getElementById("commentForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const inp = document.getElementById("commentInput");
  if (!inp.value.trim()) return;
  const v = AppState.videos.find(x => x.id === AppState.activeCommentVideoId);
  v.comments.push({ user: AppState.profileHandle, text: inp.value.trim() });
  inp.value = "";
  persistState();
  openComments(AppState.activeCommentVideoId);
  renderFeed();
});

// 500 Gifts Interactions
document.getElementById("giftCategoryBar").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-gcat]");
  if (!btn) return;
  AppState.giftCategory = btn.dataset.gcat;
  renderGiftCatalog();
});

document.getElementById("giftSearchInput").addEventListener("input", (e) => {
  AppState.giftSearch = e.target.value;
  renderGiftCatalog();
});

document.getElementById("giftGrid").addEventListener("click", (e) => {
  const card = e.target.closest(".gift-card");
  if (!card) return;
  const cost = Number(card.dataset.coins);
  if (AppState.coinBalance < cost) { showToast("Not enough coins!"); return; }
  AppState.coinBalance -= cost;
  AppState.creatorDiamonds += Math.round(cost * 0.8);
  AppState.transactions.unshift({ label: `Sent ${card.dataset.name}`, amount: `-${cost}` });
  addNotification("gift", `Sent ${card.dataset.name} (${cost} coins)`);
  persistState();
  syncCoins();
  appendLiveChat("You", `Sent ${card.dataset.name} (${cost} coins)!`);
  showToast(`Sent ${card.dataset.name}!`);
});

// Wallet, Creator Earnings & Withdrawals
document.querySelectorAll("[data-wtab]").forEach(btn => {
  btn.addEventListener("click", () => switchWalletTab(btn.dataset.wtab));
});

document.getElementById("coinPackages").addEventListener("click", (e) => {
  const btn = e.target.closest(".pkg-btn");
  if (!btn) return;
  const add = Number(btn.dataset.add);
  AppState.coinBalance += add;
  AppState.transactions.unshift({ label: `Bought via ${AppState.selectedPaymentMethod}`, amount: `+${add}` });
  persistState();
  syncCoins();
  renderTxList();
  showToast(`+${add} Coins added!`);
});

document.querySelectorAll(".pay-method").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".pay-method").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    AppState.selectedPaymentMethod = btn.dataset.pay;
  });
});

document.getElementById("convertDiamondsBtn").addEventListener("click", () => {
  if (AppState.creatorDiamonds < 1000) {
    showToast("Minimum 1,000 Diamonds required");
    return;
  }
  const usd = Number((AppState.creatorDiamonds * 0.005).toFixed(2));
  AppState.cashBalance = Number((AppState.cashBalance + usd).toFixed(2));
  AppState.creatorDiamonds = 0;
  AppState.transactions.unshift({ label: `Converted Diamonds to Cash`, amount: `+$${usd}` });
  persistState();
  syncCoins();
  renderTxList();
  showToast(`Converted to $${usd}!`);
});

document.getElementById("withdrawForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const amt = Number(document.getElementById("withdrawAmountInput").value);
  const method = document.getElementById("withdrawMethodSelect").value;
  if (!amt || amt < 10 || amt > AppState.cashBalance) {
    showToast("Enter valid amount ($10 – available balance)");
    return;
  }
  AppState.cashBalance = Number((AppState.cashBalance - amt).toFixed(2));
  AppState.withdrawals.unshift({ method, amount: `$${amt.toFixed(2)}`, status: "Processing" });
  AppState.transactions.unshift({ label: `Withdrawal (${method})`, amount: `-$${amt.toFixed(2)}` });
  addNotification("system", `Withdrawal of $${amt.toFixed(2)} via ${method} submitted`);
  addAuditLog(`Withdrawal requested: $${amt.toFixed(2)}`);
  document.getElementById("withdrawAmountInput").value = "";
  persistState();
  syncCoins();
  renderTxList();
  renderWithdrawals();
  showToast("Withdrawal submitted!");
});

document.getElementById("openWalletBtn").addEventListener("click", () => openWalletModal("wallet"));
document.getElementById("walletShortcutBtn").addEventListener("click", () => openWalletModal("earnings"));
document.getElementById("rechargeFromGiftBtn").addEventListener("click", () => {
  closeModal("giftModal");
  openWalletModal("wallet");
});

// Live Stream
document.getElementById("openLiveBtn").addEventListener("click", () => {
  liveChatBox.innerHTML = "";
  appendLiveChat("@kaizen", "Welcome to the stream!");
  appendLiveChat("@mira.x", "500 Gifts unlocked in Live!");
  openModal("liveStreamModal");
});

document.getElementById("liveChatForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const inp = document.getElementById("liveChatInput");
  if (!inp.value.trim()) return;
  appendLiveChat(AppState.profileHandle, inp.value.trim());
  inp.value = "";
});

document.getElementById("liveGiftBtn").addEventListener("click", openGiftModal);

// Messages & Calls
document.getElementById("chatThreads").addEventListener("click", (e) => {
  const callBtn = e.target.closest("[data-quickcall]");
  if (callBtn) {
    e.stopPropagation();
    launchCall(callBtn.dataset.quickcall, callBtn.dataset.peer, callBtn.dataset.init);
    return;
  }
  const card = e.target.closest(".thread-card");
  if (card) openDirectChat(card.dataset.chat);
});

document.getElementById("dmForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const inp = document.getElementById("dmInput");
  if (!inp.value.trim()) return;
  const thread = AppState.chatThreads.find(t => t.id === AppState.activeChatId);
  thread.messages.push({ from: "me", text: inp.value.trim() });
  thread.lastMsg = inp.value.trim();
  inp.value = "";
  persistState();
  openDirectChat(AppState.activeChatId);
});

document.getElementById("startAudioCallBtn").addEventListener("click", () => {
  const t = AppState.chatThreads.find(x => x.id === AppState.activeChatId);
  launchCall("VOICE CALL", t.user, t.initials);
});
document.getElementById("startVideoCallBtn").addEventListener("click", () => {
  const t = AppState.chatThreads.find(x => x.id === AppState.activeChatId);
  launchCall("VIDEO CALL", t.user, t.initials);
});
document.getElementById("endCallBtn").addEventListener("click", () => {
  clearInterval(callInterval);
  closeModal("callOverlayModal");
  showToast("Call ended");
});

// Camera, Gallery & Video Editor
document.getElementById("openCameraModal").addEventListener("click", () => openModal("cameraModal"));
document.getElementById("startCameraBtn").addEventListener("click", async () => {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    document.getElementById("liveCameraFeed").srcObject = stream;
    document.getElementById("cameraPlaceholder").style.display = "none";
    showToast("Camera active");
  } catch (err) {
    showToast("Camera blocked — use Gallery");
  }
});

document.getElementById("recordBtn").addEventListener("click", () => {
  isRecording = !isRecording;
  document.getElementById("recordBtn").classList.toggle("recording", isRecording);
  document.getElementById("recIndicator").classList.toggle("active", isRecording);
  showToast(isRecording ? "Recording clip..." : "Clip captured!");
});

document.getElementById("galleryFileInput").addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;
  uploadedMediaUrl = URL.createObjectURL(file);
  uploadedMediaType = file.type.startsWith("video") ? "video" : "image";
  document.getElementById("cameraPlaceholder").innerHTML = `<p>Loaded: ${file.name}</p>`;
  document.getElementById("cameraPlaceholder").style.display = "block";
});

document.querySelectorAll("[data-filter]").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("[data-filter]").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    AppState.editorFilter = btn.dataset.filter;
    document.getElementById("liveCameraFeed").style.filter = AppState.editorFilter;
    showToast(`Filter: ${btn.textContent}`);
  });
});

document.getElementById("editorSpeedSelect").addEventListener("change", (e) => {
  AppState.editorSpeed = e.target.value;
  showToast(`Playback speed: ${AppState.editorSpeed}`);
});

document.getElementById("editorTrimRange").addEventListener("input", (e) => {
  AppState.editorTrim = e.target.value;
  document.getElementById("editorTrimLabel").textContent = `${e.target.value}s`;
});

document.getElementById("publishPostForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const caption = document.getElementById("postCaptionInput").value.trim();
  const sticker = document.getElementById("editorStickerInput").value.trim();
  AppState.videos.unshift({
    id: "v" + Date.now(),
    category: "foryou",
    user: AppState.profileHandle,
    initials: AppState.profileHandle.replace("@", "").slice(0, 2).toUpperCase(),
    caption,
    sound: `Edited (${AppState.editorSpeed} • ${AppState.editorTrim}s)`,
    gradient: "radial-gradient(circle at 50% 30%, #ff2a9d 0%, #7209b7 55%, #07050a 95%)",
    filterCss: AppState.editorFilter,
    sticker,
    mediaUrl: uploadedMediaUrl,
    mediaType: uploadedMediaType,
    likesCount: 1,
    sharesCount: 0,
    liked: true,
    saved: false,
    locked: false,
    following: true,
    comments: []
  });
  uploadedMediaUrl = null;
  document.getElementById("postCaptionInput").value = "";
  document.getElementById("editorStickerInput").value = "";
  persistState();
  closeModal("cameraModal");
  switchView("feedView");
  renderFeed();
  showToast("Edited & Published!");
});

// Profile Tabs & Follow/Followers Drawer
document.querySelectorAll(".p-tab").forEach(tab => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".p-tab").forEach(t => t.classList.remove("active"));
    tab.classList.add("active");
    AppState.profileSubTab = tab.dataset.ptab;
    renderProfile();
  });
});

function openFollowModal(mode) {
  document.getElementById("followModalTitle").textContent = mode === "followers" ? "Followers" : "Following";
  document.getElementById("followListContainer").innerHTML = AppState.users.filter(u => u.handle !== AppState.profileHandle).map(u => `
    <div class="tx-item">
      <div>
        <strong>${u.handle}</strong><br/>
        <small style="color:var(--text-muted);">${formatNum(u.followers)} followers</small>
      </div>
      <button type="button" class="glass-action-pill accent" data-toggle-user="${u.handle}">Following</button>
    </div>
  `).join("");
  openModal("followListModal");
}

document.getElementById("statFollowingBox").addEventListener("click", () => openFollowModal("following"));
document.getElementById("statFollowersBox").addEventListener("click", () => openFollowModal("followers"));

// Notifications
function renderNotifications() {
  document.getElementById("notificationsList").innerHTML = AppState.notifications.map(n => `
    <div class="tx-item" style="${n.unread ? 'border:1px solid rgba(255,42,157,0.45);' : ''}">
      <span>${n.text}</span>
      <small style="color:#ff85cb;white-space:nowrap;margin-left:8px;">${n.time}</small>
    </div>
  `).join("");
  AppState.notifications.forEach(n => n.unread = false);
  updateNotifBadge();
  persistState();
}

document.getElementById("openNotifBtn").addEventListener("click", () => {
  renderNotifications();
  openModal("notificationsModal");
});

// Admin Dashboard & Security
function renderAdminDashboard() {
  document.getElementById("adminTotalUsers").textContent = AppState.users.length;
  document.getElementById("adminTotalVideos").textContent = AppState.videos.length;
  document.getElementById("adminTotalCoins").textContent = formatNum(AppState.coinBalance);

  document.getElementById("adminUsersList").innerHTML = AppState.users.map(u => `
    <div class="tx-item">
      <div>
        <strong>${u.handle}</strong> <small style="color:#ff85cb;">(${u.role})</small><br/>
        <small style="color:var(--text-muted);">${u.email} • ${u.status}</small>
      </div>
      ${u.role !== "Admin" ? `<button type="button" class="danger-pill" data-ban-user="${u.handle}">${u.status === "Active" ? "Suspend" : "Restore"}</button>` : `<span class="glass-chip-badge">Protected</span>`}
    </div>
  `).join("");

  document.getElementById("adminAuditList").innerHTML = AppState.auditLogs.slice(0, 8).map(l => `
    <div class="tx-item"><span>${l.event}</span><small style="color:#ff85cb;">${l.time}</small></div>
  `).join("");
}

document.getElementById("openAdminBtn").addEventListener("click", () => {
  renderAdminDashboard();
  openModal("adminModal");
});

document.getElementById("adminUsersList").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-ban-user]");
  if (!btn) return;
  const user = AppState.users.find(u => u.handle === btn.dataset.banUser);
  if (!user) return;
  user.status = user.status === "Active" ? "Suspended" : "Active";
  addAuditLog(`Admin ${user.status.toLowerCase()} user ${user.handle}`);
  persistState();
  renderAdminDashboard();
  showToast(`${user.handle} ${user.status}`);
});

document.getElementById("sec2faToggle").addEventListener("change", (e) => {
  AppState.securitySettings.twoFactor = e.target.checked;
  addAuditLog(`2FA ${e.target.checked ? "enabled" : "disabled"}`);
  persistState();
  showToast(`2FA ${e.target.checked ? "Enabled" : "Disabled"}`);
});

document.getElementById("secSpamToggle").addEventListener("change", (e) => {
  AppState.securitySettings.antiSpamFilter = e.target.checked;
  addAuditLog(`AI Anti-Spam ${e.target.checked ? "enabled" : "disabled"}`);
  persistState();
  showToast(`Anti-Spam ${e.target.checked ? "Enabled" : "Disabled"}`);
});

// Settings & Database
document.getElementById("openSettingsBtn").addEventListener("click", () => {
  document.getElementById("editHandleInput").value = AppState.profileHandle;
  document.getElementById("editBioInput").value = AppState.profileBio;
  document.getElementById("fbDatabaseUrlInput").value = localStorage.getItem(FB_URL_KEY) || "";
  openModal("settingsModal");
});

document.getElementById("editAccountBtn").addEventListener("click", () => {
  document.getElementById("editHandleInput").value = AppState.profileHandle;
  document.getElementById("editBioInput").value = AppState.profileBio;
  openModal("settingsModal");
});

document.getElementById("accountForm").addEventListener("submit", (e) => {
  e.preventDefault();
  AppState.profileHandle = document.getElementById("editHandleInput").value.trim() || "@neon.creator";
  AppState.profileBio = document.getElementById("editBioInput").value.trim();
  persistState();
  renderProfile();
  closeModal("settingsModal");
  showToast("Account saved");
});

document.getElementById("firebaseConnectForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const url = document.getElementById("fbDatabaseUrlInput").value.trim();
  if (PulseDB.connectFirebase(url)) {
    persistState();
    PulseDB.listenCloudUpdates((remote) => {
      Object.assign(AppState, remote);
      syncCoins();
      renderFeed();
    });
    showToast("Connected to Firebase!");
  } else {
    showToast("Invalid Firebase URL");
  }
});

// Authentication: Login, Sign Up, Forgot Password & Lock
function switchAuthMode(mode) {
  document.querySelectorAll("[data-authmode]").forEach(b => b.classList.toggle("active", b.dataset.authmode === mode));
  document.getElementById("authLoginPane").style.display = mode === "login" ? "block" : "none";
  document.getElementById("authSignupPane").style.display = mode === "signup" ? "block" : "none";
  document.getElementById("authForgotPane").style.display = mode === "forgot" ? "block" : "none";
}

document.querySelectorAll("[data-authmode]").forEach(btn => {
  btn.addEventListener("click", () => switchAuthMode(btn.dataset.authmode));
});

document.getElementById("openForgotBtn").addEventListener("click", () => switchAuthMode("forgot"));
document.getElementById("backToLoginBtn").addEventListener("click", () => switchAuthMode("login"));

document.getElementById("openAuthLockBtn").addEventListener("click", () => {
  switchAuthMode("login");
  openModal("authModal");
});

document.getElementById("loginForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const idInput = document.getElementById("loginIdentityInput").value.trim();
  const user = AppState.users.find(u => u.email.toLowerCase() === idInput.toLowerCase() || u.handle.toLowerCase() === idInput.toLowerCase());
  const activeUser = user || { handle: idInput.startsWith("@") ? idInput : "@" + idInput.split("@")[0], email: idInput, role: "Creator" };
  AppState.currentUser = activeUser;
  AppState.profileHandle = activeUser.handle;
  addAuditLog(`User logged in: ${activeUser.handle}`);
  persistState();
  renderProfile();
  closeModal("authModal");
  showToast(`Welcome back, ${activeUser.handle}`);
});

document.getElementById("signupForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const rawHandle = document.getElementById("signupHandleInput").value.trim();
  const handle = rawHandle.startsWith("@") ? rawHandle : "@" + rawHandle;
  const email = document.getElementById("signupEmailInput").value.trim();
  const password = document.getElementById("signupPasswordInput").value;
  const newUser = { handle, email, password, role: "Creator", status: "Active", followers: 1, following: 1 };
  AppState.users.push(newUser);
  AppState.currentUser = newUser;
  AppState.profileHandle = handle;
  addAuditLog(`New account created: ${handle}`);
  persistState();
  renderProfile();
  closeModal("authModal");
  showToast(`Account created: ${handle}`);
});

document.getElementById("forgotPasswordForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const target = document.getElementById("forgotIdentityInput").value.trim();
  const newPass = document.getElementById("forgotNewPassInput").value;
  const u = AppState.users.find(x => x.email.toLowerCase() === target.toLowerCase() || x.handle.toLowerCase() === target.toLowerCase());
  if (u) u.password = newPass;
  addAuditLog(`Password reset completed for ${target}`);
  persistState();
  switchAuthMode("login");
  showToast("Password updated! Please log in.");
});

PulseDB.listenCloudUpdates((remote) => {
  Object.assign(AppState, remote);
  syncCoins();
  renderFeed();
});

syncCoins();
updateNotifBadge();
renderProfile();
renderFeed();
