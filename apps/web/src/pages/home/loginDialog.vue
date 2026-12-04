<template>
  <el-dialog
    :modelValue="modelValue"
    title="登录 / 注册"
    width="420px"
    alignCenter
    destroyOnClose
    :closeOnClickModal="false"
    @update:modelValue="emit('update:modelValue', $event)"
  >
    <div class="loginDialog">
      <el-segmented v-model="mode" class="loginTabs" :options="modes" :disabled="submitting" block ariaLabel="登录或注册" />
      <el-form v-if="mode === 'login'" labelPosition="top" :disabled="submitting" @submit.prevent="submitLogin">
        <el-form-item label="用户名">
          <el-input v-model="loginForm.userName" autocomplete="username" placeholder="请输入用户名" />
        </el-form-item>
        <el-form-item label="密码">
          <el-input v-model="loginForm.password" type="password" autocomplete="current-password" showPassword placeholder="请输入密码" @keydown.enter.prevent="submitLogin" />
        </el-form-item>
        <div class="dialogActions">
          <span>还没有账号？<el-button link type="primary" :disabled="submitting" @click="mode = 'register'">注册</el-button></span>
          <el-button type="primary" nativeType="submit" :loading="submitting" :disabled="!loginReady">登录</el-button>
        </div>
      </el-form>
      <el-form v-else labelPosition="top" :disabled="submitting" @submit.prevent="submitRegister">
        <el-form-item label="用户名">
          <el-input v-model="registerForm.userName" autocomplete="username" placeholder="1-64 个字符，不能包含空格" />
        </el-form-item>
        <el-form-item label="密码">
          <el-input v-model="registerForm.password" type="password" autocomplete="new-password" showPassword placeholder="至少 8 个字符" />
        </el-form-item>
        <el-form-item label="确认密码" :error="registerForm.confirmPassword && registerForm.confirmPassword !== registerForm.password ? '两次输入的密码不一致' : ''">
          <el-input v-model="registerForm.confirmPassword" type="password" autocomplete="new-password" showPassword placeholder="请再次输入密码" @keydown.enter.prevent="submitRegister" />
        </el-form-item>
        <div class="dialogActions">
          <span>已有账号？<el-button link type="primary" :disabled="submitting" @click="mode = 'login'">登录</el-button></span>
          <el-button type="primary" nativeType="submit" :loading="submitting" :disabled="!registerReady">注册</el-button>
        </div>
      </el-form>
      <p class="dialogHint">本机账号，用户名和密码只保存在本机，不依赖云端服务。</p>
    </div>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import { ElMessage } from "element-plus";
import http from "@/lib/http";
import { applyLocalSession, type LocalAccount } from "@/stores/localAuth";

defineProps<{ modelValue: boolean }>();
const emit = defineEmits<{ "update:modelValue": [value: boolean]; loggedIn: [] }>();

const mode = ref<"login" | "register">("login");
const modes = [{ label: "登录", value: "login" }, { label: "注册", value: "register" }];
const loginForm = reactive({ userName: "", password: "" });
const registerForm = reactive({ userName: "", password: "", confirmPassword: "" });
const submitting = ref(false);
const loginReady = computed(() => !!loginForm.userName.trim() && !!loginForm.password && !submitting.value);
const registerReady = computed(() => !!registerForm.userName.trim() && registerForm.password.length >= 8
  && registerForm.password === registerForm.confirmPassword && !submitting.value);

function resetForms() {
  loginForm.userName = "";
  loginForm.password = "";
  registerForm.userName = "";
  registerForm.password = "";
  registerForm.confirmPassword = "";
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
</script>

<style lang="scss" scoped>
.loginDialog {
  .loginTabs { margin-bottom: 20px; }
  .dialogActions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
  .dialogHint { margin: 16px 0 0; color: var(--el-text-color-placeholder); font-size: 12px; line-height: 1.5; }
}
</style>
