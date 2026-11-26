<template>
  <div class="featureCards">
    <section class="capabilitySection" aria-labelledby="capabilityTitle">
      <div class="sectionHeader">
        <h2 id="capabilityTitle">创作能力</h2>
        <span class="sectionHint">选择一种能力，从想法直接开始</span>
      </div>
      <div class="capabilityGrid">
        <button v-for="card in capabilityCards" :key="card.id" class="capabilityCard" type="button" :disabled="disabled" @click="emit('select', card.id)">
          <span class="cardIcon" :class="card.id"><component :is="card.icon" :size="22" aria-hidden="true" /></span>
          <span class="cardBody">
            <span class="cardTitle">{{ translate(card.title) }}</span>
            <span class="cardDescription">{{ translate(card.description) }}</span>
          </span>
          <icon-chevron-right class="cardArrow" :size="16" aria-hidden="true" />
        </button>
      </div>
    </section>

    <section class="creativeToolSection" aria-labelledby="creativeToolTitle">
      <div class="sectionHeader">
        <h2 id="creativeToolTitle">创意工具</h2>
        <span class="sectionHint">点击填入创作提示词，可继续修改</span>
      </div>
      <div class="toolGrid">
        <button v-for="tool in creativeTools" :key="tool.id" class="toolItem" type="button" :disabled="disabled" @click="emit('tool', tool)">
          <icon-sparkles :size="16" aria-hidden="true" />
          <span>{{ translate(tool.label) }}</span>
        </button>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { translate } from "@toonflow/i18n/vue";
import type { Component } from "vue";
import { IconChevronRight, IconCube, IconPhoto, IconSparkles, IconVector, IconVideo } from "@tabler/icons-vue";

type CreationFeature = "video" | "canvas" | "agent" | "trumanMap" | "image";
interface CreativeTool {
  id: string;
  label: string;
  mode: "agent" | "image" | "video" | "audio";
  prompt: string;
}

defineProps<{ disabled: boolean }>();
const emit = defineEmits<{
  select: [feature: CreationFeature];
  tool: [tool: CreativeTool];
}>();

const capabilityCards: { id: CreationFeature; title: string; description: string; icon: Component }[] = [
  { id: "video", title: "视频生成", description: "自由画布，按镜头生成短片", icon: IconVideo },
  { id: "canvas", title: "自由画布", description: "无限画布，沉浸式搭建创作工作流", icon: IconVector },
  { id: "agent", title: "短剧 Agent", description: "从灵感到分镜，Agent 全程参与创作", icon: IconSparkles },
  { id: "trumanMap", title: "智能预演", description: "整组镜头一键预演，降低抽卡率", icon: IconCube },
  { id: "image", title: "图片生成", description: "多场景创作，角色三视图与场景图", icon: IconPhoto },
];

// 工具只填入提示词并切换模式，不直接提交，用户可以继续修改再发送。
const creativeTools: CreativeTool[] = [
  { id: "ad", label: "剧情广告", mode: "agent", prompt: "创作一支 15 秒剧情广告：先写出 3 个镜头分镜，再生成角色与场景图片，最后按镜头生成视频。" },
  { id: "threeView", label: "三视图生成", mode: "image", prompt: "为同一个角色生成正面、侧面、背面三视图，保持服装、发型与配色一致。" },
  { id: "selling", label: "达人带货", mode: "agent", prompt: "创作一支 20 秒达人带货短视频：包含分镜脚本、产品特写镜头和口播文案。" },
  { id: "prompt", label: "提示词提取", mode: "agent", prompt: "读取画布中已引用的图片素材，提取可用于视频生成的提示词，并整理成列表。" },
  { id: "storyboard", label: "分镜脚本", mode: "agent", prompt: "把这段故事拆成分镜脚本，逐镜写明镜号、景别、画面描述、台词和时长：" },
  { id: "brand", label: "品牌大片", mode: "video", prompt: "创作一支 30 秒品牌大片：包含开场氛围镜头、产品细节镜头和收尾标语画面。" },
  { id: "knowledge", label: "知识讲解", mode: "video", prompt: "创作一支 30 秒知识科普视频：按知识点拆分为 4 个镜头，并配上清晰旁白。" },
];
</script>

<style lang="scss" scoped>
.featureCards {
  display: grid;
  gap: 36px;
  margin-bottom: 40px;

  .sectionHeader {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 16px;
    margin-bottom: 16px;

    h2 {
      margin: 0;
      font-size: 18px;
      font-weight: 600;
      line-height: 1.5;
    }

    .sectionHint {
      color: var(--el-text-color-secondary);
      font-size: 12px;
    }
  }

  .capabilityGrid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 240px), 1fr));
    gap: 12px;

    .capabilityCard {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      min-width: 0;
      padding: 16px;
      border: 1px solid var(--el-border-color-lighter);
      border-radius: calc(var(--ui-radius) * 2);
      background: color-mix(in srgb, var(--el-bg-color-overlay) 60%, transparent);
      color: var(--el-text-color-primary);
      font: inherit;
      text-align: start;
      cursor: pointer;
      transition: border-color 0.2s, background-color 0.2s, transform 0.2s;

      &:hover:not(:disabled) {
        border-color: var(--el-color-primary-light-5);
        background: var(--el-fill-color-light);
        transform: translateY(-2px);
      }

      &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
      &:disabled { cursor: not-allowed; opacity: 0.55; }

      .cardIcon {
        display: grid;
        flex-shrink: 0;
        place-items: center;
        width: 40px;
        height: 40px;
        border-radius: calc(var(--ui-radius) * 1.5);
        background: var(--el-color-primary-light-9);
        color: var(--el-color-primary);

        &.canvas { background: color-mix(in srgb, var(--el-color-success) 12%, transparent); color: var(--el-color-success); }
        &.trumanMap { background: color-mix(in srgb, var(--el-color-warning) 14%, transparent); color: var(--el-color-warning); }
      }

      .cardBody {
        display: grid;
        flex: 1;
        gap: 4px;
        min-width: 0;

        .cardTitle {
          font-size: 14px;
          font-weight: 600;
          line-height: 1.5;
        }

        .cardDescription {
          color: var(--el-text-color-secondary);
          font-size: 12px;
          line-height: 1.6;
        }
      }

      .cardArrow {
        flex-shrink: 0;
        margin-top: 12px;
        color: var(--el-text-color-placeholder);
      }

      @media (prefers-reduced-motion: reduce) {
        transition: none;
        &:hover:not(:disabled) { transform: none; }
      }
    }
  }

  .toolGrid {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;

    .toolItem {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 36px;
      padding: 0 14px;
      border: 1px solid var(--el-border-color-lighter);
      border-radius: calc(var(--ui-radius) * 2);
      background: transparent;
      color: var(--el-text-color-regular);
      font: inherit;
      font-size: 13px;
      cursor: pointer;
      transition: border-color 0.2s, color 0.2s, background-color 0.2s;

      > svg { color: var(--el-color-primary); }

      &:hover:not(:disabled) {
        border-color: var(--el-color-primary-light-5);
        background: var(--el-color-primary-light-9);
        color: var(--el-color-primary);
      }

      &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
      &:disabled { cursor: not-allowed; opacity: 0.55; }

      @media (prefers-reduced-motion: reduce) { transition: none; }
    }
  }

  @media (max-width: 560px) {
    gap: 28px;
  }
}
</style>
