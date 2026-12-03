import { mediaModelsSchema } from "@/utils/media/provider";
import type { z } from "zod";

export type CustomProviderModel = z.infer<typeof mediaModelsSchema>[number];

export type CustomProviderInput = {
  label: string;
  remark?: string;
  homepage?: string;
  baseUrl: string;
  protocol: "openai" | "async";
  models: CustomProviderModel[];
};

const videoKeywords = /video|veo|sora|kling|hailuo|jimeng|seedance|runway|luma|pika|minimax|wan[0-9x]|cogvideo|vidu|ltx|mochi/i;
const imageKeywords = /image|img|flux|dall|seedream|seededit|gpt-image|midjourney|\bmj\b|nano|banana|qwen-image|kolors|stable|sdxl|\bsd3?\b|ideogram|recraft|imagen/i;

/** ACT: 按名称猜测类型，仅在拉取模型列表时给出默认值，用户可在界面中修改。 */
export function guessModelType(id: string): "image" | "video" | "text" {
  if (videoKeywords.test(id)) return "video";
  if (imageKeywords.test(id)) return "image";
  return "text";
}

export function normalizeBaseUrl(value: string) {
  return value.trim().replace(/\/+$/, "").replace(/\/v1$/i, "");
}

export function slugForLabel(label: string, existing: Set<string>) {
  const latin = label.toLowerCase().replace(/[^a-z0-9]+/g, "");
  const base = /^[a-z]/.test(latin) ? latin.slice(0, 24) : `custom${latin}`.slice(0, 30);
  const candidate = /^[a-z]/.test(base) ? base : `custom${Date.now().toString(36)}`;
  let id = candidate || "custom";
  let index = 2;
  while (existing.has(id) || id === "toonflow") id = `${candidate.slice(0, 26)}${index++}`;
  return id;
}

const sourceTemplate = `// Toonflow 自定义中转站供应商（由「添加供应商」自动生成，可在此文件中继续调整）
export default {
  id: __ID__,
  label: __LABEL__,
  version: "1.0.0",
  readme: __README__,
  rules: [
    { field: "apiKey", title: "API Key", type: "input", value: "" },
    { field: "baseUrl", title: "请求地址", type: "input", value: __BASE_URL__ },
    { field: "protocol", title: "接入方式", type: "select", value: __PROTOCOL__, options: [{ value: "openai", label: "直连" }, { value: "async", label: "异步任务" }] }
  ],
  models: __MODELS__,
  async getBalance() {
    const base = baseUrl(this.config, __BASE_URL__);
    const key = apiKey(this.config);
    const candidates = ["/v1/skills/balance", "/v1/balance", "/api/v1/balance"];
    for (const path of candidates) {
      try {
        const response = await this.tool.fetch(base + path, {
          headers: { Accept: "application/json", Authorization: "Bearer " + key },
          signal: this.signal,
        });
        if (!response.ok) { await response.body?.cancel?.(); continue; }
        const json = await readJson(response);
        const balance = this.tool.mediaProtocol.readBalance(json);
        if (balance) {
          cachedBalanceUnit = balance.unit;
          return balance;
        }
      } catch (error) {
        // ACT: 并非所有中转站都提供余额接口，逐个端点探测，失败不阻断生成。
      }
    }
    return null;
  },
  async getPrice(request) {
    const model = String((request && request.model) || "").trim();
    if (!model) return null;
    const base = baseUrl(this.config, __BASE_URL__);
    const key = apiKey(this.config);
    const candidates = [
      "/v1/skills/models/" + encodeURIComponent(model) + "/pricing?status=active",
      "/v1/models/" + encodeURIComponent(model) + "/pricing",
    ];
    for (const path of candidates) {
      try {
        const response = await this.tool.fetch(base + path, {
          headers: { Accept: "application/json", "Accept-Language": "zh-CN", Authorization: "Bearer " + key },
          signal: this.signal,
        });
        if (!response.ok) { await response.body?.cancel?.(); continue; }
        const json = await readJson(response);
        if (!json || typeof json !== "object") continue;
        const groups = Array.isArray(json.channel_groups) ? json.channel_groups : [];
        if (!groups.length) continue;
        let unit = cachedBalanceUnit;
        if (!unit) {
          try {
            const balance = await this.getBalance();
            unit = balance && balance.unit ? balance.unit : "额度";
          } catch (error) { unit = "额度"; }
        }
        const estimates = this.tool.mediaProtocol.estimatePrice({ groups, request, unit });
        if (json.available_for_this_key === false || !estimates.length) {
          return { price: "渠道未开通", tips: "当前 API Key 未开通该模型的渠道分组，请在官网 API 密钥管理中为该 Key 补充分组。" };
        }
        const best = estimates.reduce((left, right) => right.amount < left.amount ? right : left);
        const price = "≈ " + this.tool.mediaProtocol.formatPrice(best.amount) + " " + best.unit;
        const tips = "预计消耗 " + price + "（" + best.method + "计费，" + best.basis + "，" + best.group + " 渠道当前档）。"
          + "按当前可用渠道的最低价估算，实际扣费以供应商结算为准。";
        return { price, tips };
      } catch (error) {
        // ACT: 无定价接口的中转站返回 null，页面显示“无法计算价格”，不影响生成。
      }
    }
    return null;
  },
  async generateImage(request) {
    const base = baseUrl(this.config, __BASE_URL__);
    const key = apiKey(this.config);
    const headers = jsonHeaders(key);
    const body = { model: request.model, prompt: request.prompt };
    if (request.n && request.n > 1) body.n = request.n;
    if (typeof request.size === "string" && /^[0-9]+x[0-9]+$/.test(request.size)) body.size = request.size;
    if (typeof request.ratio === "string" && /^[0-9]+:[0-9]+$/.test(request.ratio)) body.aspect_ratio = request.ratio;
    const protocol = this.config.protocol || __PROTOCOL__;
    const url = protocol === "async" ? base + "/v1/media/generate" : base + "/v1/images/generations";
    if (protocol === "async") body.type = "image";
    let response = await this.tool.fetch(url, { method: "POST", headers: headers, body: JSON.stringify(body), signal: this.signal });
    let json = await readJson(response);
    // ACT: 元启等中转站图片也走 /v1/media/generate，直连报端点不支持时自动回退。
    if (!response.ok && protocol !== "async") {
      const message = JSON.stringify(json);
      if (response.status === 404 || response.status === 405 || message.indexOf("/v1/media/generate") >= 0) {
        body.type = "image";
        response = await this.tool.fetch(base + "/v1/media/generate", { method: "POST", headers: headers, body: JSON.stringify(body), signal: this.signal });
        json = await readJson(response);
      }
    }
    if (!response.ok) throw new Error(this.tool.errorMessage(json || ("HTTP " + response.status)) || ("生图请求失败：HTTP " + response.status));
    const images = pickImageAssets(json);
    if (images.length) return images;
    const taskId = pickId(json);
    if (!taskId) throw new Error("生图响应中没有图片或任务 ID");
    if (this.saveTaskData) await this.saveTaskData({ taskId: taskId });
    const urls = await waitMediaTask(this, base, key, taskId);
    if (!urls.length) throw new Error("生图任务已完成，但没有返回图片地址");
    return urls.map(function (url) { return { type: "url", url: url, mediaType: "image" }; });
  },
  async generateVideo(request) {
    const base = baseUrl(this.config, __BASE_URL__);
    const key = apiKey(this.config);
    const body = { model: request.model, prompt: request.prompt };
    if (request.duration) body.duration = request.duration;
    if (request.resolution) body.resolution = request.resolution;
    if (typeof request.ratio === "string" && /^[0-9]+:[0-9]+$/.test(request.ratio)) body.aspect_ratio = request.ratio;
    const payload = JSON.stringify(body);
    let response = await this.tool.fetch(base + "/v1/media/generate", {
      method: "POST", headers: jsonHeaders(key), body: payload, signal: this.signal,
    });
    if (response.status === 404 || response.status === 405) {
      // ACT: 部分中转站不提供 /v1/media/generate，回退到 OpenAI 风格的 /v1/videos。
      await response.body?.cancel?.();
      response = await this.tool.fetch(base + "/v1/videos", {
        method: "POST", headers: jsonHeaders(key), body: payload, signal: this.signal,
      });
    }
    const json = await readJson(response);
    if (!response.ok) throw new Error(this.tool.errorMessage(json || ("HTTP " + response.status)) || ("生视频请求失败：HTTP " + response.status));
    const urls = pickUrls(json);
    const taskId = pickId(json);
    if (!taskId) {
      if (urls.length) return urls.map(function (url) { return { type: "url", url: url, mediaType: "video" }; });
      throw new Error("生视频响应中没有视频或任务 ID");
    }
    if (this.saveTaskData) await this.saveTaskData({ taskId: taskId });
    const videoUrls = await waitMediaTask(this, base, key, taskId);
    if (!videoUrls.length) throw new Error("生视频任务已完成，但没有返回视频地址");
    return videoUrls.map(function (url) { return { type: "url", url: url, mediaType: "video" }; });
  }
};

// ACT: 余额接口返回的单位在估价时复用，避免不同中转站单位叫法不一致。
let cachedBalanceUnit = "";

function baseUrl(config, fallback) {
  return String(config.baseUrl || fallback).replace(/\\/+$/, "");
}

function apiKey(config) {
  return String(config.apiKey || "").trim();
}

function jsonHeaders(key) {
  return { "Content-Type": "application/json", Accept: "application/json", Authorization: "Bearer " + key };
}

async function readJson(response) {
  const text = await response.text();
  if (!text) return undefined;
  try { return JSON.parse(text); } catch (error) { return text; }
}

function pickId(value) {
  if (!value || typeof value !== "object") return "";
  const data = value.data && typeof value.data === "object" ? value.data : undefined;
  const candidates = [value.id, value.task_id, value.taskId, value.request_id, value.requestId,
    data && data.id, data && data.task_id, data && data.taskId, data && data.request_id];
  for (const item of candidates) {
    if (typeof item === "string" && item.trim()) return item.trim();
    if (typeof item === "number" && Number.isFinite(item)) return String(item);
  }
  return "";
}

function pickImageAssets(value) {
  const items = value && Array.isArray(value.data) ? value.data
    : value && Array.isArray(value.images) ? value.images
    : value && Array.isArray(value.output) ? value.output
    : Array.isArray(value) ? value : [];
  const assets = [];
  for (const item of items) {
    if (typeof item === "string" && /^https?:\\/\\//i.test(item)) assets.push({ type: "url", url: item, mediaType: "image" });
    else if (item && typeof item.url === "string" && /^https?:\\/\\//i.test(item.url)) assets.push({ type: "url", url: item.url, mediaType: "image" });
    else if (item && typeof item.b64_json === "string" && item.b64_json) assets.push({ type: "base64", data: item.b64_json, mimeType: "image/png", mediaType: "image" });
  }
  return assets;
}

function pickUrls(value) {
  const data = value && value.data && typeof value.data === "object" ? value.data : undefined;
  const direct = [value && value.url, value && value.video_url, value && value.output_url, value && value.result && value.result.url,
    data && data.url, data && data.video_url, data && data.output_url, data && data.result && data.result.url];
  const found = direct.filter(function (item) { return typeof item === "string" && /^https?:\\/\\//i.test(item); });
  if (found.length) return unique(found);
  const urls = [];
  const visit = function (item, depth, key) {
    if (depth > 6 || item == null) return;
    if (typeof item === "string") {
      if (/^https?:\\/\\//i.test(item) && !/^(input|inputs|request|prompt|image_url|thumbnail|cover)$/i.test(key || "")) urls.push(item);
      return;
    }
    if (Array.isArray(item)) { for (const child of item) visit(child, depth + 1, key); return; }
    if (typeof item !== "object") return;
    for (const name of Object.keys(item)) visit(item[name], depth + 1, name);
  };
  visit(value, 0, "");
  return unique(urls);
}

function unique(items) {
  return Array.from(new Set(items));
}

function pickStatus(value) {
  if (!value || typeof value !== "object") return "";
  const data = value.data && typeof value.data === "object" ? value.data : undefined;
  const candidates = [value.status, value.state, value.task_status, value.status_group,
    data && data.status, data && data.state, data && data.task_status, data && data.status_group];
  for (const item of candidates) if (typeof item === "string" && item.trim()) return item.trim().toLowerCase();
  return "";
}

function isFinal(value) {
  if (!value || typeof value !== "object") return false;
  const data = value.data && typeof value.data === "object" ? value.data : undefined;
  return value.is_final === true || (data && data.is_final === true);
}

// ACT: is_final 只表示轮询结束，失败任务同样为 true，必须优先按状态和错误字段判断失败。
function pickFailure(value) {
  const status = pickStatus(value);
  if (/fail|error|cancel|expire|reject|denied|失败|错误|取消|超时|过期|异常|拒绝/.test(status)) return "生成任务失败：" + status;
  if (!value || typeof value !== "object") return "";
  const data = value.data && typeof value.data === "object" ? value.data : undefined;
  const errors = [value.error, value.error_message, value.fail_reason, value.failReason,
    data && data.error, data && data.error_message, data && data.fail_reason, data && data.failReason];
  for (const item of errors) if (typeof item === "string" && item.trim()) return item.trim();
  if ([value.success, data && data.success].some(function (item) { return item === false; }) && isFinal(value)) return "生成任务失败";
  return "";
}

async function fetchTaskStatus(context, base, key, taskId) {
  const query = "?task_id=" + encodeURIComponent(taskId);
  const headers = { Accept: "application/json", Authorization: "Bearer " + key };
  const response = await context.tool.fetch(base + "/v1/media/status" + query, { headers: headers, signal: context.signal });
  if (response.status !== 404 && response.status !== 405) return response;
  // ACT: 元启等平台使用 /v1/skills/task-status 查询异步任务。
  await response.body?.cancel?.();
  return context.tool.fetch(base + "/v1/skills/task-status" + query, { headers: headers, signal: context.signal });
}

async function waitMediaTask(context, base, key, taskId) {
  const deadline = Date.now() + 30 * 60 * 1000;
  let failures = 0;
  while (Date.now() < deadline) {
    if (context.signal && context.signal.aborted) throw new Error("生成任务已取消");
    await new Promise(function (resolve) { setTimeout(resolve, 5000); });
    let json;
    try {
      const response = await fetchTaskStatus(context, base, key, taskId);
      json = await readJson(response);
      if (!response.ok) throw new Error(context.tool.errorMessage(json || ("HTTP " + response.status)) || ("查询生成任务失败：HTTP " + response.status));
    } catch (error) {
      // ACT: 视频轮询耗时长，单次网络抖动不应终止任务，连续失败才放弃。
      if (context.signal && context.signal.aborted) throw error;
      failures++;
      if (failures >= 6) throw new Error("轮询任务状态失败：" + (error && error.message ? error.message : error));
      continue;
    }
    failures = 0;
    const failure = pickFailure(json);
    if (failure) throw new Error(context.tool.errorMessage(json) || failure);
    const urls = pickUrls(json);
    if (urls.length) return urls;
    const status = pickStatus(json);
    if (isFinal(json) || /success|succeed|complete|done|finish|成功|完成/.test(status)) return [];
  }
  throw new Error("生成任务超时（30 分钟）");
}
`;

export function createCustomProviderSource(input: CustomProviderInput & { id: string }) {
  const readme = [input.remark?.trim(), input.homepage?.trim()].filter(Boolean).join("\n\n");
  return sourceTemplate
    .replace("__ID__", JSON.stringify(input.id))
    .replace("__LABEL__", JSON.stringify(input.label))
    .replace("__README__", JSON.stringify(readme))
    .replaceAll("__BASE_URL__", JSON.stringify(normalizeBaseUrl(input.baseUrl)))
    .replaceAll("__PROTOCOL__", JSON.stringify(input.protocol))
    .replace("__MODELS__", JSON.stringify(input.models, null, 2).replace(/\n/g, "\n  "));
}
