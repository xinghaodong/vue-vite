<template>
    <div class="ai-route-page" :class="`is-right-${rightMode}`">
        <div id="aiRouteCesiumContainer" class="cesium-wrap"></div>

        <!-- 左侧任务控制栏（机巢闭环 + 飞行参数 + 图层） -->
        <RouteControlPanel
            :form="form"
            :places="places"
            :road-options="roadOptions"
            :selected-dock-id="selectedDockId"
            :selected-end-id="selectedEndId"
            :dock-pt="dockPt"
            :end-pt="endPt"
            :target-pts="targetPts"
            :return-to-home="returnToHome"
            :pick-mode="pickMode"
            :planning="planning"
            :layers-loading="layersLoading"
            :has-simulated="hasSimulated"
            :stats="stats"
            :visibility="visibility"
            :validation-report="validationReport"
            @toggle-pick="togglePickMode"
            @select-dock="handleSelectDock"
            @select-end="handleSelectEnd"
            @add-target-place="handleAddTargetPlace"
            @move-target="handleMoveTarget"
            @remove-target="handleRemoveTarget"
            @clear-targets="handleClearTargets"
            @toggle-return-home="handleToggleReturnHome"
            @search-roads="handleSearchRoads"
            @plan="handlePlanRoute"
            @clear="handleClearRoute"
            @toggle-layer="setLayerVisible"
            @reload-layers="loadLayers"
            @open-saved="handleOpenSavedDrawer"
        />

        <SavedRoutesDrawer
            :visible="savedDrawerVisible"
            :list="savedRoutes"
            :loading="savedLoading"
            :loading-id="loadingSavedId"
            :deleting-id="deletingSavedId"
            :active-id="activeSavedRouteId"
            @close="savedDrawerVisible = false"
            @refresh="refreshSavedRoutes"
            @load="handleLoadSavedRoute"
            @delete="handleDeleteSavedRoute"
        />

        <!-- 司空 2 同款快捷图层悬浮栏 -->
        <MapLayerFloatingBar
            :visibility="visibility"
            :stats="stats"
            :layers-loading="layersLoading"
            :sr-available="srAvailable"
            :sr-enabled="srEnabled"
            :sr-zones="srZones"
            @toggle-layer="setLayerVisible"
            @reload-layers="loadLayers"
            @toggle-sr="handleToggleSr"
            @fly-sr="handleFlyToSr"
        />

        <!-- 右侧统一工作面板（Tab：AI 助手 / 校验报告 / 航点清单） -->
        <aside v-if="rightMode !== 'mini'" class="right-dock" :class="{ collapsed: rightMode === 'rail' }">
            <div v-if="rightMode === 'rail'" class="collapsed-rail">
                <button
                    type="button"
                    class="rail-tab-btn"
                    title="AI 助手"
                    @click="openRightTab('chat')"
                >
                    AI
                </button>
                <button
                    type="button"
                    class="rail-tab-btn"
                    title="校验报告"
                    @click="openRightTab('report')"
                >
                    校
                    <span v-if="validationReport" class="tiny-dot" :class="validationReport.passed ? 'ok' : 'err'"></span>
                </button>
                <button
                    type="button"
                    class="rail-tab-btn"
                    title="航点清单"
                    @click="openRightTab('waypoints')"
                >
                    点
                </button>
                <button
                    type="button"
                    class="rail-tab-btn"
                    title="最小化为悬浮胶囊"
                    @click="rightMode = 'mini'"
                >
                    ⤡
                </button>
            </div>

            <template v-else>
                <header class="dock-tabs">
                    <button
                        type="button"
                        class="dock-tab"
                        :class="{ active: activeRightTab === 'chat' }"
                        @click="activeRightTab = 'chat'"
                    >
                        AI 助手
                    </button>
                    <button
                        type="button"
                        class="dock-tab"
                        :class="{ active: activeRightTab === 'report' }"
                        @click="activeRightTab = 'report'"
                    >
                        校验报告
                        <span
                            v-if="validationReport"
                            class="tab-dot"
                            :class="validationReport.passed ? 'ok' : 'err'"
                        ></span>
                    </button>
                    <button
                        type="button"
                        class="dock-tab"
                        :class="{ active: activeRightTab === 'waypoints' }"
                        @click="activeRightTab = 'waypoints'"
                    >
                        航点清单
                        <span v-if="waypoints.length" class="tab-count">{{ waypoints.length }}</span>
                    </button>
                    <button
                        type="button"
                        class="collapse-btn"
                        title="最小化为悬浮胶囊"
                        @click="rightMode = 'mini'"
                    >
                        ⤡
                    </button>
                    <button
                        type="button"
                        class="collapse-btn"
                        title="收起到侧边条"
                        @click="rightMode = 'rail'"
                    >
                        ×
                    </button>
                </header>

                <div class="dock-body">
                    <RouteChatPanel
                        v-show="activeRightTab === 'chat'"
                        :messages="chatMessages"
                        :loading="chatLoading"
                        @send="handleChatSend"
                        @confirm-places="handleConfirmPlaces"
                        @reset="handleChatReset"
                        @view-report="activeRightTab = 'report'"
                        @fly-route="flyToRoute(waypoints)"
                    />

                    <div v-show="activeRightTab === 'report'" class="dock-scroll">
                        <RouteValidationCard
                            :report="validationReport"
                            :grid-meta="gridMeta"
                            :input-hash="inputHash"
                            :return-to-home="activeReturnToHome"
                            :validating="validating"
                            :exporting="exporting"
                            :saving="savingRoute"
                            :saved-route-id="activeSavedRouteId"
                            @export-kmz="handleExportKmz"
                            @save-route="handleSaveRoute"
                            @update-saved="handleUpdateSavedRoute"
                        />
                    </div>

                    <div v-show="activeRightTab === 'waypoints'" class="dock-scroll">
                        <div v-if="!waypoints.length" class="wp-empty">
                            暂无航点，请先生成航线或通过 AI 助手规划。
                        </div>
                        <template v-else>
                            <div class="wp-toolbar">
                                <button type="button" class="wp-tool-btn" @click="applyNadirToTargets">
                                    巡检点一键俯拍
                                </button>
                                <button
                                    v-if="totalActionCount > 0"
                                    type="button"
                                    class="wp-tool-btn is-danger"
                                    @click="clearAllWaypointActions"
                                >
                                    清空动作 ({{ totalActionCount }})
                                </button>
                            </div>
                            <div class="wp-list">
                                <div
                                    v-for="(wp, idx) in waypoints"
                                    :key="`${wp.seq}-${idx}`"
                                    class="wp-card"
                                    :class="{ expanded: expandedWpIdx === idx }"
                                >
                                    <div class="wp-row" @click="toggleWaypointExpand(idx, wp)">
                                        <span class="wp-seq">#{{ wp.seq }}</span>
                                        <span class="wp-role" :class="waypointRole(wp, idx).cls">
                                            {{ waypointRole(wp, idx).label }}
                                        </span>
                                        <span class="wp-coord">{{ wp.lon.toFixed(5) }}, {{ wp.lat.toFixed(5) }}</span>
                                        <span v-if="wp.actions?.length" class="wp-act-badges" :title="formatWpActionsTitle(wp.actions)">
                                            {{ formatWpActionsIcons(wp.actions) }}
                                        </span>
                                        <span class="wp-alt">{{ Math.round(wp.altitude) }}m</span>
                                    </div>
                                    <WaypointActionEditor
                                        v-if="expandedWpIdx === idx"
                                        :model-value="wp.actions || []"
                                        :default-heading="wp.heading ?? 0"
                                        @update:model-value="list => handleUpdateWaypointActions(idx, list)"
                                    />
                                </div>
                            </div>
                        </template>
                    </div>
                </div>
            </template>
        </aside>

        <!-- 底部居中极简悬浮胶囊（rightMode === 'mini'） -->
        <div v-if="rightMode === 'mini'" class="mini-assistant-dock">
            <div class="mini-capsule">
                <div class="mini-composer">
                    <AiBearAvatar :mood="miniBearMood" :look="miniBearLook" :size="46" />
                    <textarea
                        ref="miniInputRef"
                        v-model="miniDraft"
                        rows="1"
                        class="mini-input"
                        placeholder="问问 AI 航线助手…"
                        @input="autoResizeMini"
                        @keydown.enter.exact.prevent="handleMiniSend"
                    ></textarea>
                    <button
                        type="button"
                        class="mini-send-circle"
                        title="发送"
                        :disabled="chatLoading || !miniDraft.trim()"
                        @click="handleMiniSend"
                    >
                        <svg viewBox="0 0 24 24" class="mini-arrow-icon" aria-hidden="true">
                            <path
                                d="M12 19V5M12 5L6 11M12 5L18 11"
                                stroke="currentColor"
                                stroke-width="2.2"
                                stroke-linecap="round"
                                stroke-linejoin="round"
                                fill="none"
                            />
                        </svg>
                    </button>
                </div>
            </div>

            <div class="mini-switcher">
                <button type="button" class="mini-sw-btn active" @click="openRightTab('chat')">AI 助手</button>
                <button type="button" class="mini-sw-btn" @click="openRightTab('report')">
                    报告
                    <span v-if="validationReport" class="mini-sw-dot" :class="validationReport.passed ? 'ok' : 'err'"></span>
                </button>
                <button type="button" class="mini-sw-btn" @click="openRightTab('waypoints')">
                    航点
                    <em v-if="waypoints.length">{{ waypoints.length }}</em>
                </button>
            </div>
        </div>

        <!-- 底部极简任务指标栏（对标司空 2 单行条） -->
        <footer class="bottom-telemetry-bar" :class="{ 'right-collapsed': rightMode !== 'dock' }">
            <div v-if="validationReport" class="route-metrics">
                <span>航线长度 <b>{{ (validationReport.totalDistanceM / 1000).toFixed(2) }} km</b></span>
                <i class="sep"></i>
                <span>预计耗时 <b>{{ formatDuration(validationReport.estimatedTimeSec) }}</b></span>
                <i class="sep"></i>
                <span>航点数 <b>{{ validationReport.waypointCount }}</b></span>
            </div>
            <div v-else class="route-metrics muted">
                <span>{{ pickModeHint }}</span>
            </div>

            <div class="cursor-metrics">
                <span>经纬度 <b>{{ cursorLon }}, {{ cursorLat }}</b></span>
                <i class="sep"></i>
                <span>ASL <b>{{ cursorASL }} m</b></span>
                <i class="sep"></i>
                <span>HAE <b>{{ cursorHAE }} m</b></span>
                <i class="sep"></i>
                <span>相机高度 <b>{{ cameraHeight }} m</b></span>
            </div>
        </footer>
    </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, onUnmounted } from 'vue';
import * as Cesium from 'cesium';
import 'cesium/Build/Cesium/Widgets/widgets.css';
import { ElMessage, ElMessageBox } from 'element-plus';
import { useCesiumViewer } from '@/composables/useCesiumViewer';
import {
    planAiRoute,
    chatAiRoute,
    validateAiRoute,
    exportRouteKmz,
    searchRoutePlaces,
    searchRouteRoads,
    cacheRoutePlace,
    saveAiRoute,
    updateSavedRoute,
    listSavedRoutes,
    getSavedRouteDetail,
    deleteSavedRoute,
} from '@/api/aiRoute';
import RouteControlPanel from './components/RouteControlPanel.vue';
import RouteValidationCard from './components/RouteValidationCard.vue';
import RouteChatPanel from './components/RouteChatPanel.vue';
import WaypointActionEditor from './components/WaypointActionEditor.vue';
import SavedRoutesDrawer from './components/SavedRoutesDrawer.vue';
import AiBearAvatar from './components/AiBearAvatar.vue';
import MapLayerFloatingBar from './components/MapLayerFloatingBar.vue';
import { useGeoLayers, aslToHae } from './composables/useGeoLayers';
import { useRouteRenderer } from './composables/useRouteRenderer';
import { useRouteInteraction } from './composables/useRouteInteraction';
import { TDT_KEY, searchTiandituTaiyuanWithStatus } from './utils/tiandituSearch';

const { viewer, cursorLon, cursorLat, cursorHAE, cursorASL, cameraHeight, initCesium } =
    useCesiumViewer('aiRouteCesiumContainer');

const {
    loading: layersLoading,
    hasSimulated,
    stats,
    visibility,
    loadLayers,
    setLayerVisible,
    destroyLayers,
} = useGeoLayers(viewer);

const { renderMarkers, renderRoute, flyToRoute, clearRoute, destroyRoute } = useRouteRenderer(viewer);

const form = reactive({
    viaRoads: [],
    heightMode: 'RELATIVE',
    cruiseHeight: 120,
    safetyMargin: 30,
    speed: 10,
    avoidWarningZones: false,
});

const places = ref([]);
const roadOptions = ref([]);
const returnToHome = ref(false);
const activeReturnToHome = ref(false);
const selectedDockId = ref('');
const selectedEndId = ref('');
const dockPt = ref(null);
const endPt = ref(null);
const targetPts = ref([]);
const pickMode = ref('');

const planning = ref(false);
const validating = ref(false);
const exporting = ref(false);
const waypoints = ref([]);
const expandedWpIdx = ref(-1);
const validationReport = ref(null);
const gridMeta = ref(null);
const inputHash = ref('');

// 已保存航线状态（复用后端 MySQL /cesium/*）
const savedDrawerVisible = ref(false);
const savedRoutes = ref([]);
const savedLoading = ref(false);
const savingRoute = ref(false);
const loadingSavedId = ref(null);
const deletingSavedId = ref(null);
const activeSavedRouteId = ref(null);
const activeSavedRouteName = ref('');

// 局部 Real-ESRGAN 超分影像测试层（太原南站 / 迎泽公园 19-20 级，本地 8091 静态服务）
const srAvailable = ref(false);
const srEnabled = ref(true);
const srZones = ref([]);
let srLayers = [];
let srBorders = [];
let removeSrCamListener = null;
const SR_SHOW_MAX_HEIGHT_M = 2000;

const getSrBaseUrl = () => {
    const envUrl = String(import.meta.env.VITE_SR_TILES_URL || '').trim();
    if (envUrl) return envUrl.replace(/\/+$/, '');
    return `http://${window.location.hostname}:8091`;
};

const getTerrainBaseUrl = () => {
    const envUrl = String(import.meta.env.VITE_TERRAIN_URL || '').trim();
    if (envUrl) return envUrl.endsWith('/') ? envUrl : `${envUrl}/`;
    return `http://${window.location.hostname}:8090/`;
};

const syncSrVisibilityByCamera = () => {
    const v = viewer.value;
    if (!v || v.isDestroyed?.()) return;
    const h = v.camera?.positionCartographic?.height ?? 0;
    const shouldShow = srEnabled.value && h <= SR_SHOW_MAX_HEIGHT_M;
    srLayers.forEach(l => {
        l.show = shouldShow;
    });
    srBorders.forEach(e => {
        e.show = srEnabled.value;
    });
};

const handleToggleSr = visible => {
    srEnabled.value = Boolean(visible);
    syncSrVisibilityByCamera();
    viewer.value?.scene?.requestRender?.();
};

const handleFlyToSr = zone => {
    const v = viewer.value;
    const target = zone?.center || srZones.value[0]?.center;
    if (!v || v.isDestroyed?.() || !target) return;
    v.camera.flyTo({
        destination: Cesium.Cartesian3.fromDegrees(target.lon, target.lat, 380),
        orientation: {
            heading: 0,
            pitch: Cesium.Math.toRadians(-90),
            roll: 0,
        },
        duration: 0.9,
    });
};

const clearSrOverlay = () => {
    const v = viewer.value;
    if (removeSrCamListener) {
        removeSrCamListener();
        removeSrCamListener = null;
    }
    if (v && !v.isDestroyed?.()) {
        srLayers.forEach(l => v.imageryLayers.remove(l, true));
        srBorders.forEach(e => v.entities.remove(e));
    }
    srLayers = [];
    srBorders = [];
};

const initSrOverlay = async () => {
    const v = viewer.value;
    if (!v || v.isDestroyed?.()) return;
    try {
        const resp = await fetch(`${getSrBaseUrl()}/meta.json`, { cache: 'no-cache' });
        if (!resp.ok) return;
        const meta = await resp.json();
        const zones = Array.isArray(meta?.zones) && meta.zones.length
            ? meta.zones
            : meta?.bounds
              ? [{ id: 'south-station', name: '太原南站', center: meta.center, bounds: meta.bounds }]
              : [];
        if (!zones.length || v.isDestroyed?.()) return;

        clearSrOverlay();
        srZones.value = zones;

        for (const z of zones) {
            const b = z?.bounds;
            if (!b || !Number.isFinite(b.west) || !Number.isFinite(b.east)) continue;
            // 内缩 1e-7°（约 1cm），防止 exact z18 边界因浮点舍入落到相邻瓦片外 1e-16 rad，
            // 进而触发 Cesium _createTileImagerySkeletons 内 Rectangle.intersection 返回 undefined 崩溃
            const eps = 1e-7;
            const rect = Cesium.Rectangle.fromDegrees(b.west + eps, b.south + eps, b.east - eps, b.north - eps);
            const provider = new Cesium.UrlTemplateImageryProvider({
                url: `${getSrBaseUrl()}/tiles/{z}/{x}/{y}.jpg`,
                tilingScheme: new Cesium.WebMercatorTilingScheme(),
                rectangle: rect,
                minimumLevel: Number(z.minZoom || 19),
                maximumLevel: Number(z.maxZoom || 19),
                tileWidth: 256,
                tileHeight: 256,
            });
            const layer = new Cesium.ImageryLayer(provider, {
                // 跳过远景粗地形瓦片（level < 14），避免 Cesium 内部在 minimumLevel=19 时
                // 因 veryCloseX > z19 瓦片宽度导致 clippedImageryRectangle 为 undefined 崩溃
                minimumTerrainLevel: 14,
            });
            v.imageryLayers.add(layer, Math.min(1, v.imageryLayers.length));
            srLayers.push(layer);

            const border = v.entities.add({
                id: `sr_zone_border_${z.id}`,
                rectangle: {
                    coordinates: rect,
                    fill: false,
                    outline: true,
                    outlineColor: Cesium.Color.fromCssColorString('#22d3ee').withAlpha(0.75),
                    outlineWidth: 1.5,
                    height: 0,
                },
            });
            srBorders.push(border);
        }

        srAvailable.value = srLayers.length > 0;
        removeSrCamListener = v.camera.changed.addEventListener(syncSrVisibilityByCamera);
        syncSrVisibilityByCamera();
        window.__setSrVisible = handleToggleSr;
        v.scene.requestRender?.();
    } catch {
        // 本地 8091 超分测试服务未启动时静默跳过
    }
};

// 右侧工作面板状态（'dock' 展开 | 'mini' 底部悬浮胶囊 | 'rail' 极窄收起条）
const activeRightTab = ref('chat');
const rightMode = ref('dock');
const miniDraft = ref('');
const miniInputRef = ref(null);
const chatMessages = ref([]);
const chatLoading = ref(false);
let msgSeed = 1;

const miniBearLook = computed(() => {
    const len = miniDraft.value.length;
    if (len === 0) return 50;
    return Math.min(92, 12 + len * 2.8);
});
const miniBearMood = computed(() => {
    if (chatLoading.value) return 'thinking';
    if (miniDraft.value.trim().length > 0) return 'typing';
    return 'idle';
});

const cleanPlaceName = name => String(name || '').replace(/【模拟起降点】/g, '').trim();

const formatDuration = sec => {
    const s = Math.max(0, Math.round(sec || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m > 0 ? `${m}分${r}秒` : `${r}秒`;
};

const pickModeHint = computed(() => {
    if (pickMode.value === 'dock') return '点选模式：在地图上点击设置机巢起降点';
    if (pickMode.value === 'target') return '连点模式：在地图上点击添加巡检目标点，完成后点「完成点选」';
    if (pickMode.value === 'to') return '点选模式：在地图上点击设置终点 E';
    return '未生成航线';
});

const openRightTab = tab => {
    activeRightTab.value = tab;
    rightMode.value = 'dock';
};

const autoResizeMini = () => {
    const el = miniInputRef.value;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
};

const handleMiniSend = () => {
    const text = miniDraft.value.trim();
    if (!text || chatLoading.value) return;
    miniDraft.value = '';
    if (miniInputRef.value) miniInputRef.value.style.height = 'auto';
    activeRightTab.value = 'chat';
    rightMode.value = 'dock';
    handleChatSend(text);
};

const syncMarkers = () => {
    renderMarkers({
        dockPt: dockPt.value,
        targetPts: targetPts.value,
        endPt: endPt.value,
        returnToHome: returnToHome.value,
        waypoints: waypoints.value,
    });
};

const approxDistanceM = (a, b) => {
    const dLat = (b.lat - a.lat) * 111320;
    const dLon = (b.lon - a.lon) * 111320 * Math.cos(((a.lat + b.lat) * Math.PI) / 360);
    return Math.hypot(dLon, dLat);
};

const waypointRole = (wp, idx) => {
    if (idx === 0) return { label: '机巢起飞', cls: 'role-dock' };
    if (idx === waypoints.value.length - 1) {
        return activeReturnToHome.value
            ? { label: '返航机巢', cls: 'role-dock' }
            : { label: '终点', cls: 'role-end' };
    }
    if (targetPts.value.some(t => approxDistanceM(t, wp) < 35)) {
        return { label: '巡检点', cls: 'role-target' };
    }
    return { label: '航点', cls: 'role-wp' };
};

const { bindInteractions, destroyInteractions } = useRouteInteraction(viewer, {
    pickMode,
    waypointsRef: waypoints,
    onMapPick: (pt, mode) => {
        if (mode === 'dock') {
            selectedDockId.value = '';
            dockPt.value = { lon: pt.lon, lat: pt.lat, name: '地图机巢' };
            pickMode.value = '';
        } else if (mode === 'to') {
            selectedEndId.value = '';
            endPt.value = { lon: pt.lon, lat: pt.lat, name: '地图终点' };
            pickMode.value = '';
        } else if (mode === 'target') {
            targetPts.value = [
                ...targetPts.value,
                { id: '', lon: pt.lon, lat: pt.lat, name: `地图点 ${targetPts.value.length + 1}` },
            ];
            // 巡检点支持连续点击加点，不自动退出 pickMode
        }
        syncMarkers();
    },
    onWaypointDragging: (idx, lon, lat) => {
        const list = waypoints.value.slice();
        if (!list[idx]) return;
        list[idx] = { ...list[idx], lon, lat };
        waypoints.value = list;
        if (idx === 0) {
            dockPt.value = { ...(dockPt.value || {}), lon, lat };
            if (activeReturnToHome.value && list.length > 1) {
                list[list.length - 1] = { ...list[list.length - 1], lon, lat };
            }
        } else if (idx === list.length - 1 && !activeReturnToHome.value) {
            endPt.value = { ...(endPt.value || {}), lon, lat };
        }
        renderRoute(list, validationReport.value?.badSegmentIndices || [], {
            returnToHome: activeReturnToHome.value,
            warnSegmentIndices: validationReport.value?.warnSegmentIndices || [],
            targetPts: targetPts.value,
            dockPt: dockPt.value,
            endPt: endPt.value,
        });
    },
    onWaypointDragEnd: async () => {
        await handleRevalidate();
    },
});

const togglePickMode = mode => {
    pickMode.value = pickMode.value === mode ? '' : mode;
};

const handleToggleReturnHome = val => {
    returnToHome.value = val;
    if (pickMode.value === 'to' && val) pickMode.value = '';
    syncMarkers();
};

const handleSelectDock = id => {
    const hit = places.value.find(p => p.id === id);
    selectedDockId.value = id || '';
    dockPt.value = hit ? { lon: hit.lon, lat: hit.lat, name: cleanPlaceName(hit.name) } : null;
    syncMarkers();
};

const handleSelectEnd = id => {
    const hit = places.value.find(p => p.id === id);
    selectedEndId.value = id || '';
    endPt.value = hit ? { lon: hit.lon, lat: hit.lat, name: cleanPlaceName(hit.name) } : null;
    syncMarkers();
};

const handleAddTargetPlace = id => {
    const hit = places.value.find(p => p.id === id);
    if (!hit) return;
    targetPts.value = [
        ...targetPts.value,
        { id: hit.id, lon: hit.lon, lat: hit.lat, name: cleanPlaceName(hit.name) },
    ];
    syncMarkers();
};

const handleMoveTarget = (idx, delta) => {
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= targetPts.value.length) return;
    const copy = targetPts.value.slice();
    const [item] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, item);
    targetPts.value = copy;
    syncMarkers();
};

const handleRemoveTarget = idx => {
    targetPts.value = targetPts.value.filter((_, i) => i !== idx);
    syncMarkers();
};

const handleClearTargets = () => {
    targetPts.value = [];
    syncMarkers();
};

const handleSearchRoads = async keyword => {
    try {
        const res = await searchRouteRoads({ keyword: keyword || '', limit: 30 });
        roadOptions.value = res?.data ?? res ?? [];
    } catch {
        // 静默忽略搜索失败
    }
};

const loadInitialMeta = async () => {
    try {
        const [pRes, rRes] = await Promise.all([
            searchRoutePlaces({ limit: 120 }),
            searchRouteRoads({ keyword: '', limit: 30 }),
        ]);
        places.value = pRes?.data ?? pRes ?? [];
        roadOptions.value = rRes?.data ?? rRes ?? [];

        // 默认预选「迎泽公园南门广场」作为机巢与「太原站西广场外围」作为终点，点对点干净起步
        const dock = places.value.find(p => p.name.includes('迎泽公园南门'));
        const sampleEnd = places.value.find(p => p.name.includes('太原站西广场外围'));
        if (dock) {
            selectedDockId.value = dock.id;
            dockPt.value = { lon: dock.lon, lat: dock.lat, name: cleanPlaceName(dock.name) };
        }
        targetPts.value = [];
        if (sampleEnd) {
            selectedEndId.value = sampleEnd.id;
            endPt.value = { lon: sampleEnd.lon, lat: sampleEnd.lat, name: cleanPlaceName(sampleEnd.name) };
        }
        syncMarkers();
    } catch (err) {
        ElMessage.error(`加载地点/路网清单失败: ${err?.message || '请检查后端 PostGIS 连接'}`);
    }
};

const applyRouteResult = (data, { switchToReport = false } = {}) => {
    const isClosedLoop = data.returnToHome !== undefined ? Boolean(data.returnToHome) : returnToHome.value;
    activeReturnToHome.value = isClosedLoop;
    waypoints.value = data.waypoints || [];
    if (!data.actionOnlyUpdate) {
        expandedWpIdx.value = -1;
        activeSavedRouteId.value = null;
        activeSavedRouteName.value = '';
    }
    validationReport.value = data.validationReport || null;
    if (data.gridMeta !== undefined) {
        gridMeta.value = data.gridMeta || null;
    }
    if (data.inputHash !== undefined) {
        inputHash.value = data.inputHash || '';
    }
    pickMode.value = '';

    syncMarkers();
    renderRoute(waypoints.value, validationReport.value?.badSegmentIndices || [], {
        returnToHome: isClosedLoop,
        warnSegmentIndices: validationReport.value?.warnSegmentIndices || [],
        targetPts: targetPts.value,
        dockPt: dockPt.value,
        endPt: endPt.value,
    });
    if (!data.actionOnlyUpdate) {
        flyToRoute(waypoints.value);
    }

    if (switchToReport) {
        openRightTab('report');
    }
};

const handlePlanRoute = async () => {
    if (!dockPt.value) {
        ElMessage.warning('请先选择机巢起降点');
        return;
    }
    if (returnToHome.value && targetPts.value.length === 0) {
        ElMessage.warning('机巢闭环模式请至少添加 1 个巡检目标点');
        return;
    }
    if (!returnToHome.value && !endPt.value) {
        ElMessage.warning('请选择终点 E');
        return;
    }

    planning.value = true;
    pickMode.value = '';
    try {
        const payload = {
            from: { lon: dockPt.value.lon, lat: dockPt.value.lat },
            returnToHome: returnToHome.value,
            viaRoads: form.viaRoads,
            heightMode: form.heightMode,
            cruiseHeight: form.cruiseHeight,
            safetyMargin: form.safetyMargin,
            speed: form.speed,
            avoidWarningZones: form.avoidWarningZones,
        };
        if (targetPts.value.length > 0) {
            payload.viaPoints = targetPts.value.map(pt => ({ lon: pt.lon, lat: pt.lat }));
        }
        if (!returnToHome.value) {
            payload.to = { lon: endPt.value.lon, lat: endPt.value.lat };
        }

        const res = await planAiRoute(payload);
        const data = res?.data ?? res;
        applyRouteResult(data, { switchToReport: true });

        if (validationReport.value?.passed) {
            ElMessage.success(`航线生成成功：${waypoints.value.length} 个航点`);
        } else {
            ElMessage.warning('航线已生成，但存在未通过校验项，请检查校验报告');
        }
    } catch (err) {
        ElMessage.error(err?.response?.data?.message || err?.message || '航线规划失败');
    } finally {
        planning.value = false;
    }
};

const handleRevalidate = async () => {
    if (waypoints.value.length < 2) return;
    validating.value = true;
    try {
        const res = await validateAiRoute({
            waypoints: waypoints.value,
            heightMode: form.heightMode,
            safetyMargin: form.safetyMargin,
            speed: form.speed,
        });
        const data = res?.data ?? res;
        waypoints.value = data.waypoints || waypoints.value;
        validationReport.value = data.validationReport || null;
        syncMarkers();
        renderRoute(waypoints.value, validationReport.value?.badSegmentIndices || [], {
            returnToHome: activeReturnToHome.value,
            warnSegmentIndices: validationReport.value?.warnSegmentIndices || [],
            targetPts: targetPts.value,
            dockPt: dockPt.value,
            endPt: endPt.value,
        });
    } catch (err) {
        ElMessage.error(err?.response?.data?.message || err?.message || '航线复核失败');
    } finally {
        validating.value = false;
    }
};

const handleClearRoute = () => {
    waypoints.value = [];
    expandedWpIdx.value = -1;
    validationReport.value = null;
    gridMeta.value = null;
    inputHash.value = '';
    activeSavedRouteId.value = null;
    activeSavedRouteName.value = '';
    clearRoute();
    syncMarkers();
};

// ---------------- 已保存航线（复用 MySQL /cesium/*） ----------------
const suggestRouteName = () => {
    const start = cleanPlaceName(dockPt.value?.name) || '起飞点';
    if (activeReturnToHome.value) {
        const firstTarget = cleanPlaceName(targetPts.value[0]?.name) || '巡检点';
        return `${start}→${firstTarget}(闭环)`;
    }
    const end = cleanPlaceName(endPt.value?.name) || '终点';
    return `${start}→${end}`;
};

const buildSavePayload = name => ({
    name,
    pointNum: waypoints.value.length,
    time: Math.round(Number(validationReport.value?.estimatedTimeSec) || 0),
    status: validationReport.value?.passed ? 1 : 0,
    speed: String(form.speed ?? 10),
    trackmileage: String(Math.round(Number(validationReport.value?.totalDistanceM) || 0)),
    heightMode: form.heightMode,
    returnToHome: activeReturnToHome.value,
    cruiseHeight: Number(form.cruiseHeight) || 120,
    safetyMargin: Number(form.safetyMargin) || 30,
    isSimulated: Boolean(validationReport.value?.isSimulated),
    validationPassed: Boolean(validationReport.value?.passed),
    dataVersion: validationReport.value?.dataVersion || '',
    dockName: cleanPlaceName(dockPt.value?.name) || '',
    endName: activeReturnToHome.value ? '' : cleanPlaceName(endPt.value?.name) || '',
    viaRoads: Array.isArray(form.viaRoads) ? form.viaRoads : [],
    targetPoints: targetPts.value.map(t => ({
        name: cleanPlaceName(t.name) || undefined,
        lon: Number(t.lon),
        lat: Number(t.lat),
    })),
    inputHash: inputHash.value || '',
    tempWaypoints: waypoints.value.map((w, idx) => ({
        seq: w.seq ?? idx + 1,
        latitude: Number(w.lat),
        longitude: Number(w.lon),
        height: Number(w.altitude ?? form.cruiseHeight ?? 120),
        aslHeight: Number.isFinite(Number(w.aslHeight)) ? Number(w.aslHeight) : undefined,
        groundAsl: Number.isFinite(Number(w.groundAsl)) ? Number(w.groundAsl) : undefined,
        speed: Number.isFinite(Number(w.speed)) ? Number(w.speed) : Number(form.speed ?? 10),
        heading: Number.isFinite(Number(w.heading)) ? Number(w.heading) : 0,
        actions: Array.isArray(w.actions) ? w.actions : [],
    })),
});

const refreshSavedRoutes = async () => {
    savedLoading.value = true;
    try {
        const res = await listSavedRoutes({ page: 1, pageSize: 50 });
        const data = res?.data ?? res;
        savedRoutes.value = Array.isArray(data?.list) ? data.list : [];
    } catch (err) {
        ElMessage.error(err?.response?.data?.message || err?.message || '获取已保存航线失败');
    } finally {
        savedLoading.value = false;
    }
};

const handleOpenSavedDrawer = () => {
    savedDrawerVisible.value = true;
    refreshSavedRoutes();
};

const handleSaveRoute = async () => {
    if (waypoints.value.length < 2) {
        ElMessage.warning('暂无可保存的航线');
        return;
    }
    let name = '';
    try {
        const { value } = await ElMessageBox.prompt('请输入航线名称', activeSavedRouteId.value ? '另存为新航线' : '保存航线', {
            confirmButtonText: '保存',
            cancelButtonText: '取消',
            inputValue: activeSavedRouteName.value ? `${activeSavedRouteName.value}副本` : suggestRouteName(),
            inputValidator: v => {
                if (!String(v || '').trim()) return '航线名称不能为空';
                if (String(v).trim().length > 100) return '名称不能超过 100 字';
                return true;
            },
        });
        name = String(value || '').trim();
    } catch {
        return;
    }

    savingRoute.value = true;
    try {
        const res = await saveAiRoute(buildSavePayload(name));
        const saved = res?.data ?? res;
        activeSavedRouteId.value = saved?.id ?? null;
        activeSavedRouteName.value = saved?.name || name;
        ElMessage.success(`已保存航线「${activeSavedRouteName.value}」`);
        if (savedDrawerVisible.value) refreshSavedRoutes();
    } catch (err) {
        ElMessage.error(err?.response?.data?.message || err?.message || '保存航线失败');
    } finally {
        savingRoute.value = false;
    }
};

const handleUpdateSavedRoute = async () => {
    if (!activeSavedRouteId.value || waypoints.value.length < 2) return;
    savingRoute.value = true;
    try {
        const name = activeSavedRouteName.value || suggestRouteName();
        const res = await updateSavedRoute({ id: Number(activeSavedRouteId.value), ...buildSavePayload(name) });
        const saved = res?.data ?? res;
        activeSavedRouteName.value = saved?.name || name;
        ElMessage.success(`已更新航线「${activeSavedRouteName.value}」`);
        if (savedDrawerVisible.value) refreshSavedRoutes();
    } catch (err) {
        ElMessage.error(err?.response?.data?.message || err?.message || '更新航线失败');
    } finally {
        savingRoute.value = false;
    }
};

const handleLoadSavedRoute = async id => {
    loadingSavedId.value = id;
    try {
        const res = await getSavedRouteDetail(id);
        const detail = res?.data ?? res;
        const rawWps = Array.isArray(detail?.tempWaypoints) ? detail.tempWaypoints : [];
        if (rawWps.length < 2) {
            throw new Error('该航线航点数据不足，无法加载');
        }

        const isLoop = Boolean(detail.returnToHome);
        const mode = detail.heightMode === 'ASL' ? 'ASL' : 'RELATIVE';
        form.heightMode = mode;
        form.cruiseHeight = Number(detail.cruiseHeight) || Number(rawWps[0]?.height) || 120;
        form.safetyMargin = Number(detail.safetyMargin) || 30;
        form.speed = Number(detail.speed) || Number(rawWps[0]?.speed) || 10;
        form.viaRoads = Array.isArray(detail.viaRoads) ? detail.viaRoads : [];
        returnToHome.value = isLoop;
        activeReturnToHome.value = isLoop;

        const restoredWps = rawWps
            .slice()
            .sort((a, b) => (Number(a.seq) || 0) - (Number(b.seq) || 0) || (a.id || 0) - (b.id || 0))
            .map((w, idx) => ({
                seq: Number(w.seq) || idx + 1,
                lon: Number(w.longitude),
                lat: Number(w.latitude),
                altitude: Number(w.height),
                aslHeight: w.aslHeight !== null && w.aslHeight !== undefined ? Number(w.aslHeight) : undefined,
                groundAsl: w.groundAsl !== null && w.groundAsl !== undefined ? Number(w.groundAsl) : 780,
                heightMode: mode,
                speed: Number(w.speed) || form.speed,
                heading: Number(w.heading) || 0,
                actions: Array.isArray(w.actions) ? w.actions : [],
            }));

        const findMatchingPlaceId = (pt, preferredName = '') => {
            if (!pt || !Array.isArray(places.value) || !places.value.length) return '';
            const near = places.value.filter(p => approxDistanceM(p, pt) < 50);
            if (!near.length) return '';
            const targetName = cleanPlaceName(preferredName);
            if (targetName) {
                const exact = near.find(p => cleanPlaceName(p.name) === targetName);
                if (exact) return exact.id;
            }
            near.sort((a, b) => approxDistanceM(a, pt) - approxDistanceM(b, pt));
            return near[0].id;
        };

        const firstWp = restoredWps[0];
        const lastWp = restoredWps[restoredWps.length - 1];
        const dockName = detail.dockName || '已保存起飞点';
        dockPt.value = { lon: firstWp.lon, lat: firstWp.lat, name: dockName };
        selectedDockId.value = findMatchingPlaceId(dockPt.value, dockName);

        if (isLoop) {
            selectedEndId.value = '';
            endPt.value = null;
        } else {
            const endName = detail.endName || '已保存终点';
            endPt.value = { lon: lastWp.lon, lat: lastWp.lat, name: endName };
            selectedEndId.value = findMatchingPlaceId(endPt.value, endName);
        }

        targetPts.value = Array.isArray(detail.targetPoints)
            ? detail.targetPoints.map((t, idx) => {
                  const pt = {
                      lon: Number(t.lon),
                      lat: Number(t.lat),
                      name: t.name || `巡检点${idx + 1}`,
                  };
                  return {
                      id: findMatchingPlaceId(pt, pt.name),
                      ...pt,
                  };
              })
            : [];

        waypoints.value = restoredWps;
        expandedWpIdx.value = -1;
        inputHash.value = detail.inputHash || '';
        gridMeta.value = null;
        activeSavedRouteId.value = detail.id;
        activeSavedRouteName.value = detail.name || '';
        savedDrawerVisible.value = false;

        // 加载后强制调一次服务端复核，刷新最新空域/障碍物合规状态并补齐精确 aslHeight/groundAsl
        await handleRevalidate();
        flyToRoute(waypoints.value);
        openRightTab('report');
        ElMessage.success(`已加载航线「${activeSavedRouteName.value}」`);
    } catch (err) {
        ElMessage.error(err?.response?.data?.message || err?.message || '加载航线失败');
    } finally {
        loadingSavedId.value = null;
    }
};

const handleDeleteSavedRoute = async item => {
    try {
        await ElMessageBox.confirm(`确定删除航线「${item.name}」吗？删除后不可恢复。`, '删除确认', {
            confirmButtonText: '删除',
            cancelButtonText: '取消',
            type: 'warning',
        });
    } catch {
        return;
    }

    deletingSavedId.value = item.id;
    try {
        await deleteSavedRoute(item.id);
        if (Number(activeSavedRouteId.value) === Number(item.id)) {
            activeSavedRouteId.value = null;
            activeSavedRouteName.value = '';
        }
        ElMessage.success(`已删除「${item.name}」`);
        await refreshSavedRoutes();
    } catch (err) {
        ElMessage.error(err?.response?.data?.message || err?.message || '删除航线失败');
    } finally {
        deletingSavedId.value = null;
    }
};

const totalActionCount = computed(() =>
    waypoints.value.reduce((sum, w) => sum + (Array.isArray(w.actions) ? w.actions.length : 0), 0),
);

const formatWpActionsIcons = actions => {
    if (!Array.isArray(actions) || !actions.length) return '';
    const icons = [];
    if (actions.some(a => a.type === 'rotateYaw')) icons.push('↻');
    if (actions.some(a => a.type === 'gimbalPitch')) icons.push('∠');
    if (actions.some(a => a.type === 'hover')) icons.push('⏱');
    if (actions.some(a => a.type === 'takePhoto')) icons.push('📷');
    return icons.join('');
};

const formatWpActionsTitle = actions => {
    if (!Array.isArray(actions) || !actions.length) return '';
    return actions
        .map(a => {
            if (a.type === 'rotateYaw') return `航向 ${a.headingDeg}°`;
            if (a.type === 'gimbalPitch') return `云台 ${a.pitchDeg}°`;
            if (a.type === 'hover') return `悬停 ${a.hoverTimeSec}s`;
            return '拍照';
        })
        .join(' → ');
};

const toggleWaypointExpand = (idx, wp) => {
    expandedWpIdx.value = expandedWpIdx.value === idx ? -1 : idx;
    handleFocusWaypoint(wp);
};

const syncRouteVisualOnly = () => {
    renderRoute(waypoints.value, validationReport.value?.badSegmentIndices || [], {
        returnToHome: activeReturnToHome.value,
        warnSegmentIndices: validationReport.value?.warnSegmentIndices || [],
        targetPts: targetPts.value,
        dockPt: dockPt.value,
        endPt: endPt.value,
    });
};

const handleUpdateWaypointActions = (idx, nextActions) => {
    const wp = waypoints.value[idx];
    if (!wp) return;
    wp.actions = Array.isArray(nextActions) ? nextActions : [];
    syncRouteVisualOnly();
};

const applyNadirToTargets = () => {
    if (!waypoints.value.length) return;
    const isLoop = activeReturnToHome.value;
    const lastDisplayIdx = isLoop && waypoints.value.length >= 3 ? waypoints.value.length - 2 : waypoints.value.length - 1;
    const matchedIndices = [];
    if (targetPts.value.length > 0) {
        for (const t of targetPts.value) {
            const idx = waypoints.value.findIndex((w, i) => i > 0 && approxDistanceM(w, t) < 30);
            if (idx >= 0 && !matchedIndices.includes(idx)) matchedIndices.push(idx);
        }
    }
    const preset = [
        { type: 'gimbalPitch', pitchDeg: -90 },
        { type: 'takePhoto' },
    ];
    if (matchedIndices.length > 0) {
        matchedIndices.forEach(i => {
            waypoints.value[i].actions = preset.map(a => ({ ...a }));
        });
        ElMessage.success(`已为 ${matchedIndices.length} 个巡检点设置垂直俯拍`);
    } else {
        const idx = Math.max(0, lastDisplayIdx);
        waypoints.value[idx].actions = preset.map(a => ({ ...a }));
        ElMessage.success(`当前为点对点直飞，已为终点 #${waypoints.value[idx].seq ?? idx + 1} 设置垂直俯拍`);
    }
    syncRouteVisualOnly();
};

const clearAllWaypointActions = () => {
    waypoints.value.forEach(w => {
        w.actions = [];
    });
    syncRouteVisualOnly();
    ElMessage.success('已清空所有航点动作');
};

const handleExportKmz = async () => {
    if (!waypoints.value.length || !validationReport.value?.passed) return;
    exporting.value = true;
    try {
        const dockName = cleanPlaceName(dockPt.value?.name || '机巢');
        const targetLabel = activeReturnToHome.value
            ? targetPts.value.map(t => cleanPlaceName(t.name)).filter(Boolean).slice(0, 2).join('') || '闭环'
            : cleanPlaceName(endPt.value?.name || '终点');
        const routeName = `M4TD${dockName}${targetLabel}`;
        const { blob, fileName, isSimulated } = await exportRouteKmz({
            routeName,
            waypoints: waypoints.value,
            heightMode: form.heightMode,
            safetyMargin: form.safetyMargin,
            speed: form.speed,
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        ElMessage.success(
            isSimulated
                ? `已导出 ${fileName}（含模拟数据，仅限司空 2 演示导入）`
                : `已导出 ${fileName}`,
        );
    } catch (err) {
        ElMessage.error(err?.data?.message || err?.message || 'KMZ 导出失败');
    } finally {
        exporting.value = false;
    }
};

const handleFocusWaypoint = wp => {
    if (!viewer.value || viewer.value.isDestroyed?.()) return;
    const target = Cesium.Cartesian3.fromDegrees(wp.lon, wp.lat, aslToHae(wp.aslHeight, wp.lon, wp.lat));
    viewer.value.camera.flyToBoundingSphere(new Cesium.BoundingSphere(target, 180), {
        duration: 0.6,
    });
};

// ---------------- AI 对话规划（POST /api/route/chat） ----------------
const PLACEHOLDER_PLACE_RE = /^(地图|地图机巢|地图终点|地图点\s*\d*|地图选点|自定义机巢|自定义点|当前机巢|起点|终点|机巢|巡检点\s*\d*)$/;

const toContextPoint = pt => {
    const point = { lon: pt.lon, lat: pt.lat };
    const name = cleanPlaceName(pt?.name);
    if (name && !PLACEHOLDER_PLACE_RE.test(name)) {
        point.name = name;
    }
    return point;
};

const buildChatContext = () => {
    const ctx = {
        returnToHome: returnToHome.value,
        viaRoads: form.viaRoads,
        cruiseHeight: form.cruiseHeight,
        heightMode: form.heightMode,
        speed: form.speed,
        safetyMargin: form.safetyMargin,
        avoidWarningZones: form.avoidWarningZones,
    };
    if (dockPt.value) {
        ctx.dock = toContextPoint(dockPt.value);
    }
    if (targetPts.value.length > 0) {
        const filteredVia =
            !returnToHome.value && endPt.value
                ? targetPts.value.filter(pt => approxDistanceM(pt, endPt.value) >= 5)
                : targetPts.value;
        if (filteredVia.length > 0) {
            ctx.viaPoints = filteredVia.map(toContextPoint);
        }
    }
    if (!returnToHome.value && endPt.value) {
        ctx.to = toContextPoint(endPt.value);
    }
    if (waypoints.value.length >= 2) {
        ctx.currentWaypoints = waypoints.value.map(w => ({
            seq: w.seq,
            lon: w.lon,
            lat: w.lat,
            altitude: w.altitude,
            aslHeight: w.aslHeight,
            heightMode: w.heightMode,
            speed: w.speed,
            heading: w.heading,
            actions: Array.isArray(w.actions) ? w.actions : [],
        }));
    }
    if (activeSavedRouteName.value) {
        ctx.savedRouteName = activeSavedRouteName.value;
    }
    if (validationReport.value && waypoints.value.length >= 2) {
        ctx.validationSummary = {
            totalDistanceM: Number(validationReport.value.totalDistanceM) || 0,
            estimatedTimeSec: Number(validationReport.value.estimatedTimeSec) || 0,
            passed: Boolean(validationReport.value.passed),
            isSimulated: Boolean(validationReport.value.isSimulated),
        };
    }
    return ctx;
};

const buildChatHistory = () =>
    chatMessages.value
        .filter(m => m.role === 'user' || m.role === 'assistant')
        .slice(-18)
        .map(m => ({ role: m.role, content: m.content }));

const syncContextFromResolved = (resolvedPlaces, parsedIntent) => {
    if (parsedIntent) {
        if (typeof parsedIntent.returnToHome === 'boolean') returnToHome.value = parsedIntent.returnToHome;
        if (typeof parsedIntent.avoidWarningZones === 'boolean') {
            form.avoidWarningZones = parsedIntent.avoidWarningZones;
        }
        if (parsedIntent.heightMode === 'RELATIVE' || parsedIntent.heightMode === 'ASL') {
            form.heightMode = parsedIntent.heightMode;
        }
        if (Number.isFinite(parsedIntent.cruiseHeight)) form.cruiseHeight = parsedIntent.cruiseHeight;
        if (Number.isFinite(parsedIntent.speed)) form.speed = parsedIntent.speed;
        if (Number.isFinite(parsedIntent.safetyMargin)) form.safetyMargin = parsedIntent.safetyMargin;
    }

    if (resolvedPlaces) {
        const isContextSyntheticId = id => String(id || '').startsWith('context-');
        const isValidPlaceId = id =>
            Boolean(id) && !isContextSyntheticId(id) && places.value.some(p => p.id === id);

        if (resolvedPlaces.dock) {
            const incomingDock = resolvedPlaces.dock;
            if (isContextSyntheticId(incomingDock.id)) {
                const sameSpot = dockPt.value && approxDistanceM(dockPt.value, incomingDock) < 50;
                const keptId = sameSpot && isValidPlaceId(selectedDockId.value) ? selectedDockId.value : '';
                selectedDockId.value = keptId;
                const keptName = (sameSpot && dockPt.value?.name) || cleanPlaceName(incomingDock.name);
                dockPt.value = { lon: incomingDock.lon, lat: incomingDock.lat, name: keptName };
            } else {
                selectedDockId.value = isValidPlaceId(incomingDock.id) ? incomingDock.id : '';
                dockPt.value = {
                    lon: incomingDock.lon,
                    lat: incomingDock.lat,
                    name: cleanPlaceName(incomingDock.name),
                };
            }
        }
        if (Array.isArray(resolvedPlaces.targets) && resolvedPlaces.targets.length) {
            const prevTargets = targetPts.value;
            targetPts.value = resolvedPlaces.targets.map((t, idx) => {
                if (isContextSyntheticId(t.id)) {
                    const matched =
                        (prevTargets[idx] && approxDistanceM(prevTargets[idx], t) < 35 && prevTargets[idx]) ||
                        prevTargets.find(p => approxDistanceM(p, t) < 35);
                    if (matched) {
                        return {
                            id: isValidPlaceId(matched.id) ? matched.id : '',
                            lon: t.lon,
                            lat: t.lat,
                            name: matched.name || cleanPlaceName(t.name),
                        };
                    }
                    return {
                        id: '',
                        lon: t.lon,
                        lat: t.lat,
                        name: cleanPlaceName(t.name),
                    };
                }
                return {
                    id: isValidPlaceId(t.id) ? t.id : '',
                    lon: t.lon,
                    lat: t.lat,
                    name: cleanPlaceName(t.name),
                };
            });
        }
        if (resolvedPlaces.to) {
            const incomingTo = resolvedPlaces.to;
            if (isContextSyntheticId(incomingTo.id)) {
                const sameSpot = endPt.value && approxDistanceM(endPt.value, incomingTo) < 50;
                const keptId = sameSpot && isValidPlaceId(selectedEndId.value) ? selectedEndId.value : '';
                selectedEndId.value = keptId;
                const keptName = (sameSpot && endPt.value?.name) || cleanPlaceName(incomingTo.name);
                endPt.value = { lon: incomingTo.lon, lat: incomingTo.lat, name: keptName };
            } else {
                selectedEndId.value = isValidPlaceId(incomingTo.id) ? incomingTo.id : '';
                endPt.value = {
                    lon: incomingTo.lon,
                    lat: incomingTo.lat,
                    name: cleanPlaceName(incomingTo.name),
                };
            }
        }
        if (Array.isArray(resolvedPlaces.viaRoads) && resolvedPlaces.viaRoads.length) {
            form.viaRoads = resolvedPlaces.viaRoads;
        }
    }
    if (!returnToHome.value && endPt.value && targetPts.value.length > 0) {
        targetPts.value = targetPts.value.filter(pt => approxDistanceM(pt, endPt.value) >= 5);
    }
    syncMarkers();
};

const sendChatRequest = async ({
    message,
    confirmPlaceSelections = undefined,
    pendingToolCalls = undefined,
    displayText = null,
}) => {
    const trimmed = String(message || '').trim();
    if (!trimmed) return;

    const history = buildChatHistory();
    chatMessages.value.push({
        id: `u-${msgSeed++}`,
        role: 'user',
        content: displayText || trimmed,
    });

    chatLoading.value = true;
    try {
        const payload = {
            message: trimmed,
            history,
            context: buildChatContext(),
        };
        if (confirmPlaceSelections?.length) {
            payload.confirmPlaceSelections = confirmPlaceSelections;
        }
        if (pendingToolCalls?.length) {
            payload.pendingToolCalls = pendingToolCalls;
        }

        const res = await chatAiRoute(payload);
        const data = res?.data ?? res;

        if (data.action === 'reset') {
            handleClearRoute();
        }

        if (data.resolvedPlaces || data.parsedIntent) {
            syncContextFromResolved(data.resolvedPlaces, data.parsedIntent);
        }

        let routeSummary = null;
        if (data.status === 'planned' && data.routeResult) {
            applyRouteResult(data.routeResult, { switchToReport: false });
            const rep = data.routeResult.validationReport;
            // 仅更新航点动作时直接展示后端 reply 明细，不再重复弹出“已生成合规航线”大卡片
            if (rep && !data.routeResult.actionOnlyUpdate) {
                const isLoop = Boolean(data.routeResult.returnToHome);
                const startLabel = cleanPlaceName(dockPt.value?.name) || '机巢';
                const viaLabels = targetPts.value.map(t => cleanPlaceName(t.name)).filter(Boolean);
                const nodeLabels = isLoop
                    ? viaLabels
                    : [...viaLabels, cleanPlaceName(endPt.value?.name) || '终点'];
                const pathParts = [startLabel, ...nodeLabels];
                const routePathText = isLoop ? `${pathParts.join(' → ')} → 返航` : pathParts.join(' → ');
                const modeLabel = form.heightMode === 'ASL' ? '正高' : '相对起飞';
                const heightText = `${modeLabel} ${Math.round(form.cruiseHeight)}m · ${form.speed}m/s`;

                routeSummary = {
                    passed: Boolean(rep.passed),
                    returnToHome: isLoop,
                    routePathText,
                    heightText,
                    distanceKm: (rep.totalDistanceM / 1000).toFixed(2),
                    durationText: formatDuration(rep.estimatedTimeSec),
                    waypointCount: rep.waypointCount,
                    isSimulated: Boolean(rep.isSimulated),
                };
            }
        }

        // 若后端透出本地未命中的太原地名，使用浏览器端天地图 v2/search 实时检索候选
        let externalAmbiguities = [];
        let replyText = data.reply || '已收到指令。';
        let msgStatus = data.status;
        const unmatched = Array.isArray(data.unmatchedPlaces) ? data.unmatchedPlaces : [];
        if (unmatched.length > 0) {
            const searchResults = await Promise.all(
                unmatched.map(async item => {
                    const res = await searchTiandituTaiyuanWithStatus(item.query, 6);
                    return {
                        role: item.role,
                        query: item.query,
                        candidates: res.items,
                        failed: res.failed,
                    };
                }),
            );
            externalAmbiguities = searchResults
                .filter(r => r.candidates.length > 0)
                .map(r => ({
                    role: r.role,
                    query: r.query,
                    candidates: r.candidates,
                    isExternal: true,
                }));
            const anyFailed = searchResults.some(r => r.candidates.length === 0 && r.failed);
            const allEmptyOk = searchResults.every(r => r.candidates.length === 0 && !r.failed);

            if (externalAmbiguities.length > 0) {
                msgStatus = 'need_disambiguation';
                if (externalAmbiguities.length === unmatched.length && !(data.ambiguities || []).length) {
                    replyText = '本地库未命中，已从天地图（太原范围）检索到以下候选，请点击确认并自动缓存入库：';
                } else {
                    replyText = `${replyText}\n已从天地图（太原范围）检索到部分候选，请点击确认并自动缓存入库：`;
                }
            } else if (anyFailed) {
                replyText = `${replyText}\n天地图在线检索暂不可用，请稍后重试或直接地图点选。`;
            } else if (allEmptyOk) {
                replyText = `${replyText}\n本地库与天地图太原范围内均未收录（可尝试正式地标名或直接地图点选）。`;
            }
        }

        const filteredQuestions =
            externalAmbiguities.length > 0 && externalAmbiguities.length === unmatched.length
                ? (data.questions || []).filter(q => q?.field !== 'place_not_found')
                : data.questions || [];

        chatMessages.value.push({
            id: `a-${msgSeed++}`,
            role: 'assistant',
            content: replyText,
            status: msgStatus,
            intentSource: data.intentSource,
            questions: filteredQuestions,
            ambiguities: data.ambiguities || [],
            externalAmbiguities,
            warnings: data.warnings || [],
            sourcePrompt: trimmed,
            pendingToolCalls: Array.isArray(data.pendingToolCalls) ? data.pendingToolCalls : null,
            confirmed: false,
            routeSummary,
        });
    } catch (err) {
        chatMessages.value.push({
            id: `a-${msgSeed++}`,
            role: 'assistant',
            status: 'error',
            content: err?.response?.data?.message || err?.message || 'AI 对话规划请求失败，请检查后端服务状态。',
        });
    } finally {
        chatLoading.value = false;
    }
};

const handleChatSend = text => sendChatRequest({ message: text });

const handleConfirmPlaces = async ({ messageId, sourcePrompt, items = [], selections = undefined }) => {
    const targetMsg = chatMessages.value.find(m => m.id === messageId);
    const normalizedItems = items.length
        ? items
        : (selections || []).map(s => ({
              role: s.role,
              query: s.query,
              candidate: { id: s.placeId, name: s.query },
              isExternal: false,
          }));
    if (!normalizedItems.length) return;

    chatLoading.value = true;
    const confirmSelections = [];
    try {
        for (const item of normalizedItems) {
            const cand = item.candidate;
            if (item.isExternal) {
                const cacheRes = await cacheRoutePlace({
                    name: cand.name,
                    lon: cand.lon,
                    lat: cand.lat,
                    type: item.role === 'dock' ? 'takeoff' : 'poi',
                    source: 'tianditu',
                    address: cand.address || undefined,
                });
                const saved = cacheRes?.data ?? cacheRes;
                if (!saved?.id) {
                    throw new Error(`缓存地点「${cand.name}」失败，未返回有效 ID`);
                }
                const savedId = String(saved.id);
                if (!places.value.some(p => String(p.id) === savedId)) {
                    places.value = [
                        ...places.value,
                        {
                            id: saved.id,
                            name: saved.name || cand.name,
                            type: saved.type || (item.role === 'dock' ? 'takeoff' : 'poi'),
                            lon: saved.lon ?? cand.lon,
                            lat: saved.lat ?? cand.lat,
                            source: saved.source || 'tianditu',
                        },
                    ];
                }
                confirmSelections.push({ role: item.role, query: item.query, placeId: savedId });
            } else {
                confirmSelections.push({ role: item.role, query: item.query, placeId: String(cand.id) });
            }
        }
    } catch (err) {
        chatLoading.value = false;
        ElMessage.error(err?.response?.data?.message || err?.message || '缓存天地图地点失败');
        return;
    }

    if (targetMsg) targetMsg.confirmed = true;
    const label = normalizedItems.map(s => s.candidate?.name || s.query).join('、');
    chatLoading.value = false;
    await sendChatRequest({
        message: sourcePrompt || '确认地点并规划航线',
        confirmPlaceSelections: confirmSelections,
        pendingToolCalls: targetMsg?.pendingToolCalls || undefined,
        displayText: `已确认地点：${label}`,
    });
};

const handleChatReset = () => {
    chatMessages.value = [];
};

// ---------------- 底图就绪后再挂载业务图层（严格复用既有逻辑） ----------------
const waitForInitialGlobe = async (v, { minWaitMs = 600, maxWaitMs = 5000, settleMs = 350 } = {}) => {
    if (!v || v.isDestroyed?.()) return;
    const start = performance.now();

    for (let i = 0; i < 4; i++) {
        await new Promise(resolve => requestAnimationFrame(resolve));
        if (v.isDestroyed?.()) return;
    }

    await new Promise(resolve => {
        let settled = false;
        let sawPending = false;
        let minTimer = null;
        let maxTimer = null;
        let removeListener = () => {};

        const done = () => {
            if (settled) return;
            settled = true;
            clearTimeout(minTimer);
            clearTimeout(maxTimer);
            removeListener();
            resolve();
        };

        const elapsed = performance.now() - start;
        const waitMoreMin = Math.max(0, minWaitMs - elapsed);
        maxTimer = setTimeout(done, Math.max(waitMoreMin, maxWaitMs - elapsed));

        const tryFinish = remaining => {
            if (remaining > 0) sawPending = true;
            if (remaining === 0 && (sawPending || v.scene.globe.tilesLoaded)) {
                const nowElapsed = performance.now() - start;
                if (nowElapsed >= minWaitMs) {
                    done();
                } else if (!minTimer) {
                    minTimer = setTimeout(done, minWaitMs - nowElapsed);
                }
            }
        };

        removeListener = v.scene.globe.tileLoadProgressEvent.addEventListener(tryFinish);
        if (v.scene.globe.tilesLoaded) {
            minTimer = setTimeout(done, waitMoreMin);
        }
    });

    if (v.isDestroyed?.()) return;
    await new Promise(resolve => setTimeout(resolve, settleMs));
    await new Promise(resolve => requestAnimationFrame(resolve));
};

onMounted(async () => {
    const tdtSubdomains = ['0', '1', '2', '3', '4', '5', '6', '7'];

    await initCesium('aiRouteCesiumContainer', {
        depthTestAgainstTerrain: true,
        debugShowFramesPerSecond: true,
        requestRenderMode: true,
        maximumRenderTimeChange: Infinity,
        maximumScreenSpaceError:1.8,
        shouldAnimate: false,
        baseLayer: new Cesium.ImageryLayer(
            new Cesium.WebMapTileServiceImageryProvider({
                url: `https://t{s}.tianditu.gov.cn/img_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=img&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILEMATRIX={TileMatrix}&TILEROW={TileRow}&TILECOL={TileCol}&tk=${TDT_KEY}`,
                subdomains: tdtSubdomains,
                layer: 'img',
                style: 'default',
                format: 'tiles',
                tileMatrixSetID: 'w',
                maximumLevel: 18,
            }),
        ),
    });
    if (!viewer.value) return;

    // 本地/同域山西地形服务（Quantized-Mesh 1.0，生产环境走 Nginx /terrain/，本地回退 :8090）
    try {
        viewer.value.terrainProvider = await Cesium.CesiumTerrainProvider.fromUrl(
            getTerrainBaseUrl(),
            { requestVertexNormals: true },
        );
    } catch (e) {
        console.warn('山西地形加载失败，回退为平滑椭球面:', e);
    }

    // 临时切换为 Cesium 官方全球地形（必须在 initCesium 注入 Ion Token 之后再调用）
    // viewer.value.terrainProvider = await Cesium.createWorldTerrainAsync({
    //     requestVertexNormals: true,
    // });

    viewer.value.imageryLayers.addImageryProvider(
        new Cesium.WebMapTileServiceImageryProvider({
            url: `https://t{s}.tianditu.gov.cn/cia_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=cia&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILEMATRIX={TileMatrix}&TILEROW={TileRow}&TILECOL={TileCol}&tk=${TDT_KEY}`,
            subdomains: tdtSubdomains,
            layer: 'cia',
            style: 'default',
            format: 'tiles',
            tileMatrixSetID: 'w',
            maximumLevel: 18,
        }),
    );

    viewer.value.camera.setView({
        destination: Cesium.Cartesian3.fromDegrees(112.562, 37.835, 6200),
        orientation: {
            heading: 0,
            pitch: Cesium.Math.toRadians(-90),
            roll: 0,
        },
    });
    viewer.value.scene.requestRender?.();

    bindInteractions();

    await waitForInitialGlobe(viewer.value, { minWaitMs: 600, maxWaitMs: 5000, settleMs: 350 });
    if (!viewer.value || viewer.value.isDestroyed?.()) return;

    await loadInitialMeta();
    if (!viewer.value || viewer.value.isDestroyed?.()) return;

    loadLayers()
        .catch(err => {
            console.error('[aiRoutePlan] 加载空间图层失败:', err);
            ElMessage.error(`加载空间图层失败: ${err?.message || '请确认 PG_ENABLED=true 并已重启后端'}`);
        })
        .finally(() => {
            initSrOverlay();
        });
});

onUnmounted(() => {
    clearSrOverlay();
    if (window.__setSrVisible === handleToggleSr) delete window.__setSrVisible;
    destroyInteractions();
    destroyRoute();
    destroyLayers();
});
</script>

<style scoped>
.ai-route-page {
    --left-rail-w: 310px;
    position: relative;
    width: 100%;
    height: 100vh;
    overflow: hidden;
    background: #141518;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif;
}

.cesium-wrap {
    width: 100%;
    height: 100%;
}

.cesium-wrap :deep(.cesium-performanceDisplay-defaultContainer) {
    top: 10px;
    left: auto;
    right: 372px;
}

.ai-route-page.is-right-rail .cesium-wrap :deep(.cesium-performanceDisplay-defaultContainer) {
    right: 50px;
}

.ai-route-page.is-right-mini .cesium-wrap :deep(.cesium-performanceDisplay-defaultContainer) {
    right: 12px;
}

/* 右侧统一工作面板（司空 2 中性深灰体系） */
.right-dock {
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    height: 100vh;
    max-height: 100vh;
    width: 360px;
    z-index: 20;
    display: flex;
    flex-direction: column;
    color: #efefef;
    background: #141414;
    border: none;
    border-left: 1px solid #262626;
    border-radius: 0;
    box-shadow: -2px 0 12px rgba(0, 0, 0, 0.4);
    overflow: hidden;
}

.right-dock.collapsed {
    width: 38px;
    height: auto;
    max-height: none;
    bottom: auto;
    border-bottom: 1px solid #262626;
}

.collapsed-rail {
    display: flex;
    flex-direction: column;
    padding: 4px;
    gap: 4px;
}

.rail-tab-btn {
    position: relative;
    width: 28px;
    height: 32px;
    border: none;
    border-radius: 5px;
    background: #222222;
    color: #b8b8b8;
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
}

.rail-tab-btn:hover {
    background: #303030;
    color: #1f9dff;
}

.tiny-dot {
    position: absolute;
    top: 3px;
    right: 3px;
    width: 5px;
    height: 5px;
    border-radius: 50%;
}

.tiny-dot.ok,
.tab-dot.ok {
    background: #16a34a;
}

.tiny-dot.err,
.tab-dot.err {
    background: #dc2626;
}

.dock-tabs {
    display: flex;
    align-items: center;
    height: 44px;
    background: #141414;
    border-bottom: 1px solid #242424;
    flex-shrink: 0;
}

.dock-tab {
    flex: 1;
    height: 100%;
    border: none;
    border-bottom: 2px solid transparent;
    background: transparent;
    color: #7c7c7c;
    font-size: 12.5px;
    font-weight: 500;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    padding: 0 6px;
    white-space: nowrap;
}

.dock-tab:hover {
    color: #efefef;
}

.dock-tab.active {
    color: #efefef;
    font-weight: 600;
    border-bottom-color: #1f9dff;
    background: transparent;
}

.tab-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
}

.tab-count {
    font-size: 10px;
    padding: 0 4px;
    border-radius: 3px;
    background: #2a2c32;
    color: #9aa0a6;
    font-variant-numeric: tabular-nums;
}

.collapse-btn {
    width: 30px;
    height: 100%;
    border: none;
    border-left: 1px solid #23252c;
    background: transparent;
    color: #8b909a;
    font-size: 13px;
    cursor: pointer;
}

.collapse-btn:hover {
    color: #f1f5f9;
    background: #1c1e23;
}

/* 底部居中极简悬浮胶囊 */
.mini-assistant-dock {
    position: absolute;
    bottom: 44px;
    left: calc(var(--left-rail-w) + (100vw - var(--left-rail-w)) / 2);
    transform: translateX(-50%);
    width: min(460px, calc(100vw - var(--left-rail-w) - 52px));
    z-index: 22;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
}

.mini-capsule {
    width: 100%;
    border-radius: 22px;
    background: rgba(24, 25, 29, 0.9);
    backdrop-filter: blur(18px);
    border: 1px solid rgba(255, 255, 255, 0.11);
    box-shadow: 0 12px 36px rgba(0, 0, 0, 0.5);
    padding: 10px 10px 10px 18px;
}

.mini-composer {
    display: flex;
    align-items: center;
    gap: 10px;
}

.mini-input {
    flex: 1;
    min-height: 24px;
    height: 28px;
    max-height: 128px;
    resize: none;
    border: none;
    outline: none;
    background: transparent;
    color: #f1f5f9;
    font-size: 13.5px;
    line-height: 1.5;
    padding: 3px 0;
    font-family: inherit;
    overflow-y: auto;
    scrollbar-width: none;
    -ms-overflow-style: none;
}

.mini-input::-webkit-scrollbar {
    display: none !important;
    width: 0 !important;
    height: 0 !important;
}

.mini-input::placeholder {
    color: #8b909a;
}

.mini-send-circle {
    width: 30px;
    height: 30px;
    border: none;
    border-radius: 50%;
    background: #f1f5f9;
    color: #111214;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition: opacity 0.15s ease, transform 0.15s ease;
    flex-shrink: 0;
}

.mini-send-circle:hover:not(:disabled) {
    transform: translateY(-1px);
    opacity: 0.92;
}

.mini-send-circle:disabled {
    background: #2f323b;
    color: #6b7280;
    cursor: not-allowed;
    transform: none;
}

.mini-arrow-icon {
    width: 15px;
    height: 15px;
}

.mini-switcher {
    display: inline-flex;
    align-items: center;
    padding: 3px;
    border-radius: 999px;
    background: rgba(24, 25, 29, 0.88);
    backdrop-filter: blur(14px);
    border: 1px solid rgba(255, 255, 255, 0.1);
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.4);
    gap: 2px;
}

.mini-sw-btn {
    border: none;
    border-radius: 999px;
    background: transparent;
    color: #a1a7b3;
    font-size: 11.5px;
    padding: 4px 12px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 5px;
}

.mini-sw-btn:hover {
    color: #f1f5f9;
}

.mini-sw-btn.active {
    background: rgba(255, 255, 255, 0.12);
    color: #f8fafc;
    font-weight: 500;
}

.mini-sw-btn em {
    font-style: normal;
    font-size: 10px;
    color: #9aa0a6;
}

.mini-sw-dot {
    width: 5px;
    height: 5px;
    border-radius: 50%;
}

.mini-sw-dot.ok { background: #22c55e; }
.mini-sw-dot.err { background: #ef4444; }

.dock-body {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
}

.dock-scroll {
    flex: 1;
    overflow-y: auto;
    min-height: 0;
    scrollbar-width: thin;
    scrollbar-color: #3a3a3a transparent;
}

.dock-scroll::-webkit-scrollbar {
    width: 4px !important;
    height: 4px !important;
}

.dock-scroll::-webkit-scrollbar-track {
    background: transparent !important;
}

.dock-scroll::-webkit-scrollbar-thumb {
    background: #3a3a3a !important;
    border-radius: 2px !important;
}

.dock-scroll::-webkit-scrollbar-thumb:hover {
    background: #4a4a4a !important;
}

/* 航点清单 */
.wp-empty {
    padding: 32px 16px;
    margin: 12px;
    text-align: center;
    font-size: 11.5px;
    color: #7c7c7c;
    background: #222222;
    border: none;
    border-radius: 8px;
}

.wp-toolbar {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 10px 12px 0;
}

.wp-tool-btn {
    border: 1px solid #2d4261;
    background: #1d2736;
    color: #93c5fd;
    font-size: 11px;
    padding: 4px 8px;
    border-radius: 5px;
    cursor: pointer;
}

.wp-tool-btn:hover {
    background: #24354c;
}

.wp-tool-btn.is-danger {
    margin-left: auto;
    border-color: #5c2b2e;
    background: #2d181a;
    color: #fca5a5;
}

.wp-tool-btn.is-danger:hover {
    background: #3f2023;
}

.wp-list {
    padding: 10px 12px;
    display: flex;
    flex-direction: column;
    gap: 6px;
}

.wp-card {
    border-radius: 6px;
    background: #222222;
    overflow: hidden;
    border: 1px solid transparent;
}

.wp-card.expanded {
    border-color: #353842;
}

.wp-row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 10px;
    border-radius: 6px;
    background: transparent;
    border: none;
    font-size: 11.5px;
    cursor: pointer;
    transition: background-color 0.15s ease;
}

.wp-act-badges {
    font-size: 11px;
    letter-spacing: 1px;
    flex-shrink: 0;
}

.wp-row:hover {
    background: #2e2e2e;
}

.wp-seq {
    width: 28px;
    color: #9aa0a6;
    font-weight: 600;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    flex-shrink: 0;
}

.wp-role {
    padding: 1px 5px;
    border-radius: 2px;
    font-size: 10px;
    font-weight: 600;
    flex-shrink: 0;
}

.role-dock {
    background: #172a1f;
    color: #86efac;
    border: 1px solid #245238;
}

.role-target {
    background: #2e2313;
    color: #fcd34d;
    border: 1px solid #5c431e;
}

.role-end {
    background: #2d181a;
    color: #fca5a5;
    border: 1px solid #5c2b2e;
}

.role-wp {
    background: #1d2736;
    color: #93c5fd;
    border: 1px solid #2d4261;
}

.wp-coord {
    flex: 1;
    color: #d1d5db;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 10px;
}

.wp-alt {
    color: #e8eaed;
    font-weight: 600;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-variant-numeric: tabular-nums;
    flex-shrink: 0;
}

/* 底部极简指标栏 */
.bottom-telemetry-bar {
    position: absolute;
    left: var(--left-rail-w);
    right: 360px;
    bottom: 0;
    height: 30px;
    z-index: 15;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 0 12px;
    background: #141414;
    border-top: 1px solid #242424;
    border-radius: 0;
    font-size: 11px;
    color: #7c7c7c;
    white-space: nowrap;
    overflow: hidden;
}

.bottom-telemetry-bar.right-collapsed {
    right: 0;
}

.route-metrics,
.cursor-metrics {
    display: flex;
    align-items: center;
    gap: 10px;
}

.route-metrics.muted {
    color: #9aa0a6;
}

.bottom-telemetry-bar b {
    font-weight: 600;
    color: #e8eaed;
    margin-left: 3px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-variant-numeric: tabular-nums;
}

.sep {
    display: inline-block;
    width: 1px;
    height: 12px;
    background: #32353d;
}
</style>
