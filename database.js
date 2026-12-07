const DB_STORAGE_KEY = "pulsevibe_db_v3";
const FB_URL_KEY = "pulsevibe_firebase_url";

const PulseDB = {
  firebaseDb: null,
  isCloudConnected: false,

  init(defaultState) {
    const savedUrl = localStorage.getItem(FB_URL_KEY);
    if (savedUrl) {
      this.connectFirebase(savedUrl);
    }

    const raw = localStorage.getItem(DB_STORAGE_KEY);
    if (!raw) {
      this.saveAll(defaultState);
      return defaultState;
    }
    try {
      const parsed = JSON.parse(raw);
      return { ...defaultState, ...parsed };
    } catch (e) {
      return defaultState;
    }
  },

  connectFirebase(databaseURL) {
    if (!databaseURL || typeof firebase === "undefined") return false;
    try {
      if (!firebase.apps.length) {
        firebase.initializeApp({ databaseURL });
      }
      this.firebaseDb = firebase.database();
      this.isCloudConnected = true;
      localStorage.setItem(FB_URL_KEY, databaseURL);

      const badge = document.getElementById("dbStatusBadge");
      if (badge) badge.textContent = "Cloud DB Live";
      return true;
    } catch (err) {
      console.warn("Firebase connection failed, using local DB:", err);
      return false;
    }
  },

  saveAll(state) {
    const cleanVideos = state.videos.map(v => ({
      ...v,
      mediaUrl: v.mediaUrl && v.mediaUrl.startsWith("blob:") ? null : v.mediaUrl
    }));

    const payload = {
      videos: cleanVideos,
      coinBalance: state.coinBalance,
      creatorDiamonds: state.creatorDiamonds,
      cashBalance: state.cashBalance,
      transactions: state.transactions,
      withdrawals: state.withdrawals,
      chatThreads: state.chatThreads,
      notifications: state.notifications,
      users: state.users,
      currentUser: state.currentUser,
      profileHandle: state.profileHandle,
      profileBio: state.profileBio,
      securitySettings: state.securitySettings,
      auditLogs: state.auditLogs
    };

    localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(payload));

    if (this.isCloudConnected && this.firebaseDb) {
      this.firebaseDb.ref("pulsevibe_state_v3").set(payload).catch(() => {});
    }
  },

  listenCloudUpdates(onRemoteUpdate) {
    if (!this.isCloudConnected || !this.firebaseDb) return;
    this.firebaseDb.ref("pulsevibe_state_v3").on("value", (snapshot) => {
      const val = snapshot.val();
      if (val && typeof onRemoteUpdate === "function") {
        onRemoteUpdate(val);
      }
    });
  }
};
