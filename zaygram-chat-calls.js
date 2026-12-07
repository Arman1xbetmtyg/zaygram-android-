// ============================================================================
// ZAYGRAM CHAT MEDIA, CALLS, PRESENCE, RECEIPTS & PRIVACY/SECURITY CONTROLLER
// ============================================================================
const ZaygramChatSecurity = {
  supabase: null,
  activePeerHandle: "@aura.visuals",
  activePeerUserId: null,
  typingTimeout: null,
  peerTyping: false,
  disappearSeconds: 0, // 0 = off, 60 = 1m, 3600 = 1h, 86400 = 24h
  unreadByPeer: JSON.parse(localStorage.getItem("zay_unread_peers") || "{}"),
  callHistory: JSON.parse(localStorage.getItem("zay_call_history") || "[]"),
  blockedHandles: new Set(JSON.parse(localStorage.getItem("zay_blocked_handles") || "[]")),
  lockedChats: JSON.parse(localStorage.getItem("zay_locked_chats") || "{}"), // { handle: pin }
  privacy: {
    who_can_message: "everyone", // everyone | followers | nobody
    show_online_status: true,
    show_last_seen: true,
    default_disappear_seconds: 0
  },

  STICKERS: ["🔥", "❤️", "😂", "😍", "🥳", "👑", "💎", "🚀", "🙌", "✨", "🥺", "🎶"],
  GIFS: [
    { label: "✨ VIBES", tag: "[GIF: ✨ VIBES]" },
    { label: "🔥 LIT", tag: "[GIF: 🔥 LIT]" },
    { label: "😂 LOL", tag: "[GIF: 😂 LOL]" },
    { label: "❤️ LOVE", tag: "[GIF: ❤️ LOVE]" },
    { label: "🎉 PARTY", tag: "[GIF: 🎉 PARTY]" },
    { label: "👑 VIP", tag: "[GIF: 👑 VIP]" }
  ],

  async init(supabaseClient = null) {
    this.supabase = supabaseClient || window.supabaseClient || null;
    this.saveLocal();
    this.renderCallHistory();

    if (!this.supabase) return;
    await Promise.all([
      this.loadPrivacySettings(),
      this.loadCallHistoryFromDb(),
      this.updatePresence(true)
    ]);
    this.subscribeRealtimeChatAndCalls();
  },

  saveLocal() {
    localStorage.setItem("zay_unread_peers", JSON.stringify(this.unreadByPeer));
    localStorage.setItem("zay_call_history", JSON.stringify(this.callHistory));
    localStorage.setItem("zay_blocked_handles", JSON.stringify([...this.blockedHandles]));
    localStorage.setItem("zay_locked_chats", JSON.stringify(this.lockedChats));
  },

  getMyHandle() {
    return (typeof AppState !== "undefined" && AppState.profileHandle) ? AppState.profileHandle : "@zaygram_user";
  },

  async loadPrivacySettings() {
    if (!this.supabase) return;
    const { data: { user } } = await this.supabase.auth.getUser();
    if (!user) return;
    const { data } = await this.supabase
      .from("chat_privacy_settings")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle();
    if (data) {
      this.privacy = { ...this.privacy, ...data };
      this.disappearSeconds = Number(data.default_disappear_seconds || 0);
    }
  },

  async updatePresence(isOnline, typingToUserId = null) {
    if (!this.supabase) return;
    const { data: { user } } = await this.supabase.auth.getUser();
    if (!user) return;
    await this.supabase.from("chat_presence").upsert({
      user_id: user.id,
      user_handle: this.getMyHandle(),
      is_online: this.privacy.show_online_status ? isOnline : false,
      last_seen: new Date().toISOString(),
      typing_to_user_id: typingToUserId,
      typing_updated_at: typingToUserId ? new Date().toISOString() : null
    });
  },

  notifyTyping() {
    const subEl = document.getElementById("chatPeerStatusSub");
    if (subEl) subEl.innerHTML = `<span class="presence-dot online"></span>Typing…`;
    clearTimeout(this.typingTimeout);
    this.typingTimeout = setTimeout(() => {
      this.refreshPeerHeaderStatus(this.activePeerHandle);
    }, 1500);
    if (this.activePeerUserId) {
      this.updatePresence(true, this.activePeerUserId).catch(() => {});
    }
    if (typeof ZaygramRealtimeHub !== "undefined") {
      ZaygramRealtimeHub.broadcastEvent("TYPING", { sender: this.getMyHandle(), to: this.activePeerHandle });
    }
  },

  refreshPeerHeaderStatus(peerHandle) {
    const subEl = document.getElementById("chatPeerStatusSub");
    if (!subEl) return;
    if (!this.privacy.show_online_status) {
      subEl.innerHTML = this.privacy.show_last_seen
        ? `<span class="presence-dot offline"></span>Last seen recently`
        : `<span class="presence-dot offline"></span>Offline`;
      return;
    }
    subEl.innerHTML = `<span class="presence-dot online"></span>Online • Active now`;
  },

  subscribeRealtimeChatAndCalls() {
    if (!this.supabase) return;
    this.supabase
      .channel("zaygram-chat-realtime")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages" }, (payload) => {
        const msg = payload.new;
        if (!msg) return;
        if (this.blockedHandles.has(msg.sender_handle)) return;

        // Mark delivered
        this.supabase.from("chat_messages").update({
          delivery_status: "delivered",
          delivered_at: new Date().toISOString()
        }).eq("id", msg.id).then(() => {});

        if (msg.sender_handle !== this.activePeerHandle) {
          this.unreadByPeer[msg.sender_handle] = (this.unreadByPeer[msg.sender_handle] || 0) + 1;
          this.saveLocal();
          if (typeof renderInbox === "function") renderInbox();
        }
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "chat_messages" }, (payload) => {
        const updated = payload.new;
        if (updated && updated.delivery_status === "seen") {
          const badge = document.getElementById(`receipt_${updated.id}`);
          if (badge) {
            badge.className = "receipt-tag seen";
            badge.textContent = "✓✓ Seen";
          }
        }
      })
      .subscribe();
  },

  // ==========================================================================
  // CHAT LOCK, BLOCK, REPORT & MESSAGE REQUESTS
  // ==========================================================================
  toggleThreeDotMenu(e) {
    if (e) e.stopPropagation();
    const menu = document.getElementById("chatThreeDotMenu");
    if (!menu) return;
    menu.style.display = menu.style.display === "block" ? "none" : "block";
  },

  hideThreeDotMenu() {
    const menu = document.getElementById("chatThreeDotMenu");
    if (menu) menu.style.display = "none";
  },

  canOpenThread(handle) {
    if (this.blockedHandles.has(handle)) {
      showToast(`${handle} is blocked. Unblock in Privacy settings to chat.`);
      return false;
    }
    const requiredPin = this.lockedChats[handle];
    if (requiredPin) {
      const entered = prompt(`Chat Lock enabled for ${handle}. Enter 4-digit PIN:`);
      if (entered !== requiredPin) {
        showToast("Incorrect Chat Lock PIN!");
        return false;
      }
    }
    this.unreadByPeer[handle] = 0;
    this.saveLocal();
    return true;
  },

  toggleChatLock() {
    const handle = this.activePeerHandle;
    if (this.lockedChats[handle]) {
      const pin = prompt(`Enter current PIN to unlock ${handle}'s chat:`);
      if (pin === this.lockedChats[handle]) {
        delete this.lockedChats[handle];
        this.saveLocal();
        showToast(`Chat Lock removed for ${handle}`);
      } else {
        showToast("Wrong PIN");
      }
    } else {
      const newPin = prompt(`Set a 4-digit PIN to lock chat with ${handle}:`);
      if (!newPin || newPin.length < 4) return showToast("Enter at least 4 digits");
      this.lockedChats[handle] = newPin;
      this.saveLocal();
      showToast(`Chat locked with PIN for ${handle}`);
    }
  },

  blockCurrentPeer() {
    const handle = this.activePeerHandle;
    this.blockedHandles.add(handle);
    this.saveLocal();
    showToast(`Blocked ${handle}`);
    closeModal("directChatModal");
    if (typeof renderInbox === "function") renderInbox();
  },

  reportCurrentPeer() {
    const handle = this.activePeerHandle;
    const reason = prompt(`Report ${handle} (spam, abuse, scam, other):`) || "abuse";
    if (this.supabase) {
      this.supabase.auth.getUser().then(({ data: { user } }) => {
        if (user) {
          this.supabase.from("user_reports").insert({
            reporter_id: user.id,
            reported_user_key: handle,
            reason
          }).then(() => {});
        }
      });
    }
    showToast(`Report submitted against ${handle}`);
  },

  cycleDisappearingTimer() {
    const cycle = [0, 60, 3600, 86400];
    const labels = { 0: "Disappear: Off", 60: "Disappear: 1m", 3600: "Disappear: 1h", 86400: "Disappear: 24h" };
    const nextIdx = (cycle.indexOf(this.disappearSeconds) + 1) % cycle.length;
    this.disappearSeconds = cycle[nextIdx];
    const btn = document.getElementById("disappearToggleBtn");
    if (btn) {
      btn.textContent = `⏳ ${labels[this.disappearSeconds]}`;
      btn.classList.toggle("active", this.disappearSeconds > 0);
    }
    showToast(labels[this.disappearSeconds]);
  },

  // ==========================================================================
  // STICKERS, GIFs, CAMERA/GALLERY MEDIA & FILE SHARING
  // ==========================================================================
  toggleMediaDrawer(mode) {
    const drawer = document.getElementById("chatStickerGifDrawer");
    if (!drawer) return;
    if (drawer.dataset.mode === mode && drawer.style.display === "block") {
      drawer.style.display = "none";
      return;
    }
    drawer.dataset.mode = mode;
    drawer.style.display = "block";

    if (mode === "sticker") {
      drawer.innerHTML = `
        <div class="sticker-grid-chat">
          ${this.STICKERS.map(s => `<button type="button" onclick="ZaygramChatSecurity.sendSticker('${s}')">${s}</button>`).join("")}
        </div>
      `;
    } else if (mode === "gif") {
      drawer.innerHTML = `
        <div class="gif-grid-chat">
          ${this.GIFS.map(g => `<button type="button" class="gif-card-btn" onclick="ZaygramChatSecurity.sendGif('${g.tag}')">${g.label}</button>`).join("")}
        </div>
      `;
    }
  },

  sendSticker(emoji) {
    this.appendChatPayload({ type: "sticker", text: emoji });
    document.getElementById("chatStickerGifDrawer").style.display = "none";
  },

  sendGif(gifTag) {
    this.appendChatPayload({ type: "gif", text: gifTag });
    document.getElementById("chatStickerGifDrawer").style.display = "none";
  },

  async handleAttachmentSelect(input, kind) {
    const file = input.files?.[0];
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) return showToast("Max file size is 50MB");

    let url = URL.createObjectURL(file);
    if (this.supabase) {
      const { data: { user } } = await this.supabase.auth.getUser();
      if (user) {
        const ext = file.name.split(".").pop() || "bin";
        const path = `${user.id}/${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`;
        const { error } = await this.supabase.storage.from("chat-attachments").upload(path, file);
        if (!error) {
          url = this.supabase.storage.from("chat-attachments").getPublicUrl(path).data.publicUrl;
        }
      }
    }

    if (kind === "image") {
      this.appendChatPayload({ type: "image", mediaUrl: url, text: file.name });
    } else if (kind === "video") {
      this.appendChatPayload({ type: "video", mediaUrl: url, text: file.name });
    } else {
      this.appendChatPayload({
        type: "file",
        mediaUrl: url,
        fileName: file.name,
        sizeKb: Math.max(1, Math.round(file.size / 1024))
      });
    }
    input.value = "";
  },

  startDirectCall(mode = "voice") {
    const peer = this.activePeerHandle || document.getElementById("chatPeerName")?.textContent || "@aura.visuals";
    const initials = peer.replace("@", "").slice(0, 2).toUpperCase() || "AV";
    const label = mode === "video" ? "VIDEO CALL" : "VOICE CALL";
    if (typeof launchCall === "function") {
      launchCall(label, peer, initials);
    }
  },

  mediaRecorder: null,
  audioChunks: [],
  voiceRecTimer: null,
  voiceRecSeconds: 0,

  async toggleVoiceRecording() {
    const inlineMic = document.getElementById("dmInlineMicBtn");

    if (this.mediaRecorder && this.mediaRecorder.state === "recording") {
      this.mediaRecorder.stop();
      clearInterval(this.voiceRecTimer);
      if (inlineMic) inlineMic.style.background = "";
      return;
    }

    try {
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        this.audioChunks = [];
        this.voiceRecSeconds = 0;
        this.mediaRecorder = new MediaRecorder(stream);
        this.mediaRecorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) this.audioChunks.push(ev.data);
        };
        this.mediaRecorder.onstop = () => {
          stream.getTracks().forEach(t => t.stop());
          const blob = new Blob(this.audioChunks, { type: "audio/webm" });
          const audioUrl = URL.createObjectURL(blob);
          const dur = Math.max(1, this.voiceRecSeconds);
          this.appendChatPayload({
            type: "audio",
            mediaUrl: audioUrl,
            text: `Voice note (${dur}s)`,
            durationSec: dur
          });
        };
        this.mediaRecorder.start();
        this.voiceRecTimer = setInterval(() => { this.voiceRecSeconds++; }, 1000);
        if (inlineMic) inlineMic.style.background = "rgba(255, 42, 157, 0.55)";
        showToast("Recording voice note... Tap 🎤 again to send");
        return;
      }
    } catch (_) {}

    this.appendChatPayload({
      type: "audio",
      text: "Voice note (0:04)",
      durationSec: 4
    });
  },

  appendChatPayload(payload) {
    if (this.privacy.who_can_message === "nobody") {
      return showToast("Messaging is restricted in your Chat Privacy settings");
    }

    const msgId = "m_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);
    const dmBox = document.getElementById("dmMessages");
    if (!dmBox) return;

    let bodyHtml = "";
    if (payload.type === "sticker") {
      bodyHtml = `<span style="font-size:32px;">${payload.text}</span>`;
    } else if (payload.type === "gif") {
      bodyHtml = `<span style="font-weight:800; color:#ff85cb;">${payload.text}</span>`;
    } else if (payload.type === "image") {
      bodyHtml = `<img src="${payload.mediaUrl}" style="max-width:190px; border-radius:12px; display:block;" />`;
    } else if (payload.type === "video") {
      bodyHtml = `<video src="${payload.mediaUrl}" controls style="max-width:210px; border-radius:12px; display:block;"></video>`;
    } else if (payload.type === "audio") {
      bodyHtml = payload.mediaUrl
        ? `<div><div style="font-size:12px;font-weight:700;margin-bottom:4px;">🎤 ${payload.text || "Voice Note"}</div><audio src="${payload.mediaUrl}" controls style="max-width:210px;height:32px;"></audio></div>`
        : `<div style="font-size:12.5px;font-weight:700;">🎤 ${payload.text || "Voice Note"}</div>`;
    } else if (payload.type === "file") {
      bodyHtml = `<a href="${payload.mediaUrl}" download="${payload.fileName}" class="chat-file-card" style="color:#fff; text-decoration:none;">📎 <span><strong>${payload.fileName}</strong><br/><small>${payload.sizeKb} KB</small></span></a>`;
    } else {
      bodyHtml = `<span>${payload.text}</span>`;
    }

    const disappearTag = this.disappearSeconds > 0 ? ` • ⏳ ${this.disappearSeconds}s` : "";
    const bubble = document.createElement("div");
    bubble.className = "dm-bubble me";
    bubble.innerHTML = `${bodyHtml}<small class="receipt-tag sent" id="receipt_${msgId}">✓ Sent${disappearTag}</small>`;
    dmBox.appendChild(bubble);
    dmBox.scrollTop = dmBox.scrollHeight;

    // Progress receipt Sent -> Delivered -> Seen
    setTimeout(() => {
      const r = document.getElementById(`receipt_${msgId}`);
      if (r && !r.classList.contains("seen")) {
        r.className = "receipt-tag delivered";
        r.textContent = `✓✓ Delivered${disappearTag}`;
      }
    }, 600);

    setTimeout(() => {
      const r = document.getElementById(`receipt_${msgId}`);
      if (r) {
        r.className = "receipt-tag seen";
        r.textContent = `✓✓ Seen${disappearTag}`;
      }
    }, 1800);

    if (this.disappearSeconds > 0) {
      setTimeout(() => bubble.remove(), this.disappearSeconds * 1000);
    }

    if (typeof AppState !== "undefined" && Array.isArray(AppState.chatThreads)) {
      const thread = AppState.chatThreads.find(t => t.user === this.activePeerHandle);
      if (thread) {
        thread.lastMsg = payload.text || payload.fileName || "Attachment";
        thread.messages.push({
          from: "me",
          type: payload.type || "text",
          text: payload.text || "",
          mediaUrl: payload.mediaUrl || null,
          fileName: payload.fileName || null
        });
        if (typeof persistState === "function") persistState();
        if (typeof renderInbox === "function") renderInbox();
      }
    }
    if (typeof ZaygramRealtimeHub !== "undefined") {
      ZaygramRealtimeHub.broadcastEvent("CHAT_MESSAGE", {
        sender: this.getMyHandle(),
        to: this.activePeerHandle,
        type: payload.type || "text",
        text: payload.text || "",
        mediaUrl: payload.mediaUrl || null,
        fileName: payload.fileName || null
      });
    }

    if (this.supabase) {
      this.supabase.auth.getUser().then(({ data: { user } }) => {
        if (user) {
          this.supabase.from("chat_messages").insert({
            sender_id: user.id,
            sender_handle: this.getMyHandle(),
            receiver_id: this.activePeerUserId || user.id,
            receiver_handle: this.activePeerHandle,
            message_type: payload.type || "text",
            content_text: payload.text || null,
            media_url: payload.mediaUrl || null,
            file_name: payload.fileName || null,
            disappear_after_seconds: this.disappearSeconds || null
          }).then(() => {});
        }
      });
    }
  },

  // ==========================================================================
  // VOICE CALLS, VIDEO CALLS, MISSED CALLS & CALL HISTORY
  // ==========================================================================
  recordCallLog(peerHandle, callType, callStatus, durationSeconds = 0) {
    const entry = {
      id: "call_" + Date.now(),
      peer: peerHandle,
      type: callType, // 'voice' | 'video'
      status: callStatus, // 'completed' | 'missed' | 'declined'
      duration: durationSeconds,
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    };
    this.callHistory.unshift(entry);
    if (this.callHistory.length > 40) this.callHistory.pop();
    this.saveLocal();
    this.renderCallHistory();

    if (this.supabase) {
      this.supabase.auth.getUser().then(({ data: { user } }) => {
        if (user) {
          this.supabase.from("zaygram_calls").insert({
            caller_id: user.id,
            caller_handle: this.getMyHandle(),
            callee_id: user.id,
            callee_handle: peerHandle,
            call_type: callType,
            call_status: callStatus,
            duration_seconds: durationSeconds
          }).then(() => {});
        }
      });
    }
  },

  async loadCallHistoryFromDb() {
    if (!this.supabase) return;
    const { data } = await this.supabase
      .from("zaygram_calls")
      .select("*")
      .order("started_at", { ascending: false })
      .limit(25);
    if (data && data.length) {
      this.callHistory = data.map(c => ({
        id: c.id,
        peer: c.callee_handle,
        type: c.call_type,
        status: c.call_status,
        duration: c.duration_seconds || 0,
        time: new Date(c.started_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      }));
      this.saveLocal();
      this.renderCallHistory();
    }
  },

  renderCallHistory(filter = "all") {
    const box = document.getElementById("zayCallHistoryList");
    if (!box) return;
    const list = this.callHistory.filter(c => filter === "all" || c.status === filter);
    box.innerHTML = list.length ? list.map(c => `
      <div class="call-log-card">
        <div>
          <strong>${c.type === "video" ? "🎥 Video" : "📞 Voice"} • ${c.peer}</strong><br/>
          <small class="${c.status === "missed" ? "call-missed" : "call-completed"}">${c.status.toUpperCase()}</small>
          <small style="color:var(--text-muted);"> • ${c.time}${c.duration ? ` (${c.duration}s)` : ""}</small>
        </div>
        <button type="button" class="glass-circle-btn sm-btn"
                onclick="launchCall('${c.type === "video" ? "VIDEO CALL" : "VOICE CALL"}', '${c.peer}', '${c.peer.replace("@", "").slice(0, 2).toUpperCase()}')">
          ${c.type === "video" ? "🎥" : "📞"}
        </button>
      </div>
    `).join("") : `<small style="color:var(--text-muted);">No calls in ${filter} history.</small>`;
  },

  // ==========================================================================
  // CHAT PRIVACY & SECURITY MODAL
  // ==========================================================================
  openChatSecurityModal() {
    const whoSel = document.getElementById("chatWhoCanMsgSelect");
    const onlineChk = document.getElementById("chatShowOnlineChk");
    const seenChk = document.getElementById("chatShowLastSeenChk");
    const blockedBox = document.getElementById("chatBlockedUsersList");

    if (whoSel) whoSel.value = this.privacy.who_can_message;
    if (onlineChk) onlineChk.checked = Boolean(this.privacy.show_online_status);
    if (seenChk) seenChk.checked = Boolean(this.privacy.show_last_seen);

    if (blockedBox) {
      const arr = [...this.blockedHandles];
      blockedBox.innerHTML = arr.length ? arr.map(h => `
        <div class="tx-item">
          <span>${h}</span>
          <button type="button" class="glass-pill-mini" onclick="ZaygramChatSecurity.unblockHandle('${h}')">Unblock</button>
        </div>
      `).join("") : `<small style="color:var(--text-muted);">No blocked users.</small>`;
    }

    openModal("chatPrivacySecurityModal");
  },

  unblockHandle(handle) {
    this.blockedHandles.delete(handle);
    this.saveLocal();
    this.openChatSecurityModal();
    if (typeof renderInbox === "function") renderInbox();
    showToast(`Unblocked ${handle}`);
  },

  async saveChatPrivacy(e) {
    if (e) e.preventDefault();
    this.privacy.who_can_message = document.getElementById("chatWhoCanMsgSelect").value;
    this.privacy.show_online_status = document.getElementById("chatShowOnlineChk").checked;
    this.privacy.show_last_seen = document.getElementById("chatShowLastSeenChk").checked;

    if (this.supabase) {
      const { data: { user } } = await this.supabase.auth.getUser();
      if (user) {
        await this.supabase.from("chat_privacy_settings").upsert({
          user_id: user.id,
          ...this.privacy,
          updated_at: new Date().toISOString()
        });
      }
    }
    this.refreshPeerHeaderStatus(this.activePeerHandle);
    showToast("Chat Privacy & Security saved!");
  }
};

window.addEventListener("DOMContentLoaded", () => {
  ZaygramChatSecurity.init(window.supabaseClient || null);
});

document.addEventListener("click", (e) => {
  const menu = document.getElementById("chatThreeDotMenu");
  const dots = document.getElementById("chatMoreDotsBtn");
  if (!menu || menu.style.display !== "block") return;
  if (!menu.contains(e.target) && e.target !== dots) {
    menu.style.display = "none";
  }
});
