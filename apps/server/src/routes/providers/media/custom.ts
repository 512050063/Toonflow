import { Router } from "express";
import { z } from "zod";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { error, success } from "@/lib/responseFormat";
import { createCustomProviderSource, normalizeBaseUrl, slugForLabel } from "@/utils/media/customProvider";

export default Router().post("/", validateFields({
  label: z.string().trim().min(1).max(60),
  remark: z.string().trim().max(1000).optional(),
  homepage: z.string().trim().max(500).optional(),
  baseUrl: z.string().trim().min(1).max(500),
  protocol: z.enum(["openai", "async"]).optional(),
  models: u.mediaProvider.mediaModelsSchema,
  fileName: u.mediaProvider.mediaProviderFileSchema.optional(),
  revision: z.string().regex(/^[a-f0-9]{64}$/).optional(),
}), async (req, res) => {
  const baseUrl = normalizeBaseUrl(req.body.baseUrl);
  let endpoint: URL;
  try { endpoint = new URL(baseUrl); }
  catch { return res.status(400).json(error("请求地址必须是完整的 HTTP 或 HTTPS 地址")); }
  if (!/^https?:$/.test(endpoint.protocol) || endpoint.username || endpoint.password) {
    return res.status(400).json(error("请求地址必须是不含账号密码的 HTTP 或 HTTPS 地址"));
  }
  if (!req.body.models.length) return res.status(400).json(error("请至少添加一个模型"));
  const { fileName, revision } = req.body;
  // 更新已有自定义供应商：沿用原 id，按表单重新生成源码覆盖。
  if (fileName !== undefined || revision !== undefined) {
    if (!fileName || !revision) return res.status(400).json(error("更新供应商需同时提供 fileName 和 revision"));
    if (fileName.toLowerCase() === "toonflow.ts") return res.status(400).json(error("Toonflow 供应商不可在此编辑"));
    u.mcpControl.assertAppRequest(req);
    const source = createCustomProviderSource({
      id: fileName.slice(0, -3),
      label: req.body.label,
      remark: req.body.remark,
      homepage: req.body.homepage,
      baseUrl,
      protocol: req.body.protocol ?? "openai",
      models: req.body.models,
    });
    return res.json(success(await u.mediaProvider.saveMediaProvider(fileName, source, revision)));
  }
  const installed = await u.mediaProvider.listMediaProviders();
  const id = slugForLabel(req.body.label, new Set(installed.map(item => item.id)));
  const source = createCustomProviderSource({
    id,
    label: req.body.label,
    remark: req.body.remark,
    homepage: req.body.homepage,
    baseUrl,
    protocol: req.body.protocol ?? "openai",
    models: req.body.models,
  });
  res.json(success(await u.mediaProvider.addMediaProvider(source)));
});
