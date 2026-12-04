import { computed } from "vue";
import { currentUser, publicWeb } from "@/stores/multiTenant";
import { localAccount } from "@/stores/localAuth";
import { toonflowAccountToken } from "@/stores/settings";

// 公网多租户用平台会话，本机部署用本地账号或已配置的 Toonflow 账号。
export const isLoggedIn = computed(() => publicWeb.value
  ? !!currentUser.value
  : !!localAccount.value || !!toonflowAccountToken.value);
