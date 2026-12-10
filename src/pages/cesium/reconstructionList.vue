<template>
    <div class="reconstruction-container">
        <!-- 接入大厂级超级表格 ProTable (自动融合响应式搜索、底部分页、自适应高度微滚动与表头吸顶) -->
        <ProTable
            ref="proTableRef"
            title="航拍实景三维建模管理"
            :columns="columns"
            :request-api="fetchListApi"
            row-key="id"
            :border="true"
        >
            <!-- 头部自定义工具栏插槽 -->
            <template #tableHeader>
                <div class="sse-indicator" :class="{ connected: isSseConnected }" :title="isSseConnected ? '实时推送通道已连接' : '实时推送通道连接中...'">
                    <span class="sse-dot"></span>
                    <span>{{ isSseConnected ? '实时推送在线' : '通道连接中...' }}</span>
                </div>
                <el-button type="success" plain :icon="VideoPlay" @click="openRealtimeDemo">
                    🛸 边飞边建流式仿真 (Demo)
                </el-button>
                <el-button type="primary" :icon="Plus" @click="openCreateDialog">
                    新建实景三维建模
                </el-button>
            </template>

            <!-- 任务名称自定义插槽 (名称 + ID) -->
            <template #name="{ row }">
                <div class="task-name-text">{{ row.name }}</div>
                <div class="sub-id-text">ID: {{ row.id }}</div>
            </template>

            <!-- 关联架次插槽 -->
            <template #flightId="{ row }">
                <span v-if="row.flightId" class="font-mono text-sm">{{ row.flightId }}</span>
                <span v-else class="sub-placeholder-text">未绑定</span>
            </template>

            <!-- 重建进度与阶段插槽 -->
            <template #progress="{ row }">
                <div v-if="isWorking(row.status)">
                    <div class="progress-info-row">
                        <span class="stage-text">{{ row.stage || '处理中...' }}</span>
                        <span class="font-mono">{{ Math.round(row.progress || 0) }}%</span>
                    </div>
                    <el-progress
                        :percentage="Math.round(row.progress || 0)"
                        :stroke-width="6"
                        :striped="true"
                        :striped-flow="true"
                        :show-text="false"
                    />
                </div>
                <div v-else-if="row.status === 'SUCCESS'" class="status-success-block">
                    <div class="status-ready-text">
                        3D Tiles 已就绪 (可直接漫游查看)
                    </div>
                    <div v-if="row.terrainSlicing" class="terrain-slicing-hint">
                        <el-icon class="is-loading"><Loading /></el-icon>
                        <span>本地地形切片中 (DTM/DSM)...</span>
                    </div>
                    <div v-else-if="row.artifacts?.terrainDtm || row.artifacts?.terrainDsm" class="terrain-ready-hint">
                        本地地形已就绪 ({{ [row.artifacts?.terrainDtm ? 'DTM' : '', row.artifacts?.terrainDsm ? 'DSM' : ''].filter(Boolean).join('/') }})
                    </div>
                </div>
                <div v-else-if="row.status === 'FAILED'" class="status-failed-text truncate" :title="row.errorMessage">
                    {{ row.errorMessage || '引擎处理异常' }}
                </div>
                <div v-else class="sub-placeholder-text">
                    {{ row.stage || '--' }}
                </div>
            </template>

            <!-- 操作列插槽 -->
            <template #operation="{ row }">
                <!-- 漫游至 Cesium 视窗：可切换倾斜模型 / 点云 / 带纹理单体模型 -->
                <el-dropdown
                    v-if="row.status === 'SUCCESS' && row.tilesetUrl"
                    trigger="click"
                    @command="(type) => flyToCesiumViewer(row, type)"
                >
                    <el-button link type="success" :icon="View">
                        三维漫游
                        <el-icon class="el-icon--right"><ArrowDown /></el-icon>
                    </el-button>
                    <template #dropdown>
                        <el-dropdown-menu>
                            <el-dropdown-item command="model">倾斜模型（3D Tiles）</el-dropdown-item>
                            <el-dropdown-item command="pointcloud">三维点云</el-dropdown-item>
                            <el-dropdown-item command="gltf">带纹理单体模型（glTF）</el-dropdown-item>
                        </el-dropdown-menu>
                    </template>
                </el-dropdown>

                <!-- 二维瓦片查看：支持正射影像 / DSM / DTM TMS 瓦片 -->
                <el-dropdown
                    v-if="row.status === 'SUCCESS' && hasAny2DTiles(row)"
                    trigger="click"
                    @command="(type) => flyToCesiumViewer(row, type)"
                >
                    <el-button link type="primary">
                        二维瓦片
                        <el-icon class="el-icon--right"><ArrowDown /></el-icon>
                    </el-button>
                    <template #dropdown>
                        <el-dropdown-menu>
                            <el-dropdown-item
                                command="ortho_tiles"
                                :disabled="Boolean(row.artifacts && !row.artifacts.orthophotoTiles)"
                            >
                                二维正射瓦片（DOM）
                            </el-dropdown-item>
                            <el-dropdown-item
                                command="ortho_terrain_dtm"
                                :disabled="!row.artifacts?.orthophotoTiles || !row.artifacts?.terrainDtm"
                            >
                                正射 + 裸地真地形（DOM + DTM）
                            </el-dropdown-item>
                            <el-dropdown-item
                                command="ortho_terrain_dsm"
                                :disabled="!row.artifacts?.orthophotoTiles || !row.artifacts?.terrainDsm"
                            >
                                正射 + 表面地形（DOM + DSM）
                            </el-dropdown-item>
                            <el-dropdown-item
                                divided
                                command="dsm_tiles"
                                :disabled="!row.artifacts?.dsmTiles"
                            >
                                表面高程着色（DSM）
                            </el-dropdown-item>
                            <el-dropdown-item
                                command="dtm_tiles"
                                :disabled="!row.artifacts?.dtmTiles"
                            >
                                裸地高程着色（DTM）
                            </el-dropdown-item>
                            <el-dropdown-item
                                v-if="(row.artifacts?.hasDtm || row.artifacts?.hasDsm) && (!row.artifacts?.terrainDtm && !row.artifacts?.terrainDsm)"
                                divided
                                command="generate_terrain"
                            >
                                生成本地三维地形瓦片（DTM/DSM）
                            </el-dropdown-item>
                        </el-dropdown-menu>
                    </template>
                </el-dropdown>

                <!-- 中文质检报告 -->
                <el-button
                    v-if="row.status === 'SUCCESS' && row.odmUuid"
                    link
                    type="primary"
                    @click="openChineseReport(row)"
                >
                    质检报告
                </el-button>

                <!-- 查看日志 -->
                <el-button link type="primary" @click="openLogsDialog(row)">
                    日志
                </el-button>

                <!-- 查看参数快照 -->
                <el-button link type="info" @click="openOptionsSnapshotDialog(row)">
                    参数
                </el-button>

                <!-- 中止任务 -->
                <el-button
                    v-if="isWorking(row.status)"
                    link
                    type="warning"
                    @click="handleCancel(row.id)"
                >
                    中止
                </el-button>

                <!-- 删除任务 -->
                <el-button
                    link
                    type="danger"
                    @click="handleDelete(row.id)"
                >
                    删除
                </el-button>
            </template>
        </ProTable>

        <!-- 新建模任务弹窗 (使用 ProDialog 高定容器，局部按钮转圈防连击，支持拖拽与全屏) -->
        <ProDialog
            v-model="createDialogVisible"
            title="新建航拍实景三维建模任务"
            sub-title="上传航拍相片压缩包并一键提交至三维重建集群"
            width="780px"
            confirm-text="提交并启动建模"
            :confirm-loading="submitting"
            :destroy-on-close="true"
            @confirm="submitCreateTask"
        >
            <el-form label-width="124px" :model="form">
                <el-form-item label="任务名称" required>
                    <el-input v-model="form.name" placeholder="请输入任务名称，例如: 2026东区巡检自动化建模" clearable />
                </el-form-item>

                <el-form-item label="关联飞行架次">
                    <el-input v-model="form.flightId" placeholder="可选，输入架次编号用于台账关联" clearable />
                </el-form-item>

                <el-form-item label="快捷建模方案">
                    <div class="preset-row-wrap">
                        <el-radio-group v-model="form.presetKey" @change="applyPreset">
                            <el-radio-button value="fast">极速预览</el-radio-button>
                            <el-radio-button value="standard">标准三维 (推荐)</el-radio-button>
                            <el-radio-button value="full">全成果高精度 (3D+正射+DEM)</el-radio-button>
                        </el-radio-group>
                        <div v-if="presetDiffCount > 0" class="preset-diff-badge">
                            <el-tag size="small" type="warning" effect="plain">
                                已基于「{{ PRESET_LABELS[form.presetKey] }}」微调 {{ presetDiffCount }} 项
                            </el-tag>
                            <el-button link type="primary" size="small" @click="resetAdvancedToPreset">
                                恢复默认
                            </el-button>
                        </div>
                    </div>
                    <div class="form-hint-text">
                        选择基准方案会自动联动特征精度（low / medium / high）、点云密度与网格细节，右侧抽屉中可随时自由微调。
                    </div>
                </el-form-item>

                <el-form-item label="常用成果开关">
                    <div class="quick-switch-row">
                        <el-switch
                            v-model="form.withDem"
                            active-text="生成 DSM/DTM 高程"
                            @change="handleBasicDemChange"
                        />
                        <el-switch
                            v-model="orthoEnabled"
                            active-text="生成高清二维正射 (DOM)"
                        />
                        <el-switch
                            v-model="tilesEnabled"
                            active-text="生成二维地图瓦片 (tiles)"
                        />
                        <el-switch
                            v-model="autoBoundaryEnabled"
                            active-text="自动边界裁边去杂点"
                        />
                    </div>
                </el-form-item>

                <el-form-item label="引擎高级参数">
                    <div class="advanced-entry-bar">
                        <el-button plain type="primary" size="small" :icon="Setting" @click="advancedDrawerVisible = true">
                            配置高级引擎参数
                        </el-button>
                        <el-tag size="small" :type="engineOptionsSource === 'live' ? 'success' : 'info'" effect="plain">
                            {{ engineOptionsSource === 'live' ? '已同步实时引擎' : '内置参数模板' }}
                        </el-tag>
                        <el-tag v-if="modifiedOdmCount > 0" size="small" type="primary" effect="light">
                            相对默认值已修改 {{ modifiedOdmCount }} 项
                        </el-tag>
                    </div>
                </el-form-item>

                <el-form-item label="照片压缩包" required>
                    <el-upload
                        ref="uploadRef"
                        class="w-full"
                        drag
                        accept=".zip"
                        :auto-upload="false"
                        :limit="1"
                        :on-change="handleFileSelected"
                        :on-remove="() => (selectedFile = null)"
                    >
                        <el-icon class="el-icon--upload"><upload-filled /></el-icon>
                        <div class="el-upload__text">
                            将航拍相片 ZIP 文件拖到此处，或 <em>点击上传</em>
                        </div>
                        <template #tip>
                            <div class="el-upload__tip text-xs">
                                仅支持 .zip 格式压缩包，支持最大 2GB，压缩包内可包含子目录
                            </div>
                        </template>
                    </el-upload>
                </el-form-item>

                <!-- 上传进度条 -->
                <div v-if="uploadProgress > 0 && uploadProgress < 100" class="upload-progress-box">
                    <div class="progress-info-row">
                        <span class="stage-text">正在上传压缩包...</span>
                        <span>{{ uploadProgress }}%</span>
                    </div>
                    <el-progress :percentage="uploadProgress" :stroke-width="6" status="success" :show-text="false" />
                </div>
            </el-form>
        </ProDialog>

        <!-- 查看日志弹窗 (使用 ProDialog 增强容器，全屏最大化展开浏览控制台日志) -->
        <ProDialog
            v-model="logsDialogVisible"
            :title="`引擎运行实时日志 - ${activeTask?.name || ''}`"
            :sub-title="`ODM UUID: ${activeTask?.odmUuid || '排队准备中'}`"
            width="860px"
            :destroy-on-close="true"
            :show-confirm="false"
            cancel-text="关闭"
        >
            <template #header-actions>
                <el-checkbox v-model="autoRefreshLogs" size="small" style="margin-right: 8px;">自动刷新 (3秒)</el-checkbox>
                <el-button size="small" :icon="Refresh" @click="fetchLogs(activeTask?.id)">刷新</el-button>
            </template>

            <div ref="logContainerRef" class="terminal-log-viewer">
                <div v-if="logLines.length === 0" class="empty-logs">
                    暂无日志或任务正在排队准备中...
                </div>
                <div v-for="(line, idx) in logLines" :key="idx" class="terminal-row" :class="getLogLineClass(line)">
                    <span class="row-num">{{ idx + 1 }}</span>
                    <span class="row-content">{{ line }}</span>
                </div>
            </div>
        </ProDialog>

        <!-- 任务引擎参数快照查看弹窗 -->
        <ProDialog
            v-model="optionsSnapshotVisible"
            :title="`建模参数快照 - ${snapshotTask?.name || ''}`"
            :sub-title="`基础精度: ${snapshotTask?.options?.quality || '--'} | 高程 DEM: ${snapshotTask?.options?.withDem ? '开启' : '关闭'}`"
            width="680px"
            :show-confirm="false"
            cancel-text="关闭"
        >
            <el-table :data="snapshotOptionRows" border stripe max-height="420" size="small">
                <el-table-column prop="label" label="参数说明" min-width="180" />
                <el-table-column prop="key" label="NodeODM 参数名" width="210">
                    <template #default="{ row: optRow }">
                        <code>{{ optRow.key }}</code>
                    </template>
                </el-table-column>
                <el-table-column prop="value" label="提交取值" min-width="150">
                    <template #default="{ row: optRow }">
                        <el-tag v-if="typeof optRow.value === 'boolean'" size="small" :type="optRow.value ? 'success' : 'info'">
                            {{ optRow.value ? '开启 (true)' : '关闭 (false)' }}
                        </el-tag>
                        <span v-else class="font-mono">{{ optRow.value }}</span>
                    </template>
                </el-table-column>
            </el-table>
        </ProDialog>

        <!-- 高级 NodeODM 引擎参数右侧抽屉 -->
        <el-drawer
            v-model="advancedDrawerVisible"
            title="高级 NodeODM 引擎参数配置"
            size="640px"
            append-to-body
            :destroy-on-close="false"
        >
            <div v-loading="engineOptionsLoading" class="odm-drawer-body">
                <div class="odm-drawer-preset-tip">
                    <span>当前基准方案：<strong>{{ PRESET_LABELS[form.presetKey] }}</strong></span>
                    <el-tag v-if="presetDiffCount > 0" size="small" type="warning" effect="plain">
                        已微调 {{ presetDiffCount }} 项
                    </el-tag>
                    <el-tag v-else size="small" type="success" effect="plain">
                        与基准方案一致
                    </el-tag>
                </div>

                <div class="odm-toolbar">
                    <el-input
                        v-model="optionSearchKeyword"
                        placeholder="搜索参数名或中文含义（如: octree / 正射 / 去噪）"
                        clearable
                        size="small"
                        :prefix-icon="Search"
                        class="odm-search-input"
                    />
                    <el-checkbox v-model="onlyShowModified" size="small">仅看已修改 ({{ modifiedOdmCount }})</el-checkbox>
                    <el-button size="small" link type="info" @click="loadEngineOptions(true)">刷新引擎参数</el-button>
                </div>

                <el-tabs v-model="activeOptionGroup" class="odm-group-tabs">
                    <el-tab-pane label="全部参数" name="all" />
                    <el-tab-pane
                        v-for="grp in engineOptionGroups"
                        :key="grp.key"
                        :label="grp.label"
                        :name="grp.key"
                    />
                </el-tabs>

                <div class="odm-options-scroll odm-drawer-scroll">
                    <div v-if="filteredEngineOptions.length === 0" class="odm-empty-hint">
                        没有匹配的参数项，请清空搜索词或取消勾选“仅看已修改”
                    </div>
                    <div
                        v-for="item in filteredEngineOptions"
                        :key="item.name"
                        class="odm-option-row"
                        :class="{ 'is-modified': isOptionModified(item) }"
                    >
                        <div class="odm-option-meta">
                            <div class="odm-option-title-line">
                                <span class="odm-option-label">{{ item.label }}</span>
                                <code class="odm-option-key">{{ item.name }}</code>
                                <el-tag
                                    v-if="item.dangerWarning"
                                    size="small"
                                    type="danger"
                                    effect="light"
                                    :title="item.dangerWarning"
                                >
                                    高开销慎调
                                </el-tag>
                                <el-tooltip placement="top" :content="`默认值: ${item.defaultValue === '' ? '空' : item.defaultValue} | 原文: ${item.help || '-'}`">
                                    <el-icon class="odm-help-icon"><QuestionFilled /></el-icon>
                                </el-tooltip>
                            </div>
                            <div class="odm-option-desc">{{ item.description }}</div>
                        </div>

                        <div class="odm-option-control">
                            <el-switch
                                v-if="item.type === 'bool'"
                                v-model="odmOptionValues[item.name]"
                                @change="handleAdvancedOptionEdited"
                            />
                            <el-select
                                v-else-if="item.type === 'enum'"
                                v-model="odmOptionValues[item.name]"
                                size="small"
                                style="width: 150px"
                                @change="handleAdvancedOptionEdited"
                            >
                                <el-option
                                    v-for="choice in item.choices || []"
                                    :key="choice"
                                    :label="choice"
                                    :value="choice"
                                />
                            </el-select>
                            <el-input-number
                                v-else-if="item.type === 'int' || item.type === 'float'"
                                v-model="odmOptionValues[item.name]"
                                size="small"
                                :min="item.min"
                                :max="item.max"
                                :step="item.step || (item.type === 'int' ? 1 : 0.1)"
                                :precision="item.type === 'int' ? 0 : undefined"
                                controls-position="right"
                                style="width: 150px"
                                @change="handleAdvancedOptionEdited"
                            />
                            <el-input
                                v-else
                                v-model="odmOptionValues[item.name]"
                                size="small"
                                clearable
                                :placeholder="item.name === 'boundary' ? 'GeoJSON 多边形字符串' : '可选输入'"
                                style="width: 190px"
                                @change="handleAdvancedOptionEdited"
                            />
                        </div>
                    </div>
                </div>
            </div>

            <template #footer>
                <div class="odm-drawer-footer">
                    <el-button @click="resetAdvancedToPreset">恢复「{{ PRESET_LABELS[form.presetKey] }}」默认</el-button>
                    <el-button type="primary" @click="advancedDrawerVisible = false">完成配置</el-button>
                </div>
            </template>
        </el-drawer>
    </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, onUnmounted, nextTick } from 'vue';
import { useRouter } from 'vue-router';
import {
    Search,
    Refresh,
    Plus,
    UploadFilled,
    View,
    Document,
    Delete,
    VideoPlay,
    ArrowDown,
    QuestionFilled,
    Setting,
    Loading,
} from '@element-plus/icons-vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import {
    getReconstructionList,
    getReconstructionEngineOptions,
    uploadReconstructionZip,
    getReconstructionLogs,
    generateReconstructionTerrain,
    cancelReconstructionTask,
    deleteReconstructionTask,
} from '@/api/reconstruction';
import { useReconstructionStream } from '@/composables/useReconstructionStream';

const router = useRouter();

// 全局单例按需推送 Hook
const {
    isSseConnected,
    subscribe,
    syncActiveTasks,
    notifyTaskCreated,
} = useReconstructionStream();
let unsubscribeSse = null;

const proTableRef = ref(null);

// 新建模任务弹窗相关状态
const createDialogVisible = ref(false);
const submitting = ref(false);
const selectedFile = ref(null);
const uploadProgress = ref(0);
const uploadRef = ref(null);

const form = reactive({
    name: '',
    flightId: '',
    presetKey: 'fast',
    quality: 'low',
    withDem: false,
});

// NodeODM 动态引擎参数状态
const ODM_PRESETS = {
    fast: {
        '3d-tiles': true,
        'use-exif': true,
        'feature-quality': 'low',
        'pc-quality': 'lowest',
        'mesh-octree-depth': 8,
        'skip-orthophoto': false,
        dsm: false,
        dtm: false,
        'auto-boundary': false,
    },
    standard: {
        '3d-tiles': true,
        'use-exif': true,
        'feature-quality': 'medium',
        'pc-quality': 'low',
        'mesh-octree-depth': 10,
        'mesh-size': 300000,
        'skip-orthophoto': false,
        'orthophoto-png': true,
        dsm: false,
        dtm: false,
        'auto-boundary': true,
    },
    full: {
        '3d-tiles': true,
        'use-exif': true,
        gltf: true,
        'feature-quality': 'high',
        'pc-quality': 'medium',
        'mesh-octree-depth': 11,
        'mesh-size': 400000,
        'skip-orthophoto': false,
        'orthophoto-png': true,
        tiles: true,
        dsm: true,
        dtm: true,
        'pc-classify': true,
        'auto-boundary': true,
    },
};

const PRESET_LABELS = {
    fast: '极速预览',
    standard: '标准三维',
    full: '全成果高精度',
};

const engineOptionsLoading = ref(false);
const engineOptionsSource = ref('fallback');
const engineOptionGroups = ref([]);
const engineOptionSchema = ref([]);
const odmOptionValues = reactive({});
const advancedDrawerVisible = ref(false);
const activeOptionGroup = ref('all');
const optionSearchKeyword = ref('');
const onlyShowModified = ref(false);

const orthoEnabled = computed({
    get: () => odmOptionValues['skip-orthophoto'] === false,
    set: (val) => {
        odmOptionValues['skip-orthophoto'] = !val;
    },
});

const tilesEnabled = computed({
    get: () => Boolean(odmOptionValues.tiles),
    set: (val) => {
        odmOptionValues.tiles = Boolean(val);
    },
});

const autoBoundaryEnabled = computed({
    get: () => Boolean(odmOptionValues['auto-boundary']),
    set: (val) => {
        odmOptionValues['auto-boundary'] = Boolean(val);
    },
});

const isOptionModified = (item) => {
    const val = odmOptionValues[item.name];
    return val !== undefined && val !== item.defaultValue;
};

const modifiedOdmCount = computed(() => {
    return engineOptionSchema.value.filter((item) => isOptionModified(item)).length;
});

const presetDiffCount = computed(() => {
    const preset = ODM_PRESETS[form.presetKey];
    if (!preset || engineOptionSchema.value.length === 0) return 0;
    return engineOptionSchema.value.reduce((acc, item) => {
        const expected = Object.prototype.hasOwnProperty.call(preset, item.name)
            ? preset[item.name]
            : item.defaultValue;
        const current = odmOptionValues[item.name] !== undefined
            ? odmOptionValues[item.name]
            : item.defaultValue;
        return current !== expected ? acc + 1 : acc;
    }, 0);
});

const filteredEngineOptions = computed(() => {
    const kw = optionSearchKeyword.value.trim().toLowerCase();
    return engineOptionSchema.value.filter((item) => {
        if (activeOptionGroup.value !== 'all' && item.group !== activeOptionGroup.value) {
            return false;
        }
        if (onlyShowModified.value && !isOptionModified(item)) {
            return false;
        }
        if (!kw) return true;
        return (
            item.name.toLowerCase().includes(kw) ||
            (item.label || '').toLowerCase().includes(kw) ||
            (item.description || '').toLowerCase().includes(kw)
        );
    });
});

// 参数快照弹窗状态
const optionsSnapshotVisible = ref(false);
const snapshotTask = ref(null);
const snapshotOptionRows = computed(() => {
    const rawOdm = snapshotTask.value?.options?.odmOptions || {};
    const labelMap = new Map(engineOptionSchema.value.map((o) => [o.name, o.label]));
    const rows = Object.entries(rawOdm).map(([key, value]) => ({
        key,
        label: labelMap.get(key) || key,
        value,
    }));
    if (rows.length === 0 && snapshotTask.value?.options) {
        return [
            { key: 'feature-quality', label: '特征提取清晰度', value: snapshotTask.value.options.quality || 'low' },
            { key: 'dsm / dtm', label: '数字高程 (DEM)', value: Boolean(snapshotTask.value.options.withDem) },
        ];
    }
    return rows;
});

// 日志弹窗相关状态
const logsDialogVisible = ref(false);
const activeTask = ref(null);
const logLines = ref([]);
const autoRefreshLogs = ref(true);
let logPollTimer = null;
const logContainerRef = ref(null);

// 挂载与卸载生命周期（驱动 SSE 订阅与连接激活）
onMounted(() => {
    // 订阅全局单例事件流，激活 SSE 长连接
    unsubscribeSse = subscribe(handleRealtimeEvent);
});

onUnmounted(() => {
    if (unsubscribeSse) {
        unsubscribeSse();
        unsubscribeSse = null;
    }
    stopLogPolling();
});

// 状态标签语义化颜色推导 (必须返回 primary/success/info/warning/danger 之一，杜绝空字符串 '')
const getStatusTagType = (status) => {
    switch (status) {
        case 'SUCCESS':
            return 'success';
        case 'PROCESSING':
            return 'primary';
        case 'UPLOADING':
        case 'EXTRACTING':
        case 'PENDING':
            return 'info';
        case 'FAILED':
            return 'danger';
        case 'CANCELED':
            return 'warning';
        default:
            return 'info';
    }
};

const getStatusText = (status) => {
    const map = {
        PENDING: '排队就绪',
        EXTRACTING: '解压相片中',
        UPLOADING: '上传引擎中',
        PROCESSING: '三维重建中',
        SUCCESS: '建模完成',
        FAILED: '建模失败',
        CANCELED: '已取消',
    };
    return map[status] || status;
};

const isWorking = (status) => {
    return status === 'PROCESSING' || status === 'UPLOADING' || status === 'EXTRACTING' || status === 'PENDING';
};

const formatTime = (timeStr) => {
    if (!timeStr) return '--';
    const d = new Date(timeStr);
    return `${d.getFullYear()}-${(d.getMonth() + 1).toString().padStart(2, '0')}-${d.getDate().toString().padStart(2, '0')} ${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
};

// ProTable 列配置
const columns = [
    { type: 'index', label: '序号', width: 60, align: 'center' },
    {
        prop: 'name',
        label: '任务名称',
        minWidth: 240,
        search: {
            el: 'input',
            order: 1,
            props: { placeholder: '请输入任务名称搜索' }
        }
    },
    {
        prop: 'flightId',
        label: '飞行架次',
        width: 160,
        search: {
            el: 'input',
            order: 2,
            props: { placeholder: '请输入架次编号' }
        }
    },
    {
        prop: 'photoCount',
        label: '照片数',
        width: 90,
        align: 'center'
    },
    {
        prop: 'status',
        label: '状态',
        width: 120,
        align: 'center',
        // 动态通用组件 el-tag 声明式配置
        component: 'el-tag',
        props: (row) => ({
            type: getStatusTagType(row.status),
            round: true
        }),
        formatter: (row) => getStatusText(row.status),
        search: {
            el: 'select',
            order: 3,
            options: [
                { label: '全部状态', value: '' },
                { label: '排队中', value: 'PENDING' },
                { label: '解压相片中', value: 'EXTRACTING' },
                { label: '上传引擎中', value: 'UPLOADING' },
                { label: '三维重建中', value: 'PROCESSING' },
                { label: '建模完成', value: 'SUCCESS' },
                { label: '建模失败', value: 'FAILED' },
                { label: '已取消', value: 'CANCELED' }
            ]
        }
    },
    {
        prop: 'progress',
        label: '重建进度与阶段',
        minWidth: 220
    },
    {
        prop: 'processingTime',
        label: '耗时(秒)',
        width: 100,
        align: 'center',
        formatter: (row) => (row.processingTime ? `${row.processingTime}s` : '--')
    },
    {
        prop: 'createdAt',
        label: '创建时间',
        width: 170,
        align: 'center',
        formatter: (row) => formatTime(row.createdAt)
    },
    {
        prop: 'operation',
        label: '操作',
        width: 410,
        fixed: 'right',
        align: 'center'
    }
];

// 接口请求适配器 (对接 ProTable request-api)
const fetchListApi = async (params) => {
    try {
        const query = {
            page: params.pageNum,
            pageSize: params.pageSize,
            name: params.name || undefined,
            flightId: params.flightId || undefined,
            status: params.status || undefined,
        };
        // 过滤空字段
        Object.keys(query).forEach((k) => {
            if (query[k] === '' || query[k] === undefined || query[k] === null) {
                delete query[k];
            }
        });

        const res = await getReconstructionList(query);
        const data = res?.data || res;
        const list = data?.list || [];
        const total = data?.total || 0;

        // 同步当前页任务状态至全局按需单例
        syncActiveTasks(list);

        return {
            data: {
                list,
                total,
            },
        };
    } catch (err) {
        console.error('获取实景三维列表失败:', err);
        return {
            data: {
                list: [],
                total: 0,
            },
        };
    }
};

// 触发 ProTable 刷新 (兼容弹窗新建、删除等操作的刷新调用)
const fetchList = () => {
    proTableRef.value?.getTableList();
};

// 处理来自服务端的实时推送事件（更新当前表格视图）
const handleRealtimeEvent = (payload) => {
    if (!payload || !payload.type) return;
    const { type, data } = payload;
    if (type === 'ping') return; // 心跳直接略过

    console.log(`[reconstructionList] 消费实时事件 [${type}]:`, data);
    const currentList = proTableRef.value?.tableData || [];

    if (type === 'task_created') {
        // 新任务被提交：局部静默重新拉取
        fetchList();
    } else if (type === 'task_updated') {
        // 进度或状态更新：原地响应式更新表格行，无页面刷新与抖动
        const target = currentList.find((t) => t.id === data.id);
        if (target) {
            if (data.status !== undefined) target.status = data.status;
            if (data.progress !== undefined) target.progress = data.progress;
            if (data.stage !== undefined) target.stage = data.stage;
            if (data.photoCount !== undefined) target.photoCount = data.photoCount;
            if (data.odmUuid !== undefined) target.odmUuid = data.odmUuid;
            if (data.artifacts !== undefined) target.artifacts = data.artifacts;
            if (data.terrainSlicing !== undefined) target.terrainSlicing = data.terrainSlicing;
        }
        // 如果当前正好在查看该任务的日志，也可同步更新标题与元数据
        if (activeTask.value && activeTask.value.id === data.id) {
            Object.assign(activeTask.value, data);
        }
    } else if (type === 'task_completed') {
        // 建模成功完成：就地更新表格，或静默刷新
        const target = currentList.find((t) => t.id === data.id);
        if (target) {
            Object.assign(target, data);
        } else {
            fetchList();
        }
    } else if (type === 'task_failed') {
        // 建模失败或中断：就地更新状态
        const target = currentList.find((t) => t.id === data.id);
        if (target) {
            if (data.status !== undefined) target.status = data.status;
            if (data.stage !== undefined) target.stage = data.stage;
            if (data.errorMessage !== undefined) target.errorMessage = data.errorMessage;
        }
    } else if (type === 'task_deleted') {
        // 任务被删除：局部静默刷新
        fetchList();
    }
};

const applyPreset = (presetKey) => {
    const preset = ODM_PRESETS[presetKey];
    if (!preset) return;
    engineOptionSchema.value.forEach((item) => {
        odmOptionValues[item.name] = item.defaultValue;
    });
    Object.entries(preset).forEach(([k, v]) => {
        odmOptionValues[k] = v;
    });
    form.quality = preset['feature-quality'] || 'low';
    form.withDem = Boolean(preset.dsm || preset.dtm);
};

const handleBasicDemChange = (val) => {
    const checked = Boolean(val);
    odmOptionValues.dsm = checked;
    odmOptionValues.dtm = checked;
    if (checked) {
        odmOptionValues['pc-classify'] = true;
    }
};

const handleAdvancedOptionEdited = () => {
    if (odmOptionValues['feature-quality']) {
        form.quality = odmOptionValues['feature-quality'];
    }
    form.withDem = Boolean(odmOptionValues.dsm || odmOptionValues.dtm);
};

const resetAdvancedToPreset = () => {
    const target = ODM_PRESETS[form.presetKey] ? form.presetKey : 'fast';
    form.presetKey = target;
    applyPreset(target);
};

const loadEngineOptions = async (forceRefresh = false) => {
    if (engineOptionSchema.value.length > 0 && !forceRefresh) return;
    engineOptionsLoading.value = true;
    try {
        const res = await getReconstructionEngineOptions(forceRefresh);
        const data = res?.data || res;
        engineOptionsSource.value = data?.source || 'fallback';
        engineOptionGroups.value = data?.groups || [];
        engineOptionSchema.value = data?.options || [];
        if (forceRefresh || Object.keys(odmOptionValues).length === 0) {
            applyPreset(ODM_PRESETS[form.presetKey] ? form.presetKey : 'fast');
        }
    } catch (err) {
        console.warn('获取 NodeODM 引擎参数失败:', err);
    } finally {
        engineOptionsLoading.value = false;
    }
};

// 新建弹窗操作
const openCreateDialog = async () => {
    form.name = '';
    form.flightId = '';
    form.presetKey = 'fast';
    selectedFile.value = null;
    uploadProgress.value = 0;
    advancedDrawerVisible.value = false;
    optionSearchKeyword.value = '';
    onlyShowModified.value = false;
    activeOptionGroup.value = 'all';
    uploadRef.value?.clearFiles();
    createDialogVisible.value = true;
    await loadEngineOptions(false);
    applyPreset('fast');
};

const openOptionsSnapshotDialog = async (row) => {
    snapshotTask.value = row;
    optionsSnapshotVisible.value = true;
    await loadEngineOptions(false);
};

const openChineseReport = (row) => {
    if (!row?.id) return;
    const routeData = router.resolve({
        path: '/reconstruction-report',
        query: {
            id: row.id,
        },
    });
    window.open(routeData.href, '_blank');
};

const handleFileSelected = (uploadFile) => {
    selectedFile.value = uploadFile.raw;
    if (!form.name && uploadFile.name) {
        form.name = uploadFile.name.replace(/\.zip$/i, '');
    }
};

const submitCreateTask = async () => {
    if (submitting.value) return;
    if (!selectedFile.value) {
        ElMessage.warning('请选择航拍相片 ZIP 文件');
        return;
    }

    submitting.value = true;
    uploadProgress.value = 1;

    try {
        const odmPayload = {};
        const baselineKeepKeys = new Set([
            '3d-tiles',
            'use-exif',
            'feature-quality',
            'pc-quality',
            'mesh-octree-depth',
            'skip-orthophoto',
            'dsm',
            'dtm',
        ]);
        engineOptionSchema.value.forEach((item) => {
            const val = odmOptionValues[item.name];
            if (val === undefined || val === null || val === '') return;
            if (val !== item.defaultValue || baselineKeepKeys.has(item.name)) {
                odmPayload[item.name] = val;
            }
        });

        const fd = new FormData();
        fd.append('file', selectedFile.value);
        fd.append('name', form.name || selectedFile.value.name.replace(/\.zip$/i, ''));
        if (form.flightId) fd.append('flightId', form.flightId);
        fd.append('quality', form.quality);
        fd.append('withDem', String(Boolean(form.withDem)));
        fd.append('odmOptions', JSON.stringify(odmPayload));

        const res = await uploadReconstructionZip(fd, (percent) => {
            uploadProgress.value = percent;
        });

        const taskData = res?.data || res;
        if (taskData?.id) {
            // 标记新任务诞生，通知单例保持活跃
            notifyTaskCreated(taskData.id);
        }

        ElMessage.success('实景建模任务已创建并启动！');
        createDialogVisible.value = false;
        fetchList();
    } catch (err) {
        ElMessage.error(`提交失败: ${err.message || '网络异常'}`);
    } finally {
        submitting.value = false;
    }
};

// 判断任务是否具备可查看的二维 TMS 瓦片
const hasAny2DTiles = (row) => {
    if (!row?.odmUuid) return false;
    if (row.artifacts) {
        return Boolean(row.artifacts.orthophotoTiles || row.artifacts.dsmTiles || row.artifacts.dtmTiles);
    }
    return true;
};

// 跳转到 Cesium 全景漫游 / 二维瓦片 / 本地地形查看 (在新标签页打开，保持列表状态)
// type: model / pointcloud / gltf / ortho_tiles / dsm_tiles / dtm_tiles / ortho_terrain_dtm / ortho_terrain_dsm
const flyToCesiumViewer = async (row, type = 'model') => {
    if (type === 'generate_terrain') {
        const loadingMsg = ElMessage({
            message: '正在后台调用 Quantized-Mesh 切出本地 DTM/DSM 地形瓦片（约 10~30 秒）...',
            type: 'info',
            duration: 0,
        });
        try {
            const res = await generateReconstructionTerrain(row.id, false);
            const data = res?.data || res;
            if (data?.artifacts) {
                row.artifacts = data.artifacts;
            } else {
                fetchList();
            }
            ElMessage.success('本地 DTM / DSM 地形瓦片已切出，可在「二维瓦片」中直接加载！');
        } catch (err) {
            ElMessage.error(`地形切片失败: ${err?.message || '请检查后端 Docker 服务'}`);
        } finally {
            loadingMsg.close();
        }
        return;
    }

    const base = row.odmUuid ? `/api/models/${row.odmUuid}` : '';
    let resolvedType = type;
    let terrainMode = '';
    if (type === 'ortho_terrain_dtm') {
        resolvedType = 'ortho_tiles';
        terrainMode = 'dtm';
    } else if (type === 'ortho_terrain_dsm') {
        resolvedType = 'ortho_tiles';
        terrainMode = 'dsm';
    }

    const urls = {
        model: row.artifacts?.modelTiles || row.tilesetUrl || (base ? `${base}/3d_tiles/model/tileset.json` : ''),
        pointcloud: row.artifacts?.pointcloudTiles || (base ? `${base}/3d_tiles/pointcloud/tileset.json` : ''),
        gltf: row.artifacts?.glb || (base ? `${base}/odm_texturing/odm_textured_model_geo.glb` : ''),
        ortho_tiles: row.artifacts?.orthophotoTiles || (base ? `${base}/orthophoto_tiles` : ''),
        dsm_tiles: row.artifacts?.dsmTiles || (base ? `${base}/dsm_tiles` : ''),
        dtm_tiles: row.artifacts?.dtmTiles || (base ? `${base}/dtm_tiles` : ''),
    };
    const modelUrl = urls[resolvedType];
    if (!modelUrl) {
        ElMessage.warning('该任务缺少对应的成果文件');
        return;
    }
    const routeData = router.resolve({
        path: '/newcesium',
        query: {
            modelUrl,
            modelType: resolvedType,
            terrain: terrainMode || undefined,
            modelName: row.name,
            odmUuid: row.odmUuid || '',
            taskId: row.id || '',
            token: sessionStorage.getItem('token') || '',
        },
    });
    window.open(routeData.href, '_blank');
};

// 打开边飞边建流式仿真演示 (新标签页)
const openRealtimeDemo = () => {
    const routeData = router.resolve({
        path: '/realtime-fly-demo',
    });
    window.open(routeData.href, '_blank');
};

// 日志操作
const openLogsDialog = (row) => {
    activeTask.value = row;
    logsDialogVisible.value = true;
    fetchLogs(row.id);
    startLogPolling(row.id);
};

const fetchLogs = async (taskId) => {
    if (!taskId) return;
    try {
        const res = await getReconstructionLogs(taskId, 80);
        const data = res?.data || res;
        logLines.value = data?.logs || [];
        nextTick(() => {
            if (logContainerRef.value) {
                logContainerRef.value.scrollTop = logContainerRef.value.scrollHeight;
            }
        });
    } catch (e) {
        console.warn('获取日志失败:', e);
    }
};

const startLogPolling = (taskId) => {
    stopLogPolling();
    logPollTimer = setInterval(() => {
        if (autoRefreshLogs.value && logsDialogVisible.value) {
            fetchLogs(taskId);
        }
    }, 3000);
};

const stopLogPolling = () => {
    if (logPollTimer) {
        clearInterval(logPollTimer);
        logPollTimer = null;
    }
};

// 中止任务
const handleCancel = (id) => {
    ElMessageBox.confirm('确认强行中止正在执行的建模任务？', '操作确认', {
        type: 'warning',
        confirmButtonText: '确定中止',
        cancelButtonText: '取消',
    }).then(async () => {
        try {
            await cancelReconstructionTask(id);
            ElMessage.info('已发送中止指令');
            fetchList();
        } catch (err) {
            ElMessage.error(`中止失败: ${err.message}`);
        }
    });
};

// 删除任务
const handleDelete = (id) => {
    ElMessageBox.confirm('确认彻底删除该任务及其所有三维成果？', '警告', {
        type: 'error',
        confirmButtonText: '确定删除',
        cancelButtonText: '取消',
    }).then(async () => {
        try {
            await deleteReconstructionTask(id);
            ElMessage.success('任务已删除');
            fetchList();
        } catch (err) {
            ElMessage.error(`删除失败: ${err.message}`);
        }
    });
};

const getLogLineClass = (line) => {
    if (/\[ERROR\]|error|failed/i.test(line)) return 'line-error';
    if (/\[WARNING\]|warn/i.test(line)) return 'line-warn';
    if (/\[INFO\]|success/i.test(line)) return 'line-info';
    return '';
};
</script>

<style scoped>
.reconstruction-container {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    box-sizing: border-box;
}

.task-name-text {
    font-weight: 500;
    font-size: 14px;
    line-height: 1.4;
    color: var(--el-text-color-primary);
}

.sub-id-text {
    font-size: 12px;
    margin-top: 2px;
    color: var(--el-text-color-secondary);
}

.sub-placeholder-text {
    font-size: 12px;
    color: var(--el-text-color-secondary);
}

.progress-info-row {
    display: flex;
    justify-content: space-between;
    font-size: 12px;
    margin-bottom: 4px;
}

.stage-text {
    color: var(--el-color-primary);
    font-weight: 500;
}

.status-ready-text {
    font-size: 12px;
    color: var(--el-color-success);
    font-weight: 500;
}

.status-success-block {
    display: flex;
    flex-direction: column;
    gap: 2px;
}

.terrain-slicing-hint {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 11px;
    color: var(--el-color-primary);
}

.terrain-ready-hint {
    font-size: 11px;
    color: var(--el-text-color-secondary);
}

.status-failed-text {
    font-size: 12px;
    color: var(--el-color-danger);
}

.upload-progress-box {
    padding: 8px 16px;
}

.logs-header-meta {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 12px;
    color: var(--el-text-color-secondary);
    margin-bottom: 8px;
}

.logs-header-actions {
    display: flex;
    align-items: center;
    gap: 8px;
}

.empty-logs {
    color: var(--el-text-color-placeholder);
    text-align: center;
    padding: 32px 0;
}

/* 终端日志自适应主题查看器：严格使用 Element Plus 官方设计令牌 */
.terminal-log-viewer {
    background-color: var(--el-fill-color-darker);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 6px;
    padding: 12px;
    height: 480px;
    overflow-y: auto;
    font-family: 'Fira Code', Consolas, Monaco, monospace;
    font-size: 12px;
    line-height: 1.6;
}

.terminal-row {
    display: flex;
    gap: 10px;
    word-break: break-all;
    white-space: pre-wrap;
}

.row-num {
    color: var(--el-text-color-secondary);
    user-select: none;
    min-width: 28px;
    text-align: right;
}

.row-content {
    color: var(--el-text-color-regular);
}

.line-error .row-content {
    color: var(--el-color-danger);
    font-weight: 600;
}

.line-warn .row-content {
    color: var(--el-color-warning);
}

.line-info .row-content {
    color: var(--el-color-success);
}

/* SSE 实时推送状态指示徽章 */
.sse-indicator {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 10px;
    border-radius: 14px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
    background-color: var(--el-fill-color-light);
    border: 1px solid var(--el-border-color-lighter);
    margin-right: 8px;
    user-select: none;
    transition: all 0.3s ease;
}

.sse-indicator.connected {
    color: var(--el-color-success);
    background-color: var(--el-color-success-light-9);
    border-color: var(--el-color-success-light-5);
}

.sse-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background-color: var(--el-color-info);
    display: inline-block;
    transition: all 0.3s ease;
}

.sse-indicator.connected .sse-dot {
    background-color: var(--el-color-success);
    box-shadow: 0 0 6px var(--el-color-success);
    animation: ssePulse 2s infinite ease-in-out;
}

@keyframes ssePulse {
    0%, 100% {
        opacity: 1;
        transform: scale(1);
    }
    50% {
        opacity: 0.4;
        transform: scale(0.85);
    }
}

.form-hint-text {
    font-size: 12px;
    color: var(--el-text-color-secondary);
    margin-top: 6px;
    line-height: 1.45;
}

.quick-switch-row {
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
    align-items: center;
}

.preset-row-wrap {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
}

.preset-diff-badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
}

.advanced-entry-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
}

.odm-drawer-body {
    display: flex;
    flex-direction: column;
    height: 100%;
}

.odm-drawer-preset-tip {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 12px;
    margin-bottom: 10px;
    border-radius: 6px;
    background-color: var(--el-fill-color-light);
    font-size: 12px;
    color: var(--el-text-color-regular);
}

.odm-drawer-footer {
    display: flex;
    justify-content: flex-end;
    gap: 10px;
}

.odm-toolbar {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 8px;
    flex-wrap: wrap;
}

.odm-search-input {
    flex: 1;
    min-width: 210px;
}

.odm-group-tabs :deep(.el-tabs__header) {
    margin-bottom: 8px;
}

.odm-options-scroll {
    max-height: 290px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-right: 4px;
}

.odm-drawer-scroll {
    flex: 1;
    max-height: none;
}

.odm-empty-hint {
    text-align: center;
    padding: 24px 0;
    font-size: 12px;
    color: var(--el-text-color-placeholder);
}

.odm-option-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    padding: 8px 10px;
    border-radius: 6px;
    border: 1px solid var(--el-border-color-lighter);
    background-color: var(--el-bg-color);
    transition: border-color 0.2s ease, background-color 0.2s ease;
}

.odm-option-row.is-modified {
    border-color: var(--el-color-primary-light-5);
    background-color: var(--el-color-primary-light-9);
}

.odm-option-meta {
    flex: 1;
    min-width: 0;
}

.odm-option-title-line {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
}

.odm-option-label {
    font-size: 13px;
    font-weight: 500;
    color: var(--el-text-color-primary);
}

.odm-option-key {
    font-size: 11px;
    padding: 1px 6px;
    border-radius: 4px;
    background-color: var(--el-fill-color);
    color: var(--el-text-color-secondary);
}

.odm-help-icon {
    color: var(--el-text-color-placeholder);
    cursor: help;
    font-size: 14px;
}

.odm-option-desc {
    margin-top: 3px;
    font-size: 12px;
    line-height: 1.4;
    color: var(--el-text-color-secondary);
}

.odm-option-control {
    flex-shrink: 0;
}
</style>
