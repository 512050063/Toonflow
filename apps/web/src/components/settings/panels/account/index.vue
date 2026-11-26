<template>
  <div class="accountPanel">
    <div v-if="localAccount" class="overview">
      <section class="profileCard" aria-label="当前账号">
        <div class="profileIcon"><img :src="logoUrl" alt="Toonflow" /></div>
        <div class="profileInfo">
          <h3>{{ localAccount.userName }}</h3>
          <p>本机账号 · 创建于 {{ formatDate(localAccount.createdAt) }}</p>
        </div>
        <div class="profileActions">
          <el-button text type="danger" :icon="IconLogout" :loading="loggingOut" @click="logout">退出登录</el-button>
        </div>
      </section>
      <el-alert type="info" :closable="false" showIcon title="当前为本地部署，用户名和密码只保存在本机，不依赖云端服务。" />
    </div>

    <section v-else class="authSection" aria-label="登录与注册" :aria-busy="submitting">
      <div class="authContent">
        <header class="authHeader">
          <div class="authLogo"><img :src="logoUrl" alt="Toonflow" /></div>
          <div class="authInfo">
            <h3>Toonflow</h3>
            <p>使用本机账号登录，用户名和密码仅保存在本地</p>
          </div>
          <el-segmented v-model="authTab" class="authTabs" :options="authOptions" :disabled="submitting" block ariaLabel="登录或注册" />
        </header>
        <el-form v-if="authTab === 'login'" class="authForm" labelPosition="top" :disabled="submitting" @submit.prevent="submitLogin">
          <el-form-item label="用户名">
            <el-input v-model="loginForm.userName" autocomplete="username" placeholder="请输入用户名" />
          </el-form-item>
          <el-form-item label="密码">
            <el-input v-model="loginForm.password" type="password" autocomplete="current-password" showPassword placeholder="请输入密码" />
          </el-form-item>
          <div class="authActions">
            <span class="authSwitchHint">还没有账号？<el-button link type="primary" :disabled="submitting" @click="authTab = 'register'">注册</el-button></span>
            <el-button class="submitButton" type="primary" nativeType="submit" :loading="submitting" :disabled="!loginReady">登录</el-button>
          </div>
        </el-form>
        <el-form v-else class="authForm" labelPosition="top" :disabled="submitting" @submit.prevent="submitRegister">
          <el-form-item label="用户名">
            <el-input v-model="registerForm.userName" autocomplete="username" placeholder="1-64 个字符，不能包含空格" />
          </el-form-item>
          <el-form-item label="密码">
            <el-input v-model="registerForm.password" type="password" autocomplete="new-password" showPassword placeholder="至少 8 个字符" />
          </el-form-item>
          <el-form-item label="确认密码" :error="registerForm.confirmPassword && registerForm.confirmPassword !== registerForm.password ? '两次输入的密码不一致' : ''">
            <el-input v-model="registerForm.confirmPassword" type="password" autocomplete="new-password" showPassword placeholder="请再次输入密码" />
          </el-form-item>
          <div class="authActions">
            <span class="authSwitchHint">已有账号？<el-button link type="primary" :disabled="submitting" @click="authTab = 'login'">登录</el-button></span>
            <el-button class="submitButton" type="primary" nativeType="submit" :loading="submitting" :disabled="!registerReady">注册</el-button>
          </div>
        </el-form>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import { IconLogout } from "@tabler/icons-vue";
import logoUrl from "@toonflow/assets/logo.svg";
import http from "@/lib/http";
import { applyLocalSession, localAccount, localAccountReady, logoutLocalSession, refreshLocalSession, type LocalAccount } from "@/stores/localAuth";

const props = withDefaults(defineProps<{ visible?: boolean }>(), { visible: true });
const emit = defineEmits<{ loggedIn: [] }>();
const authTab = ref<"login" | "register">("login");
const authOptions = [{ label: "登录", value: "login" }, { label: "注册", value: "register" }];
const loginForm = reactive({ userName: "", password: "" });
const registerForm = reactive({ userName: "", password: "", confirmPassword: "" });
const submitting = ref(false);
const loggingOut = ref(false);
const dateFormat = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium" });
const loginReady = computed(() => !!loginForm.userName.trim() && !!loginForm.password && !submitting.value);
const registerReady = computed(() => !!registerForm.userName.trim() && registerForm.password.length >= 8
  && registerForm.password === registerForm.confirmPassword && !submitting.value);

watch(() => props.visible, visible => {
  if (visible && !localAccountReady.value) void refreshLocalSession();
}, { immediate: true });

function formatDate(value: number) {
  return dateFormat.format(new Date(value));
}

async function submitLogin() {
  if (!loginReady.value) return;
  submitting.value = true;
  try {
    const account = await http<LocalAccount>({ method: "POST", url: "/api/localAuth/login", data: { userName: loginForm.userName, password: loginForm.password } });
    applyLocalSession(account);
    resetForms();
    ElMessage.success("登录成功");
    emit("loggedIn");
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : "登录失败");
  } finally {
    submitting.value = false;
  }
}

async function submitRegister() {
  if (!registerReady.value) return;
  submitting.value = true;
  try {
    const account = await http<LocalAccount>({ method: "POST", url: "/api/localAuth/register", data: { userName: registerForm.userName, password: registerForm.password } });
    applyLocalSession(account);
    resetForms();
    ElMessage.success("注册成功，已自动登录");
    emit("loggedIn");
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : "注册失败");
  } finally {
    submitting.value = false;
  }
}

async function logout() {
  if (loggingOut.value) return;
  loggingOut.value = true;
  try {
    await logoutLocalSession();
    authTab.value = "login";
    ElMessage.success("已退出登录");
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : "退出登录失败");
  } finally {
    loggingOut.value = false;
  }
}

function resetForms() {
  loginForm.userName = "";
  loginForm.password = "";
  Object.assign(registerForm, { userName: "", password: "", confirmPassword: "" });
}
</script>

<style lang="scss" scoped>
.accountPanel {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-height: 100%;

  .overview {
    display: grid;
    gap: 16px;
    align-content: start;
  }

  .profileCard {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 18px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: calc(var(--ui-radius) * 2);
    background: var(--el-fill-color-blank);

    .profileIcon {
      display: grid;
      place-items: center;
      flex-shrink: 0;
      width: 48px;
      height: 48px;
      padding: 10px;
      border-radius: 14px;
      background: var(--el-fill-color-light);

      img {
        width: 100%;
        height: 100%;
        object-fit: contain;
      }
    }

    .profileInfo {
      flex: 1;
      min-width: 0;

      h3 {
        margin: 0;
        overflow: hidden;
        color: var(--el-text-color-primary);
        font-size: 16px;
        font-weight: 600;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      p {
        margin: 4px 0 0;
        color: var(--el-text-color-secondary);
        font-size: 12px;
        line-height: 18px;
      }
    }

    .profileActions {
      display: flex;
      flex-shrink: 0;
      gap: 8px;
    }
  }

  .authSection {
    display: grid;
    place-items: center;
    min-height: 100%;
    padding: 8px 0;
  }

  .authContent {
    display: grid;
    gap: 18px;
    width: min(420px, 100%);
  }

  .authHeader {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;

    .authLogo {
      width: 44px;
      height: 44px;
      padding: 9px;
      border-radius: 12px;
      background: var(--el-fill-color-light);

      img {
        width: 100%;
        height: 100%;
        object-fit: contain;
      }
    }

    .authInfo {
      flex: 1;
      min-width: 0;

      h3 {
        margin: 0;
        color: var(--el-text-color-primary);
        font-size: 16px;
        font-weight: 600;
      }

      p {
        margin: 4px 0 0;
        color: var(--el-text-color-secondary);
        font-size: 12px;
        line-height: 18px;
      }
    }

    .authTabs {
      width: 100%;
    }
  }

  .authForm {
    .el-form-item {
      margin-bottom: 16px;
    }
  }

  .authActions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;

    .authSwitchHint {
      color: var(--el-text-color-secondary);
      font-size: 12px;
    }

    .submitButton {
      min-width: 96px;
    }
  }
}
</style>
