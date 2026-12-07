let callInterval = null;
let uploadedMediaUrl = null;
let uploadedMediaType = null;
let isRecording = false;

function renderInbox() {
  document.getElementById("chatThreads").innerHTML = AppState.chatThreads.map(t => `
    <div class="thread-card" data-chat="${t.id}">
      <div class="thread-left">
        <div class="thread-avatar">${t.initials}</div>
        <div class="thread-info">
          <strong>${t.user}</strong>
          <small>${t.lastMsg}</small>
        </div>
      </div>
      <div class="thread-call-btns">
        <button class="glass-circle-btn sm-btn" data-quickcall="VOICE CALL" data-peer="${t.user}" data-init="${t.initials}" aria-label="Voice Call">&#128222;</button>
        <button class="glass-circle-btn sm-btn" data-quickcall="VIDEO CALL" data-peer="${t.user}" data-init="${t.initials}" aria-label="Video Call">&#127909;</button>
      </div>
    </div>
  `).join("");
}

function openDirectChat(id) {
  AppState.activeChatId = id;
  const thread = AppState.chatThreads.find(t => t.id === id);
  document.getElementById("chatPeerName").textContent = thread.user;
  document.getElementById("dmMessages").innerHTML = thread.messages.map(m => `
    <div class="dm-bubble ${m.from === "me" ? "me" : ""}">${m.text}</div>
  `).join("");
  openModal("directChatModal");
}

function launchCall(type, peer, initials) {
  document.getElementById("callTypeLabel").textContent = type;
  document.getElementById("callPeerTitle").textContent = peer;
  document.getElementById("callPeerInitials").textContent = initials;
  document.getElementById("callTimerText").textContent = "Ringing...";
  openModal("callOverlayModal");
  let sec = 0;
  clearInterval(callInterval);
  setTimeout(() => {
    callInterval = setInterval(() => {
      sec++;
      const m = String(Math.floor(sec / 60)).padStart(2, "0");
      const s = String(sec % 60).padStart(2, "0");
      document.getElementById("callTimerText").textContent = `Connected • ${m}:${s}`;
    }, 1000);
  }, 1200);
}
