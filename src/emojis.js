import fs from "node:fs/promises";
import path from "node:path";
import { ANIMATED_ASSETS, EMOJI_ALIASES, STATIC_ASSETS } from "./constants.js";

const DISCORD_EMOJI_NAME = /^[a-z0-9_]{2,32}$/;
const UPLOAD_TIMEOUT_MS = 8000;
const MAX_EMOJI_BYTES = 256 * 1024;
const MAX_CONSECUTIVE_FAILURES = 5;

export function emojiStorePath(ctx) {
  return path.join(ctx.config.rootDir, "data", "emojis.json");
}

function emptyRegistry() {
  return { animated: {}, static: {} };
}

function getRegistry(ctx) {
  if (!ctx.emojiRegistry) ctx.emojiRegistry = emptyRegistry();
  return ctx.emojiRegistry;
}

export async function initEmojiRegistry(ctx) {
  const filePath = emojiStorePath(ctx);

  try {
    const raw = await fs.readFile(filePath, "utf8");
    ctx.emojiRegistry = JSON.parse(raw);
  } catch {
    ctx.emojiRegistry = {
      animated: { ...(ctx.store.get("settings.emojis", {}) ?? {}) },
      static: { ...(ctx.store.get("settings.staticEmojis", {}) ?? {}) }
    };
    await saveEmojiRegistry(ctx);
  }

  ctx.store.data.settings.emojis = ctx.emojiRegistry.animated;
  ctx.store.data.settings.staticEmojis = ctx.emojiRegistry.static;
  return ctx.emojiRegistry;
}

export async function saveEmojiRegistry(ctx) {
  const registry = getRegistry(ctx);
  const filePath = emojiStorePath(ctx);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(registry, null, 2), "utf8");

  ctx.store.data.settings.emojis = registry.animated;
  ctx.store.data.settings.staticEmojis = registry.static;
}

export function sanitizeEmojiName(input) {
  const cleaned = String(input)
    .toLowerCase()
    .replace(/\.(gif|png|webp|jpe?g)$/i, "")
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 32);

  if (cleaned.length < 2) {
    return `e_${cleaned || "icon"}`.slice(0, 32);
  }

  return cleaned;
}

function emojiCandidates(name) {
  const aliases = EMOJI_ALIASES[name] ?? [];
  return [...new Set([name, ...aliases])];
}

function formatEmojiRecord(record) {
  if (!record?.id) return null;
  return {
    id: record.id,
    name: record.name,
    animated: record.animated === true
  };
}

export function findEmojiRecord(ctx, name) {
  const registry = getRegistry(ctx);
  for (const candidate of emojiCandidates(name)) {
    const formatted = formatEmojiRecord(registry.animated[candidate]);
    if (formatted) return formatted;

    const staticFormatted = formatEmojiRecord(registry.static[candidate]);
    if (staticFormatted) return staticFormatted;
  }

  return null;
}

export function emojiMarkup(ctx, name) {
  const record = findEmojiRecord(ctx, name);
  if (!record) return "";
  return `${record.animated ? "<a" : "<"}:${record.name}:${record.id}>`;
}

export function emojiUrl(ctx, name) {
  const record = findEmojiRecord(ctx, name);
  if (!record) return null;
  return `https://cdn.discordapp.com/emojis/${record.id}.${record.animated ? "gif" : "png"}?quality=lossless`;
}

export function buttonEmoji(ctx, name) {
  const record = findEmojiRecord(ctx, name);
  if (!record) return undefined;
  return { id: record.id, name: record.name, animated: record.animated };
}

async function listEmojiFiles(dir, extensions, recursive = true) {
  const files = [];

  async function walk(currentDir) {
    let entries;
    try {
      entries = await fs.readdir(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        if (recursive) await walk(fullPath);
        continue;
      }
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (!extensions.includes(ext)) continue;
      files.push(fullPath);
    }
  }

  await walk(dir);
  return files;
}

function recordFromGuildEmoji(emoji) {
  return { id: emoji.id, name: emoji.name, animated: emoji.animated === true };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fileExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

function isEmojiLimitError(error) {
  const code = error?.code ?? error?.rawError?.code;
  return code === 30008 || /maximum|limit|slot/i.test(error?.message ?? "");
}

async function uploadEmojiFromFile(guild, filePath) {
  const baseName = sanitizeEmojiName(path.basename(filePath, path.extname(filePath)));
  if (!DISCORD_EMOJI_NAME.test(baseName)) {
    throw new Error(`Gecersiz emoji adi: ${baseName}`);
  }

  const existing = guild.emojis.cache.find((emoji) => emoji.name === baseName);
  if (existing) {
    return { record: recordFromGuildEmoji(existing), skipped: true, name: baseName };
  }

  const stat = await fs.stat(filePath);
  if (stat.size > MAX_EMOJI_BYTES) {
    throw new Error(`Dosya cok buyuk (${Math.round(stat.size / 1024)}KB, max 256KB)`);
  }

  const buffer = await fs.readFile(filePath);
  let created;
  try {
    created = await Promise.race([
      guild.emojis.create({ attachment: buffer, name: baseName }),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("Discord yanit vermedi (8sn)")), UPLOAD_TIMEOUT_MS)
      )
    ]);
  } catch (error) {
    if (isEmojiLimitError(error)) {
      error.emojiLimitReached = true;
    }
    throw error;
  }

  await sleep(250);
  return { record: recordFromGuildEmoji(created), skipped: false, name: baseName };
}

export async function syncGuildEmojis(ctx, guild) {
  await guild.emojis.fetch().catch(() => null);

  const animated = {};
  const staticEmojis = {};

  for (const emoji of guild.emojis.cache.values()) {
    const record = recordFromGuildEmoji(emoji);
    if (emoji.animated) animated[emoji.name] = record;
    else staticEmojis[emoji.name] = record;
  }

  ctx.emojiRegistry = { animated, static: staticEmojis };
  await saveEmojiRegistry(ctx);

  return {
    animated: Object.keys(animated).length,
    static: Object.keys(staticEmojis).length
  };
}

async function uploadBuiltInPack(ctx, guild, stats, onProgress) {
  onProgress?.("📦 Bot emoji paketi kontrol ediliyor...");

  for (const asset of ANIMATED_ASSETS) {
    const existing = guild.emojis.cache.find((emoji) => emoji.name === asset.name && emoji.animated);
    if (existing) {
      stats.skipped++;
      continue;
    }

    const filePath = path.join(ctx.config.assetsDir, `${asset.name}.gif`);
    if (!(await fileExists(filePath))) {
      stats.failed++;
      continue;
    }

    try {
      const { skipped } = await uploadEmojiFromFile(guild, filePath);
      if (skipped) stats.skipped++;
      else stats.uploaded++;
    } catch (error) {
      stats.failed++;
      ctx.logger.warn(`Animasyonlu emoji yuklenemedi: ${asset.name} - ${error.message}`);
    }
  }

  for (const asset of STATIC_ASSETS) {
    const existing = guild.emojis.cache.find((emoji) => emoji.name === asset.name && !emoji.animated);
    if (existing) {
      stats.skipped++;
      continue;
    }

    const filePath = path.join(ctx.config.staticAssetsDir, `${asset.name}.png`);
    if (!(await fileExists(filePath))) {
      stats.failed++;
      continue;
    }

    try {
      const { skipped } = await uploadEmojiFromFile(guild, filePath);
      if (skipped) stats.skipped++;
      else stats.uploaded++;
    } catch (error) {
      stats.failed++;
      ctx.logger.warn(`Statik emoji yuklenemedi: ${asset.name} - ${error.message}`);
    }
  }
}

async function uploadCustomFolder(ctx, guild, stats, onProgress) {
  const emojiDir = ctx.config.customEmojiDir;
  if (!emojiDir) return;

  const gifFiles = await listEmojiFiles(emojiDir, [".gif"]);
  const pngFiles = await listEmojiFiles(emojiDir, [".png", ".webp"]);
  stats.total = gifFiles.length + pngFiles.length;
  ctx.logger.info(`emoji2: ${gifFiles.length} GIF, ${pngFiles.length} PNG bulundu`);

  if (guild.emojis.cache.size >= 200) {
    onProgress?.("⚠️ Sunucu emoji limiti dolu görünüyor. Yükleme atlandı.");
    ctx.logger.warn("Emoji yukleme atlandi: sunucu limiti dolu olabilir.");
    stats.failed += stats.total;
    return;
  }

  onProgress?.(`📂 emoji2: **${stats.total}** dosya. Yükleme başlıyor...`);

  let index = 0;
  let consecutiveFailures = 0;

  for (const filePath of [...gifFiles, ...pngFiles]) {
    index++;
    const name = sanitizeEmojiName(path.basename(filePath, path.extname(filePath)));
    onProgress?.(`⏳ **[${index}/${stats.total}]** \`${name}\``);

    try {
      const { skipped } = await uploadEmojiFromFile(guild, filePath);
      consecutiveFailures = 0;
      if (skipped) stats.skipped++;
      else stats.uploaded++;
    } catch (error) {
      stats.failed++;
      consecutiveFailures++;
      ctx.logger.warn(`Emoji yuklenemedi (${name}): ${error.message}`);
      onProgress?.(`❌ **[${index}/${stats.total}]** \`${name}\`: ${error.message}`);

      if (error.emojiLimitReached || consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
        onProgress?.("⚠️ Emoji limiti dolu veya Discord yanıt vermiyor. Kalan dosyalar atlandı.");
        ctx.logger.warn("Emoji yukleme durduruldu: limit veya ard arda hata.");
        stats.aborted = true;
        break;
      }
    }
  }
}

export async function ensureEmojiPack(ctx, guild, {
  upload = ctx.config.autoUploadEmojis,
  onProgress,
  customOnly = false
} = {}) {
  const me = guild.members.me ?? await guild.members.fetchMe().catch(() => null);
  const canManage = me?.permissions.has("ManageGuildExpressions");
  const stats = { uploaded: 0, skipped: 0, failed: 0, total: 0 };

  onProgress?.("🔄 Sunucu emojileri okunuyor...");
  const syncResult = await syncGuildEmojis(ctx, guild);
  ctx.logger.info(`Emoji senkron: ${syncResult.animated} GIF, ${syncResult.static} PNG`);
  onProgress?.(`✅ Sunucuda **${syncResult.animated}** GIF, **${syncResult.static}** PNG bulundu.`);

  if (!upload || !canManage) {
    if (upload && !canManage) {
      ctx.logger.warn("Emoji yukleme atlandi: ManageGuildExpressions yetkisi yok.");
      onProgress?.("⚠️ Botun **Sunucu İfadelerini Yönet** yetkisi yok. Sadece senkron yapıldı.");
    }
    return { ...syncResult, ...stats };
  }

  if (!customOnly) {
    await uploadBuiltInPack(ctx, guild, stats, onProgress);
  }

  await uploadCustomFolder(ctx, guild, stats, onProgress);
  await syncGuildEmojis(ctx, guild);
  onProgress?.("✅ Kayıt tamamlandı.");

  const registry = getRegistry(ctx);
  return {
    animated: Object.keys(registry.animated).length,
    static: Object.keys(registry.static).length,
    ...stats
  };
}

export async function ensureAnimatedEmojiPack(ctx, guild) {
  return ensureEmojiPack(ctx, guild);
}

export function listRegisteredEmojis(ctx) {
  const registry = getRegistry(ctx);
  return {
    animated: Object.entries(registry.animated).map(([key, value]) => ({ key, ...value })),
    static: Object.entries(registry.static).map(([key, value]) => ({ key, ...value }))
  };
}
