import type { Request, Response } from "express";
import { localSessionCookieName, localSessionMaxAge } from "@/utils/localAuth";

export function readLocalSessionToken(request: Request) {
  const authorization = request.headers.authorization;
  if (authorization?.startsWith("Bearer ")) return authorization.slice(7).trim();
  const cookies = request.headers.cookie;
  if (!cookies) return "";
  for (const part of cookies.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    if (part.slice(0, index).trim() !== localSessionCookieName) continue;
    const value = part.slice(index + 1).trim();
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return "";
}

export function setLocalSessionCookie(response: Response, token: string) {
  response.cookie(localSessionCookieName, token, { httpOnly: true, sameSite: "lax", path: "/", maxAge: localSessionMaxAge });
}

export function clearLocalSessionCookie(response: Response) {
  response.clearCookie(localSessionCookieName, { httpOnly: true, sameSite: "lax", path: "/" });
}
