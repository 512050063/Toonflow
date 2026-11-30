// Toonflow 自定义中转站供应商（由「添加供应商」自动生成，可在此文件中继续调整）
export default {
  id: "custom",
  label: "元启中转站",
  version: "1.0.0",
  readme: "已验证编辑\n\nhttps://yuanqi.lk888.ai",
  rules: [
    { field: "apiKey", title: "API Key", type: "input", value: "" },
    { field: "baseUrl", title: "请求地址", type: "input", value: "https://api.lk888.ai" },
    { field: "protocol", title: "接入方式", type: "select", value: "openai", options: [{ value: "openai", label: "直连" }, { value: "async", label: "异步任务" }] }
  ],
  models: [
    {
      "id": "tt-image-2.5",
      "label": "tt-image-2.5",
      "type": "image",
      "mode": [
        "text"
      ]
    },
    {
      "id": "doubao-seedream-4-5-251128",
      "label": "Seedream 4.5",
      "type": "image",
      "mode": [
        "text"
      ]
    },
    {
      "id": "seedance-2.5-flash",
      "label": "Seedance 2.5 Flash",
      "type": "video",
      "durationResolutionMap": [
        {
          "duration": [
            5,
            10
          ],
          "resolution": [
            "720p",
            "1080p"
          ]
        }
      ],
      "mode": [
        "text"
      ],
      "audio": false
    }
  ],
  async getBalance() {
    const base = baseUrl(this.config, "https://api.lk888.ai");
    const response = await this.tool.fetch(base + "/v1/skills/balance", {
      headers: { Accept: "application/json", Authorization: "Bearer " + apiKey(this.config) },
      signal: this.signal,
    });
    const json = await readJson(response);
    if (!response.ok) throw new Error(this.tool.errorMessage(json || ("HTTP " + response.status)) || "余额查询失败");
    const data = json && typeof json === "object" && json.balance !== undefined ? json : json && json.data;
    const balance = Number(data && data.balance);
    if (!Number.isFinite(balance)) throw new Error("余额响应格式不正确");
    const quota = data && data.api_key_quota && typeof data.api_key_quota === "object" ? data.api_key_quota : undefined;
    const limit = Number(quota && quota.limit);
    const used = Number(quota && quota.used);
    const unit = typeof data.unit === "string" && data.unit.trim() ? data.unit.trim() : "算力";
    return {
      balance,
      unit,
      ...(quota ? { keyBalance: Number.isFinite(limit) && limit > 0 && Number.isFinite(used) ? Math.max(0, limit - used) : null } : {}),
      ...(Number.isFinite(used) ? { totalConsumption: used } : {}),
    };
  },
  async getPrice(request) {
    const type = request && request.type;
    if (type !== "image" && type !== "video" && type !== "audio") return null;
    const model = String((request && request.model) || "").trim();
    if (!model) return null;
    const base = baseUrl(this.config, "https://api.lk888.ai");
    const response = await this.tool.fetch(base + "/v1/skills/models/" + model + "/pricing?status=active", {
      headers: { Accept: "application/json", "Accept-Language": "zh-CN", Authorization: "Bearer " + apiKey(this.config) },
      signal: this.signal,
    });
    const json = await readJson(response);
    if (!response.ok) throw new Error(this.tool.errorMessage(json || ("HTTP " + response.status)) || "价格查询失败");
    const estimates = json ? estimateLkPrice(json, request) : [];
    if (!json || json.available_for_this_key === false || !estimates.length) {
      return { price: "渠道未开通", tips: "当前 API Key 未开通该模型的渠道分组，暂无法生成；请在官网 API 密钥管理中为该 Key 补充分组，或改用默认渠道策略后重试。" };
    }
    const best = estimates.reduce(function (left, right) { return right.amount < left.amount ? right : left; });
    const price = "≈ " + formatPrice(best.amount) + " " + (best.unit || "算力");
    const label = best.method === "按次" ? "按次计费" : best.method === "按秒" ? "按秒计费" : "按 token 计费";
    const tips = "预计消耗 " + price + "（" + label + "，" + best.basis + "，" + best.group + " 渠道当前档）。"
      + "按当前可用渠道的最低价估算，实际扣费以供应商结算为准；生成后余额会自动刷新。";
    return { price, tips };
  },
  async generateImage(request) {
    const base = baseUrl(this.config, "https://api.lk888.ai");
    const key = apiKey(this.config);
    const headers = jsonHeaders(key);
    const body = { model: request.model, prompt: request.prompt };
    if (request.n && request.n > 1) body.n = request.n;
    if (typeof request.size === "string" && /^[0-9]+x[0-9]+$/.test(request.size)) body.size = request.size;
    if (typeof request.ratio === "string" && /^[0-9]+:[0-9]+$/.test(request.ratio)) body.aspect_ratio = request.ratio;
    const protocol = this.config.protocol || "openai";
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
    const base = baseUrl(this.config, "https://api.lk888.ai");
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

function baseUrl(config, fallback) {
  return String(config.baseUrl || fallback).replace(/\/+$/, "");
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
    if (typeof item === "string" && /^https?:\/\//i.test(item)) assets.push({ type: "url", url: item, mediaType: "image" });
    else if (item && typeof item.url === "string" && /^https?:\/\//i.test(item.url)) assets.push({ type: "url", url: item.url, mediaType: "image" });
    else if (item && typeof item.b64_json === "string" && item.b64_json) assets.push({ type: "base64", data: item.b64_json, mimeType: "image/png", mediaType: "image" });
  }
  return assets;
}

function pickUrls(value) {
  const data = value && value.data && typeof value.data === "object" ? value.data : undefined;
  const direct = [value && value.url, value && value.video_url, value && value.output_url, value && value.result && value.result.url,
    data && data.url, data && data.video_url, data && data.output_url, data && data.result && data.result.url];
  const found = direct.filter(function (item) { return typeof item === "string" && /^https?:\/\//i.test(item); });
  if (found.length) return unique(found);
  const urls = [];
  const visit = function (item, depth, key) {
    if (depth > 6 || item == null) return;
    if (typeof item === "string") {
      if (/^https?:\/\//i.test(item) && !/^(input|inputs|request|prompt|image_url|thumbnail|cover)$/i.test(key || "")) urls.push(item);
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

// ACT: 上游计价规则见 GET /v1/skills/models/{name}/pricing 的 pricing_note；这里只做估算，不参与结算。
function estimateLkPrice(payload, request) {
  const groups = Array.isArray(payload.channel_groups) ? payload.channel_groups : [];
  const results = [];
  for (const group of groups) {
    if (!group || group.is_active !== true || group.in_key_whitelist === false || group.excluded_for_this_key === true) continue;
    const method = String(group.billing_method || "");
    const base = Number(group.base_price);
    if (!Number.isFinite(base)) continue;
    const factors = optionFactors(group.option_prices, request);
    const minPrice = Number(group.min_price);
    let amount = 0;
    let basis = "";
    if (method === "按次") {
      amount = factors.matched ? base * factors.multiplier + factors.addition : Number.isFinite(minPrice) ? minPrice : base;
      basis = "单次";
    } else if (method === "按秒") {
      const seconds = Number(request.duration) > 0 ? Number(request.duration) : 10;
      let perSecond = factors.matched ? base * factors.multiplier + factors.addition : Number.isFinite(minPrice) ? minPrice : base;
      const referenceMultiplier = Number(group.reference_video_output_multiplier);
      if (hasVideoReference(request) && Number.isFinite(referenceMultiplier) && referenceMultiplier > 0) perSecond *= referenceMultiplier;
      amount = perSecond * seconds;
      basis = seconds + " 秒";
    } else if (method === "按token") {
      const rate = Number(group.output_token_price);
      if (!Number.isFinite(rate)) continue;
      const seconds = Number(request.duration) > 0 ? Number(request.duration) : 5;
      const withVideo = Number(group.with_video_output_token_price);
      const unitPrice = hasVideoReference(request) && Number.isFinite(withVideo) && withVideo > 0 ? withVideo : rate;
      amount = seconds * tokensForResolution(request.resolution) * unitPrice / 1000000;
      basis = seconds + " 秒 · " + String(request.resolution || "720p");
    } else continue;
    const discount = Number(group.current_time_discount);
    if (Number.isFinite(discount) && discount > 0) amount *= discount;
    if (!Number.isFinite(amount) || amount < 0) continue;
    results.push({ amount, method, basis, group: String(group.group_name || "可用渠道"), unit: "算力" });
  }
  return results;
}

function optionFactors(options, request) {
  const other = request && request.other && typeof request.other === "object" ? request.other : {};
  const values = {
    duration: request && request.duration,
    resolution: request && request.resolution,
    ratio: request && request.ratio,
    aspect_ratio: request && request.ratio,
    size: request && request.size,
    quality: request && request.quality || other.quality,
    version: other.version,
    background: other.background,
    n: request && request.n,
  };
  let multiplier = 1;
  let addition = 0;
  let matched = 0;
  for (const option of Array.isArray(options) ? options : []) {
    const name = String(option && option.param_name || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
    if (!Object.prototype.hasOwnProperty.call(values, name)) continue;
    const actual = values[name];
    if (actual === undefined || actual === null || actual === "") continue;
    if (!optionMatches(actual, option.option_value)) continue;
    const factor = Number(option.price_multiplier);
    const extra = Number(option.price_addition);
    if (Number.isFinite(factor)) multiplier *= factor;
    if (Number.isFinite(extra)) addition += extra;
    matched++;
  }
  return { multiplier, addition, matched };
}

function optionMatches(actual, expected) {
  if (expected === undefined || expected === null || expected === "") return false;
  const left = String(actual).trim().toLowerCase();
  const right = String(expected).trim().toLowerCase();
  if (left === right) return true;
  const number = Number(expected);
  return Number.isFinite(number) && Number(actual) === number;
}

function tokensForResolution(resolution) {
  const value = String(resolution || "720p").toLowerCase();
  if (value.indexOf("480") >= 0) return 9600;
  if (value.indexOf("1080") >= 0) return 48600;
  if (value.indexOf("4k") >= 0) return 194400;
  return 21600;
}

function hasVideoReference(request) {
  if (!request) return false;
  if (Array.isArray(request.videos) && request.videos.length) return true;
  const other = request.other && typeof request.other === "object" ? request.other : {};
  return !!(other.video_url || Array.isArray(other.videos) && other.videos.length);
}

function formatPrice(value) {
  if (value >= 100) return value.toFixed(1);
  if (value >= 1) return value.toFixed(2);
  return value.toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
}
