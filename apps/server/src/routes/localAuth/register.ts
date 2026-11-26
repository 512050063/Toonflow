import { Router } from "express";
import { z } from "zod";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";
import { setLocalSessionCookie } from "@/lib/localAuthCookie";

export default Router().post("/", validateFields({ userName: z.string(), password: z.string() }), async (req, res) => {
  const { token, user } = await u.localAuth.register(req.body.userName, req.body.password);
  setLocalSessionCookie(res, token);
  res.set("Cache-Control", "no-store").json(success(user));
});
