import type {
  MediaAsset, ProviderBalance, ProviderBalanceReadOptions, ProviderBillingEstimate,
  ProviderContextType, ProviderMediaProtocolTools, ProviderPriceEstimateOptions, ProviderWaitTaskOptions,
} from "@toonflow/providers";

type Dict = Record<string, unknown>;

const defaultIdKeys = ["id", "task_id", "taskId", "request_id", "requestId"] as const;
const defaultUrlSkipKeys = ["input", "inputs", "request", "prompt", "image_url", "thumbnail", "cover"] as const;
const defaultStatusKeys = ["status", "state", "task_status", "status_group"] as const;
const defaultFailureWords = /fail|error|cancel|expire|reject|denied|失败|错误|取消|超时|过期|异常|拒绝/;
const defaultSuccessWords = /success|succeed|complete|done|finish|成功|完成/;

const defaultBillingFields = {
  active: "is_active", whitelisted: "in_key_whitelist", excluded: "excluded_for_this_key",
  method: "billing_method", basePrice: "base_price", minPrice: "min_price", discount: "current_time_discount",
  optionPrices: "option_prices", referenceVideoOutputMultiplier: "reference_video_output_multiplier",
  outputTokenPrice: "output_token_price", videoTokenPrice: "with_video_output_token_price", name: "group_name",
};
const defaultOptionFields = { param: "param_name", value: "option_value", multiplier: "price_multiplier", addition: "price_addition" };
const defaultMethodNames = { perCall: ["按次", "percall", "per_call"], perSecond: ["按秒", "persecond", "per_second"], perToken: ["按token", "pertoken", "per_token"] };

function dict(value: unknown): Dict | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Dict : undefined;
}

/** 在响应根、data、task 三处依次查找字段，忽略空值。 */
function field(value: unknown, keys: readonly string[]): unknown {
  const root = dict(value);
  if (!root) return undefined;
  const sources = [root, dict(root.data), dict(root.task)];
  for (const source of sources) {
    if (!source) continue;
    for (const key of keys) if (source[key] !== undefined && source[key] !== null && source[key] !== "") return source[key];
  }
  return undefined;
}

function text(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

function unique(items: string[]): string[] {
  return [...new Set(items)];
}

function isUrl(value: unknown): value is string {
  return typeof value === "string" && /^https?:\/\//i.test(value);
}

function pickId(value: unknown, keys: readonly string[] = defaultIdKeys): string {
  return text(field(value, keys));
}

function pickImageAssets(value: unknown): MediaAsset[] {
  const root = dict(value);
  const items = root && Array.isArray(root.data) ? root.data
    : root && Array.isArray(root.images) ? root.images
    : root && Array.isArray(root.output) ? root.output
    : Array.isArray(value) ? value : [];
  const assets: MediaAsset[] = [];
  for (const item of items) {
    if (isUrl(item)) assets.push({ type: "url", url: item, mediaType: "image" });
    else {
      const entry = dict(item);
      if (!entry) continue;
      if (isUrl(entry.url)) assets.push({ type: "url", url: entry.url, mediaType: "image" });
      else if (typeof entry.b64_json === "string" && entry.b64_json) assets.push({ type: "base64", data: entry.b64_json, mimeType: "image/png", mediaType: "image" });
    }
  }
  return assets;
}

function pickUrls(value: unknown, skipKeys: readonly string[] = defaultUrlSkipKeys): string[] {
  const root = dict(value);
  const data = dict(root?.data);
  const direct = [root?.url, root?.video_url, root?.output_url, dict(root?.result)?.url,
    data?.url, data?.video_url, data?.output_url, dict(data?.result)?.url].filter(isUrl);
  if (direct.length) return unique(direct);
  const skip = new Set(skipKeys.map(key => key.toLowerCase()));
  const urls: string[] = [];
  const visit = (item: unknown, depth: number, key: string) => {
    if (depth > 6 || item == null) return;
    if (typeof item === "string") {
      if (isUrl(item) && !skip.has(key.toLowerCase())) urls.push(item);
      return;
    }
    if (Array.isArray(item)) { for (const child of item) visit(child, depth + 1, key); return; }
    const entry = dict(item);
    if (!entry) return;
    for (const name of Object.keys(entry)) visit(entry[name], depth + 1, name);
  };
  visit(value, 0, "");
  return unique(urls);
}

function pickStatus(value: unknown): string {
  return text(field(value, defaultStatusKeys)).toLowerCase();
}

function isFinal(value: unknown): boolean {
  const root = dict(value);
  return root?.is_final === true || dict(root?.data)?.is_final === true;
}

function pickFailure(value: unknown): string {
  const status = pickStatus(value);
  if (defaultFailureWords.test(status)) return "生成任务失败：" + status;
  const reason = text(field(value, ["error", "error_message", "fail_reason", "failReason"]));
  if (reason) return reason;
  const root = dict(value);
  if ([root?.success, dict(root?.data)?.success].some(item => item === false) && isFinal(value)) return "生成任务失败";
  return "";
}

async function readJson(response: Response): Promise<unknown> {
  const body = await response.text();
  if (!body) return undefined;
  try { return JSON.parse(body); } catch { return body; }
}

async function waitTask(context: ProviderContextType, options: ProviderWaitTaskOptions): Promise<string[]> {
  const timeoutMs = options.timeoutMs ?? 30 * 60 * 1000;
  const intervalMs = options.intervalMs ?? 5000;
  const maxFailures = options.maxFailures ?? 6;
  const deadline = Date.now() + timeoutMs;
  let failures = 0;
  const headers = options.headers ?? { Accept: "application/json" };
  const candidates = options.statusUrls(options.taskId);
  while (Date.now() < deadline) {
    if (context.signal?.aborted) throw new Error("生成任务已取消");
    await new Promise(resolve => setTimeout(resolve, intervalMs));
    let json: unknown;
    try {
      let response: Response | undefined;
      for (const url of candidates) {
        const candidate = await context.tool.fetch(url, { headers, signal: context.signal });
        if (candidate.status !== 404 && candidate.status !== 405) { response = candidate; break; }
        await candidate.body?.cancel?.();
      }
      if (!response) throw new Error("没有可用的任务状态端点");
      json = await readJson(response);
      if (!response.ok) throw new Error(context.tool.errorMessage(json || ("HTTP " + response.status)) || ("查询生成任务失败：HTTP " + response.status));
    } catch (error) {
      if (context.signal?.aborted) throw error;
      failures++;
      if (failures >= maxFailures) throw new Error("轮询任务状态失败：" + (error instanceof Error ? error.message : String(error)));
      continue;
    }
    failures = 0;
    const failure = pickFailure(json);
    if (failure) throw new Error(context.tool.errorMessage(json) || failure);
    const urls = pickUrls(json);
    if (urls.length) return urls;
    if (isFinal(json) || defaultSuccessWords.test(pickStatus(json))) return [];
  }
  throw new Error("生成任务超时（" + Math.round(timeoutMs / 60000) + " 分钟）");
}

function readBalance(json: unknown, options: ProviderBalanceReadOptions = {}): ProviderBalance | null {
  const balance = Number(field(json, options.balanceKeys ?? ["balance", "credit", "remaining"]));
  if (!Number.isFinite(balance)) return null;
  const quota = dict(field(json, options.quotaKeys ?? ["api_key_quota", "quota"]));
  const limit = Number(quota && field(quota, options.limitKeys ?? ["limit", "total"]));
  const used = Number(quota && field(quota, options.usedKeys ?? ["used", "consumption"]));
  const rawUnit = text(field(json, options.unitKeys ?? ["unit", "currency"]));
  return {
    balance,
    unit: rawUnit || options.defaultUnit || "额度",
    ...(quota ? { keyBalance: Number.isFinite(limit) && limit > 0 && Number.isFinite(used) ? Math.max(0, limit - used) : null } : {}),
    ...(Number.isFinite(used) ? { totalConsumption: used } : {}),
  };
}

function requestValues(request: ProviderPriceEstimateOptions["request"]): Dict {
  const source = request as Dict;
  const other = dict(source.other) ?? {};
  return {
    duration: source.duration, resolution: source.resolution, ratio: source.ratio, aspect_ratio: source.ratio,
    size: source.size, quality: source.quality ?? other.quality, version: other.version, background: other.background, n: source.n,
  };
}

function tokensForResolution(resolution: string): number {
  const value = resolution.toLowerCase();
  if (value.includes("480")) return 9600;
  if (value.includes("1080")) return 48600;
  if (value.includes("4k")) return 194400;
  return 21600;
}

function hasVideoReference(request: ProviderPriceEstimateOptions["request"]): boolean {
  const source = request as Dict;
  if (Array.isArray(source.videos) && source.videos.length) return true;
  const other = dict(source.other) ?? {};
  return !!(other.video_url || (Array.isArray(other.videos) && other.videos.length));
}

function optionFactors(options: unknown, values: Dict, fields: typeof defaultOptionFields) {
  let multiplier = 1;
  let addition = 0;
  let matched = 0;
  for (const item of Array.isArray(options) ? options : []) {
    const option = dict(item);
    if (!option) continue;
    const name = text(option[fields.param]).toLowerCase().replace(/[\s-]+/g, "_");
    if (!Object.prototype.hasOwnProperty.call(values, name)) continue;
    const actual = values[name];
    if (actual === undefined || actual === null || actual === "") continue;
    const expected = option[fields.value];
    if (expected === undefined || expected === null || expected === "") continue;
    const left = String(actual).trim().toLowerCase();
    const right = String(expected).trim().toLowerCase();
    const expectedNumber = Number(expected);
    if (left !== right && !(Number.isFinite(expectedNumber) && Number(actual) === expectedNumber)) continue;
    const factor = Number(option[fields.multiplier]);
    const extra = Number(option[fields.addition]);
    if (Number.isFinite(factor)) multiplier *= factor;
    if (Number.isFinite(extra)) addition += extra;
    matched++;
  }
  return { multiplier, addition, matched };
}

function methodKind(method: string, names: ProviderPriceEstimateOptions["methodNames"]): "perCall" | "perSecond" | "perToken" | "" {
  const value = method.toLowerCase().replace(/[\s_-]+/g, "");
  const configured = names ?? {};
  const groups = [
    ["perCall", configured.perCall ?? defaultMethodNames.perCall],
    ["perSecond", configured.perSecond ?? defaultMethodNames.perSecond],
    ["perToken", configured.perToken ?? defaultMethodNames.perToken],
  ] as const;
  for (const [kind, candidates] of groups) {
    if (candidates.some(name => value.includes(name.toLowerCase().replace(/[\s_-]+/g, "")))) return kind;
  }
  return "";
}

function estimatePrice(options: ProviderPriceEstimateOptions): ProviderBillingEstimate[] {
  const fields = { ...defaultBillingFields, ...options.fields };
  const optionFields = { ...defaultOptionFields, ...options.optionFields };
  const methodNames = { ...defaultMethodNames, ...options.methodNames };
  const values = options.requestValues ? options.requestValues(options.request) : requestValues(options.request);
  const results: ProviderBillingEstimate[] = [];
  for (const raw of options.groups) {
    const group = dict(raw);
    if (!group || group[fields.active] !== true || group[fields.whitelisted] === false || group[fields.excluded] === true) continue;
    const kind = methodKind(text(group[fields.method]), methodNames);
    if (!kind) continue;
    const base = Number(group[fields.basePrice]);
    if (!Number.isFinite(base)) continue;
    const factors = optionFactors(group[fields.optionPrices], values, optionFields);
    const minPrice = Number(group[fields.minPrice]);
    const seconds = Number(values.duration) > 0 ? Number(values.duration) : kind === "perSecond" ? 10 : 5;
    let amount = 0;
    let basis = "";
    let label = "";
    if (kind === "perCall") {
      amount = factors.matched ? base * factors.multiplier + factors.addition : Number.isFinite(minPrice) ? minPrice : base;
      basis = "单次";
      label = "按次";
    } else if (kind === "perSecond") {
      let perSecond = factors.matched ? base * factors.multiplier + factors.addition : Number.isFinite(minPrice) ? minPrice : base;
      const multiplier = Number(group[fields.referenceVideoOutputMultiplier]);
      if (hasVideoReference(options.request) && Number.isFinite(multiplier) && multiplier > 0) perSecond *= multiplier;
      amount = perSecond * seconds;
      basis = seconds + " 秒";
      label = "按秒";
    } else {
      const rate = Number(group[fields.outputTokenPrice]);
      if (!Number.isFinite(rate)) continue;
      const withVideo = Number(group[fields.videoTokenPrice]);
      const unitPrice = hasVideoReference(options.request) && Number.isFinite(withVideo) && withVideo > 0 ? withVideo : rate;
      const tokens = options.tokensForResolution ? options.tokensForResolution(String(values.resolution ?? "")) : tokensForResolution(String(values.resolution ?? ""));
      amount = seconds * tokens * unitPrice / 1000000;
      basis = seconds + " 秒 · " + String(values.resolution || "720p");
      label = "按 token";
    }
    const discount = Number(group[fields.discount]);
    if (Number.isFinite(discount) && discount > 0) amount *= discount;
    if (!Number.isFinite(amount) || amount < 0) continue;
    results.push({ amount, method: label, basis, group: text(group[fields.name]) || "可用渠道", unit: options.unit ?? "额度" });
  }
  return results;
}

function formatPrice(value: number): string {
  if (value >= 100) return value.toFixed(1);
  if (value >= 1) return value.toFixed(2);
  return value.toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
}

export function createMediaProtocolTools(): ProviderMediaProtocolTools {
  return { readJson, pickId, pickImageAssets, pickUrls, pickStatus, isFinal, pickFailure, waitTask, readBalance, estimatePrice, formatPrice };
}
