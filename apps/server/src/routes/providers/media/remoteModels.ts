import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";
import { error, success } from "@/lib/responseFormat";
import { guessModelType, normalizeBaseUrl } from "@/utils/media/customProvider";

export default Router().post("/", validateFields({
  baseUrl: z.string().trim().min(1).max(500),
  apiKey: z.string().trim().min(1).max(8192),
}), async (req, res) => {
  const baseUrl = normalizeBaseUrl(req.body.baseUrl);
  let endpoint: URL;
  try { endpoint = new URL(baseUrl); }
  catch { return res.status(400).json(error("请求地址必须是完整的 HTTP 或 HTTPS 地址")); }
  if (!/^https?:$/.test(endpoint.protocol) || endpoint.username || endpoint.password) {
    return res.status(400).json(error("请求地址必须是不含账号密码的 HTTP 或 HTTPS 地址"));
  }
  const response = await fetch(`${baseUrl}/v1/models`, {
    headers: { Accept: "application/json", Authorization: `Bearer ${req.body.apiKey}` },
    signal: AbortSignal.timeout(20000),
  }).catch((cause: unknown) => {
    throw Object.assign(new Error("连接模型列表接口失败，请检查请求地址与网络", { cause }), { status: 502 });
  });
  if (!response.ok) {
    await response.body?.cancel();
    return res.status(response.status === 401 || response.status === 403 ? 400 : 502)
      .json(error(`获取模型列表失败（HTTP ${response.status}），请检查 API Key 与请求地址`));
  }
  const body: unknown = await response.json().catch(() => undefined);
  const list: unknown[] = Array.isArray(body) ? body
    : body && typeof body === "object" && Array.isArray((body as { data?: unknown }).data) ? (body as { data: unknown[] }).data : [];
  const models = list.flatMap(item => {
    if (typeof item === "string") return item.trim() ? [{ id: item.trim(), label: item.trim(), type: guessModelType(item) }] : [];
    if (!item || typeof item !== "object") return [];
    const record = item as Record<string, unknown>;
    const id = typeof record.id === "string" ? record.id.trim() : typeof record.model === "string" ? record.model.trim() : "";
    if (!id) return [];
    const label = typeof record.display_name === "string" && record.display_name.trim() ? record.display_name.trim()
      : typeof record.displayName === "string" && record.displayName.trim() ? record.displayName.trim()
        : typeof record.name === "string" && record.name.trim() ? record.name.trim() : id;
    return [{ id, label, type: guessModelType(id) }];
  });
  // ACT: 媒体模型模块只保留图片和视频模型，文本模型留给文本模型模块。
  res.json(success(models.filter(model => model.type === "image" || model.type === "video")));
});
