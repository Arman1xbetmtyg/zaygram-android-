const videoFeed = document.getElementById("videoFeed");

function formatNum(n) {
  if (n >= 1000) return (n / 1000).toFixed(1) + "K";
  return String(n);
}

function renderFeed() {
  const list = AppState.activeTab === "following"
    ? AppState.videos.filter(v => v.following || v.category === "following")
    : AppState.videos;

  if (!list.length) {
    videoFeed.innerHTML = `<div style="height:100%;display:flex;align-items:center;justify-content:center;color:var(--text-muted);font-size:14px;">No videos in this feed yet.</div>`;
    return;
  }

  videoFeed.innerHTML = list.map(v => `
    <article class="video-slide" data-id="${v.id}">
      ${v.mediaUrl
        ? (v.mediaType === "video"
            ? `<video class="video-media" style="filter:${v.filterCss || 'none'}" src="${v.mediaUrl}" autoplay loop muted playsinline></video>`
            : `<img class="video-media" style="filter:${v.filterCss || 'none'}" src="${v.mediaUrl}" alt="Post" />`)
        : `<div class="video-canvas-bg" style="background:${v.gradient};filter:${v.filterCss || 'none'}"></div>`
      }
      <div class="video-vignette"></div>
      ${v.sticker ? `<div class="video-sticker-overlay">${v.sticker}</div>` : ``}

      <div class="glass-action-rail">
        <div class="rail-avatar-wrap" data-action="follow" data-id="${v.id}">
          <div class="rail-avatar">${v.initials}</div>
          ${!v.following ? `<span class="follow-dot">+</span>` : ``}
        </div>

        <div class="rail-item">
          <button class="rail-btn ${v.liked ? "liked" : ""}" data-action="like" data-id="${v.id}" aria-label="Like">
            <svg viewBox="0 0 24 24" class="icon-svg"><path d="M12 20.5s-7.5-4.8-7.5-10.2A4.3 4.3 0 0 1 8.8 6c1.5 0 2.6.8 3.2 1.8C12.6 6.8 13.7 6 15.2 6a4.3 4.3 0 0 1 4.3 4.3c0 5.4-7.5 10.2-7.5 10.2z"/></svg>
          </button>
          <span class="rail-count">${formatNum(v.likesCount || 0)}</span>
        </div>

        <div class="rail-item">
          <button class="rail-btn" data-action="comment" data-id="${v.id}" aria-label="Comment">
            <svg viewBox="0 0 24 24" class="icon-svg"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
          </button>
          <span class="rail-count">${v.comments.length}</span>
        </div>

        <div class="rail-item">
          <button class="rail-btn ${v.saved ? "saved" : ""}" data-action="save" data-id="${v.id}" aria-label="Save">
            <svg viewBox="0 0 24 24" class="icon-svg"><path d="M6 4h12a1 1 0 0 1 1 1v15l-7-4-7 4V5a1 1 0 0 1 1-1z"/></svg>
          </button>
        </div>

        <div class="rail-item">
          <button class="rail-btn ${v.locked ? "locked" : ""}" data-action="lock" data-id="${v.id}" aria-label="Lock">
            <svg viewBox="0 0 24 24" class="icon-svg"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>
          </button>
        </div>

        <div class="rail-item">
          <button class="rail-btn" data-action="gift" data-id="${v.id}" aria-label="Gift">
            <svg viewBox="0 0 24 24" class="icon-svg"><polyline points="20 12 20 22 4 22 4 12"/><rect x="2" y="7" width="20" height="5"/><line x1="12" y1="22" x2="12" y2="7"/><path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z"/><path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"/></svg>
          </button>
        </div>

        <div class="rail-item">
          <button class="rail-btn" data-action="share" data-id="${v.id}" aria-label="Share">
            <svg viewBox="0 0 24 24" class="icon-svg"><path d="M4 17v-1a7 7 0 0 1 7-7h7"/><polyline points="14 5 18 9 14 13"/></svg>
          </button>
          <span class="rail-count">${formatNum(v.sharesCount || 0)}</span>
        </div>
      </div>

      <div class="video-meta">
        <div class="meta-user">${v.user} ${v.locked ? `<span class="glass-chip-badge" style="font-size:10px;padding:2px 7px;">Locked</span>` : ``}</div>
        <p class="meta-caption">${v.caption}</p>
        <div class="meta-sound"><span>&#9835;</span><span>${v.sound}</span></div>
      </div>
    </article>
  `).join("");
}

function openComments(id) {
  AppState.activeCommentVideoId = id;
  const v = AppState.videos.find(x => x.id === id);
  document.getElementById("commentHeaderCount").textContent = `Comments (${v.comments.length})`;
  document.getElementById("commentsList").innerHTML = v.comments.length
    ? v.comments.map(c => `<div class="comment-bubble"><strong>${c.user}</strong>${c.text}</div>`).join("")
    : `<div class="comment-bubble">No comments yet.</div>`;
  openModal("commentsDrawer");
}

function renderDiscover(q = "") {
  const tags = ["#ForYou", "#Following", "#LiveStream", "#GlassUI", "#500Gifts", "#Music", "#Creators"];
  document.getElementById("trendingTags").innerHTML = tags.map(t => `<button class="tag-chip" data-tag="${t.replace('#','')}">${t}</button>`).join("");
  const query = q.toLowerCase();
  const filtered = AppState.videos.filter(v =>
    v.user.toLowerCase().includes(query) ||
    v.caption.toLowerCase().includes(query) ||
    v.sound.toLowerCase().includes(query)
  );
  document.getElementById("discoverGrid").innerHTML = filtered.map(v => `
    <div class="grid-tile" data-jump-video="${v.id}" style="background:${v.gradient}">
      <span>${v.user}</span>
      <small style="color:#ff85cb;font-size:10px;">&#9829; ${formatNum(v.likesCount || 0)}</small>
    </div>
  `).join("");
}

function renderProfile() {
  const me = AppState.users.find(u => u.handle === AppState.profileHandle) || AppState.users[0];
  document.getElementById("profileDisplayName").textContent = AppState.profileHandle;
  document.getElementById("profileBioText").textContent = AppState.profileBio;
  document.getElementById("profileAvatarInitials").textContent = AppState.profileHandle.replace("@", "").slice(0, 2).toUpperCase();
  document.getElementById("statFollowingCount").textContent = formatNum(me ? me.following : 148);
  document.getElementById("statFollowersCount").textContent = formatNum(me ? me.followers : 24800);
  const totalLikes = AppState.videos.reduce((acc, v) => acc + (v.likesCount || 0), 0);
  document.getElementById("statLikesCount").textContent = formatNum(totalLikes);

  let list = AppState.videos;
  if (AppState.profileSubTab === "liked") list = AppState.videos.filter(v => v.liked);
  if (AppState.profileSubTab === "saved") list = AppState.videos.filter(v => v.saved);
  if (AppState.profileSubTab === "locked") list = AppState.videos.filter(v => v.locked);

  document.getElementById("profileGrid").innerHTML = list.length
    ? list.map(v => `<div class="grid-tile" style="background:${v.gradient}"><span>${v.user}</span></div>`).join("")
    : `<div style="grid-column:span 3;text-align:center;color:var(--text-muted);padding:24px;font-size:12.5px;">No videos in this tab.</div>`;
}
