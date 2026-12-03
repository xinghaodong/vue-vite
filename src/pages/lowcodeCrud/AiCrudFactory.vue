<template>
    <div class="ai-crud-factory-page">
        <!-- 顶部 AI 一句话生成工作条 -->
        <div class="ai-hero-bar">
            <div class="ai-hero-bar__head">
                <div class="hero-title-wrap">
                    <span class="hero-badge">
                        <el-icon><MagicStick /></el-icon>
                        AI Zero-Code CRUD Studio
                    </span>
                    <h2 class="hero-title">一句话生成完整 CRUD 业务模块</h2>
                    <p class="hero-sub">
                        描述业务场景，AI 实时生成字段结构，自动同步构建搜索栏、数据表格、录入表单与后端动态存储。
                    </p>
                </div>
            </div>

            <div class="ai-prompt-row">
                <el-input
                    v-model="promptInput"
                    size="large"
                    clearable
                    placeholder="例如：帮我生成一个设备巡检管理模块，包含设备编号、设备名称、巡检状态、负责人、巡检日期、是否异常、备注..."
                    @keyup.enter="handleStartAiGenerate()"
                >
                    <template #prefix>
                        <el-icon><Cpu /></el-icon>
                    </template>
                </el-input>
                <el-button
                    type="primary"
                    size="large"
                    :icon="MagicStick"
                    :loading="isStreaming"
                    @click="handleStartAiGenerate()"
                >
                    AI 立即生成
                </el-button>
            </div>

            <div class="ai-preset-chips">
                <span class="chips-label">灵感示例：</span>
                <el-tag
                    v-for="preset in presetPrompts"
                    :key="preset.title"
                    effect="plain"
                    class="preset-chip"
                    @click="applyPreset(preset.prompt)"
                >
                    {{ preset.title }}
                </el-tag>
            </div>
        </div>

        <!-- 已生成的 CRUD 模块管理表格 -->
        <div class="factory-table-wrap">
            <ProTable
                ref="proTableRef"
                title="AI 低代码模块资产库"
                :columns="factoryColumns"
                :request-api="fetchPageList"
                row-key="id"
                :border="true"
            >
                <template #tableHeader>
                    <el-button type="primary" :icon="Plus" @click="openCopilotFresh">
                        打开 AI Copilot 工作台
                    </el-button>
                </template>

                <template #operation="{ row }">
                    <div class="crud-op-actions">
                        <el-button
                            link
                            type="success"
                            size="small"
                            :icon="FolderOpened"
                            @click="openRuntimePage(row)"
                        >
                            打开运行页
                        </el-button>
                        <el-button
                            link
                            type="primary"
                            size="small"
                            :icon="MagicStick"
                            @click="openCopilotEdit(row)"
                        >
                            AI 微调
                        </el-button>
                        <el-button
                            v-if="row.formDesignId"
                            link
                            type="primary"
                            size="small"
                            :icon="EditPen"
                            @click="openFormDesignRefine(row)"
                        >
                            表单精修
                        </el-button>
                        <el-button
                            link
                            :type="row.menuPublished ? 'info' : 'warning'"
                            size="small"
                            :icon="Menu"
                            :disabled="Boolean(row.menuPublished)"
                            :title="
                                row.menuPublished
                                    ? '已发布到系统菜单，如需调整目录或权限请前往「系统设置 - 菜单资源管理」'
                                    : '发布到系统菜单'
                            "
                            @click="handlePublishMenu(row)"
                        >
                            发布菜单
                        </el-button>
                        <el-button
                            link
                            type="danger"
                            size="small"
                            :icon="Delete"
                            @click="handleDeletePage(row)"
                        >
                            删除
                        </el-button>
                    </div>
                </template>
            </ProTable>
        </div>

        <!-- SSE 流式 AI Copilot 抽屉 -->
        <ProDrawer
            v-model="copilotVisible"
            :title="editingExistingCode ? `AI Copilot 微调 · ${draftModule.name || editingExistingCode}` : 'AI Copilot 实时生成工作台'"
            sub-title="流式生成字段结构 · 实时同步预览列表、搜索与录入表单"
            size="90%"
            body-padding="14px 20px"
            :body-style="{ overflow: 'hidden', display: 'flex', flexDirection: 'column' }"
            @close="stopStreaming"
        >
            <!-- 次级顶栏：模块元数据编辑与重新生成 -->
            <template #sub-header>
                <div class="copilot-sub-bar">
                    <div class="copilot-prompt-inline">
                        <el-input
                            v-model="copilotPrompt"
                            placeholder="输入业务需求或追加修改指令（如：增加审批状态与预算金额字段）..."
                            clearable
                            @keyup.enter="runStreamGeneration"
                        />
                        <el-button
                            v-if="!isStreaming"
                            type="primary"
                            :icon="MagicStick"
                            @click="runStreamGeneration"
                        >
                            {{ streamedFields.length ? '重新 / 增量生成' : '开始流式生成' }}
                        </el-button>
                        <el-button
                            v-else
                            type="danger"
                            plain
                            :icon="VideoPause"
                            @click="stopStreaming"
                        >
                            停止生成
                        </el-button>
                    </div>

                    <div class="copilot-meta-strip">
                        <el-input
                            v-model="draftModule.name"
                            size="small"
                            style="width: 190px"
                            placeholder="模块名称"
                        >
                            <template #prepend>名称</template>
                        </el-input>
                        <el-input
                            v-model="draftModule.code"
                            size="small"
                            style="width: 190px"
                            placeholder="唯一编码 (英文)"
                            :disabled="Boolean(editingExistingCode)"
                        >
                            <template #prepend>Code</template>
                        </el-input>
                        <el-select
                            v-model="draftModule.uiConfig.layoutMode"
                            size="small"
                            style="width: 145px"
                            placeholder="表单布局"
                        >
                            <el-option label="布局：平铺" value="flat" />
                            <el-option label="布局：分组卡片" value="card" />
                            <el-option label="布局：标签页" value="tabs" />
                        </el-select>
                        <el-select
                            v-model="draftModule.tableConfig.visibilityMode"
                            size="small"
                            style="width: 170px"
                            placeholder="数据范围模式"
                        >
                            <el-option label="数据：遵循角色权限" value="rbac" />
                            <el-option label="数据：全员只读共享" value="public_readonly" />
                        </el-select>
                        <el-tag :type="isStreaming ? 'warning' : streamedFields.length ? 'success' : 'info'" effect="light">
                            {{ isStreaming ? 'AI 推演中...' : streamedFields.length ? `已编译 ${streamedFields.length} 个字段` : '待生成' }}
                        </el-tag>
                    </div>
                </div>
            </template>

            <!-- 双栏主体：左侧与右侧均使用 el-scrollbar 独立滚动 -->
            <div class="copilot-workspace">
                <!-- 左栏 -->
                <div class="copilot-left-pane">
                    <!-- AI 思考流面板 -->
                    <div class="panel-section think-panel">
                        <div class="section-header">
                            <span class="section-title">
                                <el-icon><Cpu /></el-icon>
                                AI 推理与契约校验流
                            </span>
                            <span v-if="isStreaming" class="pulse-dot"></span>
                        </div>
                        <div v-if="thinkLogs.length === 0" class="empty-hint">
                            点击“开始流式生成”后，将在此展示 LLM 结构化推导过程...
                        </div>
                        <el-scrollbar v-else max-height="128px" class="think-scrollbar">
                            <div class="think-timeline">
                                <div v-for="(item, idx) in thinkLogs" :key="idx" class="think-item">
                                    <span class="think-step">{{ item.step || `STEP ${idx + 1}` }}</span>
                                    <span class="think-msg">{{ item.message }}</span>
                                </div>
                            </div>
                        </el-scrollbar>
                    </div>

                    <!-- 渐进式字段卡片列表 (独立 el-scrollbar 滚动) -->
                    <div class="panel-section fields-panel">
                        <div class="section-header">
                            <span class="section-title">
                                <el-icon><DataAnalysis /></el-icon>
                                字段配置（同步控制表格、搜索与表单）
                            </span>
                            <span class="field-count-tip">{{ streamedFields.length }} 项</span>
                        </div>

                        <div v-if="streamedFields.length === 0" class="empty-hint">
                            生成的字段卡片将在此逐条流式浮现，支持实时切换控件类型、检索与展示属性。
                        </div>

                        <el-scrollbar v-else class="fields-scrollbar">
                            <TransitionGroup name="field-stagger" tag="div" class="field-cards-list">
                                <div
                                    v-for="(field, idx) in streamedFields"
                                    :key="field.key"
                                    class="field-ir-card"
                                    :style="{ '--stagger-idx': idx }"
                                >
                                    <!-- 第一行：标题与字段 key 独占一行，绝不折行挤压 -->
                                    <div class="field-card-top">
                                        <div class="field-card-name">
                                            <span class="field-label" :title="field.label">{{ field.label }}</span>
                                            <code class="field-key" :title="field.key">{{ field.key }}</code>
                                        </div>
                                        <el-button
                                            link
                                            type="danger"
                                            size="small"
                                            :icon="Delete"
                                            class="field-delete-btn"
                                            @click="removeField(idx)"
                                        />
                                    </div>

                                    <!-- 第二行：控件类型切换 + 数据类型 + 动态数据源 + 分组 -->
                                    <div class="field-card-controls">
                                        <el-select
                                            v-model="field.widgetType"
                                            size="small"
                                            class="widget-type-select"
                                            @change="handleWidgetTypeChange(field)"
                                        >
                                            <el-option
                                                v-for="opt in WIDGET_TYPE_OPTIONS"
                                                :key="opt.value"
                                                :label="opt.label"
                                                :value="opt.value"
                                            />
                                        </el-select>
                                        <el-tag size="small" type="info" effect="plain">{{ field.dataType }}</el-tag>
                                        <el-select
                                            v-if="field.widgetType === 'input'"
                                            v-model="field.ruleType"
                                            size="small"
                                            clearable
                                            placeholder="格式校验"
                                            style="width: 145px"
                                        >
                                            <el-option
                                                v-for="rule in rulePresetsRef"
                                                :key="rule.value"
                                                :label="rule.label"
                                                :value="rule.value"
                                            />
                                        </el-select>
                                        <el-select
                                            v-if="['select', 'radio', 'checkbox', 'cascader'].includes(field.widgetType)"
                                            v-model="field.dictCode"
                                            size="small"
                                            clearable
                                            filterable
                                            placeholder="绑定数据字典"
                                            style="width: 145px"
                                            @change="handleDictCodeChange(field)"
                                        >
                                            <el-option
                                                v-for="dict in dictTypeOptions"
                                                :key="dict.dictType"
                                                :label="dict.dictName"
                                                :value="dict.dictType"
                                            />
                                        </el-select>
                                        <el-tag v-if="field.defaultCurrentUser" size="small" type="success" effect="plain">
                                            默认当前人
                                        </el-tag>
                                        <el-tag v-else-if="field.defaultCurrentOrg" size="small" type="success" effect="plain">
                                            默认当前部门
                                        </el-tag>
                                        <el-tag v-else-if="field.dictCode" size="small" type="success" effect="plain">
                                            字典: {{ field.dictCode }}
                                        </el-tag>
                                        <el-tag v-else-if="field.apiUrl" size="small" type="warning" effect="plain">
                                            动态数据源
                                        </el-tag>
                                        <el-input
                                            v-if="draftModule.uiConfig?.layoutMode && draftModule.uiConfig.layoutMode !== 'flat'"
                                            v-model="field.group"
                                            size="small"
                                            placeholder="所属分组"
                                            class="field-group-input"
                                        />
                                    </div>

                                    <!-- 第三行：展示/筛选/校验开关 -->
                                    <div class="field-card-toggles">
                                        <el-checkbox v-model="field.showInTable" size="small">列表显示</el-checkbox>
                                        <el-checkbox v-model="field.searchable" size="small">顶部筛选</el-checkbox>
                                        <el-checkbox v-model="field.required" size="small">必填</el-checkbox>
                                        <el-checkbox
                                            v-if="field.options?.length || field.dictCode || field.widgetType === 'switch'"
                                            v-model="field.tag"
                                            size="small"
                                        >
                                            Tag 标签
                                        </el-checkbox>
                                    </div>

                                    <!-- 第四行：枚举/树形选项预览 -->
                                    <div v-if="field.options?.length" class="field-card-options">
                                        <el-tag
                                            v-for="opt in field.options"
                                            :key="String(opt.value)"
                                            size="small"
                                            :type="opt.tagType || 'info'"
                                            effect="light"
                                        >
                                            {{ opt.label }}
                                        </el-tag>
                                    </div>
                                </div>
                            </TransitionGroup>
                        </el-scrollbar>
                    </div>
                </div>

                <!-- 右栏：独立 el-scrollbar 实时双向预览 -->
                <div class="copilot-right-pane">
                    <el-tabs v-model="previewTab" class="preview-tabs">
                        <el-tab-pane label="列表 & 搜索实时预览 (ProTable)" name="table">
                            <el-scrollbar class="preview-pane-scrollbar">
                                <div v-if="compiledPreview.columns.length <= 2" class="preview-empty">
                                    <el-empty description="生成字段后将实时渲染 SearchForm 与 ProTable" />
                                </div>
                                <div v-else class="preview-table-box">
                                    <ProTable
                                        :key="previewRenderKey"
                                        :title="draftModule.name || '实时预览列表'"
                                        :columns="compiledPreview.previewColumns"
                                        :data="filteredPreviewRows"
                                        :pagination="false"
                                        :auto-height="false"
                                        :border="true"
                                        @search="handlePreviewSearch"
                                        @reset="handlePreviewReset"
                                    >
                                        <template #tableHeader>
                                            <el-button type="primary" size="small" :icon="Plus" @click="previewTab = 'form'">
                                                试填新增表单
                                            </el-button>
                                        </template>
                                        <template #operation>
                                            <el-button link type="primary" size="small">编辑</el-button>
                                            <el-button link type="danger" size="small">删除</el-button>
                                        </template>
                                    </ProTable>
                                </div>
                            </el-scrollbar>
                        </el-tab-pane>

                        <el-tab-pane label="表单交互实时预览 (DynamicForm)" name="form">
                            <el-scrollbar class="preview-pane-scrollbar">
                                <div v-if="compiledPreview.formSchema.length === 0" class="preview-empty">
                                    <el-empty description="生成字段后将实时渲染 DynamicForm 表单" />
                                </div>
                                <div v-else class="preview-form-box">
                                    <div class="preview-form-toolbar">
                                        <span class="preview-form-tip">由同一份字段配置实时生成，列表、搜索与表单字段自动保持一致</span>
                                        <el-button size="small" type="primary" plain @click="validatePreviewForm">
                                            测试表单校验
                                        </el-button>
                                    </div>
                                    <DynamicForm
                                        ref="previewFormRef"
                                        :schema="compiledPreview.formSchema"
                                        :ui-config="compiledPreview.uiConfig"
                                        v-model="previewFormData"
                                    />
                                </div>
                            </el-scrollbar>
                        </el-tab-pane>

                        <el-tab-pane label="模块配置协议 (JSON)" name="json">
                            <el-scrollbar class="preview-pane-scrollbar">
                                <pre class="ir-json-viewer">{{ JSON.stringify(currentSavePayload, null, 2) }}</pre>
                            </el-scrollbar>
                        </el-tab-pane>
                    </el-tabs>
                </div>
            </div>

            <!-- 底部操作栏 -->
            <template #footer-left>
                <span class="footer-hint">
                    {{ draftModule.code ? `目标路由: /home/lowcode-runtime/${draftModule.code}` : '生成后可一键保存并打开运行页' }}
                </span>
            </template>
            <template #footer-right>
                <el-button @click="copilotVisible = false">关闭</el-button>
                <el-button
                    :disabled="!streamedFields.length || isStreaming"
                    :loading="savingPage"
                    @click="handleSaveModule(false)"
                >
                    仅保存模块
                </el-button>
                <el-button
                    type="primary"
                    :icon="Promotion"
                    :disabled="!streamedFields.length || isStreaming"
                    :loading="savingPage"
                    @click="handleSaveModule(true)"
                >
                    保存并打开运行页
                </el-button>
            </template>
        </ProDrawer>

        <!-- 发布到系统菜单弹窗（复用菜单管理弹窗组件，支持自选上级目录与角色权限） -->
        <MenuFormDialog
            v-model="menuDialogVisible"
            :title="menuDialogTitle"
            sub-title="已自动预填运行页路由与低代码容器组件，请按需分配上级目录及访问角色"
            :initial-data="menuInitialData"
            @success="handlePublishMenuSuccess"
        />
    </div>
</template>

<script setup>
import { ref, computed, reactive, watch, onActivated } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import {
    Plus,
    Delete,
    MagicStick,
    Promotion,
    VideoPause,
    Menu,
    FolderOpened,
    Cpu,
    DataAnalysis,
    EditPen,
} from '@element-plus/icons-vue';
import DynamicForm from '@/pages/formDesign/components/DynamicForm.vue';
import MenuFormDialog from '@/pages/systemSetting/components/MenuFormDialog.vue';
import { listAllDictTypes, batchGetDictDataByTypes } from '@/api/dict';
import { rulePresetsRef, loadRulePresets } from '@/utils/rulePresets';
import {
    streamGenerateCrudSchema,
    generateCrudSchema,
    saveCrudPage,
    listCrudPages,
    getCrudPageDetail,
    deleteCrudPage,
    getPublishedCrudMenu,
    syncParentCrudMenuRoles,
} from '@/api/lowcodeCrud';
import {
    compileCrudModule,
    buildInitialFormData,
    generateSampleRows,
} from './utils/crudCompiler';

defineOptions({
    name: 'AiCrudFactory',
});

const router = useRouter();
const proTableRef = ref(null);
const previewFormRef = ref(null);

const promptInput = ref('');
const copilotVisible = ref(false);
const copilotPrompt = ref('');
const isStreaming = ref(false);
const savingPage = ref(false);
const previewTab = ref('table');
const editingExistingCode = ref('');
const editingPageId = ref(null);
let abortController = null;

const thinkLogs = ref([]);
const streamedFields = ref([]);
const draftModule = reactive({
    code: '',
    name: '',
    description: '',
    tableConfig: { visibilityMode: 'rbac' },
    uiConfig: { layoutMode: 'flat' },
});

const previewFormData = ref({});
const previewSearchFilter = ref({});

const presetPrompts = [
    {
        title: '设备巡检管理',
        prompt: '生成一个设备巡检管理台账，包含设备编号、设备名称、所属车间（下拉选择）、巡检状态（正常/待维护/故障，带标签）、是否停机、巡检人、巡检日期和异常描述。',
    },
    {
        title: '项目任务工时',
        prompt: '生成一个项目任务管理模块，包含任务标题、优先级（高/中/低）、任务状态（待办/进行中/已完成）、负责人、预估工时、截止日期、任务详情。',
    },
    {
        title: '客户商机跟进',
        prompt: '生成一个客户商机 CRM 管理模块，包含客户名称、联系人、联系电话、商机阶段（初步沟通/方案报价/商务谈判/赢单/输单）、预计金额、是否重点客户、跟进备注。',
    },
    {
        title: '车辆调度审批',
        prompt: '生成一个公务车辆调度台账，包含车牌号、驾驶员、用车部门、出车日期、审批状态（待审批/已派车/已归还）、里程数、用车事由。',
    },
];

const factoryColumns = [
    { type: 'index', label: '#', width: 60, align: 'center' },
    {
        prop: 'name',
        label: '模块名称',
        minWidth: 160,
        search: {
            el: 'input',
            key: 'keyword',
            order: 1,
            props: { placeholder: '搜索模块名称或编码' },
        },
    },
    {
        prop: 'code',
        label: '模块编码 (Code)',
        minWidth: 160,
    },
    {
        prop: 'description',
        label: '业务描述',
        minWidth: 220,
    },
    {
        prop: 'status',
        label: '状态',
        width: 110,
        align: 'center',
        enum: [
            { label: '已启用', value: '1', tagType: 'success' },
            { label: '草稿/停用', value: '0', tagType: 'info' },
        ],
        tag: true,
        search: {
            el: 'select',
            order: 2,
            options: [
                { label: '已启用', value: '1' },
                { label: '草稿/停用', value: '0' },
            ],
            props: { placeholder: '请选择状态' },
        },
    },
    {
        prop: 'menuPublished',
        label: '菜单状态',
        width: 110,
        align: 'center',
        enum: [
            { label: '已发布', value: true, tagType: 'success' },
            { label: '未发布', value: false, tagType: 'info' },
        ],
        tag: true,
    },
    {
        prop: 'updated_at',
        label: '更新时间',
        width: 175,
        align: 'center',
    },
    {
        prop: 'operation',
        label: '操作',
        width: 420,
        fixed: 'right',
        align: 'center',
        showOverflowTooltip: false,
    },
];

const fetchPageList = async (params = {}) => {
    const { pageNum, pageSize, ...rest } = params;
    return listCrudPages({
        page: pageNum,
        pageSize,
        ...rest,
    });
};

const dictTypeOptions = ref([]);
const previewRemoteOptionsMap = ref({});

const loadDictTypeOptions = async () => {
    try {
        const res = await listAllDictTypes();
        dictTypeOptions.value = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
    } catch {
        dictTypeOptions.value = [];
    }
};

const syncPreviewDictOptions = async () => {
    const dictFields = streamedFields.value.filter(f => f?.key && f.dictCode);
    if (dictFields.length === 0) {
        previewRemoteOptionsMap.value = {};
        return;
    }
    const dictCodes = Array.from(new Set(dictFields.map(f => String(f.dictCode).trim()).filter(Boolean)));
    try {
        const res = await batchGetDictDataByTypes(dictCodes);
        const dictMap = res?.data && typeof res.data === 'object' ? res.data : res || {};
        const nextMap = {};
        dictFields.forEach(field => {
            const list = dictMap[field.dictCode];
            if (Array.isArray(list)) {
                nextMap[field.key] = list.map(d => ({
                    label: d.label ?? d.dictLabel,
                    value: d.value ?? d.dictValue,
                    ...(d.tagType ? { tagType: d.tagType } : {}),
                }));
            }
        });
        previewRemoteOptionsMap.value = nextMap;
    } catch {
        // ignore preview fetch failure
    }
};

const handleDictCodeChange = async field => {
    if (field?.dictCode) {
        field.tag = true;
    }
    await syncPreviewDictOptions();
};

watch(copilotVisible, visible => {
    if (visible) {
        loadDictTypeOptions();
        loadRulePresets();
        syncPreviewDictOptions();
    }
});

watch(
    () => streamedFields.value.map(f => `${f?.key || ''}:${f?.dictCode || ''}`).join('|'),
    () => {
        if (copilotVisible.value) {
            syncPreviewDictOptions();
        }
    }
);

// 实时编译预览配置
const compiledPreview = computed(() =>
    compileCrudModule(
        {
            name: draftModule.name,
            fieldsIr: streamedFields.value,
            tableConfig: draftModule.tableConfig,
            uiConfig: draftModule.uiConfig,
        },
        { preferFieldsIr: true, remoteOptionsMap: previewRemoteOptionsMap.value }
    )
);

const previewRenderKey = computed(
    () =>
        `${draftModule.uiConfig?.layoutMode || 'flat'}::${streamedFields.value
            .map(f => `${f.key}:${f.widgetType}:${f.group || ''}:${f.showInTable}:${f.searchable}:${f.tag}`)
            .join('|')}`
);

const baseSampleRows = computed(() => generateSampleRows(streamedFields.value, 4));

const filteredPreviewRows = computed(() => {
    const filters = previewSearchFilter.value || {};
    const keys = Object.keys(filters).filter(k => {
        const val = filters[k];
        if (Array.isArray(val)) return val.length > 0;
        return val !== undefined && val !== null && val !== '';
    });
    if (keys.length === 0) return baseSampleRows.value;
    return baseSampleRows.value.filter(row =>
        keys.every(k => {
            const target = row[k];
            const query = filters[k];
            if (Array.isArray(target)) {
                if (Array.isArray(query)) {
                    return query.every(q => target.some(v => String(v) === String(q)));
                }
                return target.some(v => String(v) === String(query));
            }
            if (Array.isArray(query) && query.length === 2) {
                const targetStr = String(target ?? '').slice(0, 10);
                return targetStr >= String(query[0]) && targetStr <= String(query[1]);
            }
            if (typeof target === 'boolean' || typeof query === 'boolean') {
                return String(target) === String(query);
            }
            return String(target ?? '').toLowerCase().includes(String(query).toLowerCase());
        })
    );
});

const handlePreviewSearch = params => {
    previewSearchFilter.value = { ...(params || {}) };
};

const handlePreviewReset = () => {
    previewSearchFilter.value = {};
};

const currentSavePayload = computed(() => ({
    ...(editingPageId.value ? { id: editingPageId.value } : {}),
    code: draftModule.code || `crud_${Date.now().toString(36)}`,
    name: draftModule.name || '未命名 CRUD 模块',
    description: draftModule.description || '',
    fieldsIr: streamedFields.value,
    tableConfig: compiledPreview.value.tableConfig,
    formSchema: compiledPreview.value.formSchema,
    uiConfig: compiledPreview.value.uiConfig,
    overwrite: Boolean(editingExistingCode.value || editingPageId.value),
}));

const resetDraft = () => {
    thinkLogs.value = [];
    streamedFields.value = [];
    previewFormData.value = {};
    previewSearchFilter.value = {};
    draftModule.code = '';
    draftModule.name = '';
    draftModule.description = '';
    draftModule.tableConfig = { visibilityMode: 'rbac' };
    draftModule.uiConfig = { layoutMode: 'flat' };
};

const applyPreset = prompt => {
    promptInput.value = prompt;
    handleStartAiGenerate();
};

const openCopilotFresh = () => {
    editingExistingCode.value = '';
    editingPageId.value = null;
    copilotPrompt.value = promptInput.value;
    resetDraft();
    copilotVisible.value = true;
};

const loadFullPageRow = async row => {
    if (Array.isArray(row?.fieldsIr) && row.fieldsIr.length > 0) return row;
    try {
        const res = await getCrudPageDetail({ id: row.id });
        if (res?.code === 200 && res?.data) {
            return res.data;
        }
    } catch (err) {
        console.warn('[AiCrudFactory] 拉取模块详情失败:', err);
    }
    return row;
};

const openCopilotEdit = async row => {
    const detailRow = await loadFullPageRow(row);
    editingExistingCode.value = detailRow.code || '';
    editingPageId.value = detailRow.id || null;
    copilotPrompt.value = '';
    thinkLogs.value = [
        { step: 'LOAD', message: `已载入现有模块 ${detailRow.name} (${detailRow.code}) 的字段配置，可直接输入增量微调指令` },
    ];
    streamedFields.value = Array.isArray(detailRow.fieldsIr)
        ? JSON.parse(JSON.stringify(detailRow.fieldsIr))
        : [];
    draftModule.code = detailRow.code || '';
    draftModule.name = detailRow.name || '';
    draftModule.description = detailRow.description || '';
    draftModule.tableConfig = { visibilityMode: 'rbac', ...(detailRow.tableConfig || {}) };
    draftModule.uiConfig = { layoutMode: 'flat', ...(detailRow.uiConfig || {}) };
    previewFormData.value = buildInitialFormData(streamedFields.value);
    copilotVisible.value = true;
};

const isFormSchemaCorrupted = schema => {
    let list = schema;
    if (typeof list === 'string') {
        try {
            list = JSON.parse(list);
        } catch {
            return true;
        }
    }
    if (!Array.isArray(list) || list.length === 0) return true;
    return list.some(
        item => !item || typeof item !== 'object' || Array.isArray(item) || (!item.props && !item.slots)
    );
};

const openFormDesignRefine = async row => {
    if (!row?.formDesignId) return;
    const detailRow = await loadFullPageRow(row);
    if (isFormSchemaCorrupted(detailRow.formSchema) && Array.isArray(detailRow.fieldsIr) && detailRow.fieldsIr.length > 0) {
        try {
            const compiled = compileCrudModule(detailRow);
            const saveRes = await saveCrudPage({
                id: detailRow.id,
                code: detailRow.code,
                name: detailRow.name,
                description: detailRow.description || '',
                fieldsIr: detailRow.fieldsIr,
                tableConfig: compiled.tableConfig,
                formSchema: compiled.formSchema,
                uiConfig: compiled.uiConfig,
                status: detailRow.status ?? '1',
                overwrite: true,
            });
            if (saveRes?.code === 200 && saveRes?.data) {
                proTableRef.value?.refresh();
                router.push({
                    path: '/home/formDesign',
                    query: { idkey: saveRes.data.formDesignId || detailRow.formDesignId, from: 'lowcode' },
                });
                return;
            }
        } catch (err) {
            console.warn('[AiCrudFactory] 自动修复 formSchema 失败:', err);
        }
    }
    router.push({
        path: '/home/formDesign',
        query: { idkey: detailRow.formDesignId || row.formDesignId, from: 'lowcode' },
    });
};

onActivated(() => {
    if (history.state?.needRefresh) {
        proTableRef.value?.refresh();
        history.replaceState({ ...history.state, needRefresh: false }, '');
    }
});

const handleStartAiGenerate = () => {
    const text = promptInput.value.trim();
    if (!text) {
        ElMessage.warning('请先输入想生成的业务模块描述');
        return;
    }
    editingExistingCode.value = '';
    editingPageId.value = null;
    copilotPrompt.value = text;
    resetDraft();
    copilotVisible.value = true;
    runStreamGeneration();
};

const stopStreaming = () => {
    if (abortController) {
        abortController.abort();
        abortController = null;
    }
    isStreaming.value = false;
};

const applyGeneratedSchema = payload => {
    if (!payload || typeof payload !== 'object') return;
    if (payload.code && !editingExistingCode.value) draftModule.code = payload.code;
    if (payload.name) draftModule.name = payload.name;
    if (payload.description !== undefined) draftModule.description = payload.description;
    if (payload.tableConfig) draftModule.tableConfig = { visibilityMode: 'rbac', ...payload.tableConfig };
    if (payload.uiConfig) draftModule.uiConfig = { layoutMode: 'flat', ...payload.uiConfig };
    if (Array.isArray(payload.fieldsIr) && payload.fieldsIr.length > 0) {
        streamedFields.value = payload.fieldsIr;
        previewFormData.value = buildInitialFormData(streamedFields.value);
    }
};

const runStreamGeneration = async () => {
    const prompt = copilotPrompt.value.trim();
    if (!prompt) {
        ElMessage.warning('请输入生成或增量微调需求描述');
        return;
    }

    const isIncremental = streamedFields.value.length > 0;
    const requestPayload = {
        prompt,
        ...(editingExistingCode.value ? { existingCode: editingExistingCode.value } : {}),
        ...(isIncremental
            ? {
                  currentFieldsIr: JSON.parse(JSON.stringify(streamedFields.value)),
                  currentName: draftModule.name || undefined,
                  currentDescription: draftModule.description || undefined,
              }
            : {}),
    };

    stopStreaming();
    thinkLogs.value = isIncremental
        ? [{ step: 'REFINE', message: `正在基于当前 ${streamedFields.value.length} 个字段执行增量微调...` }]
        : [];
    if (!isIncremental) {
        streamedFields.value = [];
    }
    previewSearchFilter.value = {};
    isStreaming.value = true;
    abortController = new AbortController();

    let receivedDone = false;   
    const stagedFields = [];

    try {
        await streamGenerateCrudSchema(requestPayload, {
            signal: abortController.signal,
            onThink: data => {
                thinkLogs.value.push({
                    step: data?.step || 'THINK',
                    message: data?.message || String(data),
                });
            },
            onField: data => {
                const incoming = data?.field || data;
                if (!incoming?.key) return;
                if (isIncremental) {
                    const idx = stagedFields.findIndex(f => f.key === incoming.key);
                    if (idx > -1) {
                        stagedFields.splice(idx, 1, incoming);
                    } else {
                        stagedFields.push(incoming);
                    }
                    thinkLogs.value.push({
                        step: 'FIELD',
                        message: `推演字段：${incoming.label || incoming.key} (${incoming.key})`,
                    });
                    return;
                }

                const existingIdx = streamedFields.value.findIndex(f => f.key === incoming.key);
                if (existingIdx > -1) {
                    streamedFields.value.splice(existingIdx, 1, incoming);
                } else {
                    streamedFields.value.push(incoming);
                }
                previewFormData.value = buildInitialFormData(streamedFields.value);
            },
            onDone: data => {
                receivedDone = true;
                if (isIncremental && (!Array.isArray(data?.fieldsIr) || data.fieldsIr.length === 0) && stagedFields.length > 0) {
                    applyGeneratedSchema({ ...data, fieldsIr: stagedFields });
                } else {
                    applyGeneratedSchema(data);
                }
                thinkLogs.value.push({
                    step: 'DONE',
                    message: `编译完成：模块「${data?.name || draftModule.name}」(${streamedFields.value.length} 个字段)`,
                });
                isStreaming.value = false;
            },
            onError: err => {
                const msg = err?.message || '流式生成发生错误';
                thinkLogs.value.push({ step: 'ERROR', message: msg });
                ElMessage.error(msg);
                isStreaming.value = false;
            },
        });

        // 若流正常结束但未显式触发 done，优先采用已暂存字段或降级同步接口兜底
        if (!receivedDone && !abortController?.signal?.aborted) {
            if (isIncremental && stagedFields.length > 0) {
                applyGeneratedSchema({ fieldsIr: stagedFields });
            } else if (streamedFields.value.length === 0) {
                const fallbackRes = await generateCrudSchema(requestPayload);
                if (fallbackRes?.code === 200 && fallbackRes?.data) {
                    applyGeneratedSchema(fallbackRes.data);
                }
            }
        }
    } catch (err) {
        // 已在 onError 中提示
        console.error('[AiCrudFactory] stream error:', err);
    } finally {
        isStreaming.value = false;
        abortController = null;
    }
};

const WIDGET_TYPE_OPTIONS = [
    { value: 'input', label: '单行文本' },
    { value: 'textarea', label: '文本域' },
    { value: 'number', label: '数字' },
    { value: 'select', label: '下拉选择' },
    { value: 'radio', label: '单选框' },
    { value: 'checkbox', label: '多选框' },
    { value: 'switch', label: '开关' },
    { value: 'date-picker', label: '日期' },
    { value: 'cascader', label: '级联选择' },
    { value: 'slider', label: '滑块' },
    { value: 'upload', label: '文件上传' },
    { value: 'richtext', label: '富文本' },
];

const WIDGET_DATA_TYPE_MAP = {
    number: 'number',
    slider: 'number',
    switch: 'boolean',
    'date-picker': 'date',
    checkbox: 'array',
    cascader: 'array',
    upload: 'array',
    select: 'enum',
    radio: 'enum',
    input: 'string',
    textarea: 'string',
    richtext: 'string',
};

const handleWidgetTypeChange = field => {
    if (!field) return;
    const wType = field.widgetType;
    field.dataType = WIDGET_DATA_TYPE_MAP[wType] || 'string';
    if (wType !== 'input') {
        field.ruleType = undefined;
    }

    const label = field.label || field.key || '';
    const isSelectLike = ['select', 'radio', 'checkbox', 'cascader', 'date-picker'].includes(wType);
    if (!field.placeholder || /^(请输入|请选择)/.test(field.placeholder)) {
        field.placeholder = isSelectLike ? `请选择${label}` : `请输入${label}`;
    }

    if (['textarea', 'richtext', 'upload'].includes(wType)) {
        field.span = 24;
        field.showInTable = false;
    } else if (field.span === 24) {
        field.span = 12;
    }

    if (wType === 'cascader' && !field.apiUrl) {
        const hasChildren = Array.isArray(field.options) && field.options.some(o => Array.isArray(o?.children) && o.children.length > 0);
        if (!hasChildren) {
            field.options = [
                {
                    label: '分类一',
                    value: 'cat1',
                    children: [
                        { label: '子项 1-1', value: 'cat1_1' },
                        { label: '子项 1-2', value: 'cat1_2' },
                    ],
                },
                {
                    label: '分类二',
                    value: 'cat2',
                    children: [{ label: '子项 2-1', value: 'cat2_1' }],
                },
            ];
        }
        field.tag = false;
    } else if (['select', 'radio', 'checkbox'].includes(wType) && !field.options?.length && !field.apiUrl) {
        field.options = [
            { label: '选项一', value: 'opt1' },
            { label: '选项二', value: 'opt2' },
        ];
    }

    previewFormData.value = buildInitialFormData(streamedFields.value);
};

const removeField = idx => {
    streamedFields.value.splice(idx, 1);
    previewFormData.value = buildInitialFormData(streamedFields.value);
};

const validatePreviewForm = async () => {
    try {
        await previewFormRef.value?.validate();
        ElMessage.success('表单校验通过！');
    } catch (err) {
        ElMessage.warning(err?.message || '存在未填写的必填字段');
    }
};

const handleSaveModule = async openAfterSave => {
    if (!streamedFields.value.length) {
        ElMessage.warning('请先生成至少一个字段');
        return;
    }
    if (!draftModule.name?.trim()) {
        ElMessage.warning('请填写模块名称');
        return;
    }
    if (!draftModule.code?.trim()) {
        draftModule.code = `crud_${Date.now().toString(36)}`;
    }

    savingPage.value = true;
    try {
        const res = await saveCrudPage(currentSavePayload.value);
        if (res?.code !== 200 || !res?.data) {
            return;
        }
        ElMessage.success('模块保存成功！');
        proTableRef.value?.refresh();
        if (openAfterSave) {
            copilotVisible.value = false;
            router.push(`/home/lowcode-runtime/${res.data.code}`);
        } else {
            editingPageId.value = res.data.id;
            editingExistingCode.value = res.data.code;
        }
    } catch (err) {
        ElMessage.error(err?.message || '保存模块失败');
    } finally {
        savingPage.value = false;
    }
};

const openRuntimePage = row => {
    router.push(`/home/lowcode-runtime/${row.code}`);
};

const menuDialogVisible = ref(false);
const menuDialogTitle = ref('发布到系统菜单');
const menuInitialData = ref({});

const handlePublishMenu = async row => {
    if (row?.menuPublished) {
        ElMessage.info('该模块已发布到系统菜单，如需调整请前往「系统设置 - 菜单资源管理」');
        return;
    }
    const defaultPayload = {
        name: row.name || '',
        parentId: 0,
        url: `lowcode-runtime/${row.code}`,
        component: 'lowcodeCrud/CrudRuntimePage',
        code: `lowcode_${row.code}`,
        menutype: '1',
        vuepage: '1',
        isscreen: '1',
        keepalive: '1',
        icon: 'Grid',
        sorts: 99,
        perms: '',
        roleIds: [],
    };

    try {
        const res = await getPublishedCrudMenu({ code: row.code });
        const payload = res?.code === 200 ? res.data : null;
        const existingMenu = payload && 'menu' in payload ? payload.menu : payload;
        const defaultParentId = payload?.defaultParentId || 0;

        if (existingMenu && existingMenu.id) {
            menuDialogTitle.value = `更新已发布菜单 · ${row.name}`;
            menuInitialData.value = {
                ...defaultPayload,
                ...existingMenu,
                parentId: existingMenu.parentId ?? (defaultParentId || 0),
                roleIds: Array.isArray(existingMenu.roleIds) ? existingMenu.roleIds : [],
            };
        } else {
            menuDialogTitle.value = `发布到系统菜单 · ${row.name}`;
            menuInitialData.value = {
                ...defaultPayload,
                parentId: defaultParentId || 0,
            };
        }
    } catch {
        menuDialogTitle.value = `发布到系统菜单 · ${row.name}`;
        menuInitialData.value = defaultPayload;
    }

    menuDialogVisible.value = true;
};

const handlePublishMenuSuccess = async ({ form } = {}) => {
    if (form?.parentId && Array.isArray(form.roleIds) && form.roleIds.length > 0) {
        try {
            await syncParentCrudMenuRoles({
                parentId: form.parentId,
                roleIds: form.roleIds,
            });
        } catch {
            // 容错不阻塞主提示
        }
    }
    proTableRef.value?.refresh();
    ElMessage.success('菜单保存成功！刷新页面或重新登录后，已授权角色可在侧边栏访问该模块。');
};

const handleDeletePage = async row => {
    try {
        await ElMessageBox.confirm(`确认删除模块「${row.name}」(${row.code}) 吗？`, '删除模块', {
            type: 'warning',
            confirmButtonText: '确认删除',
            cancelButtonText: '取消',
        });
        const res = await deleteCrudPage({ id: row.id });
        if (res?.code === 200) {
            ElMessage.success('模块已删除');
            proTableRef.value?.refresh();
        }
    } catch {
        // 用户取消
    }
};
</script>

<style scoped>
.ai-crud-factory-page {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    gap: 12px;
    overflow: hidden;
}

.ai-hero-bar {
    flex-shrink: 0;
    padding: 18px 22px;
    background: var(--el-bg-color-overlay);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 10px;
}

.ai-hero-bar__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;
}

.hero-badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 3px 10px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 600;
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
    margin-bottom: 6px;
}

.hero-title {
    margin: 0;
    font-size: 18px;
    font-weight: 600;
    color: var(--el-text-color-primary);
}

.hero-sub {
    margin: 4px 0 0;
    font-size: 13px;
    color: var(--el-text-color-secondary);
}

.ai-prompt-row {
    display: flex;
    gap: 10px;
    align-items: center;
}

.ai-preset-chips {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 10px;
}

.chips-label {
    font-size: 12px;
    color: var(--el-text-color-secondary);
}

.preset-chip {
    cursor: pointer;
    transition: all 0.2s ease;
}

.preset-chip:hover {
    color: var(--el-color-primary);
    border-color: var(--el-color-primary-light-5);
    transform: translateY(-1px);
}

.factory-table-wrap {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
}

/* Copilot 抽屉样式 */
.copilot-sub-bar {
    display: flex;
    flex-direction: column;
    gap: 10px;
}

.copilot-prompt-inline {
    display: flex;
    gap: 10px;
}

.copilot-meta-strip {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
}

.copilot-workspace {
    flex: 1;
    height: 100%;
    min-height: 0;
    display: grid;
    grid-template-columns: 440px 1fr;
    gap: 16px;
    overflow: hidden;
}

.copilot-left-pane {
    height: 100%;
    min-height: 0;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 12px;
    overflow: hidden;
}

.panel-section {
    padding: 14px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 10px;
    background: var(--el-fill-color-blank);
}

.think-panel {
    flex-shrink: 0;
}

.fields-panel {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
}

.fields-scrollbar {
    flex: 1;
    min-height: 0;
}

.fields-scrollbar :deep(.el-scrollbar__view) {
    padding-right: 8px;
}

.section-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 10px;
}

.section-title {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
    font-weight: 600;
    color: var(--el-text-color-primary);
}

.pulse-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--el-color-primary);
    animation: pulse-ring 1.2s infinite ease-in-out;
}

@keyframes pulse-ring {
    0% {
        transform: scale(0.9);
        opacity: 1;
    }
    50% {
        transform: scale(1.3);
        opacity: 0.4;
    }
    100% {
        transform: scale(0.9);
        opacity: 1;
    }
}

.empty-hint {
    font-size: 12px;
    color: var(--el-text-color-secondary);
    padding: 12px 0;
    text-align: center;
}

.think-scrollbar {
    width: 100%;
}

.think-timeline {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-right: 8px;
}

.think-item {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    font-size: 12px;
    line-height: 1.5;
}

.think-step {
    flex-shrink: 0;
    padding: 1px 6px;
    border-radius: 4px;
    font-size: 11px;
    font-weight: 600;
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
}

.think-msg {
    color: var(--el-text-color-regular);
}

.field-count-tip {
    font-size: 12px;
    color: var(--el-text-color-secondary);
}

.field-cards-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
}

.field-ir-card {
    padding: 10px 12px;
    border-radius: 8px;
    border: 1px solid var(--el-border-color-lighter);
    background: var(--el-bg-color-overlay);
    transition: all 0.25s ease;
}

.field-ir-card:hover {
    border-color: var(--el-color-primary-light-5);
}

.field-card-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
}

.field-card-name {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: 1;
    min-width: 0;
}

.field-label {
    font-size: 13.5px;
    font-weight: 600;
    color: var(--el-text-color-primary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.field-key {
    font-size: 11px;
    padding: 1px 6px;
    border-radius: 4px;
    background: var(--el-fill-color-light);
    color: var(--el-text-color-secondary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 170px;
}

.field-delete-btn {
    flex-shrink: 0;
}

.field-card-controls {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 8px;
}

.widget-type-select {
    width: 110px;
}

.field-group-input {
    width: 116px;
    margin-left: auto;
}

.field-card-toggles {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
    margin-top: 8px;
    padding-top: 6px;
    border-top: 1px dashed var(--el-border-color-extra-light);
}

.field-card-options {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-top: 8px;
}

/* TransitionGroup 渐进浮现动画 */
.field-stagger-enter-active {
    transition: all 0.35s cubic-bezier(0.16, 1, 0.3, 1);
    transition-delay: calc(var(--stagger-idx, 0) * 35ms);
}
.field-stagger-leave-active {
    transition: all 0.2s ease;
}
.field-stagger-enter-from {
    opacity: 0;
    transform: translateY(10px) scale(0.97);
}
.field-stagger-leave-to {
    opacity: 0;
    transform: translateX(-10px);
}

.copilot-right-pane {
    height: 100%;
    min-height: 0;
    min-width: 0;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 10px;
    padding: 10px 16px 14px;
    background: var(--el-bg-color-overlay);
    display: flex;
    flex-direction: column;
    overflow: hidden;
}

.preview-tabs {
    height: 100%;
    min-height: 0;
    display: flex;
    flex-direction: column;
}

.preview-tabs :deep(.el-tabs__header) {
    flex-shrink: 0;
    margin-bottom: 10px;
}

.preview-tabs :deep(.el-tabs__content) {
    flex: 1;
    min-height: 0;
    overflow: hidden;
}

.preview-tabs :deep(.el-tab-pane) {
    height: 100%;
}

.preview-pane-scrollbar {
    height: 100%;
}

.preview-pane-scrollbar :deep(.el-scrollbar__view) {
    padding-right: 8px;
}

.preview-empty {
    padding: 40px 0;
}

.preview-table-box {
    min-height: 360px;
}

.preview-form-box {
    padding: 8px 4px;
}

.preview-form-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 14px;
    padding-bottom: 10px;
    border-bottom: 1px dashed var(--el-border-color-lighter);
}

.preview-form-tip {
    font-size: 12px;
    color: var(--el-text-color-secondary);
}

.ir-json-viewer {
    margin: 0;
    padding: 14px;
    border-radius: 8px;
    background: var(--el-fill-color-light);
    color: var(--el-text-color-primary);
    font-size: 12px;
    line-height: 1.5;
    overflow-x: auto;
}

.footer-hint {
    font-size: 12px;
    color: var(--el-text-color-secondary);
}

@media (max-width: 1100px) {
    .copilot-workspace {
        grid-template-columns: 1fr;
    }
}

.crud-op-actions {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-wrap: nowrap;
    gap: 10px;
    white-space: nowrap;
}

.crud-op-actions :deep(.el-button + .el-button) {
    margin-left: 0;
}

.crud-op-actions :deep(.el-button) {
    flex-shrink: 0;
}

.crud-op-actions :deep(.el-button > span) {
    display: inline-flex;
    align-items: center;
    color: inherit;
    opacity: 1;
    visibility: visible;
}
</style>
