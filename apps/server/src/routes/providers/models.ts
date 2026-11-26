import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";
import u from "@/utils";
import { providerHeadersSchema } from "@/utils/ai/provider";
import { guessModelType } from "@/utils/media/customProvider";

const router = Router();

export default router.post("/", validateFields({
  apiUrl: z.url().refine(value => {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash;
  }, "请填写不含查询参数的 HTTP API 基础地址"),
  protocol: z.enum(["openai-completions", "openai-responses", "anthropic-messages"]),
  apiKey: z.string().max(8192),
  headers: providerHeadersSchema.optional(),
}), async (req, res) => {
  const { apiUrl, protocol, apiKey, headers } = req.body as { apiUrl: string; protocol: string; apiKey: string; headers?: Record<string, string> };
  const models = await u.ai.fetchProviderModels({ apiUrl, protocol, apiKey, headers });
  // ACT: 文本模型模块只保留文本模型，图片、视频模型留给媒体模型模块。
  res.json(success(models.filter(model => guessModelType(model.id) === "text")));
});
