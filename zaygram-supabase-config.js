// ============================================================================
// ZAYGRAM REALTIME COMMUNICATION, SUPABASE CLOUD SYNC & WEBRTC CALL ENGINE
// ============================================================================
const ZAYGRAM_DEFAULT_SUPABASE_URL = "https://cqvebgmfmehafgayamum.supabase.co";
const ZAYGRAM_DEFAULT_SUPABASE_KEY = "sb_publishable_xM2br4qva3-6Nl8CJgYY5Q_22-GgdIP";
window.ZAYGRAM_CONFIG = window.ZAYGRAM_CONFIG || {
  SUPABASE_URL: localStorage.getItem("zay_supabase_url") || ZAYGRAM_DEFAULT_SUPABASE_URL,
  SUPABASE_ANON_KEY: localStorage.getItem("zay_supabase_anon_key") || ZAYGRAM_DEFAULT_SUPABASE_KEY
};
if (!localStorage.getItem("zay_supabase_url")) {
  localStorage.setItem("zay_supabase_url", ZAYGRAM_DEFAULT_SUPABASE_URL);
}
if (!localStorage.getItem("zay_supabase_anon_key")) {
  localStorage.setItem("zay_supabase_anon_key", ZAYGRAM_DEFAULT_SUPABASE_KEY);
}

window.ZaygramRealtimeHub = {
  supabase: null,
  channel: null,
  localBus: typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("zaygram_realtime_bus") : null,
  peerConnection: null,
  localStream: null,
  activeCallId: null,
  isCloudReady: false,

  init() {
    this.setupLocalBus();
    this.connectSupabase();
    this.updateConnectionBadges();
  },

  setCredentials(url, anonKey) {
    const cleanUrl = (url || "").trim();
    const cleanKey = (anonKey || "").trim();
    localStorage.setItem("zay_supabase_url", cleanUrl);
    localStorage.setItem("zay_supabase_anon_key", cleanKey);
    window.ZAYGRAM_CONFIG.SUPABASE_URL = cleanUrl;
    window.ZAYGRAM_CONFIG.SUPABASE_ANON_KEY = cleanKey;
    this.connectSupabase();
    this.updateConnectionBadges();
  },

  connectSupabase() {
    const { SUPABASE_URL, SUPABASE_ANON_KEY } = window.ZAYGRAM_CONFIG;
    if (
      SUPABASE_URL &&
      SUPABASE_ANON_KEY &&
      window.supabase &&
      typeof window.supabase.createClient === "function"
    ) {
      try {
        this.supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
        window.supabaseClient = this.supabase;
        this.isCloudReady = true;
        this.subscribeCloudChannels();
        this.syncAllAppData();
        if (typeof ZaygramChatSecurity !== "undefined") ZaygramChatSecurity.init(this.supabase);
        if (typeof ZaygramStatus !== "undefined" && ZaygramStatus.init) ZaygramStatus.init(this.supabase);
      } catch (err) {
        console.warn("Supabase init failed:", err);
        this.isCloudReady = false;
      }
    } else {
      this.isCloudReady = false;
    }
  },

  updateConnectionBadges() {
    const badge = document.getElementById("dbStatusBadge");
    if (badge) {
      badge.textContent = this.isCloudReady ? "Cloud Realtime Live" : "Local Sync Active";
    }
  },

  // Cross-tab instant delivery so testing in 2 browser windows works immediately even before Supabase keys
  setupLocalBus() {
    if (!this.localBus) return;
    this.localBus.onmessage = (ev) => {
      const data = ev.data || {};
      if (data.kind === "CHAT_MESSAGE") {
        this.handleIncomingChatEvent(data.payload);
      } else if (data.kind === "TYPING") {
        this.handleIncomingTyping(data.payload);
      } else if (data.kind === "CALL_SIGNAL") {
        this.handleIncomingCallSignal(data.payload);
      } else if (data.kind === "NEW_VIDEO_POST") {
        if (typeof AppState !== "undefined" && data.payload && !AppState.videos.some(v => v.id === data.payload.id)) {
          AppState.videos.unshift(data.payload);
          if (typeof renderFeed === "function") renderFeed();
          if (typeof renderProfile === "function") renderProfile();
        }
      }
    };
  },

  broadcastEvent(kind, payload) {
    if (this.localBus) {
      this.localBus.postMessage({ kind, payload, ts: Date.now() });
    }
    if (this.channel) {
      this.channel.send({
        type: "broadcast",
        event: kind,
        payload
      }).catch(() => {});
    }
  },

  subscribeCloudChannels() {
    if (!this.supabase) return;
    if (this.channel) {
      this.supabase.removeChannel(this.channel);
    }

    this.channel = this.supabase
      .channel("zaygram-global-comms", { config: { broadcast: { self: false } } })
      .on("broadcast", { event: "CHAT_MESSAGE" }, ({ payload }) => this.handleIncomingChatEvent(payload))
      .on("broadcast", { event: "TYPING" }, ({ payload }) => this.handleIncomingTyping(payload))
      .on("broadcast", { event: "CALL_SIGNAL" }, ({ payload }) => this.handleIncomingCallSignal(payload))
      .on("broadcast", { event: "NEW_VIDEO_POST" }, ({ payload }) => {
        if (typeof AppState !== "undefined" && payload && !AppState.videos.some(v => v.id === payload.id)) {
          AppState.videos.unshift(payload);
          if (typeof renderFeed === "function") renderFeed();
          if (typeof renderProfile === "function") renderProfile();
        }
      })
      .subscribe();
  },

  handleIncomingChatEvent(msg) {
    if (!msg || typeof AppState === "undefined") return;
    const myHandle = AppState.profileHandle || "@neon.creator";
    if (msg.sender === myHandle) return;

    let thread = AppState.chatThreads.find(t => t.user === msg.sender);
    if (!thread) {
      thread = {
        id: "t_" + Date.now(),
        user: msg.sender,
        initials: msg.sender.replace("@", "").slice(0, 2).toUpperCase() || "ZG",
        lastMsg: msg.text || "New attachment",
        messages: []
      };
      AppState.chatThreads.unshift(thread);
    }

    thread.lastMsg = msg.text || `[${(msg.type || "media").toUpperCase()}]`;
    thread.messages.push({
      from: "peer",
      type: msg.type || "text",
      text: msg.text || "",
      mediaUrl: msg.mediaUrl || null,
      fileName: msg.fileName || null
    });

    if (typeof ZaygramChatSecurity !== "undefined") {
      if (ZaygramChatSecurity.activePeerHandle !== msg.sender) {
        ZaygramChatSecurity.unreadByPeer[msg.sender] = (ZaygramChatSecurity.unreadByPeer[msg.sender] || 0) + 1;
        ZaygramChatSecurity.saveLocal();
      }
    }

    if (typeof persistState === "function") persistState();
    if (typeof renderInbox === "function") renderInbox();

    const dmModal = document.getElementById("directChatModal");
    if (dmModal && dmModal.classList.contains("open") && AppState.activeChatId === thread.id) {
      openDirectChat(thread.id);
    } else if (typeof showToast === "function") {
      showToast(`New message from ${msg.sender}`);
    }
  },

  handleIncomingTyping(info) {
    if (!info || typeof AppState === "undefined") return;
    const myHandle = AppState.profileHandle || "@neon.creator";
    if (info.sender === myHandle) return;
    if (typeof ZaygramChatSecurity !== "undefined" && ZaygramChatSecurity.activePeerHandle === info.sender) {
      const subEl = document.getElementById("chatPeerStatusSub");
      if (subEl) {
        subEl.innerHTML = `<span class="presence-dot online"></span>Typing…`;
        clearTimeout(this._peerTypingClear);
        this._peerTypingClear = setTimeout(() => {
          ZaygramChatSecurity.refreshPeerHeaderStatus(info.sender);
        }, 1800);
      }
    }
  },

  // ==========================================================================
  // WEBRTC REAL-TIME AUDIO / VIDEO CALL SIGNALING
  // ==========================================================================
  async startWebRTCCall(mode, peerHandle) {
    const myHandle = (typeof AppState !== "undefined" && AppState.profileHandle) ? AppState.profileHandle : "@neon.creator";
    const callId = "rtc_" + Date.now();
    this.activeCallId = callId;

    try {
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        this.localStream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: mode === "video"
        });
      }
    } catch (_) {
      this.localStream = null;
    }

    this.createPeerConnection(peerHandle, callId);

    if (this.peerConnection) {
      const offer = await this.peerConnection.createOffer();
      await this.peerConnection.setLocalDescription(offer);
      this.broadcastEvent("CALL_SIGNAL", {
        action: "offer",
        callId,
        mode,
        from: myHandle,
        to: peerHandle,
        sdp: offer
      });
    }
  },

  createPeerConnection(peerHandle, callId) {
    if (typeof RTCPeerConnection === "undefined") return;
    if (this.peerConnection) {
      try { this.peerConnection.close(); } catch (_) {}
    }

    this.peerConnection = new RTCPeerConnection({
      iceServers: [{ urls: "stun:stun.l.google.com:19302" }]
    });

    if (this.localStream) {
      this.localStream.getTracks().forEach(track => {
        this.peerConnection.addTrack(track, this.localStream);
      });
    }

    this.peerConnection.onicecandidate = (event) => {
      if (event.candidate) {
        const myHandle = (typeof AppState !== "undefined" && AppState.profileHandle) ? AppState.profileHandle : "@neon.creator";
        this.broadcastEvent("CALL_SIGNAL", {
          action: "ice",
          callId,
          from: myHandle,
          to: peerHandle,
          candidate: event.candidate
        });
      }
    };

    this.peerConnection.ontrack = (event) => {
      let remoteAudio = document.getElementById("zayRemoteCallAudio");
      if (!remoteAudio) {
        remoteAudio = document.createElement("audio");
        remoteAudio.id = "zayRemoteCallAudio";
        remoteAudio.autoplay = true;
        document.body.appendChild(remoteAudio);
      }
      if (event.streams && event.streams[0]) {
        remoteAudio.srcObject = event.streams[0];
      }
    };
  },

  async handleIncomingCallSignal(sig) {
    if (!sig || typeof AppState === "undefined") return;
    const myHandle = AppState.profileHandle || "@neon.creator";
    if (sig.from === myHandle) return;

    if (sig.action === "offer") {
      if (typeof showToast === "function") {
        showToast(`Incoming ${sig.mode.toUpperCase()} call from ${sig.from}`);
      }
      this.activeCallId = sig.callId;
      try {
        if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
          this.localStream = await navigator.mediaDevices.getUserMedia({
            audio: true,
            video: sig.mode === "video"
          });
        }
      } catch (_) {}

      this.createPeerConnection(sig.from, sig.callId);
      if (this.peerConnection && sig.sdp) {
        await this.peerConnection.setRemoteDescription(new RTCSessionDescription(sig.sdp));
        const answer = await this.peerConnection.createAnswer();
        await this.peerConnection.setLocalDescription(answer);
        this.broadcastEvent("CALL_SIGNAL", {
          action: "answer",
          callId: sig.callId,
          from: myHandle,
          to: sig.from,
          sdp: answer
        });
      }
    } else if (sig.action === "answer" && this.peerConnection && sig.sdp) {
      await this.peerConnection.setRemoteDescription(new RTCSessionDescription(sig.sdp));
    } else if (sig.action === "ice" && this.peerConnection && sig.candidate) {
      try {
        await this.peerConnection.addIceCandidate(new RTCIceCandidate(sig.candidate));
      } catch (_) {}
    } else if (sig.action === "hangup") {
      this.endWebRTCCall(false);
    }
  },

  endWebRTCCall(notifyPeer = true) {
    if (notifyPeer && this.activeCallId) {
      const myHandle = (typeof AppState !== "undefined" && AppState.profileHandle) ? AppState.profileHandle : "@neon.creator";
      this.broadcastEvent("CALL_SIGNAL", {
        action: "hangup",
        callId: this.activeCallId,
        from: myHandle
      });
    }
    this.activeCallId = null;
    if (this.localStream) {
      this.localStream.getTracks().forEach(t => t.stop());
      this.localStream = null;
    }
    if (this.peerConnection) {
      try { this.peerConnection.close(); } catch (_) {}
      this.peerConnection = null;
    }
  }
};


  async syncAllAppData() {
    if (!this.supabase || !this.isCloudReady) return;
    try {
      const { data: vids } = await this.supabase
        .from("zaygram_videos")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(30);

      if (Array.isArray(vids) && vids.length > 0 && typeof AppState !== "undefined") {
        const mapped = vids.map(row => ({
          id: row.id,
          user: row.author_handle || "@neon.creator",
          caption: row.caption || "",
          sound: row.sound_title || "Original Sound",
          type: row.media_type || "video",
          mediaUrl: row.media_url || null,
          bg: row.bg_gradient || "linear-gradient(160deg, #2a0944 0%, #6a0572 52%, #07050a 95%)",
          filterCss: row.filter_css || "none",
          sticker: row.sticker_badge || "",
          likesCount: Number(row.likes_count || 0),
          sharesCount: Number(row.shares_count || 0),
          locked: Boolean(row.is_locked),
          following: false,
          liked: false,
          saved: false,
          comments: []
        }));
        const localOnly = AppState.videos.filter(v => !mapped.some(m => m.id === v.id));
        AppState.videos = [...mapped, ...localOnly];
        if (typeof renderFeed === "function") renderFeed();
        if (typeof renderProfile === "function") renderProfile();
      }
    } catch (_) {}
  },

  async pushVideoToCloud(videoObj, rawFile = null) {
    if (!this.supabase || !this.isCloudReady || !videoObj) return videoObj;
    try {
      let finalUrl = videoObj.mediaUrl || null;
      if (rawFile && this.supabase.storage) {
        const ext = (rawFile.name && rawFile.name.split(".").pop()) || "webm";
        const path = `posts/${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
        const { error: upErr } = await this.supabase.storage.from("videos").upload(path, rawFile, { upsert: true });
        if (!upErr) {
          const { data: pub } = this.supabase.storage.from("videos").getPublicUrl(path);
          if (pub && pub.publicUrl) finalUrl = pub.publicUrl;
        }
      }
      const { data: inserted } = await this.supabase
        .from("zaygram_videos")
        .insert({
          author_handle: videoObj.user || "@neon.creator",
          caption: videoObj.caption || "",
          sound_title: videoObj.sound || "Original Sound",
          media_url: finalUrl,
          media_type: videoObj.type || "video",
          bg_gradient: videoObj.bg || "linear-gradient(160deg, #2a0944 0%, #6a0572 52%, #07050a 95%)",
          filter_css: videoObj.filterCss || "none",
          sticker_badge: videoObj.sticker || "",
          likes_count: Number(videoObj.likesCount || 0),
          shares_count: Number(videoObj.sharesCount || 0),
          is_locked: Boolean(videoObj.locked)
        })
        .select()
        .single();
      if (inserted && inserted.id) {
        videoObj.id = inserted.id;
        if (finalUrl) videoObj.mediaUrl = finalUrl;
      }
    } catch (_) {}
    return videoObj;
  },

  async recordLedgerEntry(entry) {
    if (!this.supabase || !this.isCloudReady || !entry) return;
    try {
      await this.supabase.from("zaygram_wallet_ledger").insert({
        sender_handle: entry.senderHandle || "@neon.creator",
        recipient_handle: entry.recipientHandle || "@neon.creator",
        entry_type: entry.entryType || "send_coins",
        coins_delta: Number(entry.coinsDelta || 0),
        cash_delta: Number(entry.cashDelta || 0),
        payout_method: entry.payoutMethod || null,
        note: entry.note || null,
        status: entry.status || "completed"
      });
    } catch (_) {}
  }

window.addEventListener("DOMContentLoaded", () => {
  ZaygramRealtimeHub.init();
});
