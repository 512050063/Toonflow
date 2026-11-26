<template>
  <div class="skillPicker">
    <el-popover
      v-model:visible="visible"
      trigger="click"
      placement="top-start"
      :width="320"
      :offset="10"
      :showArrow="false"
      :disabled="disabled"
      popperClass="skillPickerPopover"
      :popperStyle="{ padding: '6px' }">
      <template #reference>
        <el-button class="skillButton" text :disabled="disabled" :title="directory ? '选择技能' : '请先选择工作目录'" :aria-label="visible ? '收起技能' : '选择技能'">
          <icon-wand :size="14" aria-hidden="true" />
          <span>技能</span>
          <component :is="visible ? IconChevronUp : IconChevronDown" :size="14" aria-hidden="true" />
        </el-button>
      </template>
      <el-scrollbar maxHeight="min(320px, 50dvh)">
        <div class="skillList" role="listbox" aria-label="技能指令" :aria-busy="loading">
          <div v-if="loading || loadError || !skills.length" class="skillStatus" role="status">
            {{ loading ? "正在加载技能…" : loadError || "暂无可用技能" }}
            <el-button v-if="loadError" link type="primary" @click="loadSkills">重试</el-button>
          </div>
          <button v-for="skill in skills" v-else :key="skill.name" class="skillItem" type="button" role="option" @click="selectSkill(skill.name)">
            <icon-wand class="skillIcon" :size="16" aria-hidden="true" />
            <span class="skillContent">
              <span class="skillHeader">
                <span class="skillName">{{ skill.displayName }}</span>
                <code class="skillIdentifier">/skill:{{ skill.name }}</code>
              </span>
              <span class="skillDescription" :title="skill.description">{{ skill.description }}</span>
            </span>
          </button>
        </div>
      </el-scrollbar>
    </el-popover>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from "vue";
import axios from "axios";
import { IconChevronDown, IconChevronUp } from "@tabler/icons-vue";

type Skill = { name: string; displayName: string; description: string };

const props = defineProps<{ directory?: string; disabled?: boolean }>();
const emit = defineEmits<{ select: [name: string] }>();
const visible = ref(false);
const skills = ref<Skill[]>([]);
const loading = ref(false);
const loadError = ref("");
let controller: AbortController | undefined;

watch(visible, open => {
  if (!open) {
    controller?.abort();
    controller = undefined;
    return;
  }
  void loadSkills();
});

function selectSkill(name: string) {
  emit("select", name);
  visible.value = false;
}

async function loadSkills() {
  controller?.abort();
  const request = new AbortController();
  controller = request;
  loading.value = true;
  loadError.value = "";
  try {
    const { data } = await axios.get<{ code: number; data: Skill[]; message: string }>("/api/agent/skills", {
      params: { directory: props.directory },
      signal: request.signal,
      headers: { "x-toonflow-workspace": "1" },
    });
    if (data.code !== 200) throw new Error(data.message || "加载技能失败");
    skills.value = data.data;
  } catch (error) {
    if (!request.signal.aborted) loadError.value = "加载技能失败，请重试";
  } finally {
    if (controller === request) loading.value = false;
  }
}
</script>

<style lang="scss">
.skillPicker {
  display: inline-flex;
  min-width: 0;

  .skillButton {
    height: 36px;
    margin: 0;
    padding: 0 10px;
    border-radius: calc(var(--ui-radius) * 2);
    background: var(--el-fill-color-light);
    color: var(--el-text-color-regular);

    > span {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }

    svg { flex-shrink: 0; }
  }
}

.skillPickerPopover {
  .skillList {
    display: grid;
    gap: 2px;

    .skillStatus {
      padding: 20px 12px;
      color: var(--el-text-color-secondary);
      font-size: 12px;
      line-height: 1.6;
      text-align: center;
    }

    .skillItem {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      width: 100%;
      padding: 10px;
      border: 0;
      border-radius: 8px;
      background: transparent;
      color: var(--el-text-color-primary);
      font: inherit;
      text-align: left;
      cursor: pointer;

      &:hover { background: var(--el-fill-color-light); }
      &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: -2px; }

      .skillIcon {
        flex-shrink: 0;
        margin-top: 2px;
        color: var(--el-text-color-secondary);
      }

      .skillContent {
        display: grid;
        gap: 2px;
        min-width: 0;
      }

      .skillHeader {
        display: flex;
        align-items: baseline;
        gap: 8px;
        min-width: 0;
      }

      .skillName {
        font-size: 13px;
        font-weight: 500;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .skillIdentifier {
        flex-shrink: 0;
        color: var(--el-text-color-secondary);
        font-size: 11px;
        font-family: var(--el-font-family-mono, ui-monospace, monospace);
      }

      .skillDescription {
        color: var(--el-text-color-secondary);
        font-size: 12px;
        line-height: 16px;
        overflow: hidden;
        text-overflow: ellipsis;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
      }
    }
  }
}
</style>
