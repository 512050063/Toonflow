import { Router } from "express";
import u from "@/utils";
import { success } from "@/lib/responseFormat";
import { readLocalSessionToken } from "@/lib/localAuthCookie";

export default Router().get("/", (req, res) => {
  const session = u.localAuth.verify(readLocalSessionToken(req));
  res.set("Cache-Control", "no-store").json(success({ user: session ? { userName: session.userName, createdAt: session.createdAt } : null }));
});
