<template>
  <div class="generationPreference">
    <el-popover
      v-model:visible="visible"
      trigger="click"
      placement="top-start"
      :width="620"
      :offset="10"
      :showArrow="false"
      :disabled="disabled"
      popperClass="generationPreferencePopover"
      :popperStyle="{ padding: '0', maxWidth: 'calc(100vw - 24px)' }">
      <template #reference>
        <el-button class="preferenceButton" text :disabled="disabled" :aria-label="`创作偏好：${summary}`">
          <icon-sparkles :size="14" aria-hidden="true" />
          <span class="preferenceSummary">{{ summary }}</span>
          <component :is="visible ? IconChevronUp : IconChevronDown" :size="14" aria-hidden="true" />
        </el-button>
      </template>
      <div class="preferencePanel">
        <div class="preferenceTabs" role="tablist" aria-label="创作偏好">
          <button v-for="tab in tabs" :key="tab.id" class="preferenceTab" :class="{ active: activeTab === tab.id }" type="button" role="tab" :aria-selected="activeTab === tab.id" @click="activeTab = tab.id">{{ tab.label }}</button>
        </div>
        <div class="preferenceBody">
          <section class="modelSection">
            <h4>模型选择</h4>
            <div v-if="activeTab === 'reasoning'" class="modelList" role="radiogroup" aria-label="对话模型">
              <label class="modelOption">
                <input v-model="preference.chatModel" type="radio" name="preferenceChatModel" value="" :disabled="disabled" @change="applyChatDefaults" />
                <span class="modelRadio"><icon-check v-if="!preference.chatModel" :size="12" aria-hidden="true" /></span>
                <span class="modelText">
                  <span class="modelName">智能匹配模型</span>
                  <span class="modelDescription">根据描述自动选择合适的对话模型</span>
                </span>
              </label>
              <label v-for="model in modelChoices" :key="model.value" class="modelOption">
                <input v-model="preference.chatModel" type="radio" name="preferenceChatModel" :value="model.value" :disabled="disabled" @change="applyChatDefaults" />
                <span class="modelRadio"><icon-check v-if="preference.chatModel === model.value" :size="12" aria-hidden="true" /></span>
                <span class="modelText">
                  <span class="modelName">{{ model.label }}</span>
                  <span class="modelDescription">{{ model.providerLabel }}</span>
                </span>
              </label>
              <p v-if="!modelChoices.length" class="modelEmpty">
                暂无可用对话模型
                <el-button v-if="openSettingsPanel" link type="primary" @click="visible = false; openSettingsPanel('languageModel')">去设置</el-button>
              </p>
            </div>
            <div v-else class="modelList" role="radiogroup" :aria-label="`${currentTypeLabel}模型`">
              <label class="modelOption">
                <input :checked="!currentMediaSelection" type="radio" name="preferenceMediaModel" value="" :disabled="disabled" @change="selectMediaModel('')" />
                <span class="modelRadio"><icon-check v-if="!currentMediaSelection" :size="12" aria-hidden="true" /></span>
                <span class="modelText">
                  <span class="modelName">智能匹配模型</span>
                  <span class="modelDescription">根据描述自动选择合适的{{ currentTypeLabel }}模型</span>
                </span>
              </label>
              <label v-for="model in tabMediaModels" :key="getNodeModelKey(model)" class="modelOption">
                <input :checked="currentMediaSelection === getNodeModelKey(model)" type="radio" name="preferenceMediaModel" :value="getNodeModelKey(model)" :disabled="disabled" @change="selectMediaModel(getNodeModelKey(model))" />
                <span class="modelRadio"><icon-check v-if="currentMediaSelection === getNodeModelKey(model)" :size="12" aria-hidden="true" /></span>
                <span class="modelText">
                  <span class="modelName">{{ model.label }}</span>
                  <span class="modelDescription">{{ model.providerLabel }}</span>
                </span>
              </label>
              <p v-if="modelsLoading" class="modelEmpty">正在加载模型…</p>
              <p v-else-if="modelsError" class="modelEmpty">
                {{ modelsError }}
                <el-button link type="primary" @click="loadMediaModels">重试</el-button>
              </p>
              <p v-else-if="!tabMediaModels.length" class="modelEmpty">
                暂无可用{{ currentTypeLabel }}模型
                <el-button v-if="openSettingsPanel" link type="primary" @click="visible = false; openSettingsPanel('mediaModel')">去设置</el-button>
              </p>
            </div>
          </section>
          <section class="paramSection">
            <template v-if="activeTab === 'reasoning'">
              <div class="paramGroup">
                <h4>生成模式</h4>
                <div class="paramGrid">
                  <label v-for="option in generationModeOptions" :key="option.value" class="paramOption">
                    <input v-model="preference.generationMode" type="radio" name="preferenceGenerationMode" :value="option.value" :disabled="disabled" />
                    <span class="paramLabel">{{ option.label }}</span>
                  </label>
                </div>
                <p class="paramHint">自动模式会减少追问，直接按偏好生成素材。</p>
              </div>
              <div v-if="chatReasoningLevels.length" class="paramGroup">
                <h4>思考强度</h4>
                <div class="paramGrid">
                  <label class="paramOption">
                    <input v-model="preference.reasoningEffort" type="radio" name="preferenceReasoning" value="" :disabled="disabled" />
                    <span class="paramLabel">默认</span>
                  </label>
                  <label v-for="level in chatReasoningLevels" :key="level" class="paramOption">
                    <input v-model="preference.reasoningEffort" type="radio" name="preferenceReasoning" :value="level" :disabled="disabled" />
                    <span class="paramLabel">{{ reasoningLabels[level] }}</span>
                  </label>
                </div>
              </div>
            </template>
            <template v-else-if="activeTab === 'image'">
              <div class="paramGroup">
                <h4>画面比例</h4>
                <div class="paramGrid">
                  <label class="paramOption">
                    <input v-model="preference.imageRatio" type="radio" name="preferenceImageRatio" value="" :disabled="disabled" />
                    <span class="paramLabel">智能</span>
                  </label>
                  <label v-for="ratio in imageOptions.ratios" :key="ratio" class="paramOption">
                    <input v-model="preference.imageRatio" type="radio" name="preferenceImageRatio" :value="ratio" :disabled="disabled" />
                    <span class="paramLabel">{{ ratio }}</span>
                  </label>
                </div>
              </div>
              <div class="paramGroup">
                <h4>图片分辨率</h4>
                <div class="paramGrid">
                  <label v-for="size in imageOptions.sizes" :key="size" class="paramOption">
                    <input v-model="preference.imageSize" type="radio" name="preferenceImageSize" :value="size" :disabled="disabled" />
                    <span class="paramLabel">{{ size }}</span>
                  </label>
                </div>
              </div>
              <div class="paramGroup">
                <h4>推理强度</h4>
                <div class="paramGrid">
                  <label class="paramOption">
                    <input v-model="preference.imageReasoning" type="radio" name="preferenceImageReasoning" value="" :disabled="disabled" />
                    <span class="paramLabel">默认</span>
                  </label>
                  <label v-for="level in reasoningOptions" :key="level" class="paramOption">
                    <input v-model="preference.imageReasoning" type="radio" name="preferenceImageReasoning" :value="level" :disabled="disabled" />
                    <span class="paramLabel">{{ level }}</span>
                  </label>
                </div>
              </div>
              <p class="paramHint">参数会写进创作偏好，由 Agent 按模型能力应用；不受支持时自动忽略。</p>
            </template>
            <template v-else-if="activeTab === 'video'">
              <div class="paramGroup">
                <h4>模式选择</h4>
                <div class="paramGrid">
                  <label v-for="option in videoModeOptions" :key="option.value" class="paramOption">
                    <input v-model="preference.videoMode" type="radio" name="preferenceVideoMode" :value="option.value" :disabled="disabled" />
                    <span class="paramLabel" :title="option.description">{{ option.label }}</span>
                  </label>
                </div>
              </div>
              <div class="paramGroup">
                <h4>画面比例</h4>
                <div class="paramGrid">
                  <label class="paramOption">
                    <input v-model="preference.videoRatio" type="radio" name="preferenceVideoRatio" value="" :disabled="disabled" />
                    <span class="paramLabel">智能</span>
                  </label>
                  <label v-for="ratio in videoOptions.ratios" :key="ratio" class="paramOption">
                    <input v-model="preference.videoRatio" type="radio" name="preferenceVideoRatio" :value="ratio" :disabled="disabled" />
                    <span class="paramLabel">{{ ratio }}</span>
                  </label>
                </div>
              </div>
              <div class="paramGroup">
                <h4>视频分辨率</h4>
                <div class="paramGrid">
                  <label v-for="resolution in videoOptions.resolutions" :key="resolution" class="paramOption">
                    <input v-model="preference.videoResolution" type="radio" name="preferenceVideoResolution" :value="resolution" :disabled="disabled" />
                    <span class="paramLabel">{{ resolution }}</span>
                  </label>
                </div>
              </div>
              <div class="paramGroup">
                <h4>时长<span class="paramValue">{{ preference.videoDuration ? `${preference.videoDuration} 秒` : "智能" }}</span></h4>
                <div class="paramGrid">
                  <label class="paramOption">
                    <input v-model="preference.videoDuration" type="radio" name="preferenceVideoDuration" :value="0" :disabled="disabled" />
                    <span class="paramLabel">智能</span>
                  </label>
                  <label v-for="duration in videoOptions.durations" :key="duration" class="paramOption">
                    <input v-model="preference.videoDuration" type="radio" name="preferenceVideoDuration" :value="duration" :disabled="disabled" />
                    <span class="paramLabel">{{ duration }}秒</span>
                  </label>
                </div>
              </div>
              <p class="paramHint">先有样片，再出成片。参数会写进创作偏好，由 Agent 按模型能力应用。</p>
            </template>
            <template v-else>
              <div v-if="audioVoices.length" class="paramGroup">
                <h4>音色</h4>
                <div class="paramGrid">
                  <label v-for="voice in audioVoices" :key="voice.voice" class="paramOption">
                    <input v-model="preference.audioVoice" type="radio" name="preferenceAudioVoice" :value="voice.voice" :disabled="disabled" />
                    <span class="paramLabel">{{ voice.title }}</span>
                  </label>
                </div>
              </div>
              <p v-else class="paramHint">当前模型暂未提供音色选项。</p>
            </template>
          </section>
        </div>
      </div>
    </el-popover>
  </div>
</template>

<script setup lang="ts">
import { computed, inject, onMounted, onUnmounted, ref, watch } from "vue";
import { IconChevronDown, IconChevronUp } from "@tabler/icons-vue";
import { findNodeModel, getNodeModelKey, readNodeModels, type NodeMediaModel } from "@toonflow/nodes-scaffold/nodeAi";
import type { ThinkingLevel } from "@toonflow/server/modelReasoning";
import { modelChoices, refreshModelChoices } from "@/stores/settings";

type MediaType = "image" | "video" | "audio";
type PreferenceTab = MediaType | "reasoning";
type GenerationPreference = {
  chatModel: string;
  reasoningEffort: string;
  imageModel: string;
  imageRatio: string;
  imageSize: string;
  imageReasoning: string;
  videoModel: string;
  videoMode: string;
  videoRatio: string;
  videoResolution: string;
  videoDuration: number;
  audioModel: string;
  audioVoice: string;
  generationMode: "normal" | "auto";
};

// 中转模型未声明 imageRatios/imageSizes 时，仍提供通用档位写进创作偏好，由 Agent 按模型能力应用。
const fallbackImageRatios = ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"];
const fallbackImageSizes = ["1K", "2K", "4K"];
const reasoningOptions = ["轻度", "中等", "高", "极高"];
const videoModeOptions = [
  { value: "text", label: "文本生成", description: "根据提示词直接生成视频" },
  { value: "reference", label: "参考生成", description: "参考上传的图片或视频生成" },
  { value: "firstLast", label: "首尾帧", description: "用首帧和尾帧控制视频" },
];

const preference = defineModel<GenerationPreference>({ required: true });
const props = defineProps<{ mode: "agent" | MediaType; disabled?: boolean }>();
const visible = ref(false);
const activeTab = ref<PreferenceTab>("reasoning");
const mediaModels = ref<NodeMediaModel[]>([]);
const modelsLoading = ref(false);
const modelsError = ref("");
const openSettingsPanel = inject<(id: string) => void>("openSettingsPanel");
const tabs: { id: PreferenceTab; label: string }[] = [
  { id: "video", label: "视频偏好" },
  { id: "image", label: "图片偏好" },
  { id: "audio", label: "音频偏好" },
  { id: "reasoning", label: "推理模型" },
];
const generationModeOptions: { label: string; value: "normal" | "auto" }[] = [
  { label: "正常模式", value: "normal" },
  { label: "自动模式", value: "auto" },
];
const reasoningLabels: Record<ThinkingLevel, string> = { off: "关闭", minimal: "最小", low: "低", medium: "中", high: "高", xhigh: "极高", max: "最高" };
let mediaRequest: AbortController | undefined;

const currentTypeLabel = computed(() => activeTab.value === "image" ? "图片" : activeTab.value === "video" ? "视频" : "音频");
const tabMediaModels = computed(() => activeTab.value === "reasoning" ? [] : mediaModelsOf(activeTab.value));
const currentMediaSelection = computed(() => activeTab.value === "reasoning" ? "" : mediaSelectionOf(activeTab.value));
const chatReasoningLevels = computed(() => modelChoices.value.find(model => model.value === preference.value.chatModel)?.reasoningLevels ?? []);
const imageOptions = computed(() => {
  const models = modelsFor("image");
  const ratios = uniqueStrings(models.flatMap(model => model.imageRatios ?? []));
  const sizes = uniqueStrings(models.flatMap(model => model.imageSizes ?? []));
  return { ratios: ratios.length ? ratios : fallbackImageRatios, sizes: sizes.length ? sizes : fallbackImageSizes };
});
const videoOptions = computed(() => {
  const maps = modelsFor("video").flatMap(model => model.durationResolutionMap ?? []);
  const ratios = uniqueStrings(modelsFor("video").flatMap(model => model.imageRatios ?? []));
  return {
    ratios: ratios.length ? ratios : fallbackImageRatios,
    resolutions: uniqueStrings(maps.flatMap(item => item.resolution)),
    durations: uniqueNumbers(maps.flatMap(item => item.duration)),
  };
});
const audioVoices = computed(() => {
  const voices = modelsFor("audio").flatMap(model => model.voices ?? []);
  return voices.filter((voice, index) => voices.findIndex(item => item.voice === voice.voice) === index);
});
const summary = computed(() => {
  const value = preference.value;
  if (props.mode === "image") return [mediaModelLabel("image"), value.imageRatio || "比例", value.imageSize || "分辨率", value.imageReasoning || "默认"].join(" · ");
  if (props.mode === "video") {
    const modeLabel = videoModeOptions.find(option => option.value === value.videoMode)?.label;
    return [mediaModelLabel("video"), modeLabel && modeLabel !== "文本生成" ? modeLabel : "", value.videoRatio || "比例", value.videoDuration ? `${value.videoDuration}秒` : "智能时长", value.videoResolution || "分辨率"].filter(Boolean).join(" · ");
  }
  if (props.mode === "audio") return [mediaModelLabel("audio"), audioVoices.value.find(voice => voice.voice === value.audioVoice)?.title ?? "音色"].join(" · ");
  return `${modelChoices.value.find(model => model.value === value.chatModel)?.label ?? "智能匹配模型"} · 创作偏好`;
});

watch(() => props.mode, mode => { activeTab.value = mode === "agent" ? "reasoning" : mode; }, { immediate: true });
watch(() => props.disabled, disabled => { if (disabled) visible.value = false; });
watch(visible, open => {
  if (!open) return;
  void loadMediaModels();
  void refreshModelChoices().catch(() => {});
});
watch(imageOptions, options => {
  const value = preference.value;
  if (value.imageRatio && !options.ratios.includes(value.imageRatio)) value.imageRatio = "";
  if (options.sizes.length && !options.sizes.includes(value.imageSize)) value.imageSize = options.sizes[0]!;
}, { immediate: true });
watch(videoOptions, options => {
  const value = preference.value;
  if (value.videoRatio && !options.ratios.includes(value.videoRatio)) value.videoRatio = "";
  if (options.resolutions.length && !options.resolutions.includes(value.videoResolution)) value.videoResolution = options.resolutions[0]!;
  if (value.videoDuration && !options.durations.includes(value.videoDuration)) value.videoDuration = 0;
}, { immediate: true });
watch(audioVoices, voices => {
  const value = preference.value;
  if (!voices.some(voice => voice.voice === value.audioVoice)) value.audioVoice = voices[0]?.voice ?? "";
}, { immediate: true });

onMounted(() => {
  void loadMediaModels();
  void refreshModelChoices().catch(() => {});
});
onUnmounted(() => mediaRequest?.abort());

defineExpose({ summary });

function mediaModelsOf(type: MediaType) {
  return mediaModels.value.filter(model => model.type === type);
}

function mediaSelectionOf(type: MediaType) {
  if (type === "image") return preference.value.imageModel;
  if (type === "video") return preference.value.videoModel;
  return preference.value.audioModel;
}

function modelsFor(type: MediaType) {
  const models = mediaModelsOf(type);
  const selected = findNodeModel(models, mediaSelectionOf(type));
  return selected ? [selected] : models;
}

function mediaModelLabel(type: MediaType) {
  return findNodeModel(mediaModelsOf(type), mediaSelectionOf(type))?.label ?? "智能匹配模型";
}

function uniqueStrings(values: string[]) {
  return [...new Set(values.filter(Boolean))];
}

function uniqueNumbers(values: number[]) {
  return [...new Set(values.filter(value => Number.isFinite(value)))].sort((left, right) => left - right);
}

function selectMediaModel(key: string) {
  if (activeTab.value === "image") preference.value.imageModel = key;
  else if (activeTab.value === "video") preference.value.videoModel = key;
  else preference.value.audioModel = key;
}

function applyChatDefaults() {
  if (preference.value.reasoningEffort && !chatReasoningLevels.value.includes(preference.value.reasoningEffort as ThinkingLevel)) preference.value.reasoningEffort = "";
}

async function loadMediaModels() {
  mediaRequest?.abort();
  const controller = new AbortController();
  mediaRequest = controller;
  modelsLoading.value = true;
  modelsError.value = "";
  try {
    mediaModels.value = await readNodeModels<NodeMediaModel>("media", controller.signal, true);
  } catch (error) {
    if (!controller.signal.aborted) modelsError.value = "加载模型失败，请重试";
  } finally {
    if (mediaRequest === controller) modelsLoading.value = false;
  }
}
</script>

<style lang="scss">
.generationPreference {
  display: inline-flex;
  min-width: 0;
  max-width: 100%;

  .preferenceButton {
    max-width: 100%;
    min-width: 0;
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

    .preferenceSummary {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }
}

.generationPreferencePopover {
  overflow: hidden;
  border-radius: calc(var(--ui-radius) * 2);

  .preferencePanel {
    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  .preferenceTabs {
    display: flex;
    flex-shrink: 0;
    gap: 4px;
    padding: 10px 12px;
    border-bottom: 1px solid var(--el-border-color-lighter);
  }

  .preferenceTab {
    height: 30px;
    padding: 0 14px;
    border: 0;
    border-radius: 15px;
    background: transparent;
    color: var(--el-text-color-secondary);
    font: inherit;
    font-size: 13px;
    cursor: pointer;

    &:hover {
      background: var(--el-fill-color-light);
      color: var(--el-text-color-primary);
    }

    &.active {
      background: var(--el-fill-color);
      color: var(--el-text-color-primary);
      font-weight: 600;
    }

    &:focus-visible {
      outline: 2px solid var(--el-color-primary);
      outline-offset: 2px;
    }
  }

  .preferenceBody {
    display: grid;
    grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
    max-height: min(440px, 62vh);
  }

  .modelSection,
  .paramSection {
    overflow-y: auto;
    padding: 14px 16px;
  }

  .modelSection { border-right: 1px solid var(--el-border-color-lighter); }

  h4 {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin: 0 0 10px;
    color: var(--el-text-color-secondary);
    font-size: 12px;
    font-weight: 500;

    .paramValue {
      color: var(--el-color-primary);
      font-variant-numeric: tabular-nums;
    }
  }

  .modelList {
    display: grid;
    gap: 2px;
  }

  .modelOption {
    position: relative;
    display: grid;
    grid-template-columns: 16px minmax(0, 1fr);
    align-items: start;
    gap: 8px;
    padding: 8px;
    border-radius: 8px;
    cursor: pointer;

    &:hover { background: var(--el-fill-color-light); }

    input {
      position: absolute;
      width: 1px;
      height: 1px;
      opacity: 0;
      pointer-events: none;
    }

    .modelRadio {
      display: grid;
      place-items: center;
      width: 16px;
      height: 16px;
      margin-top: 1px;
      border: 1px solid var(--el-border-color);
      border-radius: 50%;
      color: var(--el-color-primary);
    }

    input:checked ~ .modelRadio {
      border-color: var(--el-color-primary);
      background: var(--el-color-primary-light-9);
    }

    .modelText {
      display: grid;
      gap: 2px;
      min-width: 0;
    }

    .modelName {
      color: var(--el-text-color-primary);
      font-size: 13px;
      line-height: 18px;
    }

    input:checked ~ .modelText .modelName { font-weight: 600; }

    input:focus-visible ~ .modelRadio { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }

    .modelDescription {
      color: var(--el-text-color-secondary);
      font-size: 12px;
      line-height: 16px;
    }
  }

  .modelEmpty {
    margin: 8px 0 0;
    color: var(--el-text-color-secondary);
    font-size: 12px;
    line-height: 1.6;
  }

  .paramGroup {
    margin-bottom: 16px;

    &:last-child { margin-bottom: 0; }
  }

  .paramGrid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(64px, 1fr));
    gap: 6px;
  }

  .paramOption {
    position: relative;
    min-width: 0;

    input {
      position: absolute;
      width: 1px;
      height: 1px;
      opacity: 0;
      pointer-events: none;
    }

    .paramLabel {
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 32px;
      padding: 4px 8px;
      border: 1px solid var(--el-border-color-lighter);
      border-radius: 8px;
      background: var(--el-fill-color-light);
      color: var(--el-text-color-regular);
      font-size: 12px;
      line-height: 20px;
      text-align: center;
      cursor: pointer;
    }

    input:checked + .paramLabel {
      border-color: var(--el-color-primary-light-5);
      background: var(--el-color-primary-light-9);
      color: var(--el-color-primary);
      font-weight: 600;
    }

    input:focus-visible + .paramLabel {
      outline: 2px solid var(--el-color-primary);
      outline-offset: 2px;
    }

    &:hover input:not(:disabled) + .paramLabel { border-color: var(--el-color-primary-light-5); }
  }

  .paramHint {
    margin: 8px 0 0;
    color: var(--el-text-color-secondary);
    font-size: 12px;
    line-height: 18px;
  }

  @media (max-width: 640px) {
    .preferenceBody { grid-template-columns: minmax(0, 1fr); }
    .modelSection {
      border-right: 0;
      border-bottom: 1px solid var(--el-border-color-lighter);
    }
  }
}
</style>
