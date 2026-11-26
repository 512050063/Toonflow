import { ref } from "vue";
import http from "@/lib/http";

export type LocalAccount = { userName: string; createdAt: number };

export const localAccount = ref<LocalAccount | null>(null);
export const localAccountReady = ref(false);

export async function refreshLocalSession() {
  try {
    const result = await http<{ user: LocalAccount | null }>({ method: "GET", url: "/api/localAuth/session" });
    localAccount.value = result.user;
  } catch {
    localAccount.value = null;
  } finally {
    localAccountReady.value = true;
  }
}

export function applyLocalSession(account: LocalAccount) {
  localAccount.value = account;
  localAccountReady.value = true;
}

export async function logoutLocalSession() {
  await http({ method: "POST", url: "/api/localAuth/logout" });
  localAccount.value = null;
}
