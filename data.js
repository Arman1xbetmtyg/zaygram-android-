const INITIAL_VIDEOS = [
  {
    id: "v1",
    category: "foryou",
    user: "@aura.visuals",
    initials: "AV",
    caption: "Midnight neon glass reflections #foryou #cyberpunk #pinkpurple",
    sound: "Synthwave Drift — Luna",
    gradient: "radial-gradient(circle at 75% 25%, #ff2a9d 0%, #5b189a 48%, #07050a 95%)",
    filterCss: "none",
    sticker: "",
    likesCount: 1240,
    sharesCount: 312,
    liked: false,
    saved: false,
    locked: false,
    following: false,
    comments: [
      { user: "@kaizen", text: "Love the pink & purple glass buttons!" },
      { user: "@mira.x", text: "Cleanest interface ever." }
    ]
  },
  {
    id: "v2",
    category: "foryou",
    user: "@velvet.motion",
    initials: "VM",
    caption: "Slow shutter light trails after midnight #aesthetic #following",
    sound: "Velvet Horizon — Kairo",
    gradient: "radial-gradient(circle at 25% 35%, #9b30ff 0%, #b81466 52%, #07050a 95%)",
    filterCss: "contrast(1.15) saturate(1.25)",
    sticker: "NIGHT MODE",
    likesCount: 3890,
    sharesCount: 740,
    liked: true,
    saved: false,
    locked: false,
    following: true,
    comments: [{ user: "@nova", text: "Need this track on repeat!" }]
  },
  {
    id: "v3",
    category: "following",
    user: "@echo.beats",
    initials: "EB",
    caption: "Live synth session in the studio #producer #beats #live",
    sound: "Sub Bass 808 — Echo Beats",
    gradient: "radial-gradient(circle at 65% 60%, #d91e85 0%, #3c096c 55%, #07050a 95%)",
    filterCss: "hue-rotate(-12deg) saturate(1.3)",
    sticker: "",
    likesCount: 920,
    sharesCount: 185,
    liked: false,
    saved: true,
    locked: false,
    following: true,
    comments: [{ user: "@zara", text: "Drop the full beat!" }]
  }
];

// Generate 500 distinct Live Gifts across 5 tiers
const GIFT_ITEMS = (() => {
  const categories = ["Classic", "Neon", "Luxury", "VIP", "Cosmic"];
  const templates = [
    ["&#127801;", "Neon Rose", 10],
    ["&#128150;", "Pulse Heart", 15],
    ["&#128293;", "Cyber Flame", 25],
    ["&#128142;", "Pink Diamond", 50],
    ["&#127911;", "Synth Headphones", 100],
    ["&#128081;", "Velvet Crown", 250],
    ["&#128640;", "Galaxy Rocket", 500],
    ["&#127950;", "Neon Supercar", 1200],
    ["&#127984;", "Obsidian Castle", 3000],
    ["&#127756;", "Supernova Universe", 5000]
  ];
  const adjectives = [
    "Velvet", "Cyber", "Crystal", "Obsidian", "Electric",
    "Midnight", "Astral", "Royal", "Hyper", "Prism",
    "Radiant", "Phantom", "Aurora", "Mirage", "Nova",
    "Eclipse", "Vortex", "Starlight", "Ruby", "Amethyst",
    "Plasma", "Sonic", "Luxe", "Mystic", "Zenith",
    "Solar", "Lunar", "Chrome", "Sapphire", "Onyx",
    "Diamond", "Magenta", "Violet", "Infinite", "Celestial",
    "Holo", "Neon", "Pulse", "Dream", "Imperial",
    "Titan", "Omega", "Ultra", "Supreme", "Miracle",
    "Golden", "Cosmic", "Ethereal", "legendary", "Apex"
  ];
  const list = [];
  let idx = 1;
  for (let a = 0; a < adjectives.length; a++) {
    for (let t = 0; t < templates.length; t++) {
      const [emoji, baseName, baseCoins] = templates[t];
      const cat = categories[Math.floor(t / 2)];
      const coins = baseCoins + (a * 5);
      list.push({
        id: "g" + idx,
        emoji,
        name: `${adjectives[a]} ${baseName}`,
        category: cat,
        coins
      });
      idx++;
    }
  }
  return list; // Exactly 500 gifts
})();

const COIN_PACKAGES = [
  { coins: 100, price: "$1.29" },
  { coins: 500, price: "$5.99" },
  { coins: 1200, price: "$12.99" },
  { coins: 2500, price: "$24.99" },
  { coins: 5000, price: "$49.99" },
  { coins: 10000, price: "$94.99" }
];

const INITIAL_THREADS = [
  {
    id: "c1",
    user: "@aura.visuals",
    initials: "AV",
    lastMsg: "Let's go Live tonight at 9!",
    messages: [
      { from: "them", text: "Hey! Saw your latest reel." },
      { from: "me", text: "Thanks! The new glass UI feels super smooth." },
      { from: "them", text: "Let's go Live tonight at 9!" }
    ]
  },
  {
    id: "c2",
    user: "@velvet.motion",
    initials: "VM",
    lastMsg: "Sent you 50 gift coins!",
    messages: [{ from: "them", text: "Sent you 50 gift coins!" }]
  },
  {
    id: "c3",
    user: "@echo.beats",
    initials: "EB",
    lastMsg: "Ready for a quick video call?",
    messages: [{ from: "them", text: "Ready for a quick video call?" }]
  }
];

const INITIAL_NOTIFICATIONS = [
  { id: "n1", type: "gift", text: "@velvet.motion sent you a Pink Diamond (50 coins)", time: "2m ago", unread: true },
  { id: "n2", type: "follow", text: "@aura.visuals started following you", time: "14m ago", unread: true },
  { id: "n3", type: "like", text: "@kaizen liked your Midnight Neon reel", time: "1h ago", unread: false },
  { id: "n4", type: "system", text: "Security Check: 2FA & Session Lock active", time: "3h ago", unread: false }
];

const INITIAL_USERS = [
  { handle: "@neon.creator", email: "creator@pulsevibe.app", password: "password123", role: "Admin", status: "Active", followers: 24800, following: 148 },
  { handle: "@aura.visuals", email: "aura@pulsevibe.app", password: "password123", role: "Creator", status: "Active", followers: 18400, following: 210 },
  { handle: "@velvet.motion", email: "velvet@pulsevibe.app", password: "password123", role: "Creator", status: "Active", followers: 52100, following: 95 },
  { handle: "@echo.beats", email: "echo@pulsevibe.app", password: "password123", role: "Creator", status: "Active", followers: 9300, following: 312 }
];

const DEFAULT_STATE = {
  videos: INITIAL_VIDEOS,
  coinBalance: 2450,
  creatorDiamonds: 14200,
  cashBalance: 184.50,
  transactions: [
    { label: "Top Up (+1,000 Coins)", amount: "+1,000" },
    { label: "Gift to @aura.visuals", amount: "-50" }
  ],
  withdrawals: [
    { method: "Bank Transfer •••• 9912", amount: "$120.00", status: "Completed" }
  ],
  chatThreads: INITIAL_THREADS,
  notifications: INITIAL_NOTIFICATIONS,
  users: INITIAL_USERS,
  currentUser: { handle: "@neon.creator", email: "creator@pulsevibe.app", role: "Admin" },
  profileHandle: "@neon.creator",
  profileBio: "Digital creator • Live streamer • Glass aesthetic",
  securitySettings: {
    twoFactor: true,
    antiSpamFilter: true,
    sessionLock: false
  },
  auditLogs: [
    { event: "Admin login verified (@neon.creator)", time: "Just now" },
    { event: "500 Live Gifts catalog initialized", time: "Today" },
    { event: "Payout gateway encrypted (TLS 1.3)", time: "Today" }
  ]
};

const hydrated = PulseDB.init(DEFAULT_STATE);

const AppState = {
  ...hydrated,
  activeTab: "foryou",
  activeCommentVideoId: null,
  activeChatId: "c1",
  selectedPaymentMethod: "Visa •••• 4821",
  profileSubTab: "videos",
  giftCategory: "All",
  giftSearch: "",
  editorFilter: "none",
  editorSpeed: "1x",
  editorTrim: 100,
  editorSticker: ""
};
