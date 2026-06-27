import fs from "node:fs/promises";
import path from "node:path";
import { DEFAULT_SETTINGS } from "./constants.js";
import { ensureDir, ensureFile } from "./utils.js";

function splitPath(targetPath) {
  return targetPath.split(".").filter(Boolean);
}

function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}

export class JsonStore {
  constructor(filePath) {
    this.filePath = filePath;
    this.savePromise = Promise.resolve();
    this.data = {
      settings: deepClone(DEFAULT_SETTINGS),
      backups: {
        guildSnapshots: [],
        deletedChannels: [],
        deletedRoles: []
      },
      archives: {
        messages: {}
      },
      tickets: [],
      bans: [],
      whitelist: [],
      teams: {},
      blacklists: [],
      forms: {
        appeals: [],
        complaints: [],
        feedback: [],
        formations: [],
        characterApprovals: []
      },
      records: {},
      events: [],
      logAccess: [],
      serverMeta: {},
      customRooms: [],
      staffVoice: {}
    };
  }

  async init() {
    await ensureDir(path.dirname(this.filePath));
    await ensureFile(this.filePath, JSON.stringify(this.data, null, 2));
    const raw = await fs.readFile(this.filePath, "utf8");

    try {
      const parsed = JSON.parse(raw);
      this.data = {
        ...this.data,
        ...parsed,
        settings: {
          ...deepClone(DEFAULT_SETTINGS),
          ...(parsed.settings ?? {}),
          theme: {
            ...deepClone(DEFAULT_SETTINGS.theme),
            ...(parsed.settings?.theme ?? {})
          },
          categories: {
            ...deepClone(DEFAULT_SETTINGS.categories),
            ...(parsed.settings?.categories ?? {})
          },
          featureToggles: {
            ...deepClone(DEFAULT_SETTINGS.featureToggles),
            ...(parsed.settings?.featureToggles ?? {})
          },
          serverStatus: {
            ...deepClone(DEFAULT_SETTINGS.serverStatus),
            ...(parsed.settings?.serverStatus ?? {})
          },
          logChannels: {
            ...deepClone(DEFAULT_SETTINGS.logChannels),
            ...(parsed.settings?.logChannels ?? {})
          },
          waitSystem: {
            ...deepClone(DEFAULT_SETTINGS.waitSystem),
            ...(parsed.settings?.waitSystem ?? {})
          },
          links: {
            ...deepClone(DEFAULT_SETTINGS.links),
            ...(parsed.settings?.links ?? {})
          },
          setupMessages: {
            ...deepClone(DEFAULT_SETTINGS.setupMessages),
            ...(parsed.settings?.setupMessages ?? {})
          },
          warningSystem: {
            ...deepClone(DEFAULT_SETTINGS.warningSystem),
            ...(parsed.settings?.warningSystem ?? {})
          },
          ticketSystem: {
            ...deepClone(DEFAULT_SETTINGS.ticketSystem),
            ...(parsed.settings?.ticketSystem ?? {})
          }
        }
      };
      await this.save();
    } catch {
      await this.save();
    }
  }

  async save() {
    this.savePromise = this.savePromise.then(async () => {
      try {
        const dir = path.dirname(this.filePath);
        await ensureDir(dir);
        
        const tempPath = `${this.filePath}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
        const content = JSON.stringify(this.data, null, 2);
        
        await fs.writeFile(tempPath, content, "utf8");
        
        let success = false;
        for (let i = 0; i < 7; i++) {
          try {
            await fs.rename(tempPath, this.filePath);
            success = true;
            break;
          } catch (err) {
            // Windows file locking errors
            if (err.code === "EPERM" || err.code === "EBUSY") {
              await new Promise(r => setTimeout(r, 300 * (i + 1)));
            } else if (err.code === "EXDEV") {
              // Cross-device link, use copy and unlink
              await fs.copyFile(tempPath, this.filePath);
              await fs.unlink(tempPath).catch(() => null);
              success = true;
              break;
            } else {
              // Try copy and unlink as a last resort for EPERM
              if (i === 6) {
                try {
                  await fs.copyFile(tempPath, this.filePath);
                  await fs.unlink(tempPath).catch(() => null);
                  success = true;
                  break;
                } catch(e) {}
              }
              throw err;
            }
          }
        }
        
        if (!success) {
          throw new Error(`Failed to rename temp file after 5 retries: ${tempPath}`);
        }
      } catch (err) {
        console.error("[Store] Kayit hatasi:", err);
      }
    });

    return this.savePromise;
  }

  get(targetPath, fallback = undefined) {
    if (!targetPath) {
      return this.data;
    }

    let cursor = this.data;
    for (const key of splitPath(targetPath)) {
      if (cursor == null || !(key in cursor)) {
        return fallback;
      }

      cursor = cursor[key];
    }

    return cursor;
  }

  async set(targetPath, value) {
    const keys = splitPath(targetPath);
    let cursor = this.data;
    while (keys.length > 1) {
      const key = keys.shift();
      if (!(key in cursor) || typeof cursor[key] !== "object" || cursor[key] === null) {
        cursor[key] = {};
      }
      cursor = cursor[key];
    }

    cursor[keys[0]] = value;
    await this.save();
    return value;
  }

  async update(targetPath, updater, fallbackValue = {}) {
    const current = this.get(targetPath, fallbackValue);
    const next = updater(deepClone(current));
    await this.set(targetPath, next);
    return next;
  }

  async push(targetPath, value, limit = null) {
    const list = this.get(targetPath, []);
    const next = [...list, value];
    const bounded = typeof limit === "number" ? next.slice(-limit) : next;
    await this.set(targetPath, bounded);
    return bounded;
  }

  async remove(targetPath, predicate) {
    const list = this.get(targetPath, []);
    const next = list.filter((entry) => !predicate(entry));
    await this.set(targetPath, next);
    return next;
  }
}
