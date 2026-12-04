<template>
  <div class="sideProjects" :class="{ collapsed }">
    <div class="projectsHeader">
      <span class="projectsTitle">项目</span>
      <el-tooltip content="在默认项目路径下新建文件夹" placement="top" :showArrow="false">
        <button class="headerAction" type="button" :disabled="disabled" aria-label="新建项目" @click="createProjectInline">
          <icon-plus :size="14" aria-hidden="true" />
        </button>
      </el-tooltip>
    </div>
    <div class="projectTree" role="tree" aria-label="项目与会话">
      <div v-for="project in sortedProjects" :key="project.directory" class="projectNode" role="treeitem" :aria-expanded="expanded.has(project.directory)">
        <div class="projectRow">
          <button class="expandButton" type="button" :aria-label="expanded.has(project.directory) ? '收起会话' : '展开会话'" @click="toggleProject(project)">
            <icon-chevron-right :size="12" :class="{ expanded: expanded.has(project.directory) }" aria-hidden="true" />
          </button>
          <template v-if="inlineRename?.kind === 'project' && inlineRename.key === project.directory">
            <input
              ref="inlineInput"
              v-model="inlineRename.value"
              class="inlineInput"
              type="text"
              aria-label="项目名称"
              @keydown.enter.prevent="commitInlineRename"
              @keydown.esc.prevent="cancelInlineRename"
              @blur="commitInlineRename"
            />
          </template>
          <button v-else class="projectMain" type="button" :title="project.name" :disabled="disabled" @click="emit('open-project', project)">
            <icon-folder class="projectIcon" :size="14" aria-hidden="true" />
            <span class="projectLabel">{{ project.name }}</span>
          </button>
          <el-dropdown trigger="click" placement="bottom-end" popperClass="sideProjectMenu" @command="command => onProjectCommand(command, project)">
            <button class="rowAction" type="button" aria-label="项目操作" aria-haspopup="menu">
              <icon-dots :size="14" aria-hidden="true" />
            </button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="session" :disabled="disabled" :icon="IconMessagePlus">新建会话</el-dropdown-item>
                <el-dropdown-item :command="isPinned(project.directory) ? 'unpin' : 'pin'" :icon="isPinned(project.directory) ? IconPinned : IconPin">
                  {{ isPinned(project.directory) ? '取消置顶' : '置顶' }}
                </el-dropdown-item>
                <el-dropdown-item command="rename" :disabled="disabled" :icon="IconPencil">重命名</el-dropdown-item>
                <el-dropdown-item command="path" :disabled="disabled" :icon="IconFolderSearch">修改路径</el-dropdown-item>
                <el-dropdown-item command="remove" :disabled="disabled" :icon="IconTrash" divided>删除</el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
        <div v-if="expanded.has(project.directory)" class="sessionList" role="group">
          <template v-if="sessionLoading.has(project.directory)">
            <div class="treeHint">加载会话中…</div>
          </template>
          <template v-else-if="sessionsOf(project).length">
            <div v-for="session in sessionsOf(project)" :key="session.file" class="sessionRow" role="treeitem">
              <template v-if="inlineRename?.kind === 'session' && inlineRename.key === session.file">
                <input
                  ref="inlineInput"
                  v-model="inlineRename.value"
                  class="inlineInput"
                  type="text"
                  aria-label="会话名称"
                  @keydown.enter.prevent="commitInlineRename"
                  @keydown.esc.prevent="cancelInlineRename"
                  @blur="commitInlineRename"
                />
              </template>
              <button v-else class="sessionMain" type="button" :title="session.name" :disabled="disabled" @click="emit('open-session', { project, file: session.file })">
                <icon-message-circle :size="12" aria-hidden="true" />
                <span class="sessionName">{{ session.name }}</span>
              </button>
              <el-dropdown trigger="click" placement="bottom-end" popperClass="sideProjectMenu" @command="command => onSessionCommand(command, project, session)">
                <button class="rowAction sessionAction" type="button" :aria-label="`${session.name} 操作`" aria-haspopup="menu">
                  <icon-dots :size="13" aria-hidden="true" />
                </button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item command="rename" :disabled="disabled" :icon="IconPencil">重命名</el-dropdown-item>
                    <el-dropdown-item command="copy" :icon="IconCopy">复制路径</el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </div>
          </template>
          <template v-else>
            <div class="treeHint">暂无会话，点行尾 … 新建</div>
          </template>
        </div>
      </div>
      <div v-if="!sortedProjects.length" class="treeHint emptyHint">暂无项目，点右上角 + 新建</div>
    </div>
  </div>
</template>

<script setup lang="ts">
import axios from "axios";
import { computed, nextTick, ref } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import {
  IconChevronRight, IconCopy, IconDots, IconFolder, IconFolderSearch,
  IconMessageCircle, IconMessagePlus, IconPencil, IconPin, IconPinned, IconPlus, IconTrash,
} from "@tabler/icons-vue";
import type { AgentHistory } from "@/components/agent/types";
import useWorkspaceFiles from "@/lib/workspaceFiles";
import { generalSettings } from "@/stores/settings";
import { useWorkspaceStore, type Project } from "@/stores/workspace";

const props = defineProps<{ collapsed: boolean; disabled: boolean }>();
const emit = defineEmits<{
  "create-project": [];
  "open-project": [project: Project];
  "open-session": [payload: { project: Project; file: string }];
  "open-settings": [];
}>();

const pinnedKey = "toonflow.homePinnedProjects";
const workspaceStore = useWorkspaceStore();
const expanded = ref(new Set<string>());
const sessionLoading = ref(new Set<string>());
const sessionMap = ref(new Map<string, AgentHistory[]>());
const pinned = ref(new Set<string>(readPinned()));
const inlineInput = ref<HTMLInputElement[]>([]);
const inlineRename = ref<{ kind: "project" | "session"; key: string; value: string; project: Project; session?: AgentHistory } | null>(null);

const sortedProjects = computed(() => [...workspaceStore.projectList].sort((left, right) => {
  const pinDiff = Number(isPinned(right.directory)) - Number(isPinned(left.directory));
  return pinDiff || right.lastOpenedAt - left.lastOpenedAt;
}));

function readPinned(): string[] {
  try {
    const raw = localStorage.getItem(pinnedKey);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function savePinned() {
  try { localStorage.setItem(pinnedKey, JSON.stringify([...pinned.value])); }
  catch { /* 存储不可用时仅保留本次会话状态 */ }
}

function isPinned(directory: string) {
  return pinned.value.has(directory);
}

function togglePin(directory: string) {
  if (pinned.value.has(directory)) pinned.value.delete(directory);
  else pinned.value.add(directory);
  savePinned();
}

function sessionsOf(project: Project) {
  return sessionMap.value.get(project.directory) ?? [];
}

async function loadSessions(project: Project, force = false) {
  if (sessionLoading.value.has(project.directory)) return;
  if (!force && sessionMap.value.has(project.directory)) return;
  sessionLoading.value.add(project.directory);
  try {
    const { data } = await axios.get<{ code: number; data: AgentHistory[]; message?: string }>("/api/agent/list", {
      params: { directory: project.directory }, headers: { "x-toonflow-workspace": "1" },
    });
    if (data.code !== 200) throw new Error(data.message || "读取会话失败");
    sessionMap.value.set(project.directory, data.data);
  } catch (error) {
    sessionMap.value.set(project.directory, []);
    ElMessage.error(axios.isAxiosError(error)
      ? error.response?.data?.message || "读取会话失败"
      : error instanceof Error ? error.message : "读取会话失败");
  } finally {
    sessionLoading.value.delete(project.directory);
  }
}

function toggleProject(project: Project) {
  if (expanded.value.has(project.directory)) {
    expanded.value.delete(project.directory);
    return;
  }
  expanded.value.add(project.directory);
  void loadSessions(project);
}

async function createProjectInline() {
  if (props.disabled) return;
  const parent = generalSettings.value.defaultProjectDirectory?.trim();
  if (!parent) {
    ElMessage.info("请先在设置 → 通用设置中指定默认项目路径");
    emit("open-settings");
    return;
  }
  try {
    const files = useWorkspaceFiles(parent);
    const entries = await files.list();
    const names = new Set(entries.entries.filter(item => item.type === "directory").map(item => item.name));
    let name = "未命名项目";
    let suffix = 2;
    while (names.has(name)) name = `未命名项目 ${suffix++}`;
    await files.mkdir(name);
    const added = await workspaceStore.addProject(`${parent.replace(/[\\/]+$/, "")}/${name}`);
    expanded.value.add(added.directory);
    void loadSessions(added, true);
    beginInlineRename("project", added.directory, name, added);
  } catch (error) {
    ElMessage.error(axios.isAxiosError<{ message?: string }>(error)
      ? error.response?.data?.message || "新建项目失败"
      : error instanceof Error ? error.message : "新建项目失败");
  }
}

function beginInlineRename(kind: "project" | "session", key: string, value: string, project: Project, session?: AgentHistory) {
  inlineRename.value = { kind, key, value, project, session };
  void nextTick(() => {
    const input = inlineInput.value.at(-1);
    input?.focus();
    input?.select();
  });
}

function cancelInlineRename() {
  inlineRename.value = null;
}

async function commitInlineRename() {
  const target = inlineRename.value;
  if (!target) return;
  const name = target.value.trim();
  if (!name || name === (target.kind === "project" ? target.project.name : target.session?.name)) {
    inlineRename.value = null;
    return;
  }
  try {
    if (target.kind === "project") {
      const oldDirectory = target.project.directory;
      const parts = oldDirectory.split(/[\\/]/).filter(Boolean);
      const oldName = parts.at(-1)!;
      const parent = parts.slice(0, -1).join("/");
      await useWorkspaceFiles(parent).rename(oldName, name);
      const added = await workspaceStore.addProject(`${parent}/${name}`, name, undefined, oldDirectory);
      if (expanded.value.delete(oldDirectory)) expanded.value.add(added.directory);
      if (isPinned(oldDirectory)) { pinned.value.delete(oldDirectory); pinned.value.add(added.directory); savePinned(); }
      const sessions = sessionMap.value.get(oldDirectory);
      if (sessions) { sessionMap.value.delete(oldDirectory); sessionMap.value.set(added.directory, sessions); }
      sessionLoading.value.delete(oldDirectory);
    } else if (target.session) {
      const { data } = await axios.patch<{ code: number; message?: string }>("/api/agent/rename", {
        directory: target.project.directory, sessionFile: target.session.file, name,
      }, { headers: { "x-toonflow-workspace": "1" } });
      if (data.code !== 200) throw new Error(data.message || "重命名会话失败");
      const sessions = [...(sessionMap.value.get(target.project.directory) ?? [])];
      const index = sessions.findIndex(item => item.file === target.session!.file);
      if (index >= 0) {
        sessions[index] = { ...target.session, name };
        sessionMap.value.set(target.project.directory, sessions);
      }
    }
    inlineRename.value = null;
  } catch (error) {
    ElMessage.error(axios.isAxiosError<{ message?: string }>(error)
      ? error.response?.data?.message || "重命名失败"
      : error instanceof Error ? error.message : "重命名失败");
    inlineRename.value = null;
  }
}

async function createSession(project: Project) {
  if (props.disabled) return;
  try {
    const { data } = await axios.post<{ code: number; data: { file: string }; message?: string }>("/api/agent/create", {
      directory: project.directory,
    }, { headers: { "x-toonflow-workspace": "1" } });
    if (data.code !== 200) throw new Error(data.message || "新建会话失败");
    expanded.value.add(project.directory);
    await loadSessions(project, true);
    emit("open-session", { project, file: data.data.file });
  } catch (error) {
    ElMessage.error(axios.isAxiosError(error)
      ? error.response?.data?.message || "新建会话失败"
      : error instanceof Error ? error.message : "新建会话失败");
  }
}

async function changeProjectPath(project: Project) {
  const result = await ElMessageBox.prompt("输入新的项目文件夹路径（只修改列表指向，不会移动文件）", "修改路径", {
    inputValue: project.directory, confirmButtonText: "保存", cancelButtonText: "取消",
    inputValidator: value => !!value?.trim() || "路径不能为空",
  }).catch(() => null);
  if (!result || result.value.trim() === project.directory) return;
  try {
    const added = await workspaceStore.addProject(result.value.trim(), project.name, undefined, project.directory);
    if (expanded.value.delete(project.directory)) expanded.value.add(added.directory);
    if (isPinned(project.directory)) { pinned.value.delete(project.directory); pinned.value.add(added.directory); savePinned(); }
    const sessions = sessionMap.value.get(project.directory);
    if (sessions) { sessionMap.value.delete(project.directory); sessionMap.value.set(added.directory, sessions); }
    ElMessage.success("路径已更新");
  } catch (error) {
    ElMessage.error(axios.isAxiosError<{ message?: string }>(error)
      ? error.response?.data?.message || "修改路径失败"
      : error instanceof Error ? error.message : "修改路径失败");
  }
}

async function copyText(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text);
    ElMessage.success(`已复制${label}`);
  } catch {
    ElMessage.warning("复制失败，请手动选择路径");
  }
}

async function removeProject(project: Project) {
  const confirmed = await ElMessageBox.confirm(`从列表移除“${project.name}”？项目文件不会被删除。`, "删除项目", {
    confirmButtonText: "删除", cancelButtonText: "取消", type: "warning",
  }).then(() => true, () => false);
  if (!confirmed) return;
  workspaceStore.removeProject(project.directory);
  expanded.value.delete(project.directory);
  sessionMap.value.delete(project.directory);
  pinned.value.delete(project.directory);
  savePinned();
}

function onProjectCommand(command: string, project: Project) {
  if (command === "session") return createSession(project);
  if (command === "pin" || command === "unpin") return togglePin(project.directory);
  if (command === "rename") return beginInlineRename("project", project.directory, project.name, project);
  if (command === "path") return changeProjectPath(project);
  if (command === "remove") return removeProject(project);
}

function onSessionCommand(command: string, project: Project, session: AgentHistory) {
  if (command === "rename") return beginInlineRename("session", session.file, session.name, project, session);
  if (command === "copy") return copyText(`${project.directory}/.agent/sessions/${session.file}`, "会话路径");
}
</script>

<style lang="scss" scoped>
.sideProjects {
  display: flex;
  flex-direction: column;
  min-height: 0;
  margin-top: 18px;
  padding-top: 14px;
  border-top: 1px solid var(--el-border-color-lighter);

  .projectsHeader {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 24px;
    padding: 0 6px;

    .projectsTitle { color: var(--el-text-color-secondary); font-size: 11px; font-weight: 600; letter-spacing: 0.06em; }
    .headerAction, .rowAction {
      display: grid;
      place-items: center;
      width: 22px;
      height: 22px;
      padding: 0;
      border: 0;
      border-radius: 5px;
      background: transparent;
      color: var(--el-text-color-secondary);
      cursor: pointer;
      &:hover:not(:disabled) { color: var(--el-text-color-primary); }
      &:disabled { cursor: not-allowed; opacity: 0.45; }
      &:focus-visible { outline: 1px solid var(--el-color-primary); outline-offset: 1px; }
    }
  }

  .projectTree {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding-inline-end: 2px;
  }

  .projectNode { margin-bottom: 1px; }

  .projectRow, .sessionRow {
    display: flex;
    align-items: center;
    gap: 1px;
    min-height: 28px;
    border-radius: 6px;
    padding-inline-end: 2px;

    &:hover { background: var(--el-fill-color-light); }

    .expandButton {
      display: grid;
      flex-shrink: 0;
      place-items: center;
      width: 16px;
      height: 22px;
      padding: 0;
      border: 0;
      background: transparent;
      color: var(--el-text-color-secondary);
      cursor: pointer;
      svg { transition: transform 160ms ease; }
      svg.expanded { transform: rotate(90deg); }
    }

    .projectMain, .sessionMain {
      display: flex;
      flex: 1;
      align-items: center;
      gap: 6px;
      min-width: 0;
      height: 26px;
      padding: 0 2px;
      border: 0;
      background: transparent;
      color: var(--el-text-color-regular);
      font: inherit;
      font-size: 12px;
      text-align: start;
      cursor: pointer;
      &:hover:not(:disabled) { color: var(--el-text-color-primary); }
      &:disabled { cursor: not-allowed; opacity: 0.5; }
    }

    .inlineInput {
      flex: 1;
      min-width: 0;
      height: 24px;
      padding: 0 4px;
      border: 1px solid var(--el-color-primary);
      border-radius: 4px;
      outline: 0;
      background: var(--el-bg-color);
      color: var(--el-text-color-primary);
      font: inherit;
      font-size: 12px;
    }

    .projectIcon { flex-shrink: 0; color: var(--el-text-color-secondary); }
    .projectLabel, .sessionName { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .sessionMain { color: var(--el-text-color-secondary); font-size: 11px; }
    .rowAction { opacity: 0; width: 20px; height: 20px; }
    &:hover .rowAction, &:focus-within .rowAction { opacity: 1; }
  }

  .sessionList { padding-inline-start: 16px; }

  .treeHint { padding: 4px 8px; color: var(--el-text-color-placeholder); font-size: 11px; line-height: 1.5; }
  .emptyHint { text-align: center; }

  &.collapsed {
    .projectsHeader, .projectTree { display: none; }
  }
}
</style>

<style lang="scss">
.sideProjectMenu {
  min-width: 138px;
  max-width: calc(100vw - 24px);

  .el-dropdown-menu { padding: 4px; }
  .el-dropdown-menu__item {
    min-height: 30px;
    padding: 5px 10px;
    font-size: 12px;
    gap: 6px;
    > .el-icon { margin-right: 0; }
  }
}
</style>
