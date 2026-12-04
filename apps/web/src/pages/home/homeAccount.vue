<template>
  <div class="homeAccount" :class="{ collapsed }">
    <el-dropdown v-if="loggedIn" class="accountDropdown" trigger="click" placement="top-start" popperClass="homeAccountMenu" @command="handleCommand" @visibleChange="(opened: boolean) => { if (opened) refreshBalance(); }">
      <button class="accountTrigger" type="button" :aria-label="`${accountName}，账号菜单`" :title="accountName" aria-haspopup="menu">
        <span class="accountAvatar">{{ avatarLetter }}</span>
        <span class="accountLabel">{{ accountName }}</span>
        <icon-dots class="accountMenuIcon" :size="18" aria-hidden="true" />
      </button>
      <template #dropdown>
        <el-dropdown-menu>
          <div class="accountIdentity">
            <span class="identityAvatar">{{ avatarLetter }}</span>
            <span class="identityText">
              <span class="identityName">{{ accountName }}</span>
              <span class="identityType">{{ accountType }} · {{ accountCode }}</span>
            </span>
            <button class="copyCode" type="button" aria-label="复制账号 ID" title="复制账号 ID" @click.stop="copyAccountCode">
              <icon-copy :size="14" aria-hidden="true" />
            </button>
          </div>
          <div class="identityBalance" title="中转站共享额度">
            <span>个人余额</span><span>{{ creditBalance || '—' }}</span>
          </div>
          <el-dropdown-item divided class="accountMenuItem" :icon="IconSettings" command="settings">设置</el-dropdown-item>
          <el-dropdown-item v-if="!publicWeb" class="accountMenuItem" :class="{ connected: deviceHubEnabled || mobileConnection.online === true }" command="deviceLink" :icon="deviceHubEnabled || mobileConnection.mode === 'remote' ? IconDeviceDesktop : IconQrcode">
            <span>{{ mobileConnectionLabel }}</span>
          </el-dropdown-item>
          <el-dropdown-item class="accountMenuItem" :icon="IconDownload" command="update">检查更新</el-dropdown-item>
          <el-dropdown-item class="accountMenuItem logoutItem" :icon="IconLogout" command="logout" :disabled="loggingOut" divided>退出登录</el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>
    <button v-else class="accountTrigger" type="button" aria-label="登录或注册" title="登录 / 注册" @click="authDialogVisible = true">
      <span class="accountAvatar anonymous">·</span>
      <span class="accountLabel">未登录</span>
      <icon-dots class="accountMenuIcon" :size="18" aria-hidden="true" />
    </button>
    <loginDialog v-model="authDialogVisible" @loggedIn="onLoggedIn" />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import { IconCopy, IconDeviceDesktop, IconDownload, IconLogout, IconQrcode, IconSettings } from "@tabler/icons-vue";
import { locale, translate } from "@toonflow/i18n/vue";
import type { Login, PreviewData } from "@toonflow/server/channel";
import http from "@/lib/http";
import { multiTenantEnabled, saveSettings, settings, toonflowAccountToken } from "@/stores/settings";
import { currentUser, publicWeb } from "@/stores/multiTenant";
import { localAccount, logoutLocalSession } from "@/stores/localAuth";
import { deviceHubEnabled, mobileConnection, mobileConnectionLabel } from "@/lib/mobile";
import { providerBalances } from "@/lib/providerBilling";
import loginDialog from "./loginDialog.vue";

defineProps<{ collapsed: boolean }>();
const emit = defineEmits<{ openSettings: []; openAccount: []; openUpdate: []; openDeviceLink: [] }>();
const authDialogVisible = ref(false);
const loggedIn = computed(() => publicWeb.value ? !!currentUser.value : !!localAccount.value || !!toonflowAccountToken.value);
const accountName = computed(() => (publicWeb.value ? currentUser.value?.userName : localAccount.value?.userName ?? (settings.value.toonflowAccount as Partial<Login> | null)?.info?.userName) || translate("未登录"));
const avatarLetter = computed(() => loggedIn.value ? accountName.value.trim().slice(0, 1).toLocaleUpperCase() : "·");
const accountType = computed(() => {
  if (!loggedIn.value) return translate("未登录");
  if (publicWeb.value) return currentUser.value?.role === "user" ? translate("个人空间") : translate("工作空间");
  return localAccount.value ? translate("本地账号") : translate("Toonflow 账号");
});
// 本地账号没有服务端 ID，按用户名派生稳定的 6 位标识，仅用于界面展示。
const accountCode = computed(() => {
  if (!loggedIn.value) return "";
  if (publicWeb.value && currentUser.value) return `#${currentUser.value.id.slice(0, 8).toUpperCase()}`;
  let hash = 0;
  for (const char of accountName.value) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return `#${hash.toString(16).toUpperCase().padStart(6, "0").slice(-6)}`;
});
const creditBalance = computed(() => {
  if (!loggedIn.value) return "";
  const entry = providerBalances.value.find(item => item.balance && Number.isFinite(item.balance!.balance));
  return entry?.balance ? `${entry.balance.balance} ${entry.balance.unit}` : "";
});
async function copyAccountCode() {
  try { await navigator.clipboard.writeText(accountCode.value); ElMessage.success("已复制账号 ID"); }
  catch { ElMessage.warning("复制失败，请手动选择"); }
}
const showBalance = computed(() => loggedIn.value && (publicWeb.value ? currentUser.value?.role === "user" : !localAccount.value && !multiTenantEnabled.value));
const balanceText = ref("");
const balanceError = ref("");
const loggingOut = ref(false);
const moneyFormat = computed(() => new Intl.NumberFormat(locale.value, { style: "currency", currency: "CNY", minimumFractionDigits: 0, maximumFractionDigits: 2 }));
let controller: AbortController | undefined;

async function refreshBalance() {
  controller?.abort();
  if (!showBalance.value || document.hidden) return;
  const request = new AbortController();
  controller = request;
  balanceError.value = "";
  try {
    if (publicWeb.value) {
      const result = await http<{ wallets: { currency: "CNY" | "USD"; balance: string }[] }>({ method: "GET", url: "/api/multiTenant/user/balance", signal: request.signal });
      if (!request.signal.aborted) balanceText.value = result.wallets.map(wallet => `${wallet.balance} ${wallet.currency}`).join(" / ");
    } else {
      const token = toonflowAccountToken.value;
      const result = await http<PreviewData>({ method: "GET", url: "/api/channel/account/getPreviewData", signal: request.signal, headers: { Authorization: `Bearer ${token}` } });
      if (!request.signal.aborted && toonflowAccountToken.value === token) balanceText.value = moneyFormat.value.format(result.totalPoints);
    }
  } catch (error) {
    if (!request.signal.aborted) balanceError.value = error instanceof Error ? error.message : translate("加载余额失败，请刷新重试");
  }
}

// 账号切换后配置与项目列表都来自不同的账号文件，重载页面才能完整重建内存状态。
function onLoggedIn() {
  authDialogVisible.value = false;
  window.location.reload();
}

async function handleCommand(command: string) {
  if (command === "settings") emit("openSettings");
  if (command === "account") emit("openAccount");
  if (command === "update") emit("openUpdate");
  if (command === "deviceLink") emit("openDeviceLink");
  if (command !== "logout" || loggingOut.value) return;
  loggingOut.value = true;
  try {
    if (publicWeb.value) {
      await http({ method: "POST", url: "/api/multiTenant/user/logout" });
      window.location.reload();
    } else if (localAccount.value) {
      await logoutLocalSession();
      window.location.reload();
    } else {
      const token = toonflowAccountToken.value;
      const saved = await saveSettings(() => toonflowAccountToken.value === token ? { toonflowAccount: null } : undefined);
      if (saved) ElMessage.success("已退出登录");
    }
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : translate("退出登录失败"));
  } finally {
    loggingOut.value = false;
  }
}

watch([publicWeb, currentUser, localAccount, toonflowAccountToken, multiTenantEnabled, locale], () => {
  controller?.abort();
  balanceText.value = "";
  balanceError.value = "";
  void refreshBalance();
}, { immediate: true, flush: "sync" });
window.addEventListener("focus", refreshBalance);
document.addEventListener("visibilitychange", refreshBalance);
onBeforeUnmount(() => {
  controller?.abort();
  window.removeEventListener("focus", refreshBalance);
  document.removeEventListener("visibilitychange", refreshBalance);
});
</script>

<style lang="scss" scoped>
.homeAccount {
  display: flex;
  align-items: center;
  min-width: 0;

  .accountDropdown { flex: 1; min-width: 0; }

  .accountTrigger {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-width: 0;
    min-height: 48px;
    padding: 8px;
    border: 0;
    border-radius: var(--ui-radius);
    background: transparent;
    color: var(--el-text-color-primary);
    font: inherit;
    font-size: 13px;
    text-align: start;
    cursor: pointer;

    .accountAvatar {
      display: grid;
      flex-shrink: 0;
      place-items: center;
      width: 30px;
      height: 30px;
      border-radius: 50%;
      background: var(--el-color-primary-light-3);
      color: var(--el-color-white);
      font-size: 14px;
      font-weight: 600;

      &.anonymous { background: var(--el-fill-color-darker); color: var(--el-text-color-secondary); }
    }

    .accountLabel { flex: 1; min-width: 0; overflow: hidden; font-size: 14px; font-weight: 500; text-overflow: ellipsis; white-space: nowrap; }
    .accountMenuIcon { flex-shrink: 0; color: var(--el-text-color-secondary); }
    &:hover { background: var(--el-fill-color-light); }
    &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
  }

  &.collapsed {
    .accountTrigger { justify-content: center; min-height: 44px; padding: 6px; .accountLabel, .accountMenuIcon { display: none; } }
  }

  @media (max-width: 900px) {
    .accountTrigger { justify-content: center; min-height: 44px; padding: 6px; .accountLabel, .accountMenuIcon { display: none; } }
  }
}
</style>

<style lang="scss">
.homeAccountMenu {
  min-width: 280px;
  max-width: calc(100vw - 24px);

  .el-dropdown-menu { padding: 8px; }

  .accountIdentity {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 8px 10px;

    .identityAvatar {
      display: grid;
      flex-shrink: 0;
      place-items: center;
      width: 36px;
      height: 36px;
      border-radius: 50%;
      background: var(--el-color-primary-light-3);
      color: var(--el-color-white);
      font-size: 16px;
      font-weight: 600;

      &.anonymous { background: var(--el-fill-color-darker); color: var(--el-text-color-secondary); }
    }

    .identityText { display: flex; flex: 1; flex-direction: column; gap: 3px; min-width: 0; }
    .identityName { overflow: hidden; font-size: 14px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
    .identityType { color: var(--el-text-color-secondary); font-size: 12px; }

    .copyCode {
      display: grid;
      flex-shrink: 0;
      place-items: center;
      width: 26px;
      height: 26px;
      padding: 0;
      border: 0;
      border-radius: 6px;
      background: transparent;
      color: var(--el-text-color-secondary);
      cursor: pointer;
      &:hover { background: var(--el-fill-color-light); color: var(--el-text-color-primary); }
    }
  }

  .identityBalance {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    margin: 0 8px 6px;
    padding: 6px 8px;
    border-radius: var(--ui-radius);
    background: var(--el-fill-color-light);
    color: var(--el-text-color-secondary);
    font-size: 12px;
    font-variant-numeric: tabular-nums;

    span:last-child { color: var(--el-color-success); font-weight: 500; }
  }

  .accountMenuItem {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 40px;
    padding: 8px 12px;
    border-radius: var(--ui-radius);
    font-size: 14px;

    > .el-icon { margin-right: 0; }
    &.connected { color: var(--el-color-success); }
    &.logoutItem { color: var(--el-color-danger); }
  }
}
</style>
