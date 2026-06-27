import { EmbedBuilder } from "discord.js";
import { emojiMarkup, emojiUrl } from "./emojis.js";

export function createEmbed(ctx, title, description, options = {}) {
  const embed = new EmbedBuilder()
    .setColor(options.color ?? ctx.store.get("settings.theme.accent", 0x1f6feb))
    .setTimestamp(new Date());

  if (title) embed.setTitle(title);
  if (description) embed.setDescription(description);

  if (options.fields?.length) {
    embed.addFields(options.fields);
  }

  if (options.author) {
    embed.setAuthor(options.author);
  }

  const footerSystem = options.footer || "Bilgi Sistemi";
  const footerText = options.customFooter ? options.customFooter : `2014 kingdom | ${footerSystem}.`;

  embed.setFooter({
    text: footerText,
    iconURL: options.footerIcon ?? (options.footerAsset ? emojiUrl(ctx, options.footerAsset) : null)
  });

  if (options.asset) {
    const thumbnail = emojiUrl(ctx, options.asset);
    if (thumbnail) {
      embed.setThumbnail(thumbnail);
    }
  }

  if (options.thumbnail) {
    embed.setThumbnail(options.thumbnail);
  } else if (options.defaultThumbnail !== false) {
    // Varsayılan Shivers Logosu
    const defaultLogo = ctx.store.get("settings.theme.logoUrl");
    if (defaultLogo) embed.setThumbnail(defaultLogo);
  }

  if (options.image) {
    embed.setImage(options.image);
  }

  return embed;
}

export function embedTitleWithEmoji(ctx, assetName, title) {
  const emoji = emojiMarkup(ctx, assetName);
  return emoji ? `${emoji} ${title}` : title;
}
