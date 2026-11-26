<template>
  <el-dialog
    v-model="visible"
    :title="`编辑媒体供应商：${provider?.label ?? ''}`"
    width="min(800px, calc(100vw - 32px))"
    alignCenter
    appendToBody
    destroyOnClose
    :closeOnClickModal="false"
    :closeOnPressEscape="!saving"
    :showClose="!saving"
    @closed="formApi = undefined">
    <div class="providerEditor">
      <template v-if="isCustom">
        <div class="customHeader">
          <div class="customMark" aria-hidden="true"><IconAdjustments :size="18" /></div>
          <div class="customInfo">
            <el-text tag="strong">自定义配置</el-text>
            <el-text type="info" size="small">手动填写所有字段</el-text>
          </div>
        </div>
        <el-form class="customForm" labelPosition="top" :disabled="saving" @submit.prevent>
          <div class="formRow">
            <el-form-item label="名称" required class="nameField">
              <el-input v-model="draft.label" maxlength="60" placeholder="例如：元器中转站" aria-label="供应商名称">
                <template #prefix><span class="nameMark" aria-hidden="true">{{ nameInitial }}</span></template>
              </el-input>
            </el-form-item>
            <el-form-item label="备注" class="remarkField">
              <el-input v-model="draft.remark" maxlength="200" placeholder="例如：公司专用账号" aria-label="备注" />
            </el-form-item>
          </div>
          <el-form-item label="官网链接">
            <el-input v-model="draft.homepage" placeholder="https://example.com（可选）" aria-label="官网链接" />
          </el-form-item>
          <el-form-item label="API Key" required>
            <el-input v-model="draft.apiKey" type="password" showPassword placeholder="只需要填这里，保存后自动写入连接配置" aria-label="API Key" />
          </el-form-item>
          <el-form-item label="请求地址" required>
            <el-input v-model="draft.baseUrl" placeholder="https://your-api-endpoint.com" aria-label="请求地址" />
            <el-text class="fieldHint" type="info" size="small">填写兼容 OpenAI 的接口地址（不含 /v1），不要以斜杠结尾。</el-text>
          </el-form-item>
          <div class="modelConfig">
            <div class="modelConfigText">
              <el-text tag="strong">模型配置</el-text>
              <p>生图走 OpenAI 兼容接口；生视频走平台异步任务接口。导入的模型请按实际能力选择图片或视频。</p>
            </div>
            <div class="protocolField">
              <el-text size="small">接入方式</el-text>
              <el-select v-model="draft.protocol" class="protocolSelect" aria-label="接入方式">
                <el-option value="openai" label="直连" />
                <el-option value="async" label="异步任务" />
              </el-select>
            </div>
          </div>
        </el-form>
      </template>
      <template v-else>
        <messageMarkdown v-if="provider?.readme" class="providerReadme" :content="provider.readme" />
        <form-create v-model="formValues" v-model:api="formApi" :rule="formRules" :option="formOptions" />
      </template>
      <div class="modelHeader">
        <h4>模型配置 <el-text type="info">{{ models.length }}</el-text></h4>
        <div class="headerActions">
          <el-button :icon="IconDownload" size="small" :loading="fetchingModels" :disabled="saving" @click="fetchRemoteModels">获取模型</el-button>
          <el-button :icon="IconPlus" size="small" :disabled="saving" @click="editModel()">手动添加</el-button>
        </div>
      </div>
      <el-radio-group v-model="modelFilter" size="small" class="listFilters" aria-label="模型类型筛选">
        <el-radio-button v-for="item in modelTypeOptions" :key="item.value" :value="item.value">{{ item.label }}</el-radio-button>
      </el-radio-group>
      <div class="modelList">
        <el-card v-for="item in filteredModels" :key="item.id" class="modelCard" shadow="never">
          <div class="topInfo">
            <div class="modelNameWrap">
              <modelIcon :model="item.id" :size="24" />
              <div class="modelInfo">
                <span class="modelName">{{ item.label }}</span>
                <el-text class="modelId" type="info" size="small">{{ item.id }}</el-text>
              </div>
            </div>
            <div class="actionButtons">
              <el-button text size="small" :icon="IconPlayerPlay" :loading="loadingTestModel === models.indexOf(item)" :disabled="saving || loadingTestModel !== undefined" :aria-label="`测试连通性 ${item.label}`" @click="testModel(models.indexOf(item))">测试</el-button>
              <el-button text size="small" :icon="IconEdit" :disabled="saving" :aria-label="`编辑模型 ${item.label}`" @click="editModel(models.indexOf(item))">编辑</el-button>
              <el-button text size="small" type="danger" :icon="IconTrash" :disabled="saving" :aria-label="`删除模型 ${item.label}`" @click="models.splice(models.indexOf(item), 1)">删除</el-button>
            </div>
          </div>
          <div class="modelTags">
            <el-tag size="small">{{ modelTypes[item.type] }}</el-tag>
            <el-tag v-for="(tag, tagIndex) in modelTags(item)" :key="tagIndex" size="small" type="info">{{ tag }}</el-tag>
          </div>
        </el-card>
        <el-text v-if="!models.length" type="info">暂无模型</el-text>
        <el-text v-else-if="!filteredModels.length" type="info">该类型下暂无模型</el-text>
      </div>
    </div>
    <el-alert v-if="formError" class="formError" :title="formError" type="error" :closable="false" showIcon />
    <template #footer>
      <el-button :disabled="saving" @click="visible = false">取消</el-button>
      <el-button type="primary" :icon="IconDeviceFloppy" :loading="saving" :disabled="isCustom ? false : !formApi" @click="saveProvider">保存</el-button>
    </template>
    <component
      :is="modelEditorDialog"
      v-model="modelEditorVisible"
      :model="editingModelIndex === undefined ? undefined : models[editingModelIndex]"
      :models="models"
      @confirmed="confirmModel" />
  </el-dialog>
  <el-dialog v-model="pickerVisible" title="从中转站添加模型" width="min(860px, calc(100vw - 32px))" alignCenter appendToBody destroyOnClose :closeOnClickModal="false">
    <div class="pickerToolbar">
      <el-input v-model="pickerSearch" class="pickerSearch" placeholder="搜索模型 ID 或名称" clearable :prefix-icon="IconSearch" />
      <el-radio-group v-model="pickerType">
        <el-radio-button value="">全部</el-radio-button>
        <el-radio-button value="image">图片</el-radio-button>
        <el-radio-button value="video">视频</el-radio-button>
        <el-radio-button value="audio">音频</el-radio-button>
      </el-radio-group>
    </div>
    <el-table :data="filteredRemoteModels" height="420" rowKey="id" @selection-change="pickerSelected = $event">
      <el-table-column type="selection" width="44" :selectable="selectableRemote" />
      <el-table-column prop="id" label="模型 ID" minWidth="240" showOverflowTooltip />
      <el-table-column prop="label" label="名称" minWidth="180" showOverflowTooltip />
      <el-table-column label="类型" width="90">
        <template #default="{ row }"><el-tag size="small" :type="row.added ? 'info' : undefined">{{ modelTypes[row.type] ?? row.type }}</el-tag></template>
      </el-table-column>
      <el-table-column label="状态" width="80">
        <template #default="{ row }"><el-text v-if="row.added" type="info" size="small">已添加</el-text></template>
      </el-table-column>
    </el-table>
    <template #footer>
      <el-text class="pickerCount" type="info" size="small">已选 {{ pickerSelected.length }} 个</el-text>
      <el-button @click="pickerVisible = false">取消</el-button>
      <el-button type="primary" :disabled="!pickerSelected.length" @click="confirmPickedModels">添加所选</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { translate } from "@toonflow/i18n/vue";

import axios from "axios";
import { ElMessage } from "element-plus";
import { computed, defineAsyncComponent, ref, shallowRef, toRaw, watch, type Component } from "vue";
import { IconPlus, IconTrash, IconDeviceFloppy, IconEdit, IconPlayerPlay, IconDownload, IconSearch, IconAdjustments } from "@tabler/icons-vue";
import formCreate, { copyProviderRules, type Api, type Options } from "@toonflow/provider-web/formCreate";
import { modelIcon } from "@toonflow/model-icons";
import messageMarkdown from "@/components/messageMarkdown.vue";
import type { MediaProvider, MediaProviderModel } from "@toonflow/provider-web/types";
import { settings, saveSettings } from "@/stores/settings";
import { invalidateNodeModels } from "@toonflow/nodes-scaffold/nodeAi";

const { provider } = defineProps<{ provider?: MediaProvider }>();
const modelEditorDialog = shallowRef<Component>();
const visible = defineModel<boolean>({ default: false });
const emit = defineEmits<{ saved: [provider: MediaProvider] }>();
const models = ref<MediaProviderModel[]>([]);
const modelEditorVisible = ref(false);
const editingModelIndex = ref<number>();
const saving = ref(false);
const formApi = shallowRef<Api>();
const formRules = shallowRef<ReturnType<typeof formCreate.copyRules>>([]);
const formValues = ref<Record<string, unknown>>({});
const formOptions = computed<Options>(() => ({ form: { labelPosition: "top", disabled: saving.value }, appendValue: false, submitBtn: false, resetBtn: false }));
const revision = ref("");
const formError = ref("");
const loadingTestModel = ref<number>();
const fetchingModels = ref(false);
const remoteModels = ref<RemoteModel[]>([]);
const pickerVisible = ref(false);
const pickerSearch = ref("");
const pickerType = ref("");
const pickerSelected = ref<RemoteModel[]>([]);
const modelTypes = { get image() { return translate("图片"); }, get video() { return translate("视频"); }, get audio() { return translate("音频"); }, get text() { return translate("文本"); } };
type RemoteModel = { id: string; label: string; type: MediaProviderModel["type"] };
const existingIds = computed(() => new Set(models.value.map(item => item.id)));
const modelTypeOptions = [
  { value: "all", label: "全部" },
  { value: "image", label: "图片" },
  { value: "video", label: "视频" },
  { value: "audio", label: "音频" },
];
const modelFilter = ref("all");
const filteredModels = computed(() => modelFilter.value === "all" ? models.value : models.value.filter(item => item.type === modelFilter.value));
const isCustom = computed(() => !!provider?.rules?.some(rule => rule?.field === "baseUrl"));
const draft = ref({ label: "", remark: "", homepage: "", apiKey: "", baseUrl: "", protocol: "openai" as "openai" | "async" });
const nameInitial = computed(() => (draft.value.label.trim()[0] ?? "P").toUpperCase());
const filteredRemoteModels = computed(() => {
  const keyword = pickerSearch.value.trim().toLowerCase();
  return remoteModels.value
    .filter(item => !pickerType.value || item.type === pickerType.value)
    .filter(item => !keyword || item.id.toLowerCase().includes(keyword) || item.label.toLowerCase().includes(keyword))
    .map(item => ({ ...item, added: existingIds.value.has(item.id) }));
});
const modeLabels: Record<string, string> = {
  singleImage: "单图参考", multiReference: "多图参考", startEndRequired: "首尾帧必填",
  endFrameOptional: "尾帧可选", startFrameOptional: "首帧可选",
  imageReference: "图片参考", videoReference: "视频参考", audioReference: "音频参考",
};

watch(visible, isVisible => {
  loadingTestModel.value = undefined;
  fetchingModels.value = false;
  pickerVisible.value = false;
  if (!isVisible) return;
  formError.value = "";
  modelEditorVisible.value = false;
  editingModelIndex.value = undefined;
  pickerSearch.value = "";
  pickerType.value = "";
  pickerSelected.value = [];
  remoteModels.value = [];
  const configs = settings.value.mediaProviderConfigs as Record<string, Record<string, unknown>> | undefined;
  formRules.value = copyProviderRules(provider);
  formValues.value = structuredClone(toRaw((provider && configs?.[provider.id]) ?? {}));
  revision.value = provider?.revision ?? "";
  models.value = JSON.parse(JSON.stringify(provider?.models ?? []));
  if (isCustom.value && provider) {
    const saved = (settings.value.mediaProviderConfigs as Record<string, Record<string, unknown>> | undefined)?.[provider.id] ?? {};
    const ruleValue = (field: string) => provider.rules?.find(rule => rule?.field === field)?.value;
    const parts = (provider.readme ?? "").split("\n\n").filter(Boolean);
    const homepage = parts.length && /^https?:\/\//i.test(parts[parts.length - 1]!) ? parts.pop()! : "";
    const protocolValue = saved.protocol ?? ruleValue("protocol");
    draft.value = {
      label: provider.label,
      remark: parts.join("\n\n"),
      homepage,
      apiKey: typeof saved.apiKey === "string" ? saved.apiKey : "",
      baseUrl: typeof saved.baseUrl === "string" && saved.baseUrl ? saved.baseUrl : typeof ruleValue("baseUrl") === "string" ? ruleValue("baseUrl") as string : "",
      protocol: protocolValue === "async" ? "async" : "openai",
    };
  }
}, { immediate: true });

function readConnection() {
  if (isCustom.value) {
    const baseUrl = draft.value.baseUrl.trim().replace(/\/+$/, "");
    const apiKey = draft.value.apiKey.trim();
    if (!baseUrl || !apiKey) throw new Error("请先填写 API Key 和请求地址");
    return { baseUrl, apiKey };
  }
  const config = formApi.value?.formData() ?? formValues.value;
  const baseUrl = typeof config.baseUrl === "string" ? config.baseUrl.trim().replace(/\/+$/, "") : "";
  const apiKey = typeof config.apiKey === "string" ? config.apiKey.trim() : "";
  if (!baseUrl || !apiKey) throw new Error("请先在连接配置中填写 API Key 和请求地址");
  return { baseUrl, apiKey };
}

async function requestRemoteModels() {
  const { baseUrl, apiKey } = readConnection();
  const { data } = await axios.post<{ code: number; data: RemoteModel[]; message?: string }>("/api/providers/media/remoteModels", { baseUrl, apiKey });
  if (data.code !== 200 || !Array.isArray(data.data)) throw new Error(data.message || "获取模型列表失败");
  return data.data;
}

async function testModel(index: number) {
  if (saving.value || loadingTestModel.value !== undefined) return;
  loadingTestModel.value = index;
  formError.value = "";
  try {
    const list = await requestRemoteModels();
    ElMessage.success(`连通正常，可访问 ${list.length} 个模型`);
  } catch (error) {
    ElMessage.error(axios.isAxiosError(error) ? error.response?.data?.message || error.message : error instanceof Error ? error.message : "连通失败");
  } finally {
    loadingTestModel.value = undefined;
  }
}

async function fetchRemoteModels() {
  if (fetchingModels.value) return;
  fetchingModels.value = true;
  formError.value = "";
  try {
    remoteModels.value = await requestRemoteModels();
    pickerSelected.value = [];
    pickerVisible.value = true;
    if (!remoteModels.value.length) ElMessage.info("中转站未返回模型");
  } catch (error) {
    formError.value = axios.isAxiosError(error) ? error.response?.data?.message || error.message : error instanceof Error ? error.message : "获取模型列表失败";
  } finally {
    fetchingModels.value = false;
  }
}

function selectableRemote(row: RemoteModel & { added?: boolean }) {
  return !row.added;
}

function normalizeRemoteModel(model: RemoteModel): MediaProviderModel {
  const normalized: MediaProviderModel = { id: model.id, label: model.label, type: model.type };
  if (model.type === "image") normalized.mode = ["text"];
  if (model.type === "video") {
    normalized.mode = ["text"];
    normalized.audio = false;
    normalized.durationResolutionMap = [{ duration: [5, 10], resolution: ["720p", "1080p"] }];
  }
  return normalized;
}

function confirmPickedModels() {
  const added = pickerSelected.value.filter(item => !existingIds.value.has(item.id));
  for (const item of added) models.value.push(normalizeRemoteModel(item));
  pickerVisible.value = false;
  if (added.length) ElMessage.success(`已添加 ${added.length} 个模型`);
}

function modelTags(model: MediaProviderModel) {
  const modes = Array.isArray(model.mode) ? model.mode.flat().filter((mode): mode is string => typeof mode === "string") : [];
  return modes.map(mode => {
    if (mode === "text") return model.type === "image" ? translate("文生图") : translate("文生视频");
    const reference = /^(imageReference|videoReference|audioReference):(\d+)$/.exec(mode);
    return reference ? `${modeLabels[reference[1]!]} ×${reference[2]}` : modeLabels[mode] ?? mode;
  });
}

function editModel(index?: number) {
  modelEditorDialog.value ??= defineAsyncComponent(() => import("@toonflow/provider-web/modelEditor"));
  editingModelIndex.value = index;
  modelEditorVisible.value = true;
}

function confirmModel(model: MediaProviderModel) {
  const index = editingModelIndex.value;
  if (index === undefined) models.value.push(model);
  else models.value.splice(index, 1, model);
}

async function saveCustom() {
  if (saving.value || !provider) return;
  const { fileName, id: providerId } = provider;
  formError.value = "";
  saving.value = true;
  try {
    const label = draft.value.label.trim();
    if (!label) throw new Error("请填写名称");
    const baseUrl = draft.value.baseUrl.trim().replace(/\/+$/, "").replace(/\/v1$/i, "");
    if (!baseUrl) throw new Error("请填写请求地址");
    const ids = new Set<string>();
    const values = models.value.map((item, index) => {
      const id = item.id.trim();
      const modelLabel = item.label.trim();
      if (!id || !modelLabel) throw new Error(`请填写第 ${index + 1} 个模型的 ID 和显示名称`);
      if (ids.has(id)) throw new Error(`模型 ID 重复：${id}`);
      ids.add(id);
      return { ...item, id, label: modelLabel };
    });
    if (!values.length) throw new Error("请至少添加一个模型");
    const { data } = await axios.post<{ code: number; data: MediaProvider; message?: string }>("/api/providers/media/custom", {
      fileName, revision: revision.value,
      label, remark: draft.value.remark.trim(), homepage: draft.value.homepage.trim(),
      baseUrl, protocol: draft.value.protocol, models: values,
    }, { headers: { "x-toonflow-workspace": "1" } });
    if (data.code !== 200 || !data.data) throw new Error(data.message || "保存供应商失败");
    await saveSettings(settings => {
      const configs = settings.mediaProviderConfigs as Record<string, Record<string, unknown>> | undefined;
      const current = configs?.[providerId];
      return { mediaProviderConfigs: { ...configs, [providerId]: { ...current, apiKey: draft.value.apiKey.trim(), baseUrl, protocol: draft.value.protocol } } };
    });
    invalidateNodeModels("media");
    revision.value = data.data.revision;
    emit("saved", data.data);
    visible.value = false;
    ElMessage.success("已保存");
  } catch (error) {
    formError.value = axios.isAxiosError(error) ? error.response?.data?.message || error.message : error instanceof Error ? error.message : "保存失败，请重试";
  } finally {
    saving.value = false;
  }
}

function saveProvider() {
  if (isCustom.value) void saveCustom();
  else void saveModels();
}

async function saveModels() {
  if (saving.value || !provider || !formApi.value) return;
  const { id: providerId, fileName } = provider;
  formError.value = "";
  let modelsSaved = false;
  let configSaved = false;
  saving.value = true;
  try {
    if (!(await formApi.value.validate().then(() => true, () => false))) return;
    const config = formApi.value.formData();
    if ("apiKey" in config) {
      config.apiKey = typeof config.apiKey === "string" ? config.apiKey.trim() : "";
      if ((config.apiKey as string).length > 8192) throw new Error("API Key 过长");
    }
    const ids = new Set<string>();
    const values = models.value.map((item, index) => {
      const id = item.id.trim();
      const label = item.label.trim();
      if (!id || !label) throw new Error(`请填写第 ${index + 1} 个模型的 ID 和显示名称`);
      if (ids.has(id)) throw new Error(`模型 ID 重复：${id}`);
      ids.add(id);
      return { ...item, id, label };
    });
    const { data } = await axios.put<{ code: number; data: MediaProvider; message?: string }>("/api/providers/media/save", {
      fileName, revision: revision.value, models: values,
    });
    if (data.code !== 200 || !data.data) throw new Error(data.message || "保存模型失败");
    revision.value = data.data.revision;
    modelsSaved = true;
    invalidateNodeModels("media");
    await saveSettings(settings => {
      const configs = settings.mediaProviderConfigs as Record<string, Record<string, unknown>> | undefined;
      if (configs !== undefined && (!configs || typeof configs !== "object" || Array.isArray(configs))) throw new Error("媒体供应商配置格式无效");
      const current = configs?.[providerId];
      if (current !== undefined && (!current || typeof current !== "object" || Array.isArray(current))) throw new Error("当前供应商配置格式无效");
      if (Object.entries(config).every(([field, value]) => JSON.stringify(value) === JSON.stringify(current?.[field]))) return;
      return { mediaProviderConfigs: { ...configs, [providerId]: { ...current, ...config } } };
    });
    configSaved = true;
    const response = await axios.get<{ code: number; data: MediaProvider[]; message?: string }>("/api/providers/media/list");
    if (response.data.code !== 200 || !Array.isArray(response.data.data)) throw new Error(response.data.message || "读取最新模型失败");
    const latest = response.data.data.find(item => item.fileName === fileName);
    if (!latest) throw new Error("供应商已不存在");
    revision.value = latest.revision;
    emit("saved", latest);
    visible.value = false;
  } catch (error) {
    const message = axios.isAxiosError(error) ? error.response?.data?.message || error.message : error instanceof Error ? error.message : translate("保存失败，请重试");
    formError.value = configSaved ? `模型与连接配置已保存，读取最新模型失败：${message}。请重新打开编辑。`
      : modelsSaved ? `模型已保存，连接配置未保存：${message}。填写内容已保留，请重试。` : message;
  } finally {
    saving.value = false;
  }
}
</script>

<style lang="scss" scoped>
.providerEditor {
  max-height: 65dvh;
  padding: 8px 4px;
  overflow-y: auto;
  overscroll-behavior: contain;

  .providerReadme { margin-bottom: 20px; }

  .customHeader {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 16px;
    padding: 12px 14px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 12px;
    background: var(--el-fill-color-lighter);

    .customMark {
      display: grid;
      place-items: center;
      flex-shrink: 0;
      width: 34px;
      height: 34px;
      border-radius: 10px;
      background: var(--el-color-primary-light-9);
      color: var(--el-color-primary);
    }

    .customInfo {
      display: flex;
      flex: 1;
      min-width: 0;
      flex-direction: column;
      gap: 2px;
    }
  }

  .customForm {
    .formRow {
      display: grid;
      grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
      gap: 12px;
    }

    .fieldHint {
      display: block;
      margin-top: 4px;
      line-height: 1.5;
    }

    .nameMark {
      display: grid;
      place-items: center;
      width: 20px;
      height: 20px;
      border-radius: 50%;
      background: var(--el-color-primary-light-8);
      color: var(--el-color-primary);
      font-size: 12px;
      font-weight: 600;
      line-height: 1;
    }

    .modelConfig {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
      margin-bottom: 18px;
      padding: 12px 14px;
      border-radius: 10px;
      background: var(--el-fill-color-lighter);

      .modelConfigText {
        flex: 1;
        min-width: 0;

        p {
          margin: 4px 0 0;
          color: var(--el-text-color-secondary);
          font-size: 12px;
          line-height: 1.6;
        }
      }

      .protocolField {
        display: flex;
        flex-shrink: 0;
        align-items: center;
        gap: 8px;

        .protocolSelect { width: 120px; }
      }
    }

    :deep(.el-form-item) { margin-bottom: 16px; }
    :deep(.el-form-item__label) { padding-bottom: 4px; font-weight: 500; }
  }

  .modelHeader {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 12px;

    h4 { margin: 0; }
    .headerActions { display: flex; gap: 8px; }
  }

  .listFilters {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 12px;

    :deep(.el-radio-button__inner) {
      border: 0;
      border-radius: 999px;
      box-shadow: none;
    }
  }

  .modelList {
    display: flex;
    flex-direction: column;
    gap: 10px;

    .modelCard {
      .topInfo {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 12px;

        .modelNameWrap {
          display: flex;
          align-items: center;
          gap: 8px;
          min-width: 0;

          .modelInfo {
            display: flex;
            flex-direction: column;
            gap: 4px;
            min-width: 0;
            overflow-wrap: anywhere;

            .modelName { font-size: 15px; font-weight: 600; }
            .modelId { align-self: flex-start; }
          }
        }

        .actionButtons {
          display: flex;
          flex-shrink: 0;
          margin-left: auto;
        }
      }

      .modelTags {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 16px;
      }
    }
  }
}

.formError { margin-top: 16px; }

.pickerToolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  margin-bottom: 12px;

  .pickerSearch { flex: 1; min-width: 220px; }
}

.pickerCount { margin-right: 12px; }
</style>
