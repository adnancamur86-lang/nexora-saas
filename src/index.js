import {
  Client,
  GatewayIntentBits,
  Partials,
  ActionRowBuilder,
  ModalBuilder,
  TextInputBuilder
} from "discord.js";
import { config } from "./config.js";
import { JsonStore } from "./store.js";
import { slashCommands } from "./commands/index.js";
import { initEmojiRegistry } from "./emojis.js";
import { registerEvents } from "./events.js";
import { LogService } from "./services/logService.js";
import { BackupService } from "./services/backupService.js";
import { GuardService } from "./services/guardService.js";
import { AnnouncementService } from "./services/announcementService.js";
import { FiveMService } from "./services/fivemService.js";
import { VoiceService } from "./services/voiceService.js";
import { TicketService } from "./services/ticketService.js";
import { ModerationService } from "./services/moderationService.js";
import { SetupService } from "./services/setupService.js";
import { StatsService } from "./services/statsService.js";
import { MeetingService } from "./services/meetingService.js";
import { SecurityService } from "./services/securityService.js";
import { InviteService } from "./services/inviteService.js";
import { TeamService } from "./services/teamService.js";
import { TemplateService } from "./services/templateService.js";
import fsSync from "node:fs";
import path from "node:path";

// --- TEKIL INSTANCE KONTROLU (Windows Dosya Kilitleme Sorunu Icin) ---
const lockPath = path.join(process.cwd(), "data", "bot.lock");
if (fsSync.existsSync(lockPath)) {
  const stats = fsSync.statSync(lockPath);
  const now = Date.now();
  // Eğer kilit dosyası 30 saniyeden daha yeniyse, botun zaten çalıştığını varsay
  if (now - stats.mtimeMs < 30000) {
    console.error("[HATA] Bot zaten baska bir pencerede calisiyor! Lutfen diger terminali kapatin.");
    process.exit(1);
  }
}
// Kilit dosyasını oluştur/güncelle
try {
  if (!fsSync.existsSync(path.dirname(lockPath))) fsSync.mkdirSync(path.dirname(lockPath), { recursive: true });
  fsSync.writeFileSync(lockPath, String(process.pid));
  // Bot kapandığında kilidi kaldır
  process.on("exit", () => { try { fsSync.unlinkSync(lockPath); } catch(e) {} });
  process.on("SIGINT", () => process.exit());
  process.on("SIGTERM", () => process.exit());
  // Her 15 saniyede bir kilidi tazele
  setInterval(() => {
    try { fsSync.utimesSync(lockPath, new Date(), new Date()); } catch(e) {}
  }, 15000);
} catch (e) {}

if (!config.token) {
  throw new Error("DISCORD_TOKEN tanimlanmamis. .env dosyasini doldur.");
}

function createLogger() {
  return {
    info(message) {
      console.log(`[INFO] ${message}`);
    },
    warn(message) {
      console.warn(`[WARN] ${message}`);
    },
    error(message) {
      console.error("[ERROR]", message);
    }
  };
}

function buildModal(customId, title, fields) {
  const modal = new ModalBuilder().setCustomId(customId).setTitle(title);
  for (const field of fields) {
    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId(field.id)
          .setLabel(field.label)
          .setStyle(field.style)
          .setRequired(field.required ?? true)
          .setMaxLength(field.maxLength ?? 800)
      )
    );
  }
  return modal;
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.GuildEmojisAndStickers,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildInvites,
    GatewayIntentBits.GuildPresences,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.DirectMessages
  ],
  partials: [Partials.Channel, Partials.Message, Partials.GuildMember, Partials.User]
});

const store = new JsonStore(config.statePath);
await store.init();

const bootstrapCtx = { config, store };
await initEmojiRegistry(bootstrapCtx);

const ctx = {
  client,
  config,
  store,
  commands: slashCommands,
  runtime: {
    intervalsStarted: false
  },
  logger: createLogger(),
  emojiRegistry: bootstrapCtx.emojiRegistry,
  builders: {
    modal: buildModal
  }
};

ctx.logService = new LogService(ctx);
ctx.backupService = new BackupService(ctx);
ctx.guardService = new GuardService(ctx);
ctx.announcementService = new AnnouncementService(ctx);
ctx.fivemService = new FiveMService(ctx);
ctx.voiceService = new VoiceService(ctx);
ctx.ticketService = new TicketService(ctx);
ctx.moderationService = new ModerationService(ctx);
ctx.setupService = new SetupService(ctx);
ctx.statsService = new StatsService(ctx);
ctx.meetingService = new MeetingService(ctx);
ctx.securityService = new SecurityService(ctx);
ctx.inviteService = new InviteService(ctx);
ctx.teamService = new TeamService(ctx);
ctx.templateService = new TemplateService(ctx);

registerEvents(ctx);

process.on("uncaughtException", (err) => {
  console.error("[CRITICAL ERROR]", err);
});

process.on("unhandledRejection", (reason) => {
  console.error("[UNHANDLED REJECTION]", reason);
});

console.log("[INFO] Discord token yapilandirmasi yuklendi.");
await client.login(config.token);
