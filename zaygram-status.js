// ============================================================================
// ZAYGRAM COMPLETE STATUS SYSTEM (Stories, Privacy, 24h Expiry, Reactions, DM)
// ============================================================================
const ZaygramStatus = {
  supabase: null,
  statuses: [],
  archivedStatuses: [],
  viewedIds: new Set(JSON.parse(localStorage.getItem("zay_viewed_statuses") || "[]")),
  mutedUserIds: new Set(JSON.parse(localStorage.getItem("zay_muted_users") || "[]")),
  privacy: {
    default_privacy: "everyone",
    selected_user_ids: [],
    hidden_from_user_ids: [],
    blocked_user_ids: [],
    allow_replies: true,
    allow_sharing: true,
    auto_archive: true
  },
  composerType: "photo",
  composerGradient: "linear-gradient(135deg, #ff2a9d, #6c1ce0, #060409)",
  composerStickers: [],
  composerFile: null,
  viewerGroups: [],
  activeGroupIdx: 0,
  activeItemIdx: 0,
  progressTimer: null,
  progressValue: 0,
  isPaused: false,

  GRADIENTS: [
    "linear-gradient(135deg, #ff2a9d, #6c1ce0, #060409)",
    "linear-gradient(135deg, #9b30ff, #1d092b, #ff2a9d)",
    "linear-gradient(135deg, #ec4899, #8b5cf6, #111827)",
    "linear-gradient(135deg, #f43f5e, #7e22ce, #090510)",
    "linear-gradient(135deg, #c026d3, #4c1d95, #030205)"
  ],

  STICKERS: ["🔥 Hot", "❤️ Love", "😍 Vibes", "📍 Live Here", "🎵 Music", "✨ VIP", "😂 LOL", "🚀 ZAYGRAM"],

  async init(supabaseClient = null) {
    this.supabase = supabaseClient || window.supabaseClient || null;
    this.seedInitialDemoIfEmpty();
    this.renderStatusBar();

    if (!this.supabase) return;

    await Promise.all([
      this.loadStatuses(),
      this.loadPrivacySettings(),
      this.loadMutedUsers()
    ]);

    this.subscribeRealtimeStatuses();
    // Trigger expired status cleanup
    this.supabase.rpc("cleanup_expired_statuses").catch(() => {});
  },

  seedInitialDemoIfEmpty() {
    const saved = JSON.parse(localStorage.getItem("zaygram_statuses_cache") || "[]");
    const now = Date.now();
    const valid = saved.filter(s => new Date(s.expires_at).getTime() > now && !s.is_archived);
    if (valid.length) {
      this.statuses = valid;
    } else {
      this.statuses = [];
    }
  },

  saveCache() {
    localStorage.setItem("zaygram_statuses_cache", JSON.stringify(this.statuses));
    localStorage.setItem("zay_viewed_statuses", JSON.stringify([...this.viewedIds]));
    localStorage.setItem("zay_muted_users", JSON.stringify([...this.mutedUserIds]));
  },

  async loadStatuses() {
    if (!this.supabase) return;
    const nowIso = new Date().toISOString();
    const { data, error } = await this.supabase
      .from("statuses")
      .select("*")
      .eq("is_archived", false)
      .gt("expires_at", nowIso)
      .order("created_at", { ascending: true });

    if (!error && data) {
      this.statuses = data;
      this.saveCache();
      this.renderStatusBar();
    }
  },

  async loadPrivacySettings() {
    if (!this.supabase) return;
    const { data: { user } } = await this.supabase.auth.getUser();
    if (!user) return;
    const { data } = await this.supabase
      .from("status_privacy")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle();
    if (data) this.privacy = { ...this.privacy, ...data };
  },

  async loadMutedUsers() {
    if (!this.supabase) return;
    const { data: { user } } = await this.supabase.auth.getUser();
    if (!user) return;
    const { data } = await this.supabase
      .from("status_mutes")
      .select("muted_user_id")
      .eq("user_id", user.id);
    if (data) {
      this.mutedUserIds = new Set(data.map(r => r.muted_user_id));
      this.saveCache();
    }
  },

  subscribeRealtimeStatuses() {
    if (!this.supabase) return;
    this.supabase
      .channel("zaygram-statuses-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "statuses" }, async (payload) => {
        await this.loadStatuses();
        if (payload.eventType === "INSERT" && payload.new) {
          const authorId = payload.new.user_id;
          if (!this.mutedUserIds.has(authorId) && typeof addNotification === "function") {
            addNotification("status", `${payload.new.author_handle} posted a new Status`);
          }
        }
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "status_reactions" }, (payload) => {
        if (payload.new && typeof addNotification === "function") {
          addNotification("reaction", `${payload.new.user_handle} reacted ${this.reactionEmoji(payload.new.reaction_type)} to your Status`);
        }
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "status_replies" }, (payload) => {
        if (payload.new && typeof addNotification === "function") {
          addNotification("reply", `${payload.new.sender_handle} replied to your Status: "${payload.new.message_text}"`);
        }
      })
      .subscribe();
  },

  reactionEmoji(type) {
    return { love: "❤️", funny: "😂", fire: "🔥", heart_eyes: "😍", like: "👍" }[type] || "❤️";
  },

  getMyHandle() {
    return (typeof AppState !== "undefined" && AppState.profileHandle) ? AppState.profileHandle : "@zaygram_user";
  },

  groupStatusesByUser() {
    const myHandle = this.getMyHandle();
    const map = new Map();

    for (const st of this.statuses) {
      if (new Date(st.expires_at).getTime() <= Date.now()) continue;
      const key = st.user_id || st.author_handle;
      if (!map.has(key)) {
        map.set(key, {
          userId: key,
          handle: st.author_handle,
          isMine: st.author_handle === myHandle,
          items: []
        });
      }
      map.get(key).items.push(st);
    }

    const groups = Array.from(map.values());
    const mine = groups.find(g => g.isMine) || null;
    const others = groups.filter(g => !g.isMine);

    const recent = [];
    const viewed = [];
    const muted = [];

    for (const g of others) {
      const hasUnviewed = g.items.some(i => !this.viewedIds.has(i.id));
      g.hasUnviewed = hasUnviewed;
      g.isMuted = this.mutedUserIds.has(g.userId);
      if (g.isMuted) muted.push(g);
      else if (hasUnviewed) recent.push(g);
      else viewed.push(g);
    }

    return { mine, recent, viewed, muted };
  },

  renderStatusBar() {
    const rail = document.getElementById("zayStatusRail");
    if (!rail) return;

    const { mine, recent, viewed, muted } = this.groupStatusesByUser();
    const myHandle = this.getMyHandle();
    const myInit = myHandle.replace("@", "").slice(0, 2).toUpperCase() || "ME";

    let html = `
      <div class="status-avatar-item" onclick="${mine ? `ZaygramStatus.openViewerByUser('${mine.userId}')` : `ZaygramStatus.openComposer()`}">
        <div class="status-ring ${mine ? (mine.items.some(i => !this.viewedIds.has(i.id)) ? "" : "viewed") : "my-empty"}">
          <div class="status-avatar-core">${myInit}</div>
          <span class="my-status-plus" onclick="event.stopPropagation(); ZaygramStatus.openComposer()">+</span>
        </div>
        <span class="status-label">My Status</span>
      </div>
    `;

    const renderGroup = (g, stateClass) => {
      const init = g.handle.replace("@", "").slice(0, 2).toUpperCase();
      const unreadCount = g.items.filter(i => !this.viewedIds.has(i.id)).length;
      return `
        <div class="status-avatar-item" onclick="ZaygramStatus.openViewerByUser('${g.userId}')">
          <div class="status-ring ${stateClass}">
            <div class="status-avatar-core">${init}</div>
            ${unreadCount > 0 && stateClass !== "muted" ? `<span class="status-unread-pill">${unreadCount}</span>` : ""}
          </div>
          <span class="status-label ${stateClass === "muted" ? "muted-lbl" : ""}">${g.handle}</span>
        </div>
      `;
    };

    html += recent.map(g => renderGroup(g, "")).join("");
    html += viewed.map(g => renderGroup(g, "viewed")).join("");
    html += muted.map(g => renderGroup(g, "muted")).join("");

    rail.innerHTML = html;
    this.renderFriendsProfileStatusRail();
    this.renderFriendsTabView();
  },

  // ==========================================================================
  // STATUS COMPOSER (Photo, Video, Text, Music, Camera, Gallery, Stickers)
  // ==========================================================================
  openComposer(defaultType = "photo") {
    this.composerType = defaultType;
    this.composerStickers = [];
    this.composerFile = null;
    this.renderComposerForm();
    openModal("statusComposerModal");
  },

  setComposerType(type) {
    this.composerType = type;
    this.renderComposerForm();
  },

  toggleSticker(sticker) {
    const idx = this.composerStickers.indexOf(sticker);
    if (idx >= 0) this.composerStickers.splice(idx, 1);
    else this.composerStickers.push(sticker);
    this.renderComposerForm();
  },

  setGradient(grad) {
    this.composerGradient = grad;
    this.renderComposerForm();
  },

  handleMediaFileSelect(input) {
    const file = input.files?.[0];
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      return showToast("File exceeds 25MB limit");
    }
    this.composerFile = file;
    const preview = document.getElementById("statusComposerPreview");
    if (preview) {
      const url = URL.createObjectURL(file);
      if (file.type.startsWith("video/")) {
        preview.innerHTML = `<video src="${url}" autoplay muted loop playsinline style="width:100%;height:100%;object-fit:cover;"></video>`;
      } else {
        preview.innerHTML = `<img src="${url}" style="width:100%;height:100%;object-fit:cover;" />`;
      }
    }
  },

  handleProfileAvatarClick() {
    const { mine } = this.groupStatusesByUser();
    if (mine && mine.items && mine.items.length) {
      this.openViewerByUser(mine.userId);
    } else {
      this.openComposer();
    }
  },

  renderFriendsProfileStatusRail() {
    const rail = document.getElementById("zayFriendsProfileStatusRail");
    if (!rail) return;

    const { mine, recent, viewed, muted } = this.groupStatusesByUser();
    const myHandle = this.getMyHandle();
    const myInit = myHandle.replace("@", "").slice(0, 2).toUpperCase() || "ME";

    let html = `
      <div class="status-avatar-item" onclick="ZaygramStatus.openComposer()">
        <div class="status-ring ${mine ? "" : "my-empty"}">
          <div class="status-avatar-core">${myInit}</div>
          <span class="my-status-plus">+</span>
        </div>
        <span class="status-label">Add Status</span>
      </div>
    `;

    const friends = [...recent, ...viewed, ...muted];
    html += friends.map(g => {
      const init = g.handle.replace("@", "").slice(0, 2).toUpperCase();
      const ringCls = g.isMuted ? "muted" : (g.hasUnviewed ? "" : "viewed");
      return `
        <div class="status-avatar-item" onclick="ZaygramStatus.openViewerByUser('${g.userId}')">
          <div class="status-ring ${ringCls}">
            <div class="status-avatar-core">${init}</div>
          </div>
          <span class="status-label ${g.isMuted ? "muted-lbl" : ""}">${g.handle}</span>
        </div>
      `;
    }).join("");

    rail.innerHTML = html;
  },

  renderFriendsTabView() {
    const rail = document.getElementById("zayFriendsTabStatusRail");
    const listEl = document.getElementById("zayFriendsListContainer");
    const { mine, recent, viewed, muted } = this.groupStatusesByUser();
    const myHandle = this.getMyHandle();
    const myInit = myHandle.replace("@", "").slice(0, 2).toUpperCase() || "ME";

    if (rail) {
      let rHtml = `
        <div class="status-avatar-item" onclick="ZaygramStatus.openComposer()">
          <div class="status-ring ${mine ? "" : "my-empty"}">
            <div class="status-avatar-core">${myInit}</div>
            <span class="my-status-plus">+</span>
          </div>
          <span class="status-label">Add Status</span>
        </div>
      `;
      const allGroups = [...recent, ...viewed, ...muted];
      rHtml += allGroups.map(g => {
        const init = g.handle.replace("@", "").slice(0, 2).toUpperCase();
        const ringCls = g.isMuted ? "muted" : (g.hasUnviewed ? "" : "viewed");
        return `
          <div class="status-avatar-item" onclick="ZaygramStatus.openViewerByUser('${g.userId}')">
            <div class="status-ring ${ringCls}">
              <div class="status-avatar-core">${init}</div>
            </div>
            <span class="status-label ${g.isMuted ? "muted-lbl" : ""}">${g.handle}</span>
          </div>
        `;
      }).join("");
      rail.innerHTML = rHtml;
    }

    if (listEl) {
      const friends = (typeof AppState !== "undefined" && Array.isArray(AppState.chatThreads))
        ? AppState.chatThreads
        : [];
      const activeByHandle = new Map();
      [...recent, ...viewed, ...muted].forEach(g => activeByHandle.set(g.handle, g));

      listEl.innerHTML = friends.map(f => {
        const stGroup = activeByHandle.get(f.user);
        const ringCls = stGroup ? (stGroup.isMuted ? "muted" : (stGroup.hasUnviewed ? "" : "viewed")) : "my-empty";
        return `
          <div class="thread-card" style="margin-bottom:8px;">
            <div class="thread-left" style="cursor:pointer;" onclick="${stGroup ? `ZaygramStatus.openViewerByUser('${stGroup.userId}')` : `openDirectChat('${f.id}')`}">
              <div class="status-ring ${ringCls}" style="width:46px;height:46px;">
                <div class="status-avatar-core" style="font-size:12px;">${f.initials}</div>
              </div>
              <div class="thread-info">
                <strong>${f.user}</strong>
                <small>${stGroup ? `${stGroup.items.length} active status • Tap to view` : f.lastMsg}</small>
              </div>
            </div>
            <button type="button" class="glass-pill-mini" onclick="openDirectChat('${f.id}')">Chat</button>
          </div>
        `;
      }).join("");
    }
  },

  renderComposerForm() {
    document.querySelectorAll("[data-stype]").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.stype === this.composerType);
    });

    const mediaRow = document.getElementById("statusMediaUploadRow");
    const textRow = document.getElementById("statusTextConfigRow");
    const musicRow = document.getElementById("statusMusicConfigRow");
    const preview = document.getElementById("statusComposerPreview");

    if (mediaRow) mediaRow.style.display = ["photo", "video"].includes(this.composerType) ? "block" : "none";
    if (textRow) textRow.style.display = this.composerType === "text" ? "block" : "none";
    if (musicRow) musicRow.style.display = this.composerType === "music" ? "block" : "none";

    if (preview && !this.composerFile) {
      preview.style.background = this.composerGradient;
      preview.innerHTML = `
        <div style="text-align:center; padding:14px;">
          <div style="font-size:28px; margin-bottom:6px;">
            ${this.composerType === "photo" ? "📸" : this.composerType === "video" ? "🎬" : this.composerType === "music" ? "🎵" : "✍️"}
          </div>
          <small style="color:rgba(255,255,255,0.85);">
            ${this.composerType === "text" ? "Type your text status below" : this.composerType === "music" ? "Add song title & artist below" : "Upload from Camera or Gallery"}
          </small>
        </div>
      `;
    }

    const gradBox = document.getElementById("statusGradientSwatches");
    if (gradBox) {
      gradBox.innerHTML = this.GRADIENTS.map(g => `
        <div class="grad-swatch ${this.composerGradient === g ? "active" : ""}"
             style="background:${g};"
             onclick="ZaygramStatus.setGradient('${g}')"></div>
      `).join("");
    }

    const stickerBox = document.getElementById("statusStickerPicker");
    if (stickerBox) {
      stickerBox.innerHTML = this.STICKERS.map(st => `
        <button type="button" class="sticker-chip-btn ${this.composerStickers.includes(st) ? "selected" : ""}"
                onclick="ZaygramStatus.toggleSticker('${st}')">${st}</button>
      `).join("");
    }
  },

  async publishStatus(e) {
    if (e) e.preventDefault();

    const caption = document.getElementById("statusCaptionInput")?.value?.trim() || "";
    const textContent = document.getElementById("statusTextContentInput")?.value?.trim() || "";
    const musicTitle = document.getElementById("statusMusicTitleInput")?.value?.trim() || "";
    const musicArtist = document.getElementById("statusMusicArtistInput")?.value?.trim() || "";
    const locationName = document.getElementById("statusLocationInput")?.value?.trim() || "";
    const linkUrl = document.getElementById("statusLinkInput")?.value?.trim() || "";
    const privacyMode = document.getElementById("statusPrivacySelect")?.value || this.privacy.default_privacy;

    if (["photo", "video"].includes(this.composerType) && !this.composerFile) {
      return showToast("Please capture or choose a photo/video first");
    }
    if (this.composerType === "text" && !textContent) {
      return showToast("Enter text for your Text Status");
    }
    if (this.composerType === "music" && !musicTitle) {
      return showToast("Enter song name for Music Status");
    }

    let uploadedUrl = null;
    let userId = "local-user";

    if (this.supabase) {
      const { data: { user } } = await this.supabase.auth.getUser();
      if (!user) {
        return showToast("Sign in with Supabase Auth to publish Status to cloud");
      }
      userId = user.id;

      if (this.composerFile) {
        const ext = this.composerFile.name.split(".").pop() || "bin";
        const path = `${user.id}/${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`;
        showToast("Uploading status media...");
        const { error: upErr } = await this.supabase.storage
          .from("status-media")
          .upload(path, this.composerFile, { contentType: this.composerFile.type, upsert: false });

        if (upErr) return showToast("Upload failed: " + upErr.message);

        const { data: pubData } = this.supabase.storage.from("status-media").getPublicUrl(path);
        uploadedUrl = pubData.publicUrl;
      }

      const payload = {
        user_id: user.id,
        author_handle: this.getMyHandle(),
        media_type: this.composerType,
        media_url: uploadedUrl,
        caption,
        text_content: textContent,
        bg_gradient: this.composerGradient,
        music_title: musicTitle,
        music_artist: musicArtist,
        location_name: locationName,
        link_url: linkUrl,
        stickers: this.composerStickers,
        privacy_mode: privacyMode,
        allowed_user_ids: this.privacy.selected_user_ids || [],
        excluded_user_ids: this.privacy.hidden_from_user_ids || []
      };

      const { data: inserted, error: insErr } = await this.supabase
        .from("statuses")
        .insert(payload)
        .select("*")
        .single();

      if (insErr) return showToast(insErr.message);
      this.statuses.push(inserted);
      this.saveCache();
      this.renderStatusBar();
      closeModal("statusComposerModal");
      showToast("Status published! Live for 24 hours.");
    } else {
      return showToast("Connect Supabase Backend to publish real-time Statuses.");
    }
  },

  // ==========================================================================
  // FULL-SCREEN STATUS VIEWER (Progress, Pause/Resume, Next/Prev, Views)
  // ==========================================================================
  openViewerByUser(userId) {
    const { mine, recent, viewed, muted } = this.groupStatusesByUser();
    this.viewerGroups = [...(mine ? [mine] : []), ...recent, ...viewed, ...muted];
    const idx = this.viewerGroups.findIndex(g => g.userId === userId);
    if (idx < 0) return;

    this.activeGroupIdx = idx;
    const firstUnviewed = this.viewerGroups[idx].items.findIndex(i => !this.viewedIds.has(i.id));
    this.activeItemIdx = firstUnviewed >= 0 ? firstUnviewed : 0;

    document.getElementById("zayStatusViewer").classList.add("open");
    this.renderCurrentSlide();
  },

  closeViewer() {
    clearInterval(this.progressTimer);
    document.getElementById("zayStatusViewer").classList.remove("open");
    this.renderStatusBar();
  },

  renderCurrentSlide() {
    clearInterval(this.progressTimer);
    this.isPaused = false;
    this.progressValue = 0;

    const group = this.viewerGroups[this.activeGroupIdx];
    if (!group) return this.closeViewer();
    const item = group.items[this.activeItemIdx];
    if (!item) return this.nextSlide();

    // Record view once (prevent duplicate views)
    if (!this.viewedIds.has(item.id)) {
      this.viewedIds.add(item.id);
      this.saveCache();
      if (this.supabase) {
        this.supabase.rpc("record_status_view", {
          p_status_id: item.id,
          p_viewer_handle: this.getMyHandle()
        }).then(({ data }) => {
          if (data?.views_count !== undefined) item.views_count = data.views_count;
        });
      }
    }

    // Progress bars
    const barsEl = document.getElementById("statusProgressBars");
    barsEl.innerHTML = group.items.map((_, i) => `
      <div class="status-seg-track">
        <div class="status-seg-fill" id="stSeg_${i}" style="width:${i < this.activeItemIdx ? "100%" : "0%"};"></div>
      </div>
    `).join("");

    // Header
    const ageMins = Math.max(1, Math.floor((Date.now() - new Date(item.created_at).getTime()) / 60000));
    const timeAgo = ageMins < 60 ? `${ageMins}m ago` : `${Math.floor(ageMins / 60)}h ago`;
    const isMuted = this.mutedUserIds.has(group.userId);

    document.getElementById("statusViewerHeader").innerHTML = `
      <div class="status-author-meta">
        <div class="status-avatar-core" style="width:36px;height:36px;">${group.handle.replace("@", "").slice(0, 2).toUpperCase()}</div>
        <div>
          <strong style="font-size:13px;">${group.handle}</strong>
          <div style="font-size:11px; color:rgba(255,255,255,0.7);">${timeAgo} • ${item.privacy_mode}</div>
        </div>
      </div>
      <div class="status-header-actions">
        <button type="button" class="glass-pill-mini" onclick="ZaygramStatus.togglePause()">${this.isPaused ? "▶" : "❚❚"}</button>
        ${group.isMine ? `
          <button type="button" class="glass-pill-mini" onclick="ZaygramStatus.openViewersList('${item.id}')">👁 ${item.views_count || 0}</button>
          <button type="button" class="glass-pill-mini" style="background:#dc2626;" onclick="ZaygramStatus.deleteStatus('${item.id}')">🗑</button>
        ` : `
          <button type="button" class="glass-pill-mini" onclick="ZaygramStatus.toggleMuteUser('${group.userId}')">${isMuted ? "Unmute" : "Mute"}</button>
        `}
        ${item.media_url ? `<a href="${item.media_url}" download class="glass-pill-mini" style="text-decoration:none;color:#fff;">⬇</a>` : ""}
        <button type="button" class="glass-icon-close" onclick="ZaygramStatus.closeViewer()">&times;</button>
      </div>
    `;

    // Stage content
    const stageEl = document.getElementById("statusStageContent");
    if (item.media_type === "photo" && item.media_url) {
      stageEl.innerHTML = `<img src="${item.media_url}" alt="Status" />`;
    } else if (item.media_type === "video" && item.media_url) {
      stageEl.innerHTML = `<video id="activeStatusVideo" src="${item.media_url}" autoplay playsinline></video>`;
    } else if (item.media_type === "music") {
      stageEl.innerHTML = `
        <div class="status-text-canvas" style="background:${item.bg_gradient};">
          <div style="font-size:52px; margin-bottom:12px;">🎵</div>
          <div style="font-size:20px;">${item.music_title}</div>
          <div style="font-size:14px; color:#ff85cb; margin-top:4px;">${item.music_artist || "ZAYGRAM Audio"}</div>
        </div>
      `;
    } else {
      stageEl.innerHTML = `
        <div class="status-text-canvas" style="background:${item.bg_gradient};">
          ${item.text_content || item.caption || ""}
        </div>
      `;
    }

    // Overlays: Stickers, Location, Link, Caption
    const stickersHtml = (item.stickers || []).map(s => `<span class="status-sticker-chip">${s}</span>`).join(" ");
    const locHtml = item.location_name ? `<span class="status-sticker-chip">📍 ${item.location_name}</span>` : "";
    const linkHtml = item.link_url ? `<a href="${item.link_url}" target="_blank" rel="noopener" class="status-sticker-chip" style="color:#ff85cb; text-decoration:none;">🔗 ${item.link_url}</a>` : "";

    document.getElementById("statusOverlaysLayer").innerHTML = `
      <div style="display:flex; flex-wrap:wrap; gap:6px;">${stickersHtml}${locHtml}${linkHtml}</div>
      ${item.caption && item.media_type !== "text" ? `<div class="status-caption-text">${item.caption}</div>` : ""}
    `;

    // Hide reply footer on own status
    const footerEl = document.getElementById("statusViewerFooter");
    if (footerEl) footerEl.style.display = group.isMine ? "none" : "block";

    // Start 6-second auto progress
    const durationMs = item.media_type === "video" ? 12000 : 6000;
    const step = 100 / (durationMs / 60);
    this.progressTimer = setInterval(() => {
      if (this.isPaused) return;
      this.progressValue += step;
      const bar = document.getElementById(`stSeg_${this.activeItemIdx}`);
      if (bar) bar.style.width = `${Math.min(100, this.progressValue)}%`;
      if (this.progressValue >= 100) {
        this.nextSlide();
      }
    }, 60);
  },

  togglePause() {
    this.isPaused = !this.isPaused;
    const vid = document.getElementById("activeStatusVideo");
    if (vid) {
      if (this.isPaused) vid.pause();
      else vid.play();
    }
  },

  nextSlide() {
    const group = this.viewerGroups[this.activeGroupIdx];
    if (!group) return this.closeViewer();
    if (this.activeItemIdx + 1 < group.items.length) {
      this.activeItemIdx++;
      this.renderCurrentSlide();
    } else if (this.activeGroupIdx + 1 < this.viewerGroups.length) {
      this.activeGroupIdx++;
      this.activeItemIdx = 0;
      this.renderCurrentSlide();
    } else {
      this.closeViewer();
    }
  },

  prevSlide() {
    if (this.activeItemIdx > 0) {
      this.activeItemIdx--;
      this.renderCurrentSlide();
    } else if (this.activeGroupIdx > 0) {
      this.activeGroupIdx--;
      const prevGroup = this.viewerGroups[this.activeGroupIdx];
      this.activeItemIdx = Math.max(0, prevGroup.items.length - 1);
      this.renderCurrentSlide();
    } else {
      this.progressValue = 0;
    }
  },

  // ==========================================================================
  // INTERACTIONS: REACTIONS, LIKE, REPLY TO DM, SHARE, VIEWERS LIST, DELETE
  // ==========================================================================
  async sendReaction(type) {
    const group = this.viewerGroups[this.activeGroupIdx];
    const item = group?.items[this.activeItemIdx];
    if (!item || !this.supabase) return;

    const { error } = await this.supabase.rpc("react_to_status", {
      p_status_id: item.id,
      p_reaction_type: type,
      p_user_handle: this.getMyHandle()
    });
    if (error) return showToast(error.message);
    showToast(`Sent ${this.reactionEmoji(type)} reaction`);
  },

  async sendReply(e) {
    if (e) e.preventDefault();
    const input = document.getElementById("statusReplyInput");
    const text = input?.value?.trim();
    if (!text) return;

    const group = this.viewerGroups[this.activeGroupIdx];
    const item = group?.items[this.activeItemIdx];
    if (!item || !this.supabase) return;

    const { error } = await this.supabase.rpc("reply_to_status", {
      p_status_id: item.id,
      p_message_text: text,
      p_sender_handle: this.getMyHandle()
    });
    if (error) return showToast(error.message);

    // Also route into AppState private messages thread
    if (typeof AppState !== "undefined" && Array.isArray(AppState.chatThreads)) {
      let thread = AppState.chatThreads.find(t => t.user === group.handle);
      if (!thread) {
        thread = {
          id: "c" + Date.now(),
          user: group.handle,
          initials: group.handle.replace("@", "").slice(0, 2).toUpperCase(),
          lastMsg: text,
          messages: []
        };
        AppState.chatThreads.unshift(thread);
      }
      thread.lastMsg = `Replied to status: ${text}`;
      thread.messages.push({ from: "me", text: `[Status Reply] ${text}` });
      if (typeof persistState === "function") persistState();
    }

    input.value = "";
    showToast(`Reply sent to ${group.handle}'s DM!`);
  },

  shareCurrentStatus() {
    const group = this.viewerGroups[this.activeGroupIdx];
    const item = group?.items[this.activeItemIdx];
    if (!item) return;
    const shareText = `Check out ${group.handle}'s Status on ZAYGRAM!`;
    if (navigator.share) {
      navigator.share({ title: "ZAYGRAM Status", text: shareText, url: item.media_url || window.location.href }).catch(() => {});
    } else {
      navigator.clipboard?.writeText(item.media_url || window.location.href);
      showToast("Status link copied to share with friends!");
    }
  },

  async openViewersList(statusId) {
    this.isPaused = true;
    const listEl = document.getElementById("statusViewersListBody");
    if (!listEl) return;

    if (!this.supabase) {
      listEl.innerHTML = "<small>Connect Supabase to inspect real-time viewers.</small>";
    } else {
      const [{ data: views }, { data: reacts }] = await Promise.all([
        this.supabase.from("status_views").select("*").eq("status_id", statusId).order("viewed_at", { ascending: false }),
        this.supabase.from("status_reactions").select("*").eq("status_id", statusId)
      ]);

      listEl.innerHTML = (views && views.length) ? views.map(v => {
        const userReacts = (reacts || []).filter(r => r.user_id === v.viewer_id)
          .map(r => this.reactionEmoji(r.reaction_type)).join(" ");
        return `
          <div class="tx-item">
            <span><strong>${v.viewer_handle}</strong> <small style="color:var(--text-muted);">${new Date(v.viewed_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</small></span>
            <span>${userReacts || "👁 Viewed"}</span>
          </div>
        `;
      }).join("") : `<small style="color:var(--text-muted);">No viewers yet.</small>`;
    }

    openModal("statusViewersModal");
  },

  async deleteStatus(statusId) {
    if (!this.supabase) return;
    const { error } = await this.supabase.from("statuses").delete().eq("id", statusId);
    if (error) return showToast(error.message);
    this.statuses = this.statuses.filter(s => s.id !== statusId);
    this.saveCache();
    showToast("Status deleted");
    this.closeViewer();
  },

  async toggleMuteUser(targetUserId) {
    if (!this.supabase) return;
    const { data: { user } } = await this.supabase.auth.getUser();
    if (!user) return;

    if (this.mutedUserIds.has(targetUserId)) {
      await this.supabase.from("status_mutes").delete().eq("user_id", user.id).eq("muted_user_id", targetUserId);
      this.mutedUserIds.delete(targetUserId);
      showToast("Status updates unmuted");
    } else {
      await this.supabase.from("status_mutes").insert({ user_id: user.id, muted_user_id: targetUserId });
      this.mutedUserIds.add(targetUserId);
      showToast("Status updates muted");
    }
    this.saveCache();
    this.closeViewer();
  },

  // ==========================================================================
  // PRIVACY SETTINGS & 24H ARCHIVE MODAL
  // ==========================================================================
  async openPrivacyAndArchiveModal() {
    await this.loadPrivacySettings();
    const sel = document.getElementById("privacyDefaultSelect");
    const archChk = document.getElementById("privacyAutoArchiveChk");
    const repChk = document.getElementById("privacyAllowRepliesChk");
    if (sel) sel.value = this.privacy.default_privacy;
    if (archChk) archChk.checked = Boolean(this.privacy.auto_archive);
    if (repChk) repChk.checked = Boolean(this.privacy.allow_replies);

    await this.loadArchiveList();
    openModal("statusPrivacyArchiveModal");
  },

  async savePrivacySettings(e) {
    if (e) e.preventDefault();
    if (!this.supabase) return showToast("Connect Supabase to save privacy settings");
    const { data: { user } } = await this.supabase.auth.getUser();
    if (!user) return showToast("Sign in required");

    const default_privacy = document.getElementById("privacyDefaultSelect").value;
    const auto_archive = document.getElementById("privacyAutoArchiveChk").checked;
    const allow_replies = document.getElementById("privacyAllowRepliesChk").checked;

    const { error } = await this.supabase.from("status_privacy").upsert({
      user_id: user.id,
      default_privacy,
      auto_archive,
      allow_replies,
      updated_at: new Date().toISOString()
    });

    if (error) return showToast(error.message);
    this.privacy = { ...this.privacy, default_privacy, auto_archive, allow_replies };
    showToast("Status privacy settings saved!");
  },

  async loadArchiveList() {
    const box = document.getElementById("statusArchiveGrid");
    if (!box || !this.supabase) return;
    const { data: { user } } = await this.supabase.auth.getUser();
    if (!user) return;

    const { data } = await this.supabase
      .from("statuses")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(30);

    box.innerHTML = (data && data.length) ? data.map(s => `
      <div class="tx-item">
        <div>
          <strong>${s.media_type.toUpperCase()}</strong> • <small>${new Date(s.created_at).toLocaleDateString()}</small><br/>
          <small style="color:var(--text-muted);">${s.caption || s.text_content || s.music_title || "Media Status"}</small>
        </div>
        <span class="status-badge ${s.is_archived ? "status-expired" : "status-paid"}">
          ${s.is_archived ? "Archived" : "Active"}
        </span>
      </div>
    `).join("") : `<small style="color:var(--text-muted);">No status history yet.</small>`;
  }
};

window.addEventListener("DOMContentLoaded", () => {
  ZaygramStatus.init(window.supabaseClient || null);
});
