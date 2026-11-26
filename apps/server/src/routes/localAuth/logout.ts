import { Router } from "express";
import u from "@/utils";
import { success } from "@/lib/responseFormat";
import { clearLocalSessionCookie, readLocalSessionToken } from "@/lib/localAuthCookie";

export default Router().post("/", (req, res) => {
  u.localAuth.logout(readLocalSessionToken(req));
  clearLocalSessionCookie(res);
  res.set("Cache-Control", "no-store").json(success());
});
