// Toonflow 自定义中转站供应商（由「添加供应商」自动生成，可在此文件中继续调整）
// 通用协议逻辑由宿主注入的 this.tool.mediaProtocol 提供；本文件只保留平台方言。
export default {
  id: "custom",
  label: "元启中转站",
  version: "1.1.0",
  readme: "已验证编辑\n\nhttps://yuanqi.lk888.ai",
  rules: [
    { field: "apiKey", title: "API Key", type: "input", value: "" },
    { field: "baseUrl", title: "请求地址", type: "input", value: "https://api.lk888.ai" },
    { field: "protocol", title: "接入方式", type: "select", value: "openai", options: [{ value: "openai", label: "直连" }, { value: "async", label: "异步任务" }] }
  ],
  models: [
    { id: "tt-image-2.5", label: "tt-image-2.5", type: "image", mode: ["text"] },
    { id: "doubao-seedream-4-5-251128", label: "Seedream 4.5", type: "image", mode: ["text"] },
    {
      id: "seedance-2.5-flash", label: "Seedance 2.5 Flash", type: "video",
      durationResolutionMap: [{ duration: [5, 10], resolution: ["720p", "1080p"] }],
      mode: ["text"], audio: false,
    }
  ],
  async getBalance() {
    const base = String(this.config.baseUrl || "https://api.lk888.ai").replace(/\/+$/, "");
    const response = await this.tool.fetch(base + "/v1/skills/balance", {
      headers: { Accept: "application/json", Authorization: "Bearer " + String(this.config.apiKey || "").trim() },
      signal: this.signal,
    });
    const json = await this.tool.mediaProtocol.readJson(response);
    if (!response.ok) throw new Error(this.tool.errorMessage(json || ("HTTP " + response.status)) || "余额查询失败");
    // 元启返回 { balance, unit, api_key_quota: { limit, used } }，全部走通用读取器。
    const balance = this.tool.mediaProtocol.readBalance(json, { defaultUnit: "算力" });
    if (!balance) throw new Error("余额响应格式不正确");
    return balance;
  },
  async getPrice(request) {
    const model = String((request && request.model) || "").trim();
    if (!model) return null;
    const base = String(this.config.baseUrl || "https://api.lk888.ai").replace(/\/+$/, "");
    const response = await this.tool.fetch(base + "/v1/skills/models/" + model + "/pricing?status=active", {
      headers: { Accept: "application/json", "Accept-Language": "zh-CN", Authorization: "Bearer " + String(this.config.apiKey || "").trim() },
      signal: this.signal,
    });
    const json = await this.tool.mediaProtocol.readJson(response);
    if (!response.ok) throw new Error(this.tool.errorMessage(json || ("HTTP " + response.status)) || "价格查询失败");
    const payload = json && typeof json === "object" ? json : {};
    const groups = Array.isArray(payload.channel_groups) ? payload.channel_groups : [];
    const estimates = this.tool.mediaProtocol.estimatePrice({ groups, request, unit: "算力" });
    if (payload.available_for_this_key === false || !estimates.length) {
      return { price: "渠道未开通", tips: "当前 API Key 未开通该模型的渠道分组，暂无法生成；请在官网 API 密钥管理中为该 Key 补充分组，或改用默认渠道策略后重试。" };
    }
    const best = estimates.reduce((left, right) => right.amount < left.amount ? right : left);
    const price = "≈ " + this.tool.mediaProtocol.formatPrice(best.amount) + " " + best.unit;
    const tips = "预计消耗 " + price + "（" + best.method + "计费，" + best.basis + "，" + best.group + " 渠道当前档）。"
      + "按当前可用渠道的最低价估算，实际扣费以供应商结算为准；生成后余额会自动刷新。";
    return { price, tips };
  },
  async generateImage(request) {
    const base = String(this.config.baseUrl || "https://api.lk888.ai").replace(/\/+$/, "");
    const key = String(this.config.apiKey || "").trim();
    const headers = { "Content-Type": "application/json", Accept: "application/json", Authorization: "Bearer " + key };
    const body = { model: request.model, prompt: request.prompt };
    if (request.n && request.n > 1) body.n = request.n;
    if (typeof request.size === "string" && /^[0-9]+x[0-9]+$/.test(request.size)) body.size = request.size;
    if (typeof request.ratio === "string" && /^[0-9]+:[0-9]+$/.test(request.ratio)) body.aspect_ratio = request.ratio;
    const protocol = this.config.protocol || "openai";
    const url = protocol === "async" ? base + "/v1/media/generate" : base + "/v1/images/generations";
    if (protocol === "async") body.type = "image";
    let response = await this.tool.fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal: this.signal });
    let json = await this.tool.mediaProtocol.readJson(response);
    // ACT: 元启等中转站图片也走 /v1/media/generate，直连报端点不支持时自动回退。
    if (!response.ok && protocol !== "async") {
      const message = JSON.stringify(json);
      if (response.status === 404 || response.status === 405 || message.indexOf("/v1/media/generate") >= 0) {
        body.type = "image";
        response = await this.tool.fetch(base + "/v1/media/generate", { method: "POST", headers, body: JSON.stringify(body), signal: this.signal });
        json = await this.tool.mediaProtocol.readJson(response);
      }
    }
    if (!response.ok) throw new Error(this.tool.errorMessage(json || ("HTTP " + response.status)) || ("生图请求失败：HTTP " + response.status));
    const images = this.tool.mediaProtocol.pickImageAssets(json);
    if (images.length) return images;
    const taskId = this.tool.mediaProtocol.pickId(json);
    if (!taskId) throw new Error("生图响应中没有图片或任务 ID");
    if (this.saveTaskData) await this.saveTaskData({ taskId });
    const urls = await this.tool.mediaProtocol.waitTask(this, {
      taskId,
      statusUrls: id => [base + "/v1/media/status?task_id=" + encodeURIComponent(id), base + "/v1/skills/task-status?task_id=" + encodeURIComponent(id)],
      headers: { Accept: "application/json", Authorization: "Bearer " + key },
    });
    if (!urls.length) throw new Error("生图任务已完成，但没有返回图片地址");
    return urls.map(url => ({ type: "url", url, mediaType: "image" }));
  },
  async generateVideo(request) {
    const base = String(this.config.baseUrl || "https://api.lk888.ai").replace(/\/+$/, "");
    const key = String(this.config.apiKey || "").trim();
    const body = { model: request.model, prompt: request.prompt };
    if (request.duration) body.duration = request.duration;
    if (request.resolution) body.resolution = request.resolution;
    if (typeof request.ratio === "string" && /^[0-9]+:[0-9]+$/.test(request.ratio)) body.aspect_ratio = request.ratio;
    const headers = { "Content-Type": "application/json", Accept: "application/json", Authorization: "Bearer " + key };
    const payload = JSON.stringify(body);
    let response = await this.tool.fetch(base + "/v1/media/generate", { method: "POST", headers, body: payload, signal: this.signal });
    if (response.status === 404 || response.status === 405) {
      // ACT: 部分中转站不提供 /v1/media/generate，回退到 OpenAI 风格的 /v1/videos。
      await response.body?.cancel?.();
      response = await this.tool.fetch(base + "/v1/videos", { method: "POST", headers, body: payload, signal: this.signal });
    }
    const json = await this.tool.mediaProtocol.readJson(response);
    if (!response.ok) throw new Error(this.tool.errorMessage(json || ("HTTP " + response.status)) || ("生视频请求失败：HTTP " + response.status));
    const urls = this.tool.mediaProtocol.pickUrls(json);
    const taskId = this.tool.mediaProtocol.pickId(json);
    if (!taskId) {
      if (urls.length) return urls.map(url => ({ type: "url", url, mediaType: "video" }));
      throw new Error("生视频响应中没有视频或任务 ID");
    }
    if (this.saveTaskData) await this.saveTaskData({ taskId });
    const videoUrls = await this.tool.mediaProtocol.waitTask(this, {
      taskId,
      statusUrls: id => [base + "/v1/media/status?task_id=" + encodeURIComponent(id), base + "/v1/skills/task-status?task_id=" + encodeURIComponent(id)],
      headers: { Accept: "application/json", Authorization: "Bearer " + key },
    });
    if (!videoUrls.length) throw new Error("生视频任务已完成，但没有返回视频地址");
    return videoUrls.map(url => ({ type: "url", url, mediaType: "video" }));
  }
};
