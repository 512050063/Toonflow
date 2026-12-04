import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import { dirname, resolve } from "node:path";
import type { Request } from "express";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "@toonflow/file";
import conf from "@/utils/conf";
import { readLocalSessionToken } from "@/lib/localAuthCookie";
import { verify } from "@/utils/localAuth";
import { isEnabled as multiTenantEnabled } from "@/utils/multiTenant/mode";

export type LocalAccountScope = { key: string; userName: string };

const storage = new AsyncLocalStorage<LocalAccountScope | null>();
const accountFields = ["mediaProviderConfigs", "customProviders", "toonflowProvider", "toonflowAccount", "stores", "general"] as const;
let cachedKey = "";
let cachedSettings: Record<string, unknown> | null = null;

function dataDirectory() {
  return process.env.TOONFLOW_DATA_DIR ?? resolve(import.meta.dirname, "../../../../../data");
}

export function accountDirectoryKey(userNameKey: string) {
  const safe = userNameKey.normalize("NFKC").toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5_-]+/g, "_").slice(0, 48) || "account";
  const hash = createHash("sha256").update(userNameKey).digest("hex").slice(0, 8);
  return `${safe}-${hash}`;
}

function settingsPath(key: string) {
  return resolve(dataDirectory(), "localAccounts", key, "settings.json");
}

// 只在本机模式、非多租户会话下识别本地账号，避免污染平台租户隔离。
export function localAccountFromRequest(req: Request): LocalAccountScope | null {
  if (multiTenantEnabled() || req.res?.locals.multiTenantWeb || req.res?.locals.multiTenantUser) return null;
  const account = verify(readLocalSessionToken(req));
  if (!account) return null;
  return { key: accountDirectoryKey(account.userName.normalize("NFKC").toLowerCase()), userName: account.userName };
}

export function runWithLocalAccount<T>(scope: LocalAccountScope | null, fn: () => T): T {
  return storage.run(scope, fn);
}

export function currentLocalAccount(): LocalAccountScope | null {
  return storage.getStore() ?? null;
}

export function pickAccountFields(settings: Record<string, unknown>) {
  const result: Record<string, unknown> = {};
  for (const field of accountFields) if (Object.hasOwn(settings, field)) result[field] = settings[field];
  return result;
}

export function withoutAccountFields(settings: Record<string, unknown>) {
  const result = { ...settings };
  for (const field of accountFields) delete result[field];
  return result;
}

// 底层媒体工具是同步读取配置，账号配置用同步读盘换取零侵入的请求级隔离。
export function readAccountSettings(key: string): Record<string, unknown> | null {
  const path = settingsPath(key);
  if (!existsSync(path)) return null;
  try {
    if (cachedKey === path && cachedSettings) return cachedSettings;
    const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
    cachedKey = path;
    cachedSettings = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
    return cachedSettings;
  } catch {
    return null;
  }
}

export function writeAccountSettings(key: string, settings: Record<string, unknown>) {
  const path = settingsPath(key);
  mkdirSync(dirname(path), { mode: 0o700, recursive: true });
  writeFileSync(path, JSON.stringify(settings, null, 2), { mode: 0o600 });
  cachedKey = path;
  cachedSettings = settings;
}

// 账号首次使用时，从全局配置继承一份作为初始值；没有全局值则保持空配置。
export function ensureAccountSettings(key: string) {
  if (readAccountSettings(key)) return;
  const global = conf.get("settings", {}) as Record<string, unknown>;
  writeAccountSettings(key, pickAccountFields(global));
}

export function effectiveMediaProviderConfigs() {
  const account = currentLocalAccount();
  if (!account) return (conf.get("settings", {}) as Record<string, unknown>).mediaProviderConfigs;
  const saved = readAccountSettings(account.key);
  return saved?.mediaProviderConfigs ?? (conf.get("settings", {}) as Record<string, unknown>).mediaProviderConfigs;
}

export function effectiveApiKey(providerId: string) {
  const configs = effectiveMediaProviderConfigs();
  if (!configs || typeof configs !== "object" || Array.isArray(configs)) return "";
  const config = (configs as Record<string, unknown>)[providerId];
  return config && typeof config === "object" && !Array.isArray(config) && typeof (config as Record<string, unknown>).apiKey === "string"
    ? (config as Record<string, unknown>).apiKey as string : "";
}
