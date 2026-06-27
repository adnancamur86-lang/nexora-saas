import { ChannelType, PermissionFlagsBits, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";
import { createEmbed, embedTitleWithEmoji } from "../embeds.js";

export class TeamService {
    constructor(ctx) {
        this.ctx = ctx;
    }

    async resolveRole(guild, roleId) {
        if (!roleId) return null;
        let role = guild.roles.cache.get(roleId);
        if (!role) {
            role = await guild.roles.fetch(roleId).catch(() => null);
        }
        return role;
    }

    async resolveMember(guild, userId) {
        if (!userId) return null;
        return await guild.members.fetch(userId).catch(() => null);
    }

    async createTeam(guild, name, color, bossId = null) {
        // Renk ismini hex koduna çevirme (index.js'deki teamColorMap ile uyumlu)
        const colorValue = this.parseColor(color) || 0x2b2d31;
        
        // 1. Rol oluşturma
        const role = await guild.roles.create({
            name: name,
            color: colorValue,
            reason: "Yeni ekip açılışı",
            hoist: true
        });

        // Rolü belirli bir rolün altına taşı
        const anchorId = this.ctx.store.get("settings.teamRoleAnchorId", "1484172824913641532");
        const anchorRole = await this.resolveRole(guild, anchorId);
        const botMember = guild.members.me ?? await guild.members.fetchMe().catch(() => null);
        try {
            // Ensure role is positioned below the bot's highest role so the bot can assign it.
            if (botMember && role.position >= botMember.roles.highest.position) {
                const targetPos = Math.max(1, botMember.roles.highest.position - 1);
                await role.setPosition(targetPos);
            } else if (anchorRole && botMember && anchorRole.position < botMember.roles.highest.position) {
                await role.setPosition(Math.max(1, anchorRole.position - 1));
            }
        } catch (err) {
            this.ctx.logger.error(`Rol pozisyonu ayarlanamadi: ${err.message}`);
        }

        // Boss ve Sec-OG rol id'lerini al
        const globalBossRoleId = this.ctx.store.get("settings.teamBossRoleId", "1484172969243578500");
        const globalSecOgRoleId = this.ctx.store.get("settings.teamSecogRoleId", "1484172970816438363");
        const globalBossRole = await this.resolveRole(guild, globalBossRoleId);
        const globalSecOgRole = await this.resolveRole(guild, globalSecOgRoleId);

        // Boss üyesini erken çözerek, kanal oluşturulmadan önce rol ataması yapalım.
        let bossMember = null;
        if (bossId) {
            bossMember = await this.resolveMember(guild, bossId);
            if (bossMember) {
                try {
                    await bossMember.roles.add(role);
                } catch (err) {
                    this.ctx.logger.warn(`Ekip rolü boss kullaniciya verilemedi: ${err.message}`);
                }
                if (globalBossRole) {
                    try {
                        await bossMember.roles.add(globalBossRole);
                    } catch (err) {
                        this.ctx.logger.warn(`Boss rolü (${globalBossRole.id}) kullaniciya verilemedi: ${err.message}`);
                    }
                }
            } else {
                this.ctx.logger.warn(`Boss kullanici bulunamadi: ${bossId}`);
            }
        }

        // 2. Kanal oluşturma
        const categoryId = this.ctx.store.get("settings.teamCategoryId", "1484173061535305830");
        const channelName = this.formatChannelName(name);
        
        let category = guild.channels.cache.get(categoryId);
        if (!category) {
            category = await guild.channels.fetch(categoryId).catch(() => null);
        }
        
        // Eğer kategori geçerli değilse veya tipi kategori değilse parent kullanma
        const parentId = (category && category.type === ChannelType.GuildCategory) ? categoryId : undefined;



        const overwrites = [
            {
                id: guild.roles.everyone.id,
                deny: [PermissionFlagsBits.ViewChannel]
            },
            {
                id: role.id,
                allow: [
                    PermissionFlagsBits.ViewChannel,
                    PermissionFlagsBits.SendMessages,
                    PermissionFlagsBits.ReadMessageHistory,
                    PermissionFlagsBits.AddReactions,
                    PermissionFlagsBits.AttachFiles,
                    PermissionFlagsBits.EmbedLinks,
                    PermissionFlagsBits.UseExternalEmojis
                ]
            }
        ];

        const globalPerms = [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.AddReactions,
            PermissionFlagsBits.AttachFiles,
            PermissionFlagsBits.EmbedLinks,
            PermissionFlagsBits.UseExternalEmojis
        ];

        if (globalBossRole) {
            overwrites.push({ id: globalBossRole.id, allow: globalPerms });
        }
        if (globalSecOgRole) {
            overwrites.push({ id: globalSecOgRole.id, allow: globalPerms });
        }

        overwrites.push({
            id: "1484172813182177320",
            allow: [
                PermissionFlagsBits.ViewChannel,
                PermissionFlagsBits.SendMessages,
                PermissionFlagsBits.ReadMessageHistory,
                PermissionFlagsBits.AttachFiles,
                PermissionFlagsBits.EmbedLinks
            ]
        });

        if (bossId) {
            overwrites.push({
                id: bossId,
                allow: [
                    PermissionFlagsBits.ViewChannel,
                    PermissionFlagsBits.SendMessages,
                    PermissionFlagsBits.ReadMessageHistory,
                    PermissionFlagsBits.AddReactions,
                    PermissionFlagsBits.AttachFiles,
                    PermissionFlagsBits.EmbedLinks,
                    PermissionFlagsBits.UseExternalEmojis
                ]
            });
        }

        const channel = await guild.channels.create({
            name: channelName,
            type: ChannelType.GuildText,
            parent: parentId,
            permissionOverwrites: overwrites
        });

        try {
            await channel.permissionOverwrites.set(overwrites, { reason: "Ekip kanalı izinleri tekrar ayarlandı." });
        } catch {
            // ignore if Discord rejects it for new channels
        }

        if (bossId && bossMember) {
            try {
                await channel.permissionOverwrites.edit(bossId, {
                    [PermissionFlagsBits.ViewChannel]: true,
                    [PermissionFlagsBits.SendMessages]: true,
                    [PermissionFlagsBits.ReadMessageHistory]: true,
                    [PermissionFlagsBits.AddReactions]: true,
                    [PermissionFlagsBits.AttachFiles]: true,
                    [PermissionFlagsBits.EmbedLinks]: true,
                    [PermissionFlagsBits.UseExternalEmojis]: true
                }, { reason: "Boss kullanıcıya özel kanal izni verildi." });
            } catch {
                // ignore
            }
        }

        const teamCount = (this.ctx.store.get("settings.teamCount", 0) || 0) + 1;
        await this.ctx.store.set("settings.teamCount", teamCount);
        const teamId = String(teamCount);

        const teamData = {
            id: teamId,
            name: name,
            roleId: role.id,
            channelId: channel.id,
            slug: this.slugify(name),
            members: {
                boss: bossMember ? [bossId] : [],
                secog: [],
                member: []
            },
            createdAt: new Date().toISOString()
        };

        // Eğer boss belirtildiyse rolü ver
        if (bossId) {
            const member = await this.resolveMember(guild, bossId);
            if (member) {
                try {
                    await member.roles.add(role);
                } catch (err) {
                    this.ctx.logger.warn(`Ekip rolü boss kullaniciya verilemedi: ${err.message}`);
                }

                if (globalBossRole) {
                    try {
                        await member.roles.add(globalBossRole);
                    } catch (err) {
                        this.ctx.logger.warn(`Boss rolü (${globalBossRole.id}) kullaniciya verilemedi: ${err.message}`);
                    }
                }
            } else {
                this.ctx.logger.warn(`Boss kullanici bulunamadi: ${bossId}`);
            }
        }

        // 3. Veritabanına kaydet
        await this.ctx.store.set(`teamsById.${teamId}`, teamData);
        await this.ctx.store.set(`teams.${teamData.slug}`, teamData);

        // 3b. Sabit autorol ID'sini ayarla
        const fixedAutoRoleId = "1484172969243578500";
        try {
            await this.ctx.store.set("settings.autoRoleId", fixedAutoRoleId);
        } catch (err) {
            this.ctx.logger.warn(`Oto rol ayarlanamadi: ${err.message}`);
        }

        // 4. Ekip panelini kanala gönder
        const panelMessage = await channel.send(this.buildTeamPanel(teamData));
        teamData.panelMessageId = panelMessage.id;
        await this.ctx.store.set(`teamsById.${teamId}.panelMessageId`, panelMessage.id);

        return teamData;
    }

    async deleteTeam(guild, identifier, reason = "Belirtilmedi") {
        const cleanedId = identifier.replace(/[<#>]/g, "");
        let team = this.ctx.store.get(`teamsById.${cleanedId}`);

        if (!team) {
            // Kanal ID'si ile ara
            const allTeams = this.ctx.store.get("teamsById", {});
            team = Object.values(allTeams).find(t => t.channelId === cleanedId);
        }

        if (!team) return false;
        const teamId = team.id;

        const role = guild.roles.cache.get(team.roleId);
        const channel = guild.channels.cache.get(team.channelId);

        if (role) await role.delete(`Ekip kapatıldı: ${reason}`).catch(() => null);
        if (channel) await channel.delete(`Ekip kapatıldı: ${reason}`).catch(() => null);

        // Veritabanından temizleme
        const allTeamsById = this.ctx.store.get("teamsById", {});
        if (allTeamsById[teamId]) {
            delete allTeamsById[teamId];
            await this.ctx.store.set("teamsById", allTeamsById);
        }

        const allTeamsBySlug = this.ctx.store.get("teams", {});
        if (allTeamsBySlug[team.slug]) {
            delete allTeamsBySlug[team.slug];
            await this.ctx.store.set("teams", allTeamsBySlug);
        }

        // Eğer otomatik rol bu ekip rolüyse, temizle
        try {
            const autoRole = this.ctx.store.get("settings.autoRoleId");
            if (autoRole && autoRole === team.roleId) {
                await this.ctx.store.set("settings.autoRoleId", null);
            }
        } catch (err) {
            this.ctx.logger.warn(`Oto rol silinemedi: ${err.message}`);
        }

        return true;
    }

    parseColor(input) {
        const teamColorMap = {
            "mor": 0x9b59b6, "purple": 0x9b59b6, "lila": 0xb57edc,
            "kirmizi": 0xe74c3c, "red": 0xe74c3c, "mavi": 0x3498db,
            "blue": 0x3498db, "yesil": 0x2ecc71, "green": 0x2ecc71,
            "sari": 0xf1c40f, "yellow": 0xf1c40f, "turuncu": 0xe67e22,
            "orange": 0xe67e22, "pembe": 0xff69b4, "pink": 0xff69b4,
            "siyah": 0x2b2d31, "black": 0x2b2d31, "beyaz": 0xffffff, "white": 0xffffff
        };
        return teamColorMap[input.toLowerCase()] || null;
    }

    formatChannelName(name) {
        const cleaned = name.trim().toLowerCase()
            .replace(/\s+/g, "-")
            .replace(/[^\p{L}\p{N}-]+/gu, "")
            .replace(/-+/g, "-")
            .replace(/^-+|-+$/g, "")
            .slice(0, 70);
        return `┆🔫┆${cleaned || "ekip"}-sınırsız`;
    }

    slugify(text) {
        return text.toString().toLowerCase().trim()
            .replace(/\s+/g, '-')
            .replace(/[^\w-]+/g, '')
            .replace(/--+/g, '-');
    }

    buildTeamPanel(team) {
        const embed = createEmbed(this.ctx, 
            embedTitleWithEmoji(this.ctx, "ticket_wave", `${team.name} Ekip Paneli`), 
            `${team.name} ekibinin yetkili ve uye listesi.`, 
            {
                asset: "ticket_wave",
                fields: [
                    { name: "Ekip Boss", value: team.members.boss.length ? team.members.boss.map(id => `<@${id}>`).join(", ") : "Boş", inline: false },
                    { name: "Ekip Seç-OGler", value: team.members.secog.length ? team.members.secog.map(id => `<@${id}>`).join(", ") : "Boş", inline: false },
                    { name: "Uyeler", value: team.members.member.length ? team.members.member.map(id => `<@${id}>`).join(", ") : "Boş", inline: false },
                    { name: "Ekip Rolü", value: `<@&${team.roleId}>`, inline: true }
                ]
            }
        );

        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId(`team:add:${team.id}:boss`).setLabel("Boss Ekle").setStyle(ButtonStyle.Danger),
            new ButtonBuilder().setCustomId(`team:add:${team.id}:secog`).setLabel("Sec-OG Ekle").setStyle(ButtonStyle.Primary),
            new ButtonBuilder().setCustomId(`team:add:${team.id}:member`).setLabel("Uye Ekle").setStyle(ButtonStyle.Success)
        );

        return { embeds: [embed], components: [row] };
    }

    async addMemberToTeam(guild, teamId, userId, rank) {
        const team = this.ctx.store.get(`teamsById.${teamId}`);
        if (!team) return { success: false, message: "Ekip bulunamadı." };

        const member = await guild.members.fetch(userId).catch(() => null);
        if (!member) return { success: false, message: "Üye bulunamadı." };

        const role = guild.roles.cache.get(team.roleId);
        if (!role) return { success: false, message: "Ekip rolü bulunamadı." };

        // 1. Ekip rolünü ver
        await member.roles.add(role).catch(() => null);

        // 2. Rank'a göre ek rol ve kanal izinleri
        if (rank === "boss" || rank === "secog") {
            const roleSettingKey = rank === "boss" ? "settings.teamBossRoleId" : "settings.teamSecogRoleId";
            const fallbackRoleId = rank === "boss" ? "1484172969243578500" : "1484172970816438363";
            const globalRankRoleId = this.ctx.store.get(roleSettingKey, fallbackRoleId);
            
            try {
                await member.roles.add(globalRankRoleId);
            } catch (err) {
                console.error(`[TeamService] Rol verme hatasi (${rank}): ${err.message}`);
            }

            // Kanal izinlerini güncelle (Kullanıcı bazlı overwrite)
            const channel = guild.channels.cache.get(team.channelId);
            if (channel) {
                await channel.permissionOverwrites.edit(userId, {
                    [PermissionFlagsBits.ViewChannel]: true,
                    [PermissionFlagsBits.SendMessages]: true,
                    [PermissionFlagsBits.ReadMessageHistory]: true,
                    [PermissionFlagsBits.AddReactions]: true,
                    [PermissionFlagsBits.AttachFiles]: true,
                    [PermissionFlagsBits.EmbedLinks]: true,
                    [PermissionFlagsBits.UseExternalEmojis]: true
                });
            }
        }

        // 3. Veritabanını güncelle
        if (!team.members[rank]) team.members[rank] = [];
        if (!team.members[rank].includes(userId)) {
            team.members[rank].push(userId);
            await this.ctx.store.set(`teamsById.${teamId}`, team);
            await this.ctx.store.set(`teams.${team.slug}`, team);
        }

        // 4. Paneli güncelle
        const channel = guild.channels.cache.get(team.channelId);
        if (channel && team.panelMessageId) {
            const msg = await channel.messages.fetch(team.panelMessageId).catch(() => null);
            if (msg) await msg.edit(this.buildTeamPanel(team)).catch(() => null);
        }

        return { success: true, member };
    }
}
