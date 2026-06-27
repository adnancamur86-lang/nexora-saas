export const LOG_TYPES = [
  // GUARD LOG
  { key: "guard", label: "Guard Log", color: 0xe84393 },
  { key: "serverStatus", label: "Server Log", color: 0x0984e3 },
  { key: "roleHistory", label: "Role Log", color: 0x3498db },
  { key: "channelUpdate", label: "Channel Log", color: 0x1abc9c },
  // STATS LOG
  { key: "supportStats", label: "Stats Log", color: 0xf1c40f },
  { key: "meeting", label: "Rank Log", color: 0xf39c12 },
  // SHIVERS LOG
  { key: "command", label: "Komut Log", color: 0x81ecec },
  { key: "security_log", label: "Güvenlik Log", color: 0x2f3640 },
  { key: "memberJoin", label: "Giriş Log", color: 0x2ecc71 },
  { key: "backup", label: "Şüpheli Log", color: 0xe67e22 },
  { key: "memberLeave", label: "Çıkış Log", color: 0xe74c3c },
  { key: "invite", label: "Davet Log", color: 0x74b9ff },
  { key: "application", label: "Kayıt Log", color: 0x9b59b6 },
  { key: "audit", label: "İsim Log", color: 0xa29bfe },
  { key: "icname", label: "IC İsim Log", color: 0x6c5ce7 },
  { key: "roleUpdate", label: "Rol Log", color: 0x3498db },
  { key: "ban", label: "Ban Log", color: 0xe74c3c },
  { key: "messageDelete", label: "Mesaj Log", color: 0xf1c40f },
  { key: "voice", label: "Ses Log", color: 0x74b9ff },
  { key: "event", label: "Ekip Log", color: 0x00cec9 },
  { key: "ticketStaffVoice", label: "Sesli Destek Log", color: 0xfdcb6e },
  { key: "staffApplication", label: "Yetkili Başvuru Log", color: 0x6c5ce7 },
  { key: "announcement", label: "Yetkili Bildirim Log", color: 0x2ecc71 },
  // CEZA LOG
  { key: "kswasted", label: "KSWasted Log", color: 0xff7675 },
  { key: "penalty", label: "Ceza Log", color: 0xe74c3c },
  { key: "security", label: "Blacklist Log", color: 0x2d3436 },
  { key: "feedback", label: "Uyarı Log", color: 0xf39c12 },
  { key: "whitelist", label: "WL Ceza Log", color: 0x00b894 },
  { key: "timeout", label: "Ceza Takip Log", color: 0xd63031 },
  // TİCKET LOG
  { key: "ticket", label: "Ticket Log", color: 0x00cec9 },
  { key: "ticketStaff", label: "Ticket Yetkili Log", color: 0x6c5ce7 },
  { key: "channelCreate", label: "Kanal Oluşturuldu", color: 0x1abc9c },
  { key: "channelDelete", label: "Kanal Silindi", color: 0xe74c3c },
  { key: "roleCreate", label: "Rol Oluşturuldu", color: 0x3498db },
  { key: "roleDelete", label: "Rol Silindi", color: 0xc0392b }
];

export const ANIMATED_ASSETS = [
  { name: "shield_spin", label: "Shield", colors: ["#37d67a", "#1f6feb"] },
  { name: "ticket_wave", label: "Ticket", colors: ["#1abc9c", "#16a085"] },
  { name: "status_live", label: "Live", colors: ["#2ecc71", "#27ae60"] },
  { name: "status_restart", label: "Restart", colors: ["#f39c12", "#d35400"] },
  { name: "status_maintenance", label: "Bakim", colors: ["#9b59b6", "#6c5ce7"] },
  { name: "status_offline", label: "Offline", colors: ["#e74c3c", "#c0392b"] },
  { name: "whitelist_flash", label: "WH", colors: ["#00cec9", "#0984e3"] },
  { name: "support_ping", label: "Destek", colors: ["#fdcb6e", "#e17055"] },
  { name: "log_pulse", label: "Log", colors: ["#a29bfe", "#6c5ce7"] },
  { name: "ban_alert", label: "Ban", colors: ["#ff7675", "#d63031"] },
  { name: "star_loop", label: "Star", colors: ["#ffeaa7", "#fdcb6e"] },
  { name: "voice_ring", label: "Ses", colors: ["#74b9ff", "#0984e3"] },
  { name: "warning_blink", label: "Warn", colors: ["#2ecc71", "#27ae60"] },
  { name: "mute_wave", label: "Mute", colors: ["#ff7675", "#e17055"] },
  { name: "meeting_bell", label: "Meet", colors: ["#fdcb6e", "#f39c12"] },
  { name: "dm_mail", label: "DM", colors: ["#81ecec", "#00cec9"] },
  { name: "reopen_orbit", label: "Open", colors: ["#55efc4", "#00b894"] },
  { name: "tools_spin", label: "Tool", colors: ["#74b9ff", "#6c5ce7"] },
  { name: "secure_glow", label: "Safe", colors: ["#2ecc71", "#00b894"] },
  { name: "stats_chart", label: "Stat", colors: ["#a29bfe", "#8e44ad"] }
];

export const STATIC_ASSETS = [
  { name: "staff_tools", label: "TOOLS", colors: ["#74b9ff", "#6c5ce7"] },
  { name: "ticket_close", label: "CLOSE", colors: ["#ff7675", "#d63031"] },
  { name: "ticket_reopen", label: "OPEN", colors: ["#55efc4", "#00b894"] },
  { name: "ticket_claim", label: "CLAIM", colors: ["#6c5ce7", "#74b9ff"] },
  { name: "warning_mark", label: "WARN", colors: ["#2ecc71", "#16a085"] },
  { name: "ban_mark", label: "BAN", colors: ["#ff7675", "#c0392b"] },
  { name: "mute_mark", label: "MUTE", colors: ["#fdcb6e", "#e17055"] },
  { name: "role_mark", label: "ROLE", colors: ["#81ecec", "#3498db"] },
  { name: "meeting_mark", label: "CAL", colors: ["#fdcb6e", "#f39c12"] },
  { name: "link_mark", label: "LINK", colors: ["#55efc4", "#00cec9"] },
  { name: "security_mark", label: "SAFE", colors: ["#2ecc71", "#27ae60"] },
  { name: "stats_mark", label: "STAT", colors: ["#a29bfe", "#8e44ad"] }
];

/** Bot icindeki emoji anahtarlari -> emoji2 klasorundeki dosya adlari (ilk eslesen kullanilir) */
export const EMOJI_ALIASES = {
  shield_spin: ["shield_spin", "fbi", "gzlk", "lock", "1709locked"],
  ticket_wave: ["ticket_wave", "form", "shop", "mesaj"],
  status_live: ["status_live", "1360toggleon", "onday", "onys", "onay", "cute"],
  status_restart: ["status_restart", "loading_love", "animated_clock29", "duyuru"],
  status_maintenance: ["status_maintenance", "utility", "karantina4", "alertcute"],
  status_offline: ["status_offline", "8035toggleoff", "offday", "closex"],
  whitelist_flash: ["whitelist_flash", "welcome", "onay", "purplediamond", "poofpinkheart"],
  support_ping: ["support_ping", "voice", "mesaj", "duyuru", "6143meongfight"],
  log_pulse: ["log_pulse", "utility", "mesaj", "duyuru"],
  ban_alert: ["ban_alert", "bsanned", "ban_hammer1", "blobpoliceangry"],
  star_loop: ["star_loop", "star", "purplediamond", "king_crown"],
  voice_ring: ["voice_ring", "voice", "teamspeak20"],
  warning_blink: ["warning_blink", "warn", "6426error", "alertcute", "tehlikesel"],
  mute_wave: ["mute_wave", "mutesq", "kizgin"],
  meeting_bell: ["meeting_bell", "duyuru", "animated_clock29"],
  dm_mail: ["dm_mail", "mesaj", "duyuru"],
  reopen_orbit: ["reopen_orbit", "claim", "onay", "rightblue", "rightpink", "rightpurple", "right"],
  tools_spin: ["tools_spin", "dev", "developer", "utility", "8669fileopening"],
  secure_glow: ["secure_glow", "onay", "lock", "1709locked", "gzlk"],
  stats_chart: ["stats_chart", "money", "money2", "creditcard"],
  staff_tools: ["staff_tools", "dev", "developer", "utility", "8669fileopening"],
  ticket_close: ["ticket_close", "closex", "6426error"],
  ticket_reopen: ["ticket_reopen", "onay", "claim", "onday"],
  ticket_claim: ["ticket_claim", "claim", "onay"],
  warning_mark: ["warning_mark", "warn", "6426error", "alertcute", "tehlikesel"],
  ban_mark: ["ban_mark", "bsanned", "ban_hammer1", "blobpoliceangry"],
  mute_mark: ["mute_mark", "mutesq", "kizgin"],
  role_mark: ["role_mark", "dev", "king_crown", "7906player"],
  meeting_mark: ["meeting_mark", "duyuru", "animated_clock29"],
  link_mark: ["link_mark", "rightpink", "rightblue", "rightpurple", "right", "web"],
  security_mark: ["security_mark", "fbi", "gzlk", "lock", "blobpoliceangry"],
  ticket_reset: ["closex", "8035toggleoff", "6426error", "ticket_close"],
  ticket_support: ["utility", "mesaj", "voice", "form", "support_ping", "duyuru"],
  ticket_ingame: ["fivem", "7906player", "role_mark", "gamerr", "7906player"],
  ticket_donate: ["money", "money2", "shop", "creditcard", "stats_mark", "blobgift"],
  ticket_anticheat: ["fbi", "gzlk", "blobpoliceangry", "security_mark", "shield_spin"],
  ticket_other: ["form", "web", "8669fileopening", "link_mark", "tools_spin"],
  ticket_legal: ["onay", "purplediamond", "king_crown", "whitelist_flash"],
  ticket_illegal: ["bsanned", "ban_hammer1", "kizgin", "ban_mark"]
};

export const TICKET_TYPES = {
  ekipbasvuru: {
    key: "ekipbasvuru",
    label: "Ekip Başvuru",
    categoryKey: "ekipbasvuruCategoryId",
    logType: "ticket",
    color: 0x00cec9,
    description: "Ekip başvurusu oluşturmak için.",
    emoji: "gzlk"
  }
};

export const PANEL_PRESETS = {
  applications: ["ekipbasvuru"]
};

export const DEFAULT_SETTINGS = {
  theme: {
    accent: 0x1f6feb,
    success: 0x2ecc71,
    warning: 0xf1c40f,
    danger: 0xe74c3c,
    info: 0x74b9ff,
    brandName: "2014",
    footerText: "FiveM Kontrol Merkezi",
    panelTitle: "FiveM Kontrol Merkezi",
    panelText: "Animasyonlu GIF destekli panel aktif.",
    panelThumbnailUrl: null,
    panelImageUrl: null,
  ticketPanelBannerUrl: null,
    ticketPanelThumbnailUrl: "https://cdn.discordapp.com/attachments/1376111303911014441/1515783847311310988/KAJA_SAMARRA.png?ex=6a30ebf7&is=6a2f9a77&hm=48f7478780f670b8f738dd7bb14b9d39dba4b22a39a9e4f7d087b54a431b4c86&",
    activeGifUrl: null,
    maintenanceGifUrl: null,
    restartGifUrl: null,
    calmGifUrl: null,
    welcomeBannerUrl: null
  },
  autoRoleId: null,
  staffRoleId: null,
  guardRoleId: null,
  welcomeChannelId: null,
  statusChannelId: null,
  announcementRoleId: null,
  supportRoleId: null,
  ownerRoleId: null,
  seniorStaffRoleId: null,
  whitelistRoleId: null,
  unregisteredRoleId: null,
  characterApprovalRoleId: null,
  whitelistPenaltyRoleId: null,
  voiceSupportRoleId: null,
  warningRoleId: null,
  legalTeamRoleId: null,
  illegalTeamRoleId: null,
  teamCategoryId: "1484173061535305830",
  teamBossRoleId: "1484172969243578500",
  teamSecogRoleId: "1484172970816438363",
  logCategoryId: null,
  ticketLogCategoryId: null,
  statsLogCategoryId: null,
  guardLogCategoryId: null,
  supportWaitingChannelId: null,
  supportNotifyChannelId: null,
  transcriptChannelId: null,
  inviteLogChannelId: null,
  commandLogChannelId: null,
  warningLogChannelId: null,
  penaltyLogChannelId: null,
  roleLogChannelId: null,
  meetingChannelId: null,
  setupChannelId: null,
  allowedInviteDomains: ["cfx.re", "fivem.net"],
  guardList: [],
  emojis: {},
  staticEmojis: {},
  logChannels: Object.fromEntries(LOG_TYPES.map((type) => [type.key, null])),
  categories: {
    supportCategoryId: "1484173133459099698",
    ingameCategoryId: "1484173133459099698",
    anticheatCategoryId: "1484173171639844934",
    otherCategoryId: "1484173139440046161",
    legalCategoryId: null,
    illegalCategoryId: null,
    complaintCategoryId: null,
    appealCategoryId: null,
    interviewCategoryId: null,
    privateVoiceCategoryId: null,
    logsCategoryId: null,
    guardLogsCategoryId: null,
    statsLogsCategoryId: null,
    ticketLogsCategoryId: null,
    geneldestekCategoryId: "1510369136344174644",
    satisCategoryId: "1510369109874049045",
    discordbotCategoryId: "1510369109874049045",
    rockstarCategoryId: "1510369109874049045",
    fiyatbilgiCategoryId: "1510369086637605046"
  },
  featureToggles: {
    antiAd: true,
    antiSpam: true,
    antiLink: true,
    antiProfanity: true,
    antiUrl: true,
    roleProtection: true,
    channelProtection: true,
    botProtection: true,
    autoBackup: true,
    welcomeDm: true,
    nonDeletableLogs: true,
    autoWarningDecay: true,
    autoMeetingReminders: true,
    autoRebanPermanent: true,
    autoRestoreWarningRole: true
  },
  serverStatus: {
    mode: "kapali",
    message: "Sunucu kapali.",
    ip: null,
    endpoint: null,
    teamspeak: "Voice Chat",
    maintenanceStart: null,
    maintenanceEnd: null,
    restartTime: null,
    connectButtonUrl: null
  },
  registrationStatus: {
    mode: "kapali",
    message: "Kayit kapali."
  },
  applications: {
    legalOpen: true,
    illegalOpen: true
  },
  whitelist: {
    panelChannelId: null
  },
  waitSystem: {
    cooldownMinutes: 15,
    waitDurationMinutes: 15,
    calmUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
  },
  links: {
    connectUrl: null,
    cfxUrl: null,
    teamspeakUrl: null,
    foreignTeamspeakUrl: null,
    inviteUrl: null,
    websiteUrl: null
  },
  botOwnerIds: [],
  transcriptBaseUrl: null,
  setupMessages: {
    statusPanelMessageId: null,
    ticketPanelMessageId: null,
    waitPanelMessageId: null
  },
  warningSystem: {
    decayIntervalDays: 7,
    roleThreshold: 1
  },
  ticketSystem: {
    transcriptLimit: 200,
    panelChannelId: null,
    staffPanelChannelId: null
  },
  ticketMenuOptions: PANEL_PRESETS.applications.map((key) => key),
  setupOptions: {
    createTicketPanel: true,
    createWaitPanel: true,
    createLogStructure: true
  }
};

export const PROFANITY_WORDS = [
  "amk", "aq", "orospu", "pic", "piç", "siktir", "mal", "salak", "amına", "yarak", "yarrak", 
  "göt", "oç", "kahpe", "sik", "ananı", "pezevenk", "gavat", "yavşak", "amcık", "sürtük",
  "ibne", "puşt", "kaltak", "veled", "amcik", "got", "yavsak", "orospu cocugu", "ananin ami"
];

export const SERVER_STATUS_LABELS = {
  aktif: { title: "Sunucu Aktif", asset: "status_live", color: 0x2ecc71 },
  bakim: { title: "Sunucu Bakimda", asset: "status_maintenance", color: 0x9b59b6 },
  restart: { title: "Sunucu Restartta", asset: "status_restart", color: 0xf39c12 },
  kapali: { title: "Sunucu Kapali", asset: "status_offline", color: 0xe74c3c }
};

export const REGISTRATION_STATUS_LABELS = {
  aktif: { title: "Kayit Aktif", color: 0x2ecc71 },
  kapali: { title: "Kayit Kapali", color: 0xe74c3c }
};

export const SETUP_FIELDS = [
  { key: "staffRoleId", label: "yetkili-ekibi", description: "Yetkili ekibi rolunu gir." },
  { key: "seniorStaffRoleId", label: "ustyetkili-ekibi", description: "Ust yetkili ekibi rolunu gir." },
  { key: "whitelistRoleId", label: "whitelist-perm", description: "Whitelist rolunu gir." },
  { key: "unregisteredRoleId", label: "kayitsiz-perm", description: "Kayitsiz rolunu gir." },
  { key: "voiceSupportRoleId", label: "sesli-destek", description: "Sesli destek rolunu gir." },
  { key: "warningRoleId", label: "uyari-rolu", description: "Uyari rolu gir." },
  { key: "supportCategoryId", label: "ticket-kategori", description: "Destek talebi kategorisini gir." },
  { key: "ingameCategoryId", label: "oyunici-kategori", description: "Oyun içi ticket kategorisini gir." },
  { key: "anticheatCategoryId", label: "anticheat-kategori", description: "AntiCheat ticket kategorisini gir." },
  { key: "otherCategoryId", label: "diger-kategori", description: "Diğer ticket kategorisini gir." },
  { key: "welcomeChannelId", label: "hosgeldin", description: "Hosgeldin mesaji atilacak kanali gir." },
  { key: "supportWaitingChannelId", label: "bekleme-ses", description: "Bekleme ses kanalini gir." },
  { key: "activeGifUrl", label: "aktif-gif", description: "Aktif gifini gir." },
  { key: "maintenanceGifUrl", label: "bakim-gif", description: "Bakim gifini gir." },
  { key: "restartGifUrl", label: "restart-gif", description: "Restart gifini gir." },
  { key: "panelThumbnailUrl", label: "sunucu-icon", description: "Sunucu resmini gir." },
  { key: "panelImageUrl", label: "sunucu-banner", description: "Sunucu bannerini gir." },
  { key: "cfxUrl", label: "cfx-re", description: "Cfx.re adresini gir." },
  { key: "ip", label: "sunucu-ip", description: "Sunucu ip adresini gir." },
  { key: "teamspeakUrl", label: "teamspeak-ip", description: "Teamspeak adresini gir." },
  { key: "foreignTeamspeakUrl", label: "yd-teamspeak-ip", description: "Yurtdisi teamspeak adresini gir." },
  { key: "inviteUrl", label: "sunucu-davet-link", description: "Sunucu davet linkini gir." }
];

export const LOG_STRUCTURE = {
  ticketLogs: {
    category: "TICKET LOG",
    channels: [
      { key: "ticketStaff", name: "TICKET-YETKILI-LOG" },
      { key: "ticket", name: "TICKET-LOG" }
    ]
  },
  penaltyLogs: {
    category: "</ CEZA LOG />",
    channels: [
      { key: "wasted", name: "WASTED-LOG" },
      { key: "penalty", name: "CEZA-LOG" },
      { key: "security", name: "BLACKLIST-LOG" },
      { key: "feedback", name: "WARN-LOG" },
      { key: "whitelist", name: "WLCEZA-LOG" },
      { key: "timeout", name: "CEZATAKIP-LOG" }
    ]
  },
  statsLogs: {
    category: "</ STATS LOG />",
    channels: [
      { key: "supportStats", name: "STATS-LOG" },
      { key: "meeting", name: "RANK-LOG" }
    ]
  },
  botLogs: {
    category: "</ NEVER PACK LOG />",
    channels: [
      { key: "command", name: "COMMAND-LOG" },
      { key: "security_log", name: "SECURITY-LOG" },
      { key: "memberJoin", name: "GIRIS-LOG" },
      { key: "backup", name: "SUPHELI-LOG" },
      { key: "memberLeave", name: "CIKIS-LOG" },
      { key: "invite", name: "DAVET-LOG" },
      { key: "application", name: "REGISTER-LOG" },
      { key: "audit", name: "ISIM-LOG" },
      { key: "icname", name: "ICISIM-LOG" },
      { key: "roleUpdate", name: "ROL-LOG" },
      { key: "ban", name: "BAN-LOG" },
      { key: "messageDelete", name: "MESSAGE-LOG" },
      { key: "voice", name: "VOICE-LOG" },
      { key: "event", name: "EKIP-LOG" },
      { key: "ticketStaffVoice", name: "SESLIDESTEK-LOG" },
      { key: "staffApplication", name: "YETKILIBASVURU-LOG" },
      { key: "announcement", name: "YETKILI-BILDIRIM" }
    ]
  },
  guardLogs: {
    category: "</ GUARD LOG />",
    channels: [
      { key: "guard", name: "GUARD-LOG" },
      { key: "serverStatus", name: "SERVER-STATUS-LOG" },
      { key: "roleHistory", name: "ROLE-HISTORY-LOG" },
      { key: "channelUpdate", name: "CHANNEL-UPDATE-LOG" },
      { key: "channelCreate", name: "CHANNEL-CREATE-LOG" },
      { key: "channelDelete", name: "CHANNEL-DELETE-LOG" },
      { key: "roleCreate", name: "ROLE-CREATE-LOG" },
      { key: "roleDelete", name: "ROLE-DELETE-LOG" }
    ]
  }
};
