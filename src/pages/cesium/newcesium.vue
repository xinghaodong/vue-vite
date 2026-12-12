<template>
    <div style="width: 100%; height: 100%; display: flex; position: relative">
        <div id="cesiumContainer1"></div>

        <!-- 实景三维 / 二维瓦片漫游状态工具栏 -->
        <div v-if="isModelPreviewMode" class="model-preview-toolbar">
            <div class="model-preview-title">
                <span class="model-badge" :class="{ 'is-2d': is2DTileMode }">
                    {{ is2DTileMode ? '二维瓦片' : '实景三维' }}
                </span>
                <el-select
                    v-if="completedTaskList.length > 0"
                    :model-value="activeOdmUuid"
                    size="small"
                    filterable
                    placeholder="切换测区任务"
                    style="width: 190px"
                    @change="handleSwitchPreviewTask"
                >
                    <el-option
                        v-for="t in completedTaskList"
                        :key="t.odmUuid"
                        :label="t.name"
                        :value="t.odmUuid"
                    />
                </el-select>
                <span v-else class="model-name" :title="currentModelName">{{ currentModelName }}</span>
                <span v-if="currentTypeLabel" class="model-sub-type">{{ currentTypeLabel }}</span>
            </div>
            <div class="model-preview-actions">
                <el-button size="small" type="primary" :icon="Aim" @click="refocusModel">
                    {{ hasAnyLoaded3DModel ? '聚焦模型' : '聚焦范围' }}
                </el-button>
                <el-popover
                    v-if="hasOverlayPanel"
                    placement="bottom-start"
                    :width="340"
                    trigger="click"
                >
                    <template #reference>
                        <el-button size="small" type="success" plain :icon="Operation">
                            图层叠加
                        </el-button>
                    </template>
                    <div class="overlay-layer-panel">
                        <div v-if="modelOverlayList.length > 0" class="overlay-group-block">
                            <div class="overlay-panel-title">三维实景成果叠加</div>
                            <div
                                v-for="m in modelOverlayList"
                                :key="m.key"
                                class="overlay-layer-item"
                            >
                                <div class="overlay-item-row">
                                    <span class="overlay-item-label">{{ m.label }}</span>
                                    <el-switch
                                        :model-value="m.enabled"
                                        :disabled="!m.url || m.loading"
                                        size="small"
                                        @change="(val) => toggle3DOverlay(m.key, val)"
                                    />
                                </div>
                            </div>
                            <div v-if="hasAnyLoaded3DModel" class="overlay-layer-item">
                                <div class="overlay-item-row">
                                    <span class="slider-label">三维模型高度微调 ({{ modelHeightOffset >= 0 ? '+' : '' }}{{ modelHeightOffset.toFixed(1) }}m)</span>
                                    <el-button link type="primary" size="small" @click="resetModelHeightOffset">
                                        贴地归零
                                    </el-button>
                                </div>
                                <el-slider
                                    v-model="modelHeightOffset"
                                    :min="-20"
                                    :max="200"
                                    :step="0.2"
                                    size="small"
                                    @input="handleModelHeightOffsetChange"
                                />
                            </div>
                        </div>

                        <div v-if="tmsOverlayList.length > 0" class="overlay-group-block">
                            <div class="overlay-panel-title">二维地图瓦片叠加</div>
                            <div
                                v-for="item in tmsOverlayList"
                                :key="item.key"
                                class="overlay-layer-item"
                            >
                                <div class="overlay-item-row">
                                    <span class="overlay-item-label">{{ item.label }}</span>
                                    <el-switch
                                        :model-value="item.enabled"
                                        :disabled="!item.url || item.loading"
                                        size="small"
                                        @change="(val) => toggleTmsOverlay(item.key, val)"
                                    />
                                </div>
                                <div v-if="item.enabled" class="overlay-slider-row">
                                    <span class="slider-label">透明度</span>
                                    <el-slider
                                        :model-value="Math.round(item.alpha * 100)"
                                        :min="10"
                                        :max="100"
                                        :step="5"
                                        size="small"
                                        @input="(val) => changeTmsOverlayAlpha(item.key, val)"
                                    />
                                </div>
                            </div>
                        </div>

                        <div v-if="terrainState.dtmUrl || terrainState.dsmUrl" class="overlay-layer-item overlay-shots-item">
                            <div class="overlay-item-row">
                                <span class="overlay-item-label">局部高精三维地形</span>
                                <span v-if="terrainState.loading" class="slider-label">切换中...</span>
                            </div>
                            <el-radio-group
                                :model-value="terrainState.mode"
                                :disabled="terrainState.loading"
                                size="small"
                                class="terrain-radio-group"
                                @change="switchTerrainMode"
                            >
                                <el-radio-button value="world">全球</el-radio-button>
                                <el-radio-button v-if="terrainState.dtmUrl" value="dtm">裸地 (DTM)</el-radio-button>
                                <el-radio-button v-if="terrainState.dsmUrl" value="dsm">表面 (DSM)</el-radio-button>
                            </el-radio-group>
                        </div>
                        <div v-if="shotsLayerState.url" class="overlay-layer-item overlay-shots-item">
                            <div class="overlay-item-row">
                                <span class="overlay-item-label">航拍相机点位与轨迹</span>
                                <el-switch
                                    :model-value="shotsLayerState.enabled"
                                    :disabled="shotsLayerState.loading"
                                    size="small"
                                    @change="toggleShotsOverlay"
                                />
                            </div>
                        </div>
                    </div>
                </el-popover>
                <el-button size="small" :icon="Refresh" @click="reloadModel">
                    重载
                </el-button>
            </div>
        </div>

        <!-- 底部高程与相机状态信息栏 -->
        <div class="altitude-info-bar">
            <div class="altitude-info-item">
                <span class="altitude-info-label">经度</span>
                <span class="altitude-info-value">{{ cursorLon }}</span>
            </div>
            <div class="altitude-info-divider"></div>
            <div class="altitude-info-item">
                <span class="altitude-info-label">纬度</span>
                <span class="altitude-info-value">{{ cursorLat }}</span>
            </div>
            <div class="altitude-info-divider"></div>
            <div class="altitude-info-item">
                <span class="altitude-info-label">相机高度</span>
                <span class="altitude-info-value">{{ cameraHeight }} m</span>
            </div>
            <div class="altitude-info-divider"></div>
            <div class="altitude-info-item">
                <span class="altitude-info-label">HAE (椭球高)</span>
                <span class="altitude-info-value hae">{{ cursorHAE }} m</span>
            </div>
            <div class="altitude-info-divider"></div>
            <div class="altitude-info-item">
                <span class="altitude-info-label">ASL (正高海拔)</span>
                <span class="altitude-info-value asl">{{ cursorASL }} m</span>
            </div>
            <template v-if="demHoverEnabled">
                <div class="altitude-info-divider"></div>
                <div class="altitude-info-item">
                    <span class="altitude-info-label">地面 (DTM)</span>
                    <span class="altitude-info-value dtm">{{ cursorDtm }}</span>
                </div>
                <div class="altitude-info-divider"></div>
                <div class="altitude-info-item">
                    <span class="altitude-info-label">表面 (DSM)</span>
                    <span class="altitude-info-value dsm">{{ cursorDsm }}</span>
                </div>
                <div class="altitude-info-divider"></div>
                <div class="altitude-info-item">
                    <span class="altitude-info-label">地物净高</span>
                    <span class="altitude-info-value nhm">{{ cursorNetHeight }}</span>
                </div>
            </template>
            <div class="altitude-info-divider"></div>
            <div class="altitude-info-item">
                <span class="altitude-info-label">俯仰 / 偏航</span>
                <span class="altitude-info-value">{{ cameraPitch }}° / {{ cameraHeading }}°</span>
            </div>
        </div>

    </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, onUnmounted, getCurrentInstance, watch, onBeforeUnmount } from 'vue';
import { ElMessage } from 'element-plus';
import { Aim, Refresh, Back, Operation } from '@element-plus/icons-vue';
import * as Cesium from 'cesium';
import 'cesium/Build/Cesium/Widgets/widgets.css';
import { createDroneFrustum, calculateRouteInfo } from '@/assets/js/common';
import droneImage from '@/assets/5cb4d4a54db5bef6.gltf';
import { useRoute } from 'vue-router';
import { settings } from 'nprogress';
import { useCesiumViewer } from '@/composables/useCesiumViewer';
import { useCesiumModels } from '@/composables/useCesiumModels';
import { sampleReconstructionDem, getReconstructionList } from '@/api/reconstruction';

const { proxy } = getCurrentInstance();
const route = useRoute();
const { idkey } = route.query;

// 配置Cesium基础URL
window.CESIUM_BASE_URL = './Cesium';

// 使用封装的 useCesiumViewer composable 统一管控地图实例、全球地形、影像与坐标测量
const {
    viewer,
    worldTerrain,
    cursorLon,
    cursorLat,
    cameraHeight,
    cursorHAE,
    cursorASL,
    cameraPitch,
    cameraHeading,
    initCesium,
} = useCesiumViewer('cesiumContainer1');

// 使用实景三维、二维瓦片、本地地形与航拍点位管控 composable
const {
    loadedTilesets,
    loadModel,
    unloadModel,
    unloadAllModels,
    flyToModel,
    reapplyAllModelsHeightOffset,
    loadTmsLayer,
    flyToTmsLayer,
    setTmsLayerAlpha,
    setTmsLayerVisible,
    unloadTmsLayer,
    unloadAllTmsLayers,
    loadShotsLayer,
    unloadShotsLayer,
    applyLocalTerrain,
    restoreWorldTerrain,
} = useCesiumModels();

// 陀螺仪所需数据
const currentPitch = ref(0);
const currentRoll = ref(0);
const gyroUpdateInterval = ref(null);
const ruleFormRef = ref(null);
const rules = {
    name: [
        {
            required: true,
            message: '请输入航线名称',
            trigger: 'blur',
        },
    ],
    status: [
        {
            required: true,
            message: '请选择航线状态',
            trigger: 'change',
        },
    ],
};

// 实景三维 / 二维瓦片漫游相关状态
const TMS_LAYER_TYPES = ['ortho_tiles', 'dsm_tiles', 'dtm_tiles'];
const isTmsType = (type) => TMS_LAYER_TYPES.includes(type);

const isModelPreviewMode = ref(Boolean(route.query.modelUrl || route.query.odmUuid));
const currentModelName = ref(decodeURIComponent(route.query.modelName || '实景三维模型'));
// 成果类型：model = 3D Tiles 倾斜模型，pointcloud = 三维点云，gltf = 带纹理单体模型，
//          ortho_tiles = 二维正射瓦片，dsm_tiles = DSM 高程瓦片，dtm_tiles = DTM 高程瓦片
const currentModelType = ref(route.query.modelType || 'model');
const is2DTileMode = computed(() => isTmsType(currentModelType.value));

const MODEL_TYPE_LABELS = {
    model: '倾斜模型',
    pointcloud: '三维点云',
    gltf: '带纹理模型',
    ortho_tiles: '二维正射瓦片',
    dsm_tiles: 'DSM 高程着色',
    dtm_tiles: 'DTM 裸地着色',
};
const currentTypeLabel = computed(() => MODEL_TYPE_LABELS[currentModelType.value] || '');

// 将 /api/... 相对路径解析为实际可访问的后端静态地址（兼容开发与生产环境）
const resolveAssetUrl = (url) => {
    if (!url) return '';
    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    const proxyBase = import.meta.env.VITE_PROXY_DOMAIN || '';
    if (proxyBase && /^https?:\/\//.test(proxyBase)) {
        const origin = proxyBase.replace(/\/api\/?$/, '');
        return `${origin}${url.startsWith('/') ? url : `/${url}`}`;
    }
    return url;
};

const extractOdmUuidFromUrl = (url) => {
    if (!url || typeof url !== 'string') return '';
    const match = url.match(/\/models\/([^/?#]+)\//);
    return match ? decodeURIComponent(match[1]) : '';
};

const tmsOverlayState = reactive({
    ortho_tiles: { key: 'ortho_tiles', label: '二维正射瓦片 (DOM)', dir: 'orthophoto_tiles', url: '', enabled: false, alpha: 1.0, loading: false },
    dsm_tiles: { key: 'dsm_tiles', label: '表面高程着色 (DSM)', dir: 'dsm_tiles', url: '', enabled: false, alpha: 0.7, loading: false },
    dtm_tiles: { key: 'dtm_tiles', label: '裸地高程着色 (DTM)', dir: 'dtm_tiles', url: '', enabled: false, alpha: 0.7, loading: false },
});

const shotsLayerState = reactive({
    url: '',
    enabled: false,
    loading: false,
});

const terrainState = reactive({
    mode: 'world', // world | dtm | dsm
    dtmUrl: '',
    dsmUrl: '',
    dtmExtentUrl: '',
    dsmExtentUrl: '',
    demBounds: null, // [west, south, east, north] 用于剪枝测区外无效高程采样请求
    loading: false,
});

const activeOdmUuid = ref('');
const demHoverEnabled = ref(false);
const cursorDtm = ref('--');
const cursorDsm = ref('--');
const cursorNetHeight = ref('--');

const MODEL_LAYER_TYPES = ['model', 'pointcloud', 'gltf'];
const modelOverlayState = reactive({
    model: { key: 'model', label: '倾斜三维模型 (3D Tiles)', url: '', enabled: false, loading: false },
    pointcloud: { key: 'pointcloud', label: '三维点云 (PointCloud)', url: '', enabled: false, loading: false },
    gltf: { key: 'gltf', label: '带纹理单体模型 (glTF)', url: '', enabled: false, loading: false },
});

const modelHeightOffset = ref(0);
const completedTaskList = ref([]);

const modelOverlayList = computed(() =>
    MODEL_LAYER_TYPES.map((k) => modelOverlayState[k]).filter((item) => Boolean(item.url))
);
const hasAnyLoaded3DModel = computed(() => Object.keys(loadedTilesets.value).length > 0);

const tmsOverlayList = computed(() =>
    TMS_LAYER_TYPES.map((k) => tmsOverlayState[k]).filter((item) => Boolean(item.url))
);
const hasOverlayPanel = computed(
    () =>
        modelOverlayList.value.length > 0 ||
        tmsOverlayList.value.length > 0 ||
        Boolean(terrainState.dtmUrl || terrainState.dsmUrl) ||
        Boolean(shotsLayerState.url)
);

/**
 * 拉取已完成建模任务列表，支持在 Cesium 视窗内直接切换不同测区叠加查看
 */
const loadCompletedTaskOptions = async () => {
    try {
        const res = await getReconstructionList({ status: 'SUCCESS', page: 1, pageSize: 50 });
        const data = res?.data || res;
        const list = Array.isArray(data?.list) ? data.list : [];
        completedTaskList.value = list.filter((item) => item?.odmUuid);
    } catch {
        // 静默回退为显示当前名称
    }
};

const handleSwitchPreviewTask = async (nextUuid) => {
    const task = completedTaskList.value.find((t) => t.odmUuid === nextUuid);
    if (!task) return;
    const targetUrl =
        task.artifacts?.modelTiles ||
        task.tilesetUrl ||
        task.artifacts?.orthophotoTiles ||
        `/api/models/${task.odmUuid}/3d_tiles/model/tileset.json`;
    const targetType =
        task.artifacts?.modelTiles || task.tilesetUrl ? 'model' : 'ortho_tiles';
    await handleLoadReconstructionTileset({
        name: task.name,
        url: targetUrl,
        type: targetType,
        odmUuid: task.odmUuid,
        terrain: terrainState.mode === 'dtm' || terrainState.mode === 'dsm' ? terrainState.mode : '',
    });
};

/**
 * 探测同任务关联的二维瓦片、Quantized-Mesh 本地地形与航拍点位资源
 */
const discoverTaskOverlayAssets = async (odmUuid, primaryType, primaryUrl) => {
    if (!odmUuid && !primaryUrl) return;
    const uuid = odmUuid || extractOdmUuidFromUrl(primaryUrl);
    if (!uuid) return;
    activeOdmUuid.value = uuid;

    const base = `/api/models/${encodeURIComponent(uuid)}`;
    const probeExists = async (relPath) => {
        try {
            const res = await fetch(resolveAssetUrl(relPath), { method: 'HEAD' });
            return res.ok;
        } catch {
            return false;
        }
    };

    const [
        hasModel3d,
        hasPointcloud3d,
        hasGlb3d,
        hasOrtho,
        hasDsmTiles,
        hasDtmTiles,
        hasShots,
        hasTerrainDtm,
        hasTerrainDsm,
        hasRawDtm,
        hasRawDsm,
    ] = await Promise.all([
        primaryType === 'model' ? Promise.resolve(true) : probeExists(`${base}/3d_tiles/model/tileset.json`),
        primaryType === 'pointcloud' ? Promise.resolve(true) : probeExists(`${base}/3d_tiles/pointcloud/tileset.json`),
        primaryType === 'gltf' ? Promise.resolve(true) : probeExists(`${base}/odm_texturing/odm_textured_model_geo.glb`),
        primaryType === 'ortho_tiles' ? Promise.resolve(true) : probeExists(`${base}/orthophoto_tiles/tilemapresource.xml`),
        primaryType === 'dsm_tiles' ? Promise.resolve(true) : probeExists(`${base}/dsm_tiles/tilemapresource.xml`),
        primaryType === 'dtm_tiles' ? Promise.resolve(true) : probeExists(`${base}/dtm_tiles/tilemapresource.xml`),
        probeExists(`${base}/odm_report/shots.geojson`),
        probeExists(`${base}/terrain_tiles/dtm/layer.json`),
        probeExists(`${base}/terrain_tiles/dsm/layer.json`),
        probeExists(`${base}/odm_dem/dtm.tif`),
        probeExists(`${base}/odm_dem/dsm.tif`),
    ]);

    modelOverlayState.model.url = hasModel3d ? resolveAssetUrl(`${base}/3d_tiles/model/tileset.json`) : '';
    modelOverlayState.pointcloud.url = hasPointcloud3d ? resolveAssetUrl(`${base}/3d_tiles/pointcloud/tileset.json`) : '';
    modelOverlayState.gltf.url = hasGlb3d ? resolveAssetUrl(`${base}/odm_texturing/odm_textured_model_geo.glb`) : '';

    tmsOverlayState.ortho_tiles.url = hasOrtho ? resolveAssetUrl(`${base}/orthophoto_tiles`) : '';
    tmsOverlayState.dsm_tiles.url = hasDsmTiles ? resolveAssetUrl(`${base}/dsm_tiles`) : '';
    tmsOverlayState.dtm_tiles.url = hasDtmTiles ? resolveAssetUrl(`${base}/dtm_tiles`) : '';
    shotsLayerState.url = hasShots ? resolveAssetUrl(`${base}/odm_report/shots.geojson`) : '';

    terrainState.dtmUrl = hasTerrainDtm ? resolveAssetUrl(`${base}/terrain_tiles/dtm`) : '';
    terrainState.dsmUrl = hasTerrainDsm ? resolveAssetUrl(`${base}/terrain_tiles/dsm`) : '';
    terrainState.dtmExtentUrl = hasTerrainDtm ? resolveAssetUrl(`${base}/terrain_tiles/dtm/extent.json`) : '';
    terrainState.dsmExtentUrl = hasTerrainDsm ? resolveAssetUrl(`${base}/terrain_tiles/dsm/extent.json`) : '';
    demHoverEnabled.value = Boolean(hasRawDtm || hasRawDsm);

    // 预加载本地范围用于悬停查询剪枝
    const extentUrl = terrainState.dtmExtentUrl || terrainState.dsmExtentUrl;
    if (extentUrl) {
        try {
            const res = await fetch(extentUrl);
            if (res.ok) {
                const ext = await res.json();
                if (Array.isArray(ext?.rawBounds || ext?.bounds)) {
                    terrainState.demBounds = ext.rawBounds || ext.bounds;
                }
            }
        } catch {}
    }
};

const switchTerrainMode = async (mode) => {
    if (!viewer.value) return;
    terrainState.loading = true;
    try {
        if (mode === 'world') {
            restoreWorldTerrain(viewer.value, worldTerrain.value);
            terrainState.mode = 'world';
            await reapplyAllModelsHeightOffset(viewer.value, modelHeightOffset.value);
            return;
        }

        const terrainUrl = mode === 'dtm' ? terrainState.dtmUrl : terrainState.dsmUrl;
        const extentUrl = mode === 'dtm' ? terrainState.dtmExtentUrl : terrainState.dsmExtentUrl;
        if (!terrainUrl) {
            ElMessage.warning(`该任务尚未生成 ${mode.toUpperCase()} 本地地形瓦片`);
            return;
        }

        const meta = await applyLocalTerrain(viewer.value, worldTerrain.value, terrainUrl, extentUrl);
        if (meta?.rawBounds || meta?.bounds) {
            terrainState.demBounds = meta.rawBounds || meta.bounds;
        }
        terrainState.mode = mode;
        await reapplyAllModelsHeightOffset(viewer.value, modelHeightOffset.value);
        ElMessage.success(`已切换为本地 ${mode === 'dtm' ? '裸地真地形 (DTM)' : '表面起伏地形 (DSM)'}`);
    } catch (err) {
        ElMessage.error(`加载本地地形失败: ${err?.message || err}`);
    } finally {
        terrainState.loading = false;
    }
};

const toggle3DOverlay = async (modelKey, checked) => {
    const item = modelOverlayState[modelKey];
    if (!item || !viewer.value || !item.url) return;

    item.loading = true;
    try {
        if (checked) {
            const extraOptions = {};
            if (modelKey === 'gltf') {
                const modelMatrix = await resolveGltfModelMatrix(item.url);
                if (modelMatrix) extraOptions.modelMatrix = modelMatrix;
            }
            await loadModel(
                viewer.value,
                {
                    id: modelKey,
                    name: item.label,
                    url: item.url,
                    type: modelKey,
                    heightOffset: modelHeightOffset.value,
                },
                extraOptions
            );
            item.enabled = true;
        } else {
            unloadModel(viewer.value, modelKey);
            item.enabled = false;
        }
        viewer.value.scene.requestRender();
    } catch (err) {
        item.enabled = false;
        ElMessage.error(`切换【${item.label}】失败: ${err?.message || err}`);
    } finally {
        item.loading = false;
    }
};

let heightOffsetTimer = null;
const handleModelHeightOffsetChange = (val) => {
    modelHeightOffset.value = Number(val);
    if (!viewer.value) return;
    if (heightOffsetTimer) clearTimeout(heightOffsetTimer);
    heightOffsetTimer = setTimeout(() => {
        reapplyAllModelsHeightOffset(viewer.value, modelHeightOffset.value);
    }, 60);
};

const resetModelHeightOffset = async () => {
    modelHeightOffset.value = 0;
    if (viewer.value) {
        await reapplyAllModelsHeightOffset(viewer.value, 0);
    }
};

// 鼠标悬停节流采样同一位置的 DTM / DSM / 地物净高
let demSampleTimer = null;
let demSampleSeq = 0;
watch([cursorLon, cursorLat], ([lonStr, latStr]) => {
    if (!demHoverEnabled.value || !activeOdmUuid.value) return;
    const lon = Number(lonStr);
    const lat = Number(latStr);
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) {
        cursorDtm.value = '--';
        cursorDsm.value = '--';
        cursorNetHeight.value = '--';
        return;
    }

    // 若已知测区边界，鼠标在测区外直接置空，避免多余 HTTP 请求
    const bounds = terrainState.demBounds;
    if (Array.isArray(bounds) && bounds.length === 4) {
        const [west, south, east, north] = bounds;
        if (lon < west || lon > east || lat < south || lat > north) {
            cursorDtm.value = '--';
            cursorDsm.value = '--';
            cursorNetHeight.value = '--';
            return;
        }
    }

    if (demSampleTimer) clearTimeout(demSampleTimer);
    demSampleTimer = setTimeout(async () => {
        const seq = ++demSampleSeq;
        try {
            const res = await sampleReconstructionDem(activeOdmUuid.value, lon, lat);
            if (seq !== demSampleSeq) return;
            const data = res?.data || res;
            cursorDtm.value = data?.dtm !== null && data?.dtm !== undefined ? `${data.dtm.toFixed(2)} m` : '--';
            cursorDsm.value = data?.dsm !== null && data?.dsm !== undefined ? `${data.dsm.toFixed(2)} m` : '--';
            cursorNetHeight.value =
                data?.heightAboveGround !== null && data?.heightAboveGround !== undefined
                    ? `+${data.heightAboveGround.toFixed(2)} m`
                    : '--';
        } catch {
            // 静默忽略偶发采样异常
        }
    }, 150);
});

const toggleTmsOverlay = async (layerKey, checked) => {
    const item = tmsOverlayState[layerKey];
    if (!item || !viewer.value || !item.url) return;

    item.loading = true;
    try {
        if (checked) {
            await loadTmsLayer(viewer.value, {
                id: layerKey,
                name: item.label,
                url: item.url,
                alpha: item.alpha,
                show: true,
            });
            item.enabled = true;
            if (!isTmsType(currentModelType.value)) {
                setTmsLayerAlpha(viewer.value, layerKey, item.alpha);
            }
        } else {
            unloadTmsLayer(viewer.value, layerKey);
            item.enabled = false;
        }
    } catch (err) {
        item.enabled = false;
        ElMessage.error(`切换图层【${item.label}】失败: ${err.message}`);
    } finally {
        item.loading = false;
    }
};

const changeTmsOverlayAlpha = (layerKey, percentVal) => {
    const item = tmsOverlayState[layerKey];
    if (!item || !viewer.value) return;
    const alpha = Math.max(0.1, Math.min(1, Number(percentVal) / 100));
    item.alpha = alpha;
    setTmsLayerAlpha(viewer.value, layerKey, alpha);
};

const toggleShotsOverlay = async (checked) => {
    if (!viewer.value || !shotsLayerState.url) return;
    shotsLayerState.loading = true;
    try {
        if (checked) {
            await loadShotsLayer(viewer.value, shotsLayerState.url);
            shotsLayerState.enabled = true;
        } else {
            unloadShotsLayer(viewer.value);
            shotsLayerState.enabled = false;
        }
    } catch (err) {
        shotsLayerState.enabled = false;
        ElMessage.error(`加载航拍相机点位失败: ${err.message}`);
    } finally {
        shotsLayerState.loading = false;
    }
};

/**
 * 读取 glb 内嵌的 CESIUM_RTC 中心点（ODM 导出的 glb 使用相对地心扩展，
 * 顶点是相对该中心点的局部坐标）。
 */
const fetchGltfRtcCenter = async (glbUrl) => {
    const readChunk = async (start, end) => {
        const res = await fetch(glbUrl, { headers: { Range: `bytes=${start}-${end}` } });
        if (!res.ok) throw new Error(`range fetch failed: ${res.status}`);
        return new Uint8Array(await res.arrayBuffer());
    };
    try {
        const header = await readChunk(0, 19);
        if (header.length < 20) return null;
        const dv = new DataView(header.buffer, header.byteOffset, header.byteLength);
        if (dv.getUint32(0, true) !== 0x46546c67) return null; // "glTF"
        const jsonLen = dv.getUint32(12, true);
        const jsonBytes = await readChunk(20, 20 + jsonLen - 1);
        const gltf = JSON.parse(new TextDecoder().decode(jsonBytes));
        const center = gltf?.extensions?.CESIUM_RTC?.center;
        return Array.isArray(center) && center.length >= 3 ? center : null;
    } catch (e) {
        console.warn('读取 glb CESIUM_RTC 中心失败:', e);
        return null;
    }
};

/**
 * 计算 glb 的摆放矩阵。
 * glb 顶点（相对 RTC 中心）与倾斜模型切片局部坐标的关系是 (x, y, z) -> (x, -z, y)，
 * 且 Cesium 加载时会先做一次轴校正 (x, y, z) -> (z, x, y)。综合后的映射为
 * (x, y, z) -> (y, -x, z)，即绕 Z 轴 -90°；
 * 再叠加 RTC 中心的平移，即可与倾斜模型完全重合。
 * 该结论已在 Cesium 1.127 中实测：两模型包围盒中心差 0.00 米。
 */
const resolveGltfModelMatrix = async (glbUrl) => {
    try {
        const tilesetUrl = glbUrl.replace('/odm_texturing/odm_textured_model_geo.glb', '/3d_tiles/model/tileset.json');
        if (tilesetUrl === glbUrl) return null;
        const res = await fetch(tilesetUrl);
        if (!res.ok) return null;
        const json = await res.json();
        const transform = json?.root?.transform;
        if (!Array.isArray(transform) || transform.length !== 16) return null;

        const rtc = await fetchGltfRtcCenter(glbUrl);
        if (!rtc) return Cesium.Matrix4.fromArray(transform);

        const tilesetToEcef = Cesium.Matrix4.fromArray(transform);
        // 绕 Z 轴 -90°：(x, y, z) -> (y, -x, z)
        const rzNeg90 = Cesium.Matrix4.fromRotationTranslation(
            Cesium.Matrix3.fromRotationZ(-Math.PI / 2),
            Cesium.Cartesian3.ZERO
        );
        const linear = Cesium.Matrix4.multiply(tilesetToEcef, rzNeg90, new Cesium.Matrix4());
        const negRtc = new Cesium.Cartesian3(-rtc[0], -rtc[1], -rtc[2]);
        return Cesium.Matrix4.multiply(linear, Cesium.Matrix4.fromTranslation(negRtc), new Cesium.Matrix4());
    } catch (e) {
        console.warn('计算 glTF 摆放矩阵失败，尝试直接使用倾斜模型变换:', e);
    }
    return null;
};

const handleLoadReconstructionTileset = async ({ name, url, type, odmUuid, terrain }) => {
    if (!viewer.value) {
        ElMessage.warning('Cesium 地图尚未初始化完成，请稍候');
        return;
    }
    currentModelName.value = name || '实景三维模型';
    currentModelType.value = type || currentModelType.value || 'model';
    const targetUrl = resolveAssetUrl(url);
    console.log('开始通过 useCesiumModels 加载航测成果:', {
        name,
        type: currentModelType.value,
        targetUrl,
    });

    try {
        // 先卸载已有的旧模型与二维瓦片图层，重置叠加与地形状态
        unloadAllModels(viewer.value);
        unloadAllTmsLayers(viewer.value);
        unloadShotsLayer(viewer.value);
        restoreWorldTerrain(viewer.value, worldTerrain.value);
        terrainState.mode = 'world';
        modelHeightOffset.value = 0;
        MODEL_LAYER_TYPES.forEach((k) => {
            modelOverlayState[k].enabled = false;
        });
        TMS_LAYER_TYPES.forEach((k) => {
            tmsOverlayState[k].enabled = false;
        });
        shotsLayerState.enabled = false;

        if (isTmsType(currentModelType.value)) {
            const activeItem = tmsOverlayState[currentModelType.value];
            if (activeItem) {
                activeItem.url = targetUrl;
                activeItem.alpha = 1.0;
                activeItem.enabled = true;
            }
            await loadTmsLayer(viewer.value, {
                id: currentModelType.value,
                name: MODEL_TYPE_LABELS[currentModelType.value] || currentModelName.value,
                url: targetUrl,
                alpha: 1.0,
                show: true,
            });
            await flyToTmsLayer(viewer.value, currentModelType.value, 1.5);
        } else {
            // glTF 是局部坐标模型，借用同任务倾斜模型的变换矩阵摆放到位
            const extraOptions = {};
            if (currentModelType.value === 'gltf') {
                const modelMatrix = await resolveGltfModelMatrix(targetUrl);
                if (modelMatrix) extraOptions.modelMatrix = modelMatrix;
            }

            const modelItem = modelOverlayState[currentModelType.value];
            if (modelItem) {
                modelItem.url = targetUrl;
                modelItem.enabled = true;
            }

            // 通过 Hook 加载成果：3D Tiles / 点云 / glTF（以类型键名统一登记，便于图层面板开关）
            await loadModel(
                viewer.value,
                {
                    id: currentModelType.value,
                    name: currentModelName.value,
                    url: targetUrl,
                    type: currentModelType.value,
                    heightOffset: 0,
                },
                extraOptions
            );

            // 缩放并平滑聚焦到成果倾斜视角
            await flyToModel(viewer.value, currentModelType.value, 2);
        }

        // 探测同任务关联图层与本地 Quantized-Mesh 地形
        await discoverTaskOverlayAssets(odmUuid, currentModelType.value, targetUrl);
        if (terrain === 'dtm' || terrain === 'dsm') {
            await switchTerrainMode(terrain);
        }

        // 确保主动触发重绘
        viewer.value.scene.requestRender();
        const label = MODEL_TYPE_LABELS[currentModelType.value] || '航测成果';
        ElMessage.success(`${label}【${name}】已成功加载并聚焦！`);
    } catch (err) {
        console.error('加载航测成果异常:', err);
        const label = MODEL_TYPE_LABELS[currentModelType.value] || '航测成果';
        ElMessage.error(`加载${label}失败: ${err.message}`);
    }
};

const refocusModel = async () => {
    if (!viewer.value) {
        ElMessage.warning('Cesium 地图尚未初始化完成');
        return;
    }
    const loaded3dKeys = Object.keys(loadedTilesets.value);
    if (loaded3dKeys.length > 0) {
        await flyToModel(viewer.value, loaded3dKeys[0], 1.5);
    } else {
        const activeTms = TMS_LAYER_TYPES.find((k) => tmsOverlayState[k].enabled) || currentModelType.value;
        await flyToTmsLayer(viewer.value, activeTms, 1.2);
    }
    viewer.value.scene.requestRender();
};

const reloadModel = () => {
    if (route.query.modelUrl) {
        let url = route.query.modelUrl;
        while (typeof url === 'string' && (url.includes('%2F') || url.includes('%2f'))) {
            url = decodeURIComponent(url);
        }
        handleLoadReconstructionTileset({
            name: currentModelName.value,
            url,
            type: route.query.modelType || currentModelType.value,
            odmUuid: route.query.odmUuid || '',
            terrain: route.query.terrain || '',
        });
    }
};


const isDrawing = ref(false);
const currentHeight = ref(800);
const keyStates = ref({
    w: false,
    a: false,
    s: false,
    d: false,
    q: false,
    e: false,
    z: false,
    c: false,
});

const followDrone = ref(true);
const animationFrameId = ref(null);
// 无人机实体
const droneEntity = ref(null);
// 当前飞行器位置和方向
const dronePosition = ref(null);
// 当前视椎体位置和方向
const droneFrustum = ref(null);
const airRoute = ref({
    name: '',
    time: 0,
    trackduration_ms: 0,
    waypoints: [],
    status: 1,
    pointNum: 0,
    speed: 10,

    globalheight: 100,
    trackmileage: 0,
});
const moveSpeed = ref(0.0000005); // 移动速度
const heightSpeed = ref(1); // 高度变化速度
const droneGroundPoint = ref(null); // 无人机地面投影点实体
const droneHeightLine = ref(null); // 无人机高度连接线实体
const droneOrientation = ref(new Cesium.HeadingPitchRoll(0, 0, 0));
const cameraZoom = ref(3); // 相机变焦
const gimbalPitch = ref(0); //云台俯仰角
const rotationStep = ref(0.6); // 旋转步长(度/帧)
const frustumcurrentHeading = ref(0); // 存储当前视椎体航向角
const frustumcurrentGimbalPitch = ref(null); // 存储当前视椎体俯仰角

// 获取当前地形高度变量
const terrainHeight = ref(0);

// 模型
const modelList = ref([
    { url: 'http://192.168.8.111:9009/tileset.json', name: '寿阳' },
    // {
    //     url: 'http://hjdk.sxsihe.com:8090/tilesAll/tiles1/tileset.json',
    //     name: '古交南',
    // },
    // {
    //     url: 'http://222.133.57.250:8000/tilesAll/3d/wcdsfz/models/pc/0/terra_b3dms/tileset.json',
    //     name: '武城东',
    // },
]);

// 响应式数据
const targetLon = ref(112.85672871086203);
const targetLat = ref(37.91567125017228);
const targetHeight = ref(1150);
const modelBoundingSpheres = {};

const radio1 = ref('');

//  监听 radio 变化
watch(
    () => radio1.value,
    newValue => {
        console.log(newValue);
        if (newValue === '寿阳' || newValue === '古交南' || newValue === '武城东') {
            const bs = modelBoundingSpheres[newValue];
            console.log(bs);
            if (bs && bs.radius > 0) {
                viewer.value.camera.flyToBoundingSphere(bs, {
                    offset: new Cesium.HeadingPitchRange(0, -0.5, bs.radius * 3.0),
                    duration: 1.5,
                });
            } else {
                console.warn(`模型 "${newValue}" 的包围球暂不可用`);
                // 可选：这里可以加个兜底逻辑，比如等 500ms 再试一次，但先不加
            }
        }
    },
);

const fetchHttp = async () => {
    try {
        // 发送HTTP请求获取数据
        const response = await fetch('http://10.0.0.226:8070/auth/photoCalaJwd/newJwd?notoken=true');
        if (!response.ok) {
            throw new Error(`HTTP error status: ${response.status}`);
        }
        const data = await response.json();
        console.log('获取的数据:', data);
    } catch (error) {
        console.error('请求失败:', error);
        proxy.$message.error('获取坐标数据失败: ' + error.message);
    }
};

// 获取 Cesium Viewer 实例（假设你已通过 ref 或全局变量暴露 viewer）
// 通常你可能有类似：const viewer = window.viewer 或从组件/状态中获取
// 如果你在 setup 中创建了 viewer，确保能访问到它

const flyToAndAddPoint = () => {
    if (!targetLon.value || !targetLat.value || !targetHeight.value) return;

    // 清空上一个点
    // viewer.value.entities.removeAll();

    const lon = Number(targetLon.value);
    const lat = Number(targetLat.value);
    const height = Number(targetHeight.value); // 飞行高度，可自定义，比如 currentHeight 或固定值
    console.log(lon, lat);
    // 1. 飞到目标位置
    viewer.value.camera.flyTo({
        destination: Cesium.Cartesian3.fromDegrees(lon, lat, height + 5000), // 稍高一点俯视
        duration: 1.5,
        orientation: {
            heading: Cesium.Math.toRadians(0), // 朝北
            pitch: Cesium.Math.toRadians(-90), // 俯视角
            roll: 0,
        },
    });

    // 2. 添加一个点 Entity
    const pointId = `manual-point-${Date.now()}`;
    viewer.value.entities.add({
        id: pointId,
        position: Cesium.Cartesian3.fromDegrees(lon, lat, height),
        point: {
            pixelSize: 10,
            color: Cesium.Color.RED,
            outlineColor: Cesium.Color.WHITE,
            outlineWidth: 2,
            // heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
        },
        // 可选：添加 label
        label: {
            text: `(${lon}, ${lat})`,
            pixelOffset: new Cesium.Cartesian2(0, 20),
            style: Cesium.LabelStyle.FILL_AND_OUTLINE,
            outlineWidth: 2,
            verticalOrigin: Cesium.VerticalOrigin.BOTTOM, // 高度参考：贴地（无论地形起伏，标签始终紧贴地面）
            // heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
        },
    });

    viewer.value.camera.flyTo({
        destination: Cesium.Cartesian3.fromDegrees(lon, lat, height + 5000), // 稍高一点俯视
        duration: 1.5,
        orientation: {
            heading: Cesium.Math.toRadians(0), // 朝北
            pitch: Cesium.Math.toRadians(-90), // 俯视角
            roll: 0,
        },
    });

    // 2. 添加一个点 Entity
    const pointId1 = `manual-point-${Date.now()}`;
    viewer.value.entities.add({
        id: pointId1,
        position: Cesium.Cartesian3.fromDegrees(lon, lat, height),
        point: {
            pixelSize: 10,
            color: Cesium.Color.RED,
            outlineColor: Cesium.Color.WHITE,
            outlineWidth: 2,
            // heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
        },
        // 可选：添加 label
        label: {
            text: `(${lon}, ${lat})`,
            pixelOffset: new Cesium.Cartesian2(0, 20),
            style: Cesium.LabelStyle.FILL_AND_OUTLINE,
            outlineWidth: 2,
            verticalOrigin: Cesium.VerticalOrigin.BOTTOM, // 高度参考：贴地（无论地形起伏，标签始终紧贴地面）
            // heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
        },
    });
};
const handleChange = value => {
    getCalculateRouteInfo();
};
const getCalculateRouteInfo = () => {
    const { totalDuration, trackduration_minutes, trackduration_seconds, trackmileage } = calculateRouteInfo(airRoute.value.waypoints, airRoute.value.speed);
    console.log(totalDuration, trackduration_minutes, trackduration_seconds, trackmileage);
    airRoute.value.time = totalDuration;
    airRoute.value.trackduration_ms = `${trackduration_minutes}分${trackduration_seconds}秒`;
    airRoute.value.trackmileage = trackmileage;
};

// 详情
const getDetail = async idkey => {
    const { data } = await proxy.$api.routeDetail({ id: idkey });
    Object.assign(airRoute.value, data);
    // 创建航点
    airRoute.value.tempWaypoints.forEach((point, index) => {
        point.longitude = parseFloat(point.longitude);
        point.latitude = parseFloat(point.latitude);
        console.log('航点', point);
        const cartesian = Cesium.Cartesian3.fromDegrees(point.longitude, point.latitude, point.height);
        createWaypoint(cartesian, point);
        setTimeout(() => {
            // 飞往实体
            flytoentity();
        }, 2000);
    });
};

const flytoentity = () => {
    const entities = viewer.value.entities.values;
    if (entities.length > 0) {
        const positions = [];
        entities.forEach(entity => {
            if (entity.position && (entity.point || entity.billboard)) {
                const pos = entity.position.getValue(Cesium.JulianDate.now());
                if (pos) positions.push(pos);
            }
        });
        if (positions.length > 0) {
            // 创建包围球
            const boundingSphere = Cesium.BoundingSphere.fromPoints(positions);
            // 扩大包围球半径，使相机飞得更高
            boundingSphere.radius *= 3; // 调整这个系数可以控制高度
            // 定义目标视角：正北朝向，垂直向下俯视
            const heading = Cesium.Math.toRadians(0.0);
            const pitch = Cesium.Math.toRadians(-45.0);
            // 设置一个基础高度（可选）
            const range = boundingSphere.radius * 1.5; // 额外的距离系数

            const offset = new Cesium.HeadingPitchRange(heading, pitch, range);
            viewer.value.camera.flyToBoundingSphere(boundingSphere, {
                duration: 2,
                offset: offset,
                easingFunction: Cesium.EasingFunction.CUBIC_IN_OUT,
                complete: () => {
                    initKeyboardControl();
                },
            });
        }
    }
};

const onSubmit = formEl => {
    console.log('保存', airRoute.value);

    formEl.validate(async valid => {
        if (valid) {
            if (airRoute.value.waypoints.length < 1) {
                proxy.$message.warning('请至少添加一个航点');
                return;
            }
            // 准备要提交的数据
            const submitData = {
                name: airRoute.value.name,
                time: airRoute.value.time,
                pointNum: airRoute.value.waypoints.length,
                status: airRoute.value.status,
                speed: airRoute.value.speed,
                trackmileage: airRoute.value.trackmileage,
                tempWaypoints: airRoute.value.waypoints.map(wp => ({
                    latitude: wp.latitude,
                    longitude: wp.longitude,
                    height: wp.height,
                })),
            };

            console.log(submitData, 'airForm');
            if (idkey) {
                const data = await proxy.$api.updateRoute({ id: idkey, ...submitData });
                iscall(data);
                return;
            }
            const data = await proxy.$api.addRoute(submitData);
            iscall(data);
        } else {
            return;
        }
    });
    return;
};
const iscall = data => {
    if (data.code == 200) {
        if (window.opener && !window.opener.closed) {
            console.log('父窗口已调用');
            window.opener.handleSaveSuccess(); // 调用父窗口的方法
        }
        window.close();
    }
};

// 创建加载3D Tiles的实例
const create3DTileset = async modelConfig => {
    return await Cesium.Cesium3DTileset.fromUrl(modelConfig.url, {
        // ==== 核心 LOD 调度参数（关闭跳级与动态误差，保留 LOD-2 垫底防闪烁空洞） ====
        maximumScreenSpaceError: 32,
        skipLevelOfDetail: false,
        preferLeaves: false,
        immediatelyLoadDesiredLevelOfDetail: false,
        loadSiblings: false,
        // ==== 显存与缓存控制（当前 Cesium 使用 cacheBytes） ====
        cacheBytes: 1024 * 1024 * 1024,
        maximumCacheOverflowBytes: 1024 * 1024 * 1024,
        preloadWhenHidden: false,
        // ==== 动态误差关闭，防止静止状态下 SSE 波动引发频繁重采样 ====
        dynamicScreenSpaceError: false,
        // ==== 视锥与移动剔除 ====
        cullWithChildrenBounds: true,
        cullRequestsWhileMoving: true,
        cullRequestsWhileMovingMultiplier: 60.0,
    });
};

// 应用高度偏移
const applyHeightOffset = tileset => {
    console.log('应用高度偏移应用高度偏移应用高度偏移应用高度偏移应用高度偏移应用高度偏移');
    const findLowestHeight = tile => {
        const boundingSphere = tile.boundingVolume?.boundingSphere;
        if (!boundingSphere) return Infinity;
        const cartographic = Cesium.Cartographic.fromCartesian(boundingSphere.center);
        return cartographic.height;
    };

    const height = findLowestHeight(tileset.root);
    const heightOffset = -height + 60;
    const boundingSphere = tileset.boundingSphere;
    const cartographic = Cesium.Cartographic.fromCartesian(boundingSphere.center);
    const surface = Cesium.Cartesian3.fromRadians(cartographic.longitude, cartographic.latitude, 0);
    const offset = Cesium.Cartesian3.fromRadians(cartographic.longitude, cartographic.latitude, heightOffset);
    const translation = Cesium.Cartesian3.subtract(offset, surface, new Cesium.Cartesian3());
    const modelMatrix = Cesium.Matrix4.fromTranslation(translation);
    tileset.modelMatrix = modelMatrix;
};

// 飞向组合包围球
const flyToCombinedBoundingSphere = (viewerInstance, tilesets) => {
    const boundingSpheres = tilesets.filter(t => t && t.boundingSphere).map(t => t.boundingSphere);

    if (boundingSpheres.length === 0) return;

    const compositeBoundingSphere = Cesium.BoundingSphere.fromBoundingSpheres(boundingSpheres);
    if (compositeBoundingSphere && compositeBoundingSphere.radius > 0) {
        viewerInstance.camera.flyToBoundingSphere(compositeBoundingSphere, {
            offset: new Cesium.HeadingPitchRange(0, -0.5, compositeBoundingSphere.radius * 3.0),
        });
    }
    // viewer.value.scene.globe.show = false;
    // viewer.value.enterVR();
};
// 飞向单个模型的函数
const flyToModelByName = modelName => {
    console.log('flyToModelByName', modelName);
    const tileset = modelTilesetsRef.value.get(modelName);
    console.log(tileset, 'tileset');
    if (!tileset || !tileset.ready) {
        console.warn(`模型 ${modelName} 尚未加载完成或不存在`);
        return;
    }

    // 确保 boundingSphere 可用（有时需要等待 readyPromise）
    if (tileset.boundingSphere && tileset.boundingSphere.radius > 0) {
        viewer.value.camera.flyToBoundingSphere(tileset.boundingSphere, {
            offset: new Cesium.HeadingPitchRange(0, -0.5, tileset.boundingSphere.radius * 3.0),
            duration: 2.0,
        });
    } else {
        // 如果 boundingSphere 暂时不可用，等 ready 后再飞
        tileset.readyPromise.then(() => {
            if (tileset.boundingSphere && tileset.boundingSphere.radius > 0) {
                viewer.value.camera.flyToBoundingSphere(tileset.boundingSphere, {
                    offset: new Cesium.HeadingPitchRange(0, -0.5, tileset.boundingSphere.radius * 3.0),
                    duration: 2.0,
                });
            }
        });
    }
};

// 用于存储已加载的 tileset，key 为模型名称（如 '寿阳'）
const modelTilesetsRef = ref(new Map());
// 加载建筑模型
const load3DTilesModels = async () => {
    try {
        const hasTerrain = !(viewer.value.terrainProvider instanceof Cesium.EllipsoidTerrainProvider);
        const loadedTilesets = [];
        for (const model of modelList.value) {
            if (!model.url) continue;
            try {
                const tileset = await create3DTileset({ url: model.url });
                viewer.value.scene.primitives.add(tileset);
                loadedTilesets.push(tileset);
                tileset.debugShowBoundingVolume = true;
                if (model.name && tileset.boundingSphere?.radius > 0) {
                    modelBoundingSpheres[model.name] = tileset.boundingSphere;
                    console.log(`模型 ${model.name} 加载完成!`);
                } else if (model.name) {
                    // 新版 Cesium：使用 whenReady() 替代 readyPromise
                    if (typeof tileset.whenReady === 'function') {
                        tileset
                            .whenReady()
                            .then(() => {
                                if (tileset.boundingSphere && tileset.boundingSphere.radius > 0) {
                                    modelBoundingSpheres[model.name] = tileset.boundingSphere;
                                }
                            })
                            .catch(err => {
                                console.error(`模型 ${model.name} 就绪失败:`, err);
                            });
                    } else {
                        // 兜底：极老版本（基本不会走到这里）
                        const checkInterval = setInterval(() => {
                            if (tileset.boundingSphere && tileset.boundingSphere.radius > 0) {
                                modelBoundingSpheres[model.name] = tileset.boundingSphere;
                                clearInterval(checkInterval);
                            }
                        }, 200);
                    }
                }
                if (!hasTerrain) {
                    applyHeightOffset(tileset);
                }
            } catch (error) {
                console.error(`加载模型 ${model.url} 失败:`, error);
                continue;
            }
        }
        if (loadedTilesets.length > 0) {
            flyToCombinedBoundingSphere(viewer.value, loadedTilesets);
        }
    } catch (error) {
        console.error('3D Tiles加载失败:', error);
    }
};

// 重新定义加载函数，支持按需加载+记录
// const load3DTilesModels = async () => {
//     try {
//         const hasTerrain = !(viewer.value.terrainProvider instanceof Cesium.EllipsoidTerrainProvider);
//         const modelListArr = modelList.value;
//         const loadedTilesets = [];
//         // 逐个加载，避免重复加载同名模型
//         for (const model of modelListArr) {
//             if (!model.url || !model.name) continue;

//             // 如果已加载，跳过
//             if (modelTilesetsRef.value.has(model.name)) continue;

//             try {
//                 const tileset = await create3DTileset({ url: model.url });
//                 viewer.value.scene.primitives.add(tileset);
//                 modelTilesetsRef.value.set(model.name, tileset);

//                 loadedTilesets.push(tileset);

//                 if (!hasTerrain) {
//                     applyHeightOffset(tileset);
//                 }
//             } catch (error) {
//                 console.error(`加载模型 ${model.name} (${model.url}) 失败:`, error);
//             }
//         }

//         if (loadedTilesets.length > 0) {
//             flyToCombinedBoundingSphere(viewer.value, loadedTilesets);
//         }

//         // 可选：首次加载完后飞向全部（或默认选中项）
//         // flyToCombinedBoundingSphere(viewer.value, Array.from(modelTilesetsRef.value.values()));
//     } catch (error) {
//         console.error('3D Tiles加载失败:', error);
//     }
// };

const flightPathPrimitive = ref(null);

const lastUpdateTime = ref(Date.now());
const updateFlightPathTimeRef = ref(null); // 用于存储当前的事件处理函数
const flightPathMaterialRef = ref(null);
const flightPathFlowTime = ref(0);
const flightPathRepeat = ref(1);

const FLOW_ARROW_SHADER = `
uniform vec4 lineColor;
uniform vec4 arrowColor;
uniform float repeat;
uniform float time;
uniform float flowSpeed;
uniform float edgeSoftness;

czm_material czm_getMaterial(czm_materialInput materialInput) {
    czm_material material = czm_getDefaultMaterial(materialInput);
    vec2 st = materialInput.st;

    // 流动相位，沿线方向重复
    float phase = fract(st.s * repeat - time * flowSpeed);

    // 将 phase 映射到 [-0.5, 0.5]，箭头尖端在 phase=0.5（右侧/飞行方向）
    float px = phase - 0.5;
    // 纵向坐标，0=中心，1=边缘
    float py = abs(st.t - 0.5) * 2.0;

    // V 形箭头（chevron）：两条斜线组成 ">" 形
    // arrowWidth 控制箭头沿线方向的宽度（越大箭头越宽）
    // arrowThickness 控制箭头线条的粗细
    float arrowWidth = 0.12;
    float arrowThickness = 0.028;

    // 箭头的 V 形线：distance = |px + py * arrowWidth|
    // px 向右增大，py 向边缘增大
    // 上半箭头线：px = -py * arrowWidth （从左上到中心尖端）
    // 下半箭头线：px = -py * arrowWidth （对称）
    float vLine = abs(px + py * arrowWidth);
    float arrowMask = 1.0 - smoothstep(arrowThickness, arrowThickness + edgeSoftness, vLine);

    // 只在箭头区域内显示（限制箭头的水平范围，避免反向延伸）
    // 箭头尖端在 px=0，箭头尾部在 px=-arrowWidth 方向
    float arrowRegion = step(-arrowWidth * 1.1, px) * step(px, arrowThickness);
    arrowMask *= arrowRegion;

    vec3 color = mix(lineColor.rgb, arrowColor.rgb, arrowMask);
    float alpha = max(lineColor.a, arrowColor.a * arrowMask);

    material.diffuse = color;
    material.alpha = alpha;
    return material;
}
`;

/**
 * 创建航点
 * @param {*} position 位置
 * @param {*} point 编辑回显的数据
 */
const createWaypoint = (position, point, jp, event) => {
    const cartographic = Cesium.Cartographic.fromCartesian(position);
    // const height = point ? point.height : jp ? Math.ceil(cartographic.height) : parseFloat(airRoute.value.globalheight);

    // 【核心修改】现在传入的point.height已经是绝对高度，或者position本身就包含了绝对高度
    // 所以，直接从cartographic中获取最终的绝对高度
    const absoluteHeight = cartographic.height;

    // 检查是否已存在相同位置的航点
    const existingWaypoint = airRoute.value.waypoints.find(waypoint => {
        const waypointCartographic = waypoint.cartographic;
        return Math.abs(waypointCartographic.longitude - cartographic.longitude) < 1e-6 && Math.abs(waypointCartographic.latitude - cartographic.latitude) < 1e-6;
    });
    if (existingWaypoint) {
        proxy.$message.error('不能重复创建');
        return;
    }
    // position = Cesium.Cartesian3.fromRadians(cartographic.longitude, cartographic.latitude, height);
    // 设置航点和地面点的显示层级
    const waypointZIndex = 3;
    let maxId = 0;
    airRoute.value.waypoints.forEach(wp => {
        if (wp.entityId) {
            const id = parseInt(wp.entityId.split('_')[1]);
            maxId = Math.max(maxId, id);
        }
    });
    const entityId = `waypoint_${maxId + 1}`;
    const waypoint = viewer.value.entities.add({
        id: entityId,
        position,
        point: {
            pixelSize: 18,
            color: Cesium.Color.YELLOW,
            outlineColor: Cesium.Color.WHITE,
            outlineWidth: 1,
            pixelOffset: new Cesium.Cartesian2(0, -20),
            zIndex: waypointZIndex,

            // 【重要】heightReference 必须是 NONE，因为我们手动提供了绝对高度
            heightReference: Cesium.HeightReference.NONE,
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
        label: {
            text: `航点 ${airRoute.value.waypoints.length + 1}`,
            font: '14px sans-serif',
            fillColor: Cesium.Color.BLACK,
            style: Cesium.LabelStyle.FILL_AND_OUTLINE,
            outlineWidth: 1,
            verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
            pixelOffset: new Cesium.Cartesian2(0, -20),
            heightReference: Cesium.HeightReference.NONE,
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
    });

    const { heightPoint, heightLine } = createGroundPointAndLine(position, cartographic);
    const longitude = Cesium.Math.toDegrees(cartographic.longitude);
    const latitude = Cesium.Math.toDegrees(cartographic.latitude);

    airRoute.value.waypoints.push({
        entityId: waypoint.id,
        entity: waypoint,
        position,
        cartographic,
        longitude,
        latitude,
        height: absoluteHeight,
        speed: point ? point.speed : parseFloat(airRoute.value.speed),
        heading: 0,
        flightMode: 'straight',
        operations: [],
        heightPoint,
        heightLine,
        returnSetting: point ? point.returnSetting : '',
        headingmode: point ? point.headingmode : 1,
        headingangle: point ? point.headingangle : 0,
        id: point ? point.id : '',
        pointindexs: point ? point.pointindexs : '',
        interestHeight: point ? point.interestHeight : 100,
    });

    updatePath();
};

/**
 * 计算航线总距离（米），用于动态计算箭头纹理重复次数
 */
const getTotalFlightDistance = () => {
    const waypoints = airRoute.value.waypoints;
    if (!waypoints || waypoints.length < 2) return 0;
    let totalDistance = 0;
    for (let i = 1; i < waypoints.length; i++) {
        totalDistance += Cesium.Cartesian3.distance(waypoints[i - 1].position, waypoints[i].position);
    }
    return totalDistance;
};

/**
 * 对航线进行细分插值，在长线段中间插入中间点
 * 细分间距随相机高度动态调整：相机越近，细分越密，箭头越不会拉伸
 */
const getInterpolatedPositions = () => {
    const waypoints = airRoute.value.waypoints;
    if (!waypoints || waypoints.length < 2) return waypoints.map(wp => wp.position);

    // 根据相机高度动态计算细分间距
    let maxSegLen = 15; // 默认 15 米
    if (viewer.value && viewer.value.camera) {
        const camHeight = viewer.value.camera.positionCartographic.height;
        // 相机越低 → 细分越密（最小 2m，最大 30m）
        maxSegLen = Math.max(2, Math.min(30, camHeight * 0.02));
    }

    const result = [waypoints[0].position];

    for (let i = 1; i < waypoints.length; i++) {
        const start = waypoints[i - 1].position;
        const end = waypoints[i].position;
        const distance = Cesium.Cartesian3.distance(start, end);

        if (distance > maxSegLen) {
            const numSubs = Math.ceil(distance / maxSegLen);
            for (let j = 1; j <= numSubs; j++) {
                const t = j / numSubs;
                const point = Cesium.Cartesian3.lerp(start, end, t, new Cesium.Cartesian3());
                result.push(point);
            }
        } else {
            result.push(end);
        }
    }

    return result;
};

const updatePath = () => {
    const positions = airRoute.value?.waypoints?.map(wp => wp.position) || [];

    // 仅移除 Primitive 几何体（轻量操作，不销毁材质和动画监听器）
    const removePrimitiveOnly = () => {
        if (flightPathPrimitive.value && viewer.value?.scene) {
            viewer.value.scene.primitives.remove(flightPathPrimitive.value);
        }
        flightPathPrimitive.value = null;
    };

    // 完全清理：移除 Primitive + 材质 + 动画监听器（仅在航点不足时调用）
    const removeFlightPathAll = () => {
        removePrimitiveOnly();
        flightPathMaterialRef.value = null;

        if (updateFlightPathTimeRef.value && viewer.value?.scene?.preRender) {
            viewer.value.scene.preRender.removeEventListener(updateFlightPathTimeRef.value);
            updateFlightPathTimeRef.value = null;
        }
    };

    const buildFlowArrowMaterial = () =>
        new Cesium.Material({
            fabric: {
                uniforms: {
                    lineColor: Cesium.Color.fromCssColorString('#17d89a').withAlpha(0.95),
                    arrowColor: Cesium.Color.WHITE.withAlpha(1.0),
                    repeat: 1.0,
                    time: 0.0,
                    flowSpeed: 0,
                    edgeSoftness: 0.02,
                },
                source: FLOW_ARROW_SHADER,
            },
            translucent: true,
        });

    const bindFlightPathAnimation = () => {
        if (!viewer.value || updateFlightPathTimeRef.value) return;
        lastUpdateTime.value = Date.now();

        updateFlightPathTimeRef.value = () => {
            if (!viewer.value || !flightPathMaterialRef.value) return;

            const now = Date.now();
            const dt = Math.min(0.1, Math.max(0, (now - lastUpdateTime.value) / 1000));
            lastUpdateTime.value = now;
            flightPathFlowTime.value += dt;

            const distance = getTotalFlightDistance();
            const cameraHeight = viewer.value.camera.positionCartographic.height;
            const baseHeight = 1000;
            const scale = Cesium.Math.clamp(Math.pow(Math.max(1e-6, cameraHeight / baseHeight), 0.85), 0.6, 8.0);
            const spacing = 90 * scale;
            // 缓慢平滑插值（0.03），拖动时箭头密度缓慢过渡，不卡顿也不快速流动
            const targetRepeat = Math.max(1.0, distance / Math.max(0.1, spacing));
            flightPathRepeat.value += (targetRepeat - flightPathRepeat.value) * 0.02;

            const uniforms = flightPathMaterialRef.value.uniforms;
            uniforms.time = flightPathFlowTime.value;
            uniforms.repeat = flightPathRepeat.value;
        };

        viewer.value.scene.preRender.addEventListener(updateFlightPathTimeRef.value);
    };

    if (positions.length >= 2) {
        const interpolatedPositions = getInterpolatedPositions();

        // 只移除旧的 Primitive 几何体，不销毁材质和监听器
        removePrimitiveOnly();

        // 如果材质还不存在，才创建（首次或被完全清理后）
        if (!flightPathMaterialRef.value) {
            flightPathMaterialRef.value = buildFlowArrowMaterial();
            flightPathFlowTime.value = 0;
            flightPathRepeat.value = Math.max(1, getTotalFlightDistance() / 90);
        }

        const geometry = new Cesium.PolylineGeometry({
            positions: interpolatedPositions,
            width: 10,
            vertexFormat: Cesium.PolylineMaterialAppearance.VERTEX_FORMAT,
        });

        flightPathPrimitive.value = new Cesium.Primitive({
            geometryInstances: new Cesium.GeometryInstance({
                geometry,
            }),
            appearance: new Cesium.PolylineMaterialAppearance({
                material: flightPathMaterialRef.value,
                translucent: true,
            }),
            asynchronous: false,
            allowPicking: false,
        });

        viewer.value.scene.primitives.add(flightPathPrimitive.value);
        // 动画监听器也只绑定一次，已存在则跳过
        bindFlightPathAnimation();
    } else {
        // 航点不足 2 个，完全清理
        removeFlightPathAll();
    }

    getCalculateRouteInfo();
};

// const updatePath = () => {
//     // 获取现有的航线实体
//     const flightPathEntity = viewer.value.entities.getById('flightPath');

//     // 提取航点位置
//     const positions = airRoute.value?.waypoints?.map(wp => wp.position) || [];

//     if (positions.length >= 2) {
//         if (flightPathEntity) {
//             // 已存在，更新 positions
//             flightPathEntity.polyline.positions = new Cesium.CallbackProperty(() => {
//                 return airRoute.value.waypoints.map(wp => wp.position);
//             }, false);
//         } else {
//             // 不存在，创建新实体
//             viewer.value.entities.add({
//                 id: 'flightPath',
//                 polyline: {
//                     positions: new Cesium.CallbackProperty(() => {
//                         return airRoute.value.waypoints.map(wp => wp.position);
//                     }, false),
//                     width: 8,
//                     material: new Cesium.PolylineOutlineMaterialProperty({
//                         color: Cesium.Color.fromCssColorString('#0080FF').withAlpha(0.8),
//                         outlineWidth: 0, // 无边框
//                     }),
//                     clampToGround: false,
//                     heightReference: Cesium.HeightReference.NONE,
//                     zIndex: 0,
//                     pickable: false,
//                 },
//             });
//         }
//     } else {
//         // 航点不足，删除实体（如果存在）
//         if (flightPathEntity) {
//             viewer.value.entities.removeById('flightPath');
//         }
//     }
//     // 更新路线信息
//     getCalculateRouteInfo();
// };

// 创建无人机当前位置的航点
const createDroneWaypoint = () => {
    if (dronePosition.value) {
        // 调用已有的createWaypoint函数，传入当前无人机位置
        createWaypoint(dronePosition.value, null, 'JP');
    }
};
/**
 * 使用w前进a左移s后退d右移 c上升z下降 控制无人机航线规划的，可以支持键盘同时按下操作控制无人机
 */
const initKeyboardControl = async () => {
    try {
        const centerLongitude = 112.278957053;
        const centerLatitude = 37.900612779;
        const positionToSample = [Cesium.Cartographic.fromDegrees(centerLongitude, centerLatitude)];

        // 异步查询地形高度 (仅在支持地形采样的 Provider 上调用，避免 EllipsoidTerrain 报错)
        if (viewer.value?.terrainProvider?.availability) {
            const updatedPositions = await Cesium.sampleTerrainMostDetailed(viewer.value.terrainProvider, positionToSample);
            if (updatedPositions && updatedPositions.length > 0 && updatedPositions[0].height !== undefined) {
                terrainHeight.value = updatedPositions[0].height;
            } else {
                terrainHeight.value = 0;
            }
        } else {
            terrainHeight.value = 0;
        }
    } catch (error) {
        console.warn('获取地形高度未就绪，使用基准高度 0:', error);
        terrainHeight.value = 0;
    }

    // 初始化飞行器
    initDrone();
    // 添加键盘事件监听
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    // 启动动画循环
    startAnimationLoop();
};
// 处理键盘按下事件
const handleKeyDown = e => {
    if (
        e.code == 'KeyW' ||
        e.code == 'KeyS' ||
        e.code == 'KeyA' ||
        e.code == 'KeyD' ||
        e.code == 'KeyE' ||
        e.code == 'KeyQ' ||
        e.code == 'KeyZ' ||
        e.code == 'KeyC' ||
        e.code == 'Space'
    ) {
        const key = e.key.toLowerCase();
        // 更新键状态
        if (key in keyStates.value) {
            keyStates.value[key] = true;
            e.preventDefault();
        }
        // 空格键创建航点（只执行一次）
        if (key === ' ' && !e.repeat) {
            console.log('创建航点');
            createDroneWaypoint();
            return;
        }
        // 控制键按下时启用跟随并启动动画循环
        if (['w', 'a', 's', 'd', 'q', 'e', 'z', 'c'].includes(key)) {
            if (['w', 'a', 's', 'd', 'z', 'c'].includes(key)) {
                followDrone.value = true;
                focusOnDrone(); // 按键按下时立即更新相机位置
            }
            if (!animationFrameId.value) {
                startAnimationLoop();
            }
        }
    }
};

// 动画循环函数
const animationLoop = () => {
    let needsCameraUpdate = false;
    // 处理旋转 - 使用更小的旋转步长
    if (keyStates.value['q']) {
        droneOrientation.value.heading = normalizeHeading(droneOrientation.value.heading - rotationStep.value);
        frustumcurrentHeading.value = droneOrientation.value.heading.toFixed(1);
        updateDroneOrientation();
    }
    if (keyStates.value['e']) {
        droneOrientation.value.heading = normalizeHeading(droneOrientation.value.heading + rotationStep.value);
        frustumcurrentHeading.value = droneOrientation.value.heading.toFixed(1);
        updateDroneOrientation();
    }
    // 处理移动
    if (['w', 'a', 's', 'd', 'z', 'c'].some(k => keyStates.value[k])) {
        updateDronePosition();
        needsCameraUpdate = true;
    }
    // 只有按键按下时才更新相机
    if (needsCameraUpdate && followDrone.value) {
        focusOnDrone();
    }
    animationFrameId.value = requestAnimationFrame(animationLoop);
    viewer.value.scene.requestRender();
};

// 启动动画循环
const startAnimationLoop = () => {
    if (!animationFrameId.value) {
        animationLoop();
    }
};

// 开始规划
const startDrawing = async () => {
    isDrawing.value = true;
    terrainHeight.value = 1133.74;

    viewer.value.camera.flyTo({
        destination: Cesium.Cartesian3.fromDegrees(112.178957053, 37.800612779, currentHeight.value + terrainHeight.value),
        duration: 2, // 飞行动画时长（秒）
        maximumHeight: 5000, // 飞行时的最大高度
        orientation: {
            heading: Cesium.Math.toRadians(0),
            pitch: Cesium.Math.toRadians(-90),
            roll: 0.0,
        },
        complete: () => {
            initKeyboardControl();
            // startGyroscope(); //
        },
    });
};
// 启动陀螺仪数据更新
const startGyroscope = () => {
    if (gyroUpdateInterval.value) return;
    gyroUpdateInterval.value = setInterval(() => {
        if (!viewer.value) return;
        const camera = viewer.value.camera;
        // Cesium 的 pitch/roll 是负值表示向下/右倾，我们取反更符合直觉
        currentPitch.value = -Cesium.Math.toDegrees(camera.pitch);
        currentRoll.value = -Cesium.Math.toDegrees(camera.roll);
        console.log(`当前俯仰角: ${currentPitch.value.toFixed(1)}°, 翻滚角: ${currentRoll.value.toFixed(1)}°`);
        // frustumcurrentHeading 已由你的代码维护，无需重复计算
    }, 100); // 10 FPS 足够流畅
};

// 停止陀螺仪
// const stopGyroscope = () => {
//     if (gyroUpdateInterval.value) {
//         clearInterval(gyroUpdateInterval.value);
//         gyroUpdateInterval.value = null;
//     }
// };

// 初始化飞行器
const initDrone = () => {
    if (droneEntity.value) {
        viewer.value.entities.remove(droneEntity.value);
    }
    let cartographic;
    // 获取最后一个航点的位置
    let lastPoint = null;
    if (airRoute.value.waypoints && airRoute.value.waypoints.length > 0) {
        lastPoint = airRoute.value.waypoints[airRoute.value.waypoints.length - 1];
    }
    lastPoint = airRoute.value.waypoints[airRoute.value.waypoints.length - 1];
    // 如果有最后一个航点，使用其位置；否则使用相机位置
    if (lastPoint) {
        // dronePosition.value = Cesium.Cartesian3.fromDegrees(lastPoint.longitude, lastPoint.latitude, lastPoint.height || airRoute.value.globalheight);
        // cartographic = Cesium.Cartographic.fromCartesian(dronePosition.value);
        dronePosition.value = lastPoint.position;
        cartographic = lastPoint.cartographic;
    } else {
        // 如果是全新规划，没有航点
        cartographic = viewer.value.camera.positionCartographic;
        // 【核心】初始无人机高度 = 全局相对高度 + 基准地形高度
        const initialAbsoluteHeight = airRoute.value.globalheight + terrainHeight.value;
        dronePosition.value = Cesium.Cartesian3.fromRadians(cartographic.longitude, cartographic.latitude, initialAbsoluteHeight);
    }
    // 创建无人机实体
    droneEntity.value = viewer.value.entities.add({
        id: 'drone_simulation',
        position: dronePosition.value,
        orientation: new Cesium.CallbackProperty(() => {
            const heading = Cesium.Math.toRadians(droneOrientation.value.heading);
            const pitch = Cesium.Math.toRadians(droneOrientation.value.pitch);
            const roll = Cesium.Math.toRadians(droneOrientation.value.roll);
            // 添加固定旋转修正（示例：绕Z轴旋转-90度）
            const fixRotation = Cesium.Quaternion.fromAxisAngle(Cesium.Cartesian3.UNIT_Z, Cesium.Math.toRadians(-90));
            const hprRotation = Cesium.Transforms.headingPitchRollQuaternion(dronePosition.value, new Cesium.HeadingPitchRoll(heading, pitch, roll));
            return Cesium.Quaternion.multiply(hprRotation, fixRotation, new Cesium.Quaternion());
        }, false),

        model: {
            uri: droneImage,
            scale: new Cesium.CallbackProperty(() => {
                // 1. 获取相机和模型的位置
                const cameraPosition = viewer.value.camera.positionWC;
                const modelPosition = dronePosition.value; // 确保能访问到无人机的位置
                // 安全检查，防止位置无效时出错
                if (!Cesium.defined(cameraPosition) || !Cesium.defined(modelPosition)) {
                    return 1.0; // 返回一个默认缩放值
                }
                // 2. 计算相机与模型的距离
                const distance = Cesium.Cartesian3.distance(cameraPosition, modelPosition);
                // 3. 定义缩放逻辑参数 靠近缩小，远离放大
                const minDistance = 200; // 开始缩放的最小距离（靠近）
                const maxDistance = 10000; // 停止缩放的最大距离（远离）
                const minScale = 0.06; // 在最小距离时的缩放倍数（较小）
                const maxScale = 1.0; // 在最大距离时的缩放倍数（较大）
                // 如果距离比定义的最小距离还近，则使用最小缩放值
                if (distance < minDistance) {
                    return minScale;
                }
                // 如果距离比定义的最大距离还远，则使用最大缩放值
                if (distance > maxDistance) {
                    return maxScale;
                }
                // 在 minDistance 和 maxDistance 之间，按距离比例线性计算缩放值
                const t = (distance - minDistance) / (maxDistance - minDistance);
                const scale = Cesium.Math.lerp(minScale, maxScale, t);
                return scale;
            }, false), // false 表示属性值不是恒定的，每一帧都需要重新计算
            runAnimations: false,
            // 混和个天空蓝
            color: Cesium.Color.fromCssColorString('#87CEEB').withAlpha(0.9),
            // 指定混合模式为 MIX（混合原始纹理和新颜色）
            colorBlendMode: Cesium.ColorBlendMode.MIX,
            colorBlendAmount: 0.5, //混合度
        },
    });
    const { heightPoint, heightLine } = createGroundPointAndLine(dronePosition.value, cartographic);
    droneGroundPoint.value = heightPoint;
    droneHeightLine.value = heightLine;
    createDroneFrustumView();
};

// 创建地面投影点和连接线的公共方法
const createGroundPointAndLine = (position, cartographic) => {
    // 创建地面投影点
    // 【核心】地面点的高度不再是0，而是基准地形高度
    const groundPosition = Cesium.Cartesian3.fromRadians(cartographic.longitude, cartographic.latitude, terrainHeight.value);
    // 添加地面投影点
    const heightPoint = viewer.value.entities.add({
        position: groundPosition,
        point: {
            pixelSize: 6,
            color: Cesium.Color.fromCssColorString('rgba(173, 216, 230,0.9)'),
            outlineColor: Cesium.Color.WHITE.withAlpha(0.9),
            outlineWidth: 1,
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
            heightReference: Cesium.HeightReference.NONE,
            pickable: false,
        },
    });

    // 添加虚线连接
    const heightLine = viewer.value.entities.add({
        polyline: {
            positions: [groundPosition, position],
            width: 3,
            material: new Cesium.PolylineDashMaterialProperty({
                color: Cesium.Color.fromCssColorString('rgba(173, 216, 230,0.9)'),
                dashLength: 16.0,
            }),
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
            // heightReference: Cesium.HeightReference.NONE,
        },
    });

    return { heightPoint, heightLine };
};

// 创建无人机视锥体
const createDroneFrustumView = () => {
    // 获取当前无人机的方向四元数
    const orientation = Cesium.Transforms.headingPitchRollQuaternion(
        dronePosition.value,
        new Cesium.HeadingPitchRoll(
            Cesium.Math.toRadians(droneOrientation.value.heading - 0),
            Cesium.Math.toRadians(droneOrientation.value.pitch),
            Cesium.Math.toRadians(droneOrientation.value.roll),
        ),
    );
    // 创建视锥体
    droneFrustum.value = createDroneFrustum(viewer.value, dronePosition.value, orientation, cameraZoom.value, gimbalPitch.value);
};

// 相机跟随
const focusOnDrone = val => {
    if (!droneEntity.value || !followDrone.value) return;
    // 获取无人机当前时间下的位置
    const dronePos = droneEntity.value.position.getValue(viewer.value.clock.currentTime);
    if (!dronePos) return;

    // 获取相机当前的方向信息
    const heading = viewer.value.scene.camera.heading;
    const pitch = viewer.value.scene.camera.pitch;
    // 只更新相机的位置，使其始终对准无人机，但保留当前视角
    viewer.value.scene.camera.lookAt(dronePos, new Cesium.HeadingPitchRange(heading, pitch, currentHeight.value));
};

// 更新无人机航向角
const updateDroneOrientation = up => {
    // 保存当前航向角，避免被重置
    let currentHeading = droneOrientation.value.heading + 90;

    droneEntity.value.orientation = new Cesium.CallbackProperty(() => {
        return Cesium.Transforms.headingPitchRollQuaternion(
            dronePosition.value,
            new Cesium.HeadingPitchRoll(
                Cesium.Math.toRadians(currentHeading),
                Cesium.Math.toRadians(droneOrientation.value.pitch),
                Cesium.Math.toRadians(droneOrientation.value.roll),
            ),
        );
    }, false);
    // 同步更新视锥体朝向
    if (droneFrustum.value) {
        updateFrustumOrientation(up);
    }
};

// 处理键盘释放事件
const handleKeyUp = e => {
    const key = e.key.toLowerCase();
    if (key in keyStates.value) {
        keyStates.value[key] = false;

        // 如果所有控制键都释放，停止动画循环（包含Q/E键）
        const controlKeys = ['w', 'a', 's', 'd', 'q', 'e', 'z', 'c'];
        if (!controlKeys.some(k => keyStates.value[k])) {
            if (animationFrameId.value) {
                cancelAnimationFrame(animationFrameId.value);
                animationFrameId.value = null;
            }
            followDrone.value = false;
            viewer.value?.scene?.camera.lookAtTransform(Cesium.Matrix4.IDENTITY);
        }
    }
};
// 添加航向角归一化方法
const normalizeHeading = heading => {
    // 确保航向角在-180到180度范围内
    heading = heading % 360;
    if (heading > 180) {
        heading -= 360;
    } else if (heading < -180) {
        heading += 360;
    }
    return heading;
};
// 更新无人机位置
const updateDronePosition = up => {
    if (!dronePosition.value) return;
    const cartographic = Cesium.Cartographic.fromCartesian(dronePosition.value);
    let needsUpdate = false;
    if (up) needsUpdate = true;
    // 计算实际航向角（考虑-90度校准）
    const actualHeading = Cesium.Math.toRadians(droneOrientation.value.heading);
    let deltaLat = 0;
    let deltaLon = 0;
    // 前后移动（使用实际航向角）
    if (keyStates.value.w || keyStates.value.s) {
        const moveMultiplier = keyStates.value.w ? 1 : -1;
        // 使用cos和sin计算正确的移动方向
        deltaLat = Math.cos(actualHeading) * moveSpeed.value * moveMultiplier;
        deltaLon = Math.sin(actualHeading) * moveSpeed.value * moveMultiplier;
        needsUpdate = true;
    }
    // 左右移动（垂直于航向角）
    if (keyStates.value.a || keyStates.value.d) {
        const moveMultiplier = keyStates.value.d ? 1 : -1;
        // 左右移动方向需要旋转90度
        deltaLat -= Math.sin(actualHeading) * moveSpeed.value * moveMultiplier;
        deltaLon += Math.cos(actualHeading) * moveSpeed.value * moveMultiplier;
        needsUpdate = true;
    }
    // 应用位置变化
    if (deltaLat !== 0 || deltaLon !== 0) {
        cartographic.latitude += deltaLat;
        cartographic.longitude += deltaLon;
    }
    const maxHeight = 10000;
    const minHeight = 0;

    if (keyStates.value.c) {
        // 上升，但不超过最大值
        if (cartographic.height + heightSpeed.value <= maxHeight) {
            cartographic.height += heightSpeed.value;
            airRoute.value.globalheight = cartographic.height;
            needsUpdate = true;
        }
    }

    if (keyStates.value.z) {
        // 下降，但不低于最小值
        if (cartographic.height - heightSpeed.value >= minHeight) {
            cartographic.height -= heightSpeed.value;
            airRoute.value.globalheight = cartographic.height;
            needsUpdate = true;
        }
    }
    // 更新位置
    if (needsUpdate) {
        const globalheight = airRoute.value.globalheight == 0 ? 0 : null;
        const newPosition = Cesium.Cartesian3.fromRadians(
            cartographic.longitude,
            cartographic.latitude,
            // globalheight ?? cartographic.height ?? airRoute.value.waypoints[selectedIndex.value]?.height,
            cartographic.height,
        );
        dronePosition.value = newPosition;
        droneEntity.value.position = newPosition;
        // 更新地面投影点位置
        const groundPosition = Cesium.Cartesian3.fromRadians(cartographic.longitude, cartographic.latitude, terrainHeight.value);
        if (droneGroundPoint.value) {
            droneGroundPoint.value.position = groundPosition;
        }
        // 更新视锥体
        updateFrustumOrientation();
        // 更新连接线位置
        if (droneHeightLine.value) {
            // 使用CallbackProperty来动态更新连接线位置
            if (!droneHeightLine.value._positionsCallback) {
                droneHeightLine.value.polyline.positions = new Cesium.CallbackProperty(() => {
                    const currentGroundPosition = Cesium.Cartesian3.fromRadians(
                        Cesium.Cartographic.fromCartesian(dronePosition.value).longitude,
                        Cesium.Cartographic.fromCartesian(dronePosition.value).latitude,
                        terrainHeight.value,
                    );
                    return [currentGroundPosition, dronePosition.value];
                }, false);
                droneHeightLine.value._positionsCallback = true;
            }
        }
    }
};

// 更新视锥体朝向
const updateFrustumOrientation = up => {
    if (!droneFrustum.value || !dronePosition.value) return;
    // 获取当前无人机的方向四元数，不需要减去90度
    if (up) {
        // 可以在这里添加up为true时的逻辑
    }
    const orientation = Cesium.Transforms.headingPitchRollQuaternion(
        dronePosition.value,
        new Cesium.HeadingPitchRoll(
            Cesium.Math.toRadians(frustumcurrentHeading.value || droneOrientation.value.heading),
            Cesium.Math.toRadians(droneOrientation.value.pitch),
            Cesium.Math.toRadians(droneOrientation.value.roll),
        ),
    );
    // 更新视锥体的朝向，同时传入当前的 cameraZoom 和 gimbalPitch
    droneFrustum.value.update(dronePosition.value, orientation, cameraZoom.value, frustumcurrentGimbalPitch.value == null ? gimbalPitch.value : frustumcurrentGimbalPitch.value);
};

const handleMouseWheel = e => {
    e.preventDefault();
    if (viewer.value) {
        const camera = viewer.value.camera;
        currentHeight.value = camera.positionCartographic.height;
        // 根据滚轮方向决定放大还是缩小
        if (e.deltaY < 0) {
            // 向上滚动，放大
            camera.zoomIn(currentHeight.value * 0.05);
        } else {
            // 向下滚动，缩小
            camera.zoomOut(currentHeight.value * 0.05);
        }
    }
};
// 停止动画循环
const stopAnimationLoop = () => {
    if (animationFrameId.value) {
        cancelAnimationFrame(animationFrameId.value);
        animationFrameId.value = null;
    }
};
const loadTMSWithUrlTemplate = async serviceBaseUrl => {
    try {
        // Step 1: 用 TMS 加载元数据（不加到图层）
        const tempProvider = await Cesium.TileMapServiceImageryProvider.fromUrl(serviceBaseUrl);

        console.log(tempProvider, '6666');
        // Step 2: 直接复用 tempProvider 的关键属性
        const realProvider = new Cesium.UrlTemplateImageryProvider({
            url: `${tempProvider.url}`, // 直接拼接根
            tilingScheme: tempProvider.tilingScheme, // 自动匹配 mercator/geodetic
            rectangle: tempProvider.rectangle, // 动态边界
            minimumLevel: tempProvider.minimumLevel || 12,
            maximumLevel: tempProvider.maximumLevel || 22,
            tileWidth: tempProvider.tileWidth || 256,
            tileHeight: tempProvider.tileHeight || 256,
            credit: tempProvider.credit || 'TMS Layer',
        });

        // 加到图层
        viewer.value.imageryLayers.removeAll();
        viewer.value.imageryLayers.addImageryProvider(realProvider);

        // 动态飞往
        const center = Cesium.Rectangle.center(tempProvider.rectangle);
        const centerLon = Cesium.Math.toDegrees(center.longitude);
        const centerLat = Cesium.Math.toDegrees(center.latitude);

        // 高度估算（小区域用 1000-2000m）
        const widthDeg = Cesium.Math.toDegrees(tempProvider.rectangle.east - tempProvider.rectangle.west);
        const heightDeg = Cesium.Math.toDegrees(tempProvider.rectangle.north - tempProvider.rectangle.south);
        const diagonalDeg = Math.sqrt(widthDeg ** 2 + heightDeg ** 2);
        let height = diagonalDeg * 100000; // 经验系数
        height = Math.max(600, Math.min(3000, height));

        viewer.value.camera.flyTo({
            destination: Cesium.Cartesian3.fromDegrees(centerLon, centerLat, height),
            duration: 0,
            orientation: {
                heading: Cesium.Math.toRadians(0),
                pitch: Cesium.Math.toRadians(-90),
                roll: 0,
            },
        });

        console.log('加载成功，使用了动态 rectangle 和 tilingScheme');
    } catch (error) {
        console.error('TMS 元数据加载失败:', error);
        // fallback: 可以硬编码 rectangle 或提示
    }
};

// 生命周期钩子
onMounted(async () => {
    // 模型预览模式下只加载三维成果：不挂全球地形、不加载影像底图，排除叠加层对渲染的干扰
    const onlyModelPreview = Boolean(route.query.modelUrl);
    // 1. 调用 useCesiumViewer 初始化地图
    await initCesium('cesiumContainer1', {
        requestRenderMode: false,
        depthTestAgainstTerrain: !onlyModelPreview,
        ...(onlyModelPreview
            ? {
                  terrainProvider: new Cesium.EllipsoidTerrainProvider(),
                  baseLayer: false,
              }
            : {}),
    });
    if (onlyModelPreview && viewer.value) {
        viewer.value.imageryLayers.removeAll();
        viewer.value.scene.globe.show = false;
    }

    // 2. 核心模式分流：三维漫游模式 VS 航线规划模式
    if (route.query.modelUrl) {
        // 【实景三维漫游模式】：完全跳过无人机初始化与太原规划视角，杜绝绘制无人机模型与坐标跳转
        isModelPreviewMode.value = true;
        let url = route.query.modelUrl;
        while (typeof url === 'string' && (url.includes('%2F') || url.includes('%2f'))) {
            url = decodeURIComponent(url);
        }
        let name = route.query.modelName || '实景三维模型';
        if (typeof name === 'string' && name.includes('%')) {
            try { name = decodeURIComponent(name); } catch (e) {}
        }
        const modelType = route.query.modelType || 'model';
        const odmUuid = route.query.odmUuid || '';
        const terrain = route.query.terrain || '';
        console.log('检测到航测成果参数，直接加载并聚焦:', { name, url, modelType, odmUuid, terrain });
        loadCompletedTaskOptions();
        await handleLoadReconstructionTileset({ name, url, type: modelType, odmUuid, terrain });
    } else {
        // 【常规无人机航线规划模式】
        startDrawing();
        if (idkey) {
            getDetail(idkey);
        }
    }
});

onUnmounted(() => {
    console.log('即将离开当前路由，清理航线与无人机资源');
    stopAnimationLoop();
    if (demSampleTimer) {
        clearTimeout(demSampleTimer);
        demSampleTimer = null;
    }
    if (heightOffsetTimer) {
        clearTimeout(heightOffsetTimer);
        heightOffsetTimer = null;
    }
    window.removeEventListener('keydown', handleKeyDown);
    window.removeEventListener('keyup', handleKeyUp);

    // 卸载三维实景模型与二维瓦片图层
    if (viewer.value) {
        unloadAllModels(viewer.value);
        unloadAllTmsLayers(viewer.value);
        unloadShotsLayer(viewer.value);
    }

    // 移除航线动画监听
    if (updateFlightPathTimeRef.value && viewer.value?.scene?.preRender) {
        viewer.value.scene.preRender.removeEventListener(updateFlightPathTimeRef.value);
        updateFlightPathTimeRef.value = null;
    }

    // 清理航线 Primitive
    if (flightPathPrimitive.value && viewer.value?.scene) {
        viewer.value.scene.primitives.remove(flightPathPrimitive.value);
        flightPathPrimitive.value = null;
        flightPathMaterialRef.value = null;
    }
});
</script>

<style scoped>
:deep(.el-form-item__label) {
    color: #fff !important;
}
#cesiumContainer {
    position: relative;
    width: 100%;
    height: 100%;
}
#cesiumContainer1 {
    position: relative;
    width: 100%;
    height: 100%;
}
.cesium-drone-simulator {
    position: relative;
    width: 100%;
    height: 100%;
}

.control-panel {
    position: absolute;
    top: 20px;
    left: 20px;
    z-index: 999;
    background: rgba(0, 0, 0, 0.7);
    padding: 12px;
    border-radius: 8px;
    color: white;
    display: flex;
    flex-direction: column;
    gap: 10px;
}

button {
    padding: 8px 16px;
    background: #2196f3;
    color: white;
    border: none;
    border-radius: 4px;
    cursor: pointer;
    font-size: 14px;
    transition: background 0.2s;
}

button:hover {
    background: #1976d2;
}

button:disabled {
    background: #757575;
    cursor: not-allowed;
}

.status-info {
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 14px;
    margin-top: 8px;
}

.virtual-keyboard {
    position: absolute;
    bottom: 20px;
    right: 20px;
    z-index: 999;
    padding: 15px;
    border-radius: 8px;
    display: flex;
    flex-direction: column;
    gap: 10px;
}

.keyboard-row {
    display: flex;
    justify-content: center;
    gap: 10px;
}

.key {
    width: 50px;
    height: 50px;
    background: #333;
    border-radius: 6px;
    display: flex;
    align-items: center;
    justify-content: center;
    color: white;
    font-size: 18px;
    font-weight: bold;
    transition: all 0.2s;
    user-select: none;
}

.key.active {
    background: #2196f3;
    transform: scale(1.1);
    box-shadow: 0 0 10px rgba(33, 150, 243, 0.5);
}

.key.spacer {
    background: transparent;
    pointer-events: none;
}

@media (max-width: 768px) {
    .key {
        width: 40px;
        height: 40px;
        font-size: 16px;
    }

    .control-panel {
        padding: 10px;
        font-size: 12px;
    }
}

.gyroscope-overlay {
    position: absolute;
    top: 20px;
    right: 20px;
    z-index: 1000;
    pointer-events: none;
}

.gyro-compass {
    background: rgba(0, 0, 0, 0.7);
    border-radius: 12px;
    padding: 16px;
    color: white;
    font-family: Arial, sans-serif;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.5);
}

.compass-outer {
    width: 120px;
    height: 120px;
    position: relative;
    margin: 0 auto 12px;
    border-radius: 50%;
    border: 2px solid #444;
    overflow: hidden;
}

.compass-inner {
    width: 100%;
    height: 100%;
    position: absolute;
    top: 0;
    left: 0;
    transition: transform 0.1s linear;
}

.compass-inner div {
    position: absolute;
    font-size: 14px;
    font-weight: bold;
    color: #fff;
}

.compass-n {
    top: 8px;
    left: 50%;
    transform: translateX(-50%);
    color: #ffcc00;
}
.compass-e {
    top: 50%;
    right: 8px;
    transform: translateY(-50%);
}
.compass-s {
    bottom: 8px;
    left: 50%;
    transform: translateX(-50%);
}
.compass-w {
    top: 50%;
    left: 8px;
    transform: translateY(-50%);
}

.compass-pointer {
    position: absolute;
    top: 50%;
    left: 50%;
    width: 2px;
    height: 50px;
    background: red;
    transform: translate(-50%, -100%);
    z-index: 10;
}

.gyro-info {
    display: flex;
    gap: 12px;
    justify-content: center;
}

.gyro-item {
    text-align: center;
}

.gyro-item label {
    display: block;
    font-size: 12px;
    color: #aaa;
}

.gyro-item span {
    display: block;
    font-size: 16px;
    font-weight: bold;
    color: #4fc3f7;
}
/* ========== 底部海拔信息栏 ========== */
.altitude-info-bar {
    position: absolute;
    bottom: 0;
    left: 0;
    right: 0;
    z-index: 999;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0;
    height: 36px;
    background: linear-gradient(180deg, rgba(0, 0, 0, 0.65) 0%, rgba(0, 0, 0, 0.85) 100%);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    border-top: 1px solid rgba(255, 255, 255, 0.08);
    padding: 0 24px;
    font-family: 'Consolas', 'Monaco', 'Courier New', monospace;
    user-select: none;
}

.altitude-info-item {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 0 10px;
}

.altitude-info-label {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.5);
    letter-spacing: 0.5px;
    white-space: nowrap;
}

.altitude-info-value {
    font-size: 13px;
    color: #e0e0e0;
    font-weight: 600;
    letter-spacing: 0.3px;
    min-width: 64px;
    text-align: right;
    white-space: nowrap;
}

.altitude-info-value.hae {
    color: #4fc3f7;
}

.altitude-info-value.asl {
    color: #81c784;
}

.altitude-info-value.dtm {
    color: #34d399;
}

.altitude-info-value.dsm {
    color: #fbbf24;
}

.altitude-info-value.nhm {
    color: #fb7185;
}

.terrain-radio-group {
    margin-top: 4px;
}

.altitude-info-divider {
    width: 1px;
    height: 18px;
    background: rgba(255, 255, 255, 0.12);
}

/* 实景三维漫游悬浮工具条 */
.model-preview-toolbar {
    position: absolute;
    top: 16px;
    left: 20px;
    z-index: 99;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 16px;
    background: var(--el-bg-color-overlay, rgba(20, 20, 20, 0.88));
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    border: 1px solid var(--el-border-color, rgba(255, 255, 255, 0.15));
    border-radius: 8px;
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.3);
}

.model-preview-title {
    display: flex;
    align-items: center;
    gap: 8px;
}

.model-badge {
    background: var(--el-color-primary, #409eff);
    color: #fff;
    font-size: 11px;
    font-weight: 600;
    padding: 2px 6px;
    border-radius: 4px;
}

.model-badge.is-2d {
    background: var(--el-color-success, #10b981);
}

.model-sub-type {
    font-size: 12px;
    color: var(--el-text-color-secondary, #9ca3af);
    white-space: nowrap;
}

.model-name {
    font-size: 13px;
    font-weight: 500;
    color: var(--el-text-color-primary, #f3f4f6);
    max-width: 240px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.model-preview-actions {
    display: flex;
    align-items: center;
    gap: 6px;
}

.overlay-layer-panel {
    display: flex;
    flex-direction: column;
    gap: 10px;
    max-height: 460px;
    overflow-y: auto;
    padding-right: 4px;
}

.overlay-group-block {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding-bottom: 6px;
    border-bottom: 1px dashed var(--el-border-color-lighter);
}

.overlay-panel-title {
    font-size: 13px;
    font-weight: 600;
    color: var(--el-text-color-primary);
    border-bottom: 1px solid var(--el-border-color-lighter);
    padding-bottom: 6px;
}

.overlay-layer-item {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 4px 0;
}

.overlay-shots-item {
    border-top: 1px dashed var(--el-border-color-lighter);
    padding-top: 8px;
}

.overlay-item-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
}

.overlay-item-label {
    font-size: 12px;
    color: var(--el-text-color-regular);
}

.overlay-slider-row {
    display: flex;
    align-items: center;
    gap: 10px;
    padding-left: 4px;
}

.slider-label {
    font-size: 11px;
    color: var(--el-text-color-secondary);
    white-space: nowrap;
}
</style>
