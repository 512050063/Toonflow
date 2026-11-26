import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeAtomicSync } from "@toonflow/file";
import { resolve } from "node:path";

type LocalUser = {
  userName: string;
  userNameKey: string;
  passwordHash: string;
  createdAt: number;
};

type UsersFile = { users: LocalUser[] };

export type LocalAccount = { userName: string; createdAt: number };

export type LocalSession = {
  token: string;
  user: LocalAccount;
};

export type VerifiedLocalSession = LocalAccount & { expireAt: number };

const sessionMaxAge = 30 * 24 * 60 * 60 * 1000;
const sessionCookieName = "toonflowLocalSession";

function dataDirectory() {
  return process.env.TOONFLOW_DATA_DIR ?? resolve(import.meta.dirname, "../../../../../data");
}

function accountKey(value: string) {
  return value.normalize("NFKC").toLowerCase();
}

function fail(message: string, status: number): never {
  throw Object.assign(new Error(message), { status });
}

function normalizeAccount(value: unknown) {
  if (typeof value !== "string") fail("请输入用户名", 400);
  const account = value.normalize("NFKC").trim();
  if (!account || account.length > 64 || /[\s\u0000-\u001f\u007f]/.test(account)) fail("用户名需为 1-64 个字符，且不能包含空格", 400);
  return account;
}

function normalizePassword(value: unknown) {
  if (typeof value !== "string") fail("请输入密码", 400);
  if (value.length < 8 || value.length > 128) fail("密码需为 8-128 个字符", 400);
  return value;
}

function createLocalAuth(directory: string) {
  const authDirectory = resolve(directory, "localAuth");
  const usersPath = resolve(authDirectory, "users.json");
  const sessionKeyPath = resolve(authDirectory, "session.key");
  const revokedSessions = new Map<string, number>();
  let usersCache: UsersFile | undefined;
  let sessionKeyCache: string | undefined;

  function ensureDirectory() {
    mkdirSync(authDirectory, { recursive: true, mode: 0o700 });
  }

  function readUsers() {
    if (usersCache) return usersCache;
    if (!existsSync(usersPath)) {
      usersCache = { users: [] };
      return usersCache;
    }
    const parsed = JSON.parse(readFileSync(usersPath, "utf8")) as Partial<UsersFile>;
    usersCache = {
      users: Array.isArray(parsed.users)
        ? parsed.users.filter((user): user is LocalUser => typeof user?.userName === "string" && typeof user?.userNameKey === "string" && typeof user?.passwordHash === "string" && typeof user?.createdAt === "number")
        : [],
    };
    return usersCache;
  }

  function writeUsers(users: UsersFile) {
    ensureDirectory();
    writeAtomicSync(usersPath, JSON.stringify(users, null, 2), { mode: 0o600 });
    usersCache = users;
  }

  function readSessionKey() {
    if (sessionKeyCache) return sessionKeyCache;
    ensureDirectory();
    if (!existsSync(sessionKeyPath)) {
      const key = randomBytes(32).toString("hex");
      try {
        writeAtomicSync(sessionKeyPath, key, { exclusive: true, mode: 0o600 });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      }
    }
    sessionKeyCache = readFileSync(sessionKeyPath, "utf8").trim();
    return sessionKeyCache;
  }

  function sign(payload: string) {
    return createHmac("sha256", readSessionKey()).update(payload).digest("base64url");
  }

  function createToken(user: LocalUser) {
    const payload = Buffer.from(JSON.stringify({ u: user.userNameKey, e: Date.now() + sessionMaxAge })).toString("base64url");
    return `${payload}.${sign(payload)}`;
  }

  function toAccount(user: LocalUser): LocalAccount {
    return { userName: user.userName, createdAt: user.createdAt };
  }

  return {
    async register(userName: unknown, password: unknown): Promise<LocalSession> {
      const account = normalizeAccount(userName);
      const secret = normalizePassword(password);
      // ACT: 本地部署不设管理员审核，能访问服务的人都可以注册；如需限制可再加开关。
      if (readUsers().users.some(user => user.userNameKey === accountKey(account))) fail("用户名已存在", 409);
      const passwordHash = await Bun.password.hash(secret, { algorithm: "argon2id" });
      const users = readUsers();
      if (users.users.some(user => user.userNameKey === accountKey(account))) fail("用户名已存在", 409);
      const user: LocalUser = { userName: account, userNameKey: accountKey(account), passwordHash, createdAt: Date.now() };
      writeUsers({ users: [...users.users, user] });
      return { token: createToken(user), user: toAccount(user) };
    },

    async login(userName: unknown, password: unknown): Promise<LocalSession> {
      const account = normalizeAccount(userName);
      const secret = normalizePassword(password);
      const user = readUsers().users.find(item => item.userNameKey === accountKey(account));
      const passwordMatches = user ? await Bun.password.verify(secret, user.passwordHash) : false;
      if (!user || !passwordMatches) fail("用户名或密码错误", 401);
      return { token: createToken(user), user: toAccount(user) };
    },

    logout(token: string) {
      const [payload, signature] = token.split(".");
      if (!payload || !signature) return;
      const session = verify(payload, signature);
      if (session) revokedSessions.set(signature, session.expireAt);
    },

    verify(token: string): VerifiedLocalSession | null {
      const [payload, signature] = token.split(".");
      if (!payload || !signature) return null;
      return verify(payload, signature);
    },
  };

  function verify(payload: string, signature: string): VerifiedLocalSession | null {
    const expected = Buffer.from(sign(payload));
    const actual = Buffer.from(signature);
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
    // ACT: 撤销记录只保存在内存里，服务重启后旧 token 在过期前会重新有效。
    const revokedUntil = revokedSessions.get(signature);
    if (revokedUntil) {
      if (revokedUntil > Date.now()) return null;
      revokedSessions.delete(signature);
    }
    let data: { u?: unknown; e?: unknown };
    try {
      data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    } catch {
      return null;
    }
    if (typeof data.u !== "string" || typeof data.e !== "number" || data.e <= Date.now()) return null;
    const user = readUsers().users.find(item => item.userNameKey === data.u);
    return user ? { ...toAccount(user), expireAt: data.e } : null;
  }
}

let instance: ReturnType<typeof createLocalAuth> | undefined;

function localAuth() {
  instance ??= createLocalAuth(dataDirectory());
  return instance;
}

export const localSessionCookieName = sessionCookieName;
export const localSessionMaxAge = sessionMaxAge;

export function register(userName: unknown, password: unknown) {
  return localAuth().register(userName, password);
}

export function login(userName: unknown, password: unknown) {
  return localAuth().login(userName, password);
}

export function logout(token: string) {
  return localAuth().logout(token);
}

export function verify(token: string) {
  return localAuth().verify(token);
}
