import fs from "node:fs/promises";
import path from "node:path";

export async function ensureDir(targetPath) {
  await fs.mkdir(targetPath, { recursive: true });
}

export async function ensureFile(filePath, fallbackContent = "{}\n") {
  try {
    await fs.access(filePath);
  } catch {
    await ensureDir(path.dirname(filePath));
    await fs.writeFile(filePath, fallbackContent, "utf8");
  }
}

export function nowIso() {
  return new Date().toISOString();
}

export function truncate(value, max = 1024) {
  if (!value) {
    return "-";
  }

  return value.length > max ? `${value.slice(0, max - 3)}...` : value;
}

export function toDisplayDate(input) {
  return new Intl.DateTimeFormat("tr-TR", {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(input));
}

export function safeChannelName(input) {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 90);
}

export function randomId(prefix = "id") {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function asArray(value) {
  return Array.isArray(value) ? value : [];
}

export function chunk(values, size) {
  const items = [...values];
  const groups = [];

  while (items.length) {
    groups.push(items.splice(0, size));
  }

  return groups;
}

export function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

export function parseIdList(raw) {
  return unique(
    raw
      .split(/[\s,]+/)
      .map((entry) => entry.trim())
      .filter(Boolean)
  );
}

export function overwriteSummary(overwrites) {
  return overwrites
    .map((overwrite) => {
      const allow = overwrite.allow.toArray().join(", ") || "-";
      const deny = overwrite.deny.toArray().join(", ") || "-";
      return `${overwrite.id}: allow[${allow}] deny[${deny}]`;
    })
    .join("\n");
}
