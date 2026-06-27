import { config as configDotenv } from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_SETTINGS } from "./constants.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");

configDotenv({ path: path.join(rootDir, ".env"), override: true });

const ownerIds = (process.env.OWNER_IDS ?? "")
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);

export const config = {
  rootDir,
  assetsDir: path.join(rootDir, "assets", "animated"),
  staticAssetsDir: path.join(rootDir, "assets", "static"),
  customEmojiDir: path.join(rootDir, "emoji2"),
  ticketPanelImage: path.join(rootDir, "assets", "branding", "ticket-panel-banner.png"),
  statePath: path.resolve(rootDir, process.env.STATE_PATH ?? "./data/state.json"),
  welcomeBackground: process.env.WELCOME_BACKGROUND
    ? path.resolve(rootDir, process.env.WELCOME_BACKGROUND)
    : null,
  token: (process.env.DISCORD_TOKEN ?? "").trim(),
  clientId: (process.env.CLIENT_ID ?? "").trim(),
  guildId: (process.env.GUILD_ID ?? "").trim(),
  ownerIds,
  autoRegisterCommands: (process.env.AUTO_REGISTER_COMMANDS ?? "true") === "true",
  autoUploadEmojis: (process.env.AUTO_UPLOAD_EMOJIS ?? "false") === "true",
  emojiUploadOnStart: (process.env.EMOJI_UPLOAD_ON_START ?? "false") === "true",
  fivemEndpoint: process.env.FIVEM_ENDPOINT ?? DEFAULT_SETTINGS.serverStatus.endpoint
};
