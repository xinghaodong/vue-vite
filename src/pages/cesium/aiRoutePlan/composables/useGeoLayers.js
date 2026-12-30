import { ref, reactive } from 'vue';
import * as Cesium from 'cesium';
import * as egm96 from 'egm96-universal';
import { getGeoLayers } from '@/api/aiRoute';
import { createRoadCanvasImageryProvider } from '../utils/roadCanvasImagery';

const ZONE_COLORS = {
    forbidden: '#E8110D',
    restricted: '#F77100',
    warning: '#E6A23C',
};

/**
 * 重要事实修正：
 * 本地 shanxi_12.5m_4326.tif (ASF ALOS PALSAR RTC DEM) 与 terrain_clipped 均内置 WGS84 椭球高 (HAE)！
 * 因此库中从该 DEM 采样的 ground_height / top_height / min_height / max_height 已是 HAE，
 * 传给 Cesium 时应直接 1:1 使用，切勿再叠加 EGM96 偏移 (太原 N ≈ -18.4m)，否则整体会沉入地形下约 18.4m。
 */
export function aslToHae(demHae) {
    const base = Number(demHae);
    return Number.isFinite(base) ? base : 0;
}

/**
 * 仅在需要向飞手展示 EGM96 真海拔 (ASL) 时调用: ASL = HAE - N
 */
export function haeToAsl(hae, lon, lat) {
    const base = Number(hae);
    if (!Number.isFinite(base)) return 0;
    try {
        const n = egm96.meanSeaLevel(lat, lon) || 0;
        return Number((base - n).toFixed(2));
    } catch {
        return base;
    }
}

/**
 * 过滤折线中连续重合点，防止几何构建异常
 */
function dedupeCoords(coords) {
    const out = [];
    for (const pt of coords) {
        if (!Array.isArray(pt) || pt.length < 2) continue;
        const [lon, lat, z] = pt;
        if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
        const safeZ = Number.isFinite(z) ? z : 792;
        if (out.length === 0) {
            out.push([lon, lat, safeZ]);
            continue;
        }
        const [prevLon, prevLat] = out[out.length - 1];
        if (Math.abs(lon - prevLon) > 1e-7 || Math.abs(lat - prevLat) > 1e-7) {
            out.push([lon, lat, safeZ]);
        }
    }
    return out;
}

const SHARED_LABEL_FONT = '14px "Microsoft YaHei", sans-serif';

/**
 * 路网渲染方案配置（详情见 ../ROAD_RENDER_MODES.md）
 * - ground:   方案 A — GroundPolylinePrimitive 贴地阴影体 + 网格分块 + DP 抽稀 + PolylineColorAppearance + 并发闸门(<=2) + AGL 懒加载
 * - polyline: 方案 B — PolylineGeometry + ArcType.NONE + z+1.5m + depthFailAppearance（保留原方案，未改动）
 * - raster:   方案 C — 纯前端内存矢量 → 透明 Canvas 瓦片 ImageryProvider（零阴影体、零 Worker、100% 贴地）
 */
export const ROAD_RENDER_MODES = {
    GROUND: 'ground',
    POLYLINE: 'polyline',
    RASTER: 'raster',
};

// 单变量切换默认路网渲染方案：'ground' | 'polyline' | 'raster'
export const DEFAULT_ROAD_RENDER_MODE = ROAD_RENDER_MODES.RASTER;

/**
 * 方案 B（polyline）保留原高度 LOD 阈值（椭球高，米）— 保持原有显示行为不变
 */
export const ROAD_LOD_CONFIG = {
    majorShowHeight: 18000,
    secondaryShowHeight: 8000,
    secondaryLoadHeight: 9500,
    minorShowHeight: 4500,
    minorLoadHeight: 5800,
    labelsShowHeight: 4800,
};

/**
 * 方案 A（ground）专用 LOD 与懒加载预热阈值（AGL 离地高，米）
 * - 首屏默认 6,200m 椭球高 ≈ 5,400m AGL，确保首屏严格只构建 major 主干道
 */
export const GROUND_LOD_CONFIG = {
    majorShowHeight: 18000,
    secondaryShowHeight: 4200,
    secondaryLoadHeight: 4900,
    minorShowHeight: 2400,
    minorLoadHeight: 3000,
    labelsShowHeight: 4500,
};

// 方案 A：GroundPolylinePrimitive 空间网格分块、抽稀与并发参数
const GROUND_GRID_DEG = 0.025; // 约 2.2km x 2.8km，恢复 Cesium 原生视锥剔除
const GROUND_CHUNK_SIZE = 220;
const GROUND_SIMPLIFY_TOLERANCE_M = 1.5;
const GROUND_MAX_CONCURRENCY = 2;
const GROUND_READY_TIMEOUT_MS = 15000;
const FALLBACK_TERRAIN_HEIGHT_M = 790;

// 方案 B：PolylineGeometry 静态 Z 轴分片参数
const POLYLINE_CHUNK_SIZE = 500;

const ROAD_TIER_STYLES = {
    major: { width: 2.6, color: '#6FA8DC', alpha: 0.62, failAlpha: 0.38 },
    secondary: { width: 1.9, color: '#8EB9E0', alpha: 0.48, failAlpha: 0.28 },
    minor: { width: 1.4, color: '#ADCBE6', alpha: 0.36, failAlpha: 0.2 },
};

const nextFrame = () => new Promise(resolve => requestAnimationFrame(() => resolve()));
const waitStage = (ms = 160) => new Promise(resolve => setTimeout(() => requestAnimationFrame(() => resolve()), ms));

/**
 * 等待异步 GroundPolylinePrimitive 构建完成（带超时保护与代次中断）
 */
const waitForPrimitiveReady = (prim, isCancelled, timeoutMs = GROUND_READY_TIMEOUT_MS) =>
    new Promise(resolve => {
        const start = performance.now();
        const check = () => {
            if (isCancelled() || !prim || prim.isDestroyed?.() || prim.ready) {
                resolve();
                return;
            }
            if (performance.now() - start > timeoutMs) {
                console.warn('[useGeoLayers] GroundPolylinePrimitive ready timeout, continue queue');
                resolve();
                return;
            }
            requestAnimationFrame(check);
        };
        requestAnimationFrame(check);
    });

/**
 * 判断当前 WebGL 环境是否支持 GroundPolylinePrimitive
 */
const isGroundPolylineSupported = viewer => {
    try {
        if (!viewer || viewer.isDestroyed?.()) return false;
        return Boolean(Cesium.GroundPolylinePrimitive.isSupported(viewer.scene));
    } catch {
        return false;
    }
};

/**
 * 轻度 Douglas-Peucker 共线抽稀（近似米制平面距离，保留首尾点）
 * 仅用于方案 A GroundPolylineGeometry，减少无意义的碎线段与阴影体三角形
 */
function simplifyRoadCoords(coords, toleranceM = GROUND_SIMPLIFY_TOLERANCE_M) {
    const len = coords.length;
    if (len <= 2 || toleranceM <= 0) return coords;

    const midLatRad = ((coords[len >> 1][1] || 37.85) * Math.PI) / 180;
    const mPerDegLat = 111320;
    const mPerDegLon = 111320 * Math.cos(midLatRad);
    const tolSq = toleranceM * toleranceM;

    const keep = new Uint8Array(len);
    keep[0] = 1;
    keep[len - 1] = 1;

    const stack = [[0, len - 1]];
    while (stack.length > 0) {
        const [start, end] = stack.pop();
        if (end - start <= 1) continue;

        const ax = coords[start][0] * mPerDegLon;
        const ay = coords[start][1] * mPerDegLat;
        const bx = coords[end][0] * mPerDegLon;
        const by = coords[end][1] * mPerDegLat;
        const abx = bx - ax;
        const aby = by - ay;
        const abLenSq = abx * abx + aby * aby;

        let maxDistSq = -1;
        let maxIdx = -1;

        for (let i = start + 1; i < end; i++) {
            const px = coords[i][0] * mPerDegLon;
            const py = coords[i][1] * mPerDegLat;
            let distSq;
            if (abLenSq < 1e-6) {
                const dx = px - ax;
                const dy = py - ay;
                distSq = dx * dx + dy * dy;
            } else {
                const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / abLenSq));
                const dx = px - (ax + t * abx);
                const dy = py - (ay + t * aby);
                distSq = dx * dx + dy * dy;
            }
            if (distSq > maxDistSq) {
                maxDistSq = distSq;
                maxIdx = i;
            }
        }

        if (maxDistSq > tolSq && maxIdx !== -1) {
            keep[maxIdx] = 1;
            stack.push([start, maxIdx], [maxIdx, end]);
        }
    }

    const out = [];
    for (let i = 0; i < len; i++) {
        if (keep[i]) out.push(coords[i]);
    }
    return out.length >= 2 ? out : [coords[0], coords[len - 1]];
}

/**
 * 方案 A：按经纬度网格桶分块（每桶超 GROUND_CHUNK_SIZE 再切分），恢复视锥剔除
 */
function buildSpatialGroundChunks(coordsList, maxChunkSize = GROUND_CHUNK_SIZE, gridDeg = GROUND_GRID_DEG) {
    const cells = new Map();
    for (let i = 0; i < coordsList.length; i++) {
        const coords = coordsList[i];
        const mid = coords[coords.length >> 1];
        const gx = Math.floor(mid[0] / gridDeg);
        const gy = Math.floor(mid[1] / gridDeg);
        const key = `${gx}:${gy}`;
        let list = cells.get(key);
        if (!list) {
            list = { gx, gy, items: [] };
            cells.set(key, list);
        }
        list.items.push(coords);
    }

    const chunks = [];
    cells.forEach(({ gx, gy, items }) => {
        const centerLon = (gx + 0.5) * gridDeg;
        const centerLat = (gy + 0.5) * gridDeg;
        for (let i = 0; i < items.length; i += maxChunkSize) {
            chunks.push({
                coordsList: items.slice(i, i + maxChunkSize),
                centerLon,
                centerLat,
            });
        }
    });
    return chunks;
}

/**
 * 方案 A 专用纯色 Appearance（无 Material shader 开销）
 */
const createGroundColorStyles = () => {
    const sharedAppearance = new Cesium.PolylineColorAppearance({
        translucent: true,
    });
    const out = {};
    Object.entries(ROAD_TIER_STYLES).forEach(([key, cfg]) => {
        out[key] = {
            width: cfg.width,
            appearance: sharedAppearance,
            colorAttr: Cesium.ColorGeometryInstanceAttribute.fromColor(
                Cesium.Color.fromCssColorString(cfg.color).withAlpha(cfg.alpha),
            ),
        };
    });
    return out;
};

/**
 * 按路网等级创建颜色 Appearance（方案 B 使用）
 */
const createRoadTierAppearances = () => {
    const out = {};
    Object.entries(ROAD_TIER_STYLES).forEach(([key, cfg]) => {
        out[key] = {
            width: cfg.width,
            appearance: new Cesium.PolylineMaterialAppearance({
                translucent: true,
                material: Cesium.Material.fromType('Color', {
                    color: Cesium.Color.fromCssColorString(cfg.color).withAlpha(cfg.alpha),
                }),
            }),
            depthFailAppearance: new Cesium.PolylineMaterialAppearance({
                translucent: true,
                material: Cesium.Material.fromType('Color', {
                    color: Cesium.Color.fromCssColorString(cfg.color).withAlpha(cfg.failAlpha),
                }),
            }),
        };
    });
    return out;
};

/**
 * 构建主干道抽稀路名 LabelCollection（方案 A/B 复用）
 */
const buildMajorRoadLabels = (viewer, labelItems) => {
    const labels = new Cesium.LabelCollection({ scene: viewer.scene });
    const majorLabelColor = Cesium.Color.fromCssColorString('#C7DDF2').withAlpha(0.82);
    const majorDistCond = new Cesium.DistanceDisplayCondition(0, ROAD_LOD_CONFIG.labelsShowHeight);
    labelItems.forEach(({ lon, lat, z, text }) => {
        labels.add({
            position: Cesium.Cartesian3.fromDegrees(lon, lat, z + 5.0),
            text,
            font: SHARED_LABEL_FONT,
            scale: 0.88,
            fillColor: majorLabelColor,
            outlineColor: Cesium.Color.BLACK,
            outlineWidth: 2,
            style: Cesium.LabelStyle.FILL_AND_OUTLINE,
            verticalOrigin: Cesium.VerticalOrigin.CENTER,
            distanceDisplayCondition: majorDistCond,
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
        });
    });
    return labels;
};

/**
 * 将路网 GeoJSON 按 major / secondary / minor 分类并抽出主干道去重路名
 */
const categorizeRoadFeatures = features => {
    const buckets = { major: [], secondary: [], minor: [] };
    const majorLabels = [];
    const placedRoadLabels = new Map();
    const MIN_LABEL_SPACING_DEG = 0.015;

    features.forEach(feat => {
        const rawCoords = feat.geometry?.coordinates;
        if (!Array.isArray(rawCoords) || rawCoords.length < 2) return;
        const coords = dedupeCoords(rawCoords);
        if (coords.length < 2) return;

        const props = feat.properties || {};
        const tierKey = ['motorway', 'trunk', 'primary'].includes(props.road_class)
            ? 'major'
            : props.road_class === 'secondary'
              ? 'secondary'
              : 'minor';
        buckets[tierKey].push(coords);

        if (tierKey !== 'major') return;
        const roadName = String(props.name_zh || props.name || '').trim();
        if (!roadName) return;

        const mid = coords[Math.floor(coords.length / 2)];
        const prevList = placedRoadLabels.get(roadName) || [];
        if (prevList.some(p => Math.hypot(p.lon - mid[0], p.lat - mid[1]) < MIN_LABEL_SPACING_DEG)) {
            return;
        }
        prevList.push({ lon: mid[0], lat: mid[1] });
        placedRoadLabels.set(roadName, prevList);
        majorLabels.push({ lon: mid[0], lat: mid[1], z: mid[2], text: roadName });
    });

    return { buckets, majorLabels };
};

/**
 * 空间图层管理 Hook（支持方案 A/B/C 单变量无缝切换）
 * - 禁飞区 (no_fly_zones): 合批 Primitive (asynchronous: false) + PolylineCollection 顶框 + LabelCollection
 * - 障碍物 (obstacles):    合批 Primitive (asynchronous: false) + 描边 Primitive + 精简短标签 (共享字形图集)
 * - 路网 (roads):
 *     * 方案 C (raster, 默认): 纯前端内存矢量 → 透明 Canvas 瓦片 ImageryProvider（零阴影体、零 Worker、100% 贴地）
 *     * 方案 A (ground):       GroundPolylinePrimitive + groundPrimitives + 网格分块 + DP 抽稀 + AGL 懒加载
 *     * 方案 B (polyline):     PolylineGeometry + ArcType.NONE + z+1.5m + depthFailAppearance (保留方案)
 * - 地标 (places):         轻量 PointPrimitiveCollection + LabelCollection
 */
export function useGeoLayers(viewerRef, options = {}) {
    const loading = ref(false);
    const hasSimulated = ref(false);
    const dataVersion = ref('');
    const roadRenderMode = ref(
        Object.values(ROAD_RENDER_MODES).includes(options.roadRenderMode)
            ? options.roadRenderMode
            : DEFAULT_ROAD_RENDER_MODE,
    );
    const stats = reactive({
        no_fly_zones: 0,
        obstacles: 0,
        roads: 0,
        places: 0,
    });
    const visibility = reactive({
        no_fly_zones: true,
        obstacles: true,
        roads: true,
        places: true,
    });

    // 加载代次令牌与路网单独代次令牌，用于中断过期/已卸载的分帧与异步队列任务
    let loadToken = 0;
    let roadRenderToken = 0;

    // 缓存原始路网数据，方便运行时切换方案 A/B 时零网络请求即时重绘
    let cachedRoadFeatures = [];

    // 方案 A：各等级懒加载状态（idle | loading | loaded）与缓存的分级坐标
    let groundTierBuckets = { major: [], secondary: [], minor: [] };
    let groundTierState = { major: 'idle', secondary: 'idle', minor: 'idle' };
    let groundColorStyles = null;
    const groundQueue = [];
    const groundRoadPrims = []; // 挂在 viewer.scene.groundPrimitives 下，独立清理
    let groundInFlight = 0;
    let groundQueueRunning = false;

    // 方案 C：纯前端 Canvas 瓦片影像图层
    let roadImageryLayer = null;
    let roadImageryProvider = null;

    // 按图层分组存储所有 Primitive，统一显隐与销毁
    const layerGroups = {
        no_fly_zones: [],
        obstacles: [],
        roads: [],
        places: [],
    };

    // 路网按等级独立记录，供相机高度 LOD 零开销切 show
    const roadTierPrims = {
        major: [],
        secondary: [],
        minor: [],
        labels: [],
    };
    let removeCameraChanged = null;

    // 方案 B 使用椭球高（保持原有阈值行为不变）
    const requestRender = () => {
        const viewer = viewerRef.value;
        if (viewer && !viewer.isDestroyed?.()) {
            viewer.scene.requestRender?.();
        }
    };

    const getCameraHeight = () => {
        const viewer = viewerRef.value;
        if (!viewer || viewer.isDestroyed?.()) return 6000;
        return viewer.camera.positionCartographic?.height ?? 6000;
    };

    // 方案 A / 离地高度口径：与底部状态栏 AGL 保持一致
    const getCameraHeightAgl = () => {
        const viewer = viewerRef.value;
        if (!viewer || viewer.isDestroyed?.()) return 5400;
        const camCarto = viewer.camera.positionCartographic;
        if (!camCarto) return 5400;
        const terrainH = viewer.scene.globe.getHeight(camCarto);
        if (terrainH !== undefined && terrainH !== null) {
            return Math.max(0, camCarto.height - terrainH);
        }
        return Math.max(0, camCarto.height - FALLBACK_TERRAIN_HEIGHT_M);
    };

    const getRoadLodFlags = () => {
        if (!visibility.roads || !viewerRef.value || viewerRef.value.isDestroyed?.()) {
            return { major: false, secondary: false, minor: false, labels: false };
        }
        if (roadRenderMode.value === ROAD_RENDER_MODES.GROUND) {
            const hAgl = getCameraHeightAgl();
            return {
                major: hAgl <= GROUND_LOD_CONFIG.majorShowHeight,
                secondary: hAgl <= GROUND_LOD_CONFIG.secondaryShowHeight,
                minor: hAgl <= GROUND_LOD_CONFIG.minorShowHeight,
                labels: hAgl <= GROUND_LOD_CONFIG.labelsShowHeight,
            };
        }
        const h = getCameraHeight();
        return {
            major: h <= ROAD_LOD_CONFIG.majorShowHeight,
            secondary: h <= ROAD_LOD_CONFIG.secondaryShowHeight,
            minor: h <= ROAD_LOD_CONFIG.minorShowHeight,
            labels: h <= ROAD_LOD_CONFIG.labelsShowHeight,
        };
    };

    const resetGroundLazyState = () => {
        groundQueue.length = 0;
        groundInFlight = 0;
        groundQueueRunning = false;
        groundTierBuckets = { major: [], secondary: [], minor: [] };
        groundTierState = { major: 'idle', secondary: 'idle', minor: 'idle' };
    };

    const removeRoadImagery = () => {
        const viewer = viewerRef.value;
        if (roadImageryLayer) {
            if (viewer && !viewer.isDestroyed?.()) {
                viewer.imageryLayers.remove(roadImageryLayer, true);
            }
            roadImageryLayer = null;
        }
        if (roadImageryProvider) {
            roadImageryProvider.clearCache?.();
            roadImageryProvider = null;
        }
    };

    /**
     * 方案 A 并发闸门调度器：严格限制同一时刻最多 GROUND_MAX_CONCURRENCY 个异步 GroundPolylinePrimitive 构建中
     * 按距当前相机近→远排序，优先渲染视野中心网格块
     */
    const sortGroundQueueByCamera = () => {
        const viewer = viewerRef.value;
        if (!viewer || viewer.isDestroyed?.() || groundQueue.length <= 1) return;
        const camCarto = viewer.camera.positionCartographic;
        if (!camCarto) return;
        const camLon = Cesium.Math.toDegrees(camCarto.longitude);
        const camLat = Cesium.Math.toDegrees(camCarto.latitude);
        groundQueue.sort((a, b) => {
            const da = Math.hypot(a.centerLon - camLon, a.centerLat - camLat);
            const db = Math.hypot(b.centerLon - camLon, b.centerLat - camLat);
            return da - db;
        });
    };

    const pumpGroundQueue = activeToken => {
        sortGroundQueueByCamera();
        if (groundQueueRunning) return;
        groundQueueRunning = true;

        const isCancelled = () =>
            activeToken !== roadRenderToken ||
            roadRenderMode.value !== ROAD_RENDER_MODES.GROUND ||
            !viewerRef.value ||
            viewerRef.value.isDestroyed?.();

        const scheduleNext = () => {
            if (isCancelled()) {
                groundQueue.length = 0;
                groundInFlight = 0;
                groundQueueRunning = false;
                return;
            }

            while (groundInFlight < GROUND_MAX_CONCURRENCY && groundQueue.length > 0) {
                const job = groundQueue.shift();
                const viewer = viewerRef.value;
                if (!viewer || viewer.isDestroyed?.()) break;

                const instances = job.coordsList.map(coords => {
                    const simplified = simplifyRoadCoords(coords);
                    const positions = simplified.map(([lon, lat]) => Cesium.Cartesian3.fromDegrees(lon, lat, 0));
                    return new Cesium.GeometryInstance({
                        geometry: new Cesium.GroundPolylineGeometry({
                            positions,
                            width: job.style.width,
                            arcType: Cesium.ArcType.GEODESIC,
                        }),
                        attributes: {
                            color: job.style.colorAttr,
                        },
                    });
                });

                const prim = new Cesium.GroundPolylinePrimitive({
                    geometryInstances: instances,
                    appearance: job.style.appearance,
                    classificationType: Cesium.ClassificationType.TERRAIN,
                    asynchronous: true,
                    allowPicking: false,
                    releaseGeometryInstances: true,
                });

                prim.show = Boolean(getRoadLodFlags()[job.tierKey]);
                viewer.scene.groundPrimitives.add(prim);
                groundRoadPrims.push(prim);
                roadTierPrims[job.tierKey].push(prim);

                groundInFlight++;
                waitForPrimitiveReady(prim, isCancelled).then(async () => {
                    if (isCancelled()) return;
                    groundInFlight = Math.max(0, groundInFlight - 1);
                    if (job.onChunkDone) job.onChunkDone();
                    requestRender();
                    // 每完成一批隔一帧再放下一批，平滑 GPU Buffer 上传尖峰
                    await nextFrame();
                    scheduleNext();
                });
            }

            if (groundQueue.length === 0 && groundInFlight === 0) {
                groundQueueRunning = false;
            }
        };

        scheduleNext();
    };

    /**
     * 方案 A：按等级懒加载入队（major 首屏即建，secondary/minor 按 AGL 拉近预热时触发）
     */
    const enqueueGroundTier = (tierKey, activeToken) => {
        if (groundTierState[tierKey] !== 'idle') return;
        const coordsList = groundTierBuckets[tierKey];
        if (!coordsList || coordsList.length === 0) {
            groundTierState[tierKey] = 'loaded';
            return;
        }
        groundTierState[tierKey] = 'loading';
        if (!groundColorStyles) {
            groundColorStyles = createGroundColorStyles();
        }
        const style = groundColorStyles[tierKey];
        const chunks = buildSpatialGroundChunks(coordsList);
        let doneChunks = 0;

        chunks.forEach(chunk => {
            groundQueue.push({
                tierKey,
                style,
                coordsList: chunk.coordsList,
                centerLon: chunk.centerLon,
                centerLat: chunk.centerLat,
                onChunkDone: () => {
                    doneChunks++;
                    if (doneChunks >= chunks.length) {
                        groundTierState[tierKey] = 'loaded';
                    }
                },
            });
        });
        pumpGroundQueue(activeToken);
    };

    const maybeTriggerGroundLazyTiers = () => {
        if (roadRenderMode.value !== ROAD_RENDER_MODES.GROUND || !visibility.roads) return;
        if (!cachedRoadFeatures.length) return;
        const hAgl = getCameraHeightAgl();
        if (hAgl <= GROUND_LOD_CONFIG.secondaryLoadHeight && groundTierState.secondary === 'idle') {
            enqueueGroundTier('secondary', roadRenderToken);
        }
        if (hAgl <= GROUND_LOD_CONFIG.minorLoadHeight && groundTierState.minor === 'idle') {
            enqueueGroundTier('minor', roadRenderToken);
        }
    };

    const applyRoadLod = () => {
        if (roadImageryLayer) {
            roadImageryLayer.show = Boolean(visibility.roads);
        }
        const flags = getRoadLodFlags();
        Object.keys(roadTierPrims).forEach(key => {
            const show = Boolean(flags[key]);
            roadTierPrims[key].forEach(prim => {
                if (prim) prim.show = show;
            });
        });
        maybeTriggerGroundLazyTiers();
        requestRender();
    };

    const ensureRoadLodListener = () => {
        const viewer = viewerRef.value;
        if (removeCameraChanged || !viewer || viewer.isDestroyed?.()) return;
        viewer.camera.percentageChanged = 0.05;
        removeCameraChanged = viewer.camera.changed.addEventListener(applyRoadLod);
    };

    const detachRoadLodListener = () => {
        if (removeCameraChanged) {
            removeCameraChanged();
            removeCameraChanged = null;
        }
    };

    const removeGroup = name => {
        const viewer = viewerRef.value;
        const list = layerGroups[name];
        if (!list) return;
        list.forEach(prim => {
            if (viewer && !viewer.isDestroyed?.()) {
                viewer.scene.primitives.remove(prim);
            }
        });
        list.length = 0;
        if (name === 'roads') {
            roadRenderToken++;
            resetGroundLazyState();
            removeRoadImagery();
            groundRoadPrims.forEach(prim => {
                if (viewer && !viewer.isDestroyed?.()) {
                    viewer.scene.groundPrimitives.remove(prim);
                }
            });
            groundRoadPrims.length = 0;
            Object.keys(roadTierPrims).forEach(k => {
                roadTierPrims[k].length = 0;
            });
        }
    };

    const addToGroup = (name, prim) => {
        const viewer = viewerRef.value;
        if (!viewer || viewer.isDestroyed?.() || !prim) return;
        prim.show = visibility[name];
        viewer.scene.primitives.add(prim);
        layerGroups[name].push(prim);
    };

    const setLayerVisible = (name, visible) => {
        visibility[name] = visible;
        if (name === 'roads') {
            applyRoadLod();
            return;
        }
        const list = layerGroups[name];
        if (!list) return;
        list.forEach(prim => {
            prim.show = visible;
        });
        requestRender();
    };

    const clearAllLayers = () => {
        loadToken++;
        Object.keys(layerGroups).forEach(removeGroup);
    };

    const renderNoFlyZones = features => {
        const viewer = viewerRef.value;
        if (!viewer || viewer.isDestroyed?.()) return;
        removeGroup('no_fly_zones');
        stats.no_fly_zones = features.length;

        const fillInstances = [];
        const outlineInstances = [];
        const rimLines = new Cesium.PolylineCollection();
        const labels = new Cesium.LabelCollection({ scene: viewer.scene });
        const distCond = new Cesium.DistanceDisplayCondition(0, 6500);

        features.forEach(feat => {
            const coords = feat.geometry?.coordinates?.[0];
            if (!Array.isArray(coords) || coords.length < 3) return;
            const props = feat.properties || {};
            const level = props.level || 'forbidden';
            const baseColor = Cesium.Color.fromCssColorString(ZONE_COLORS[level] || ZONE_COLORS.forbidden);

            const minHae = aslToHae(props.min_height ?? 0);
            const maxHae = aslToHae(props.max_height ?? 950);
            const ring = coords.length > 3 ? coords.slice(0, -1) : coords;
            const flatPositions = ring.map(([lon, lat]) => Cesium.Cartesian3.fromDegrees(lon, lat, 0));
            const hierarchy = new Cesium.PolygonHierarchy(flatPositions);

            fillInstances.push(
                new Cesium.GeometryInstance({
                    geometry: new Cesium.PolygonGeometry({
                        polygonHierarchy: hierarchy,
                        height: minHae,
                        extrudedHeight: maxHae,
                        perPositionHeight: false,
                    }),
                    attributes: {
                        color: Cesium.ColorGeometryInstanceAttribute.fromColor(
                            baseColor.withAlpha(level === 'warning' ? 0.16 : 0.28),
                        ),
                    },
                }),
            );

            outlineInstances.push(
                new Cesium.GeometryInstance({
                    geometry: new Cesium.PolygonOutlineGeometry({
                        polygonHierarchy: hierarchy,
                        height: minHae,
                        extrudedHeight: maxHae,
                        perPositionHeight: false,
                    }),
                    attributes: {
                        color: Cesium.ColorGeometryInstanceAttribute.fromColor(baseColor.withAlpha(0.95)),
                    },
                }),
            );

            // 顶面亮框强化 3D 轮廓辨识度
            rimLines.add({
                positions: coords.map(([lon, lat]) => Cesium.Cartesian3.fromDegrees(lon, lat, maxHae + 1)),
                width: 2.5,
                material: Cesium.Material.fromType('Color', { color: baseColor.withAlpha(0.95) }),
            });

            // 质心顶部标签
            let sumLon = 0;
            let sumLat = 0;
            ring.forEach(([lon, lat]) => {
                sumLon += lon;
                sumLat += lat;
            });
            labels.add({
                position: Cesium.Cartesian3.fromDegrees(sumLon / ring.length, sumLat / ring.length, maxHae + 6),
                text: props.name || '禁飞区',
                font: SHARED_LABEL_FONT,
                scale: 0.9,
                fillColor: Cesium.Color.WHITE,
                outlineColor: Cesium.Color.BLACK,
                outlineWidth: 2,
                style: Cesium.LabelStyle.FILL_AND_OUTLINE,
                verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
                distanceDisplayCondition: distCond,
                disableDepthTestDistance: Number.POSITIVE_INFINITY,
            });
        });

        if (fillInstances.length > 0) {
            addToGroup(
                'no_fly_zones',
                new Cesium.Primitive({
                    geometryInstances: fillInstances,
                    appearance: new Cesium.PerInstanceColorAppearance({
                        translucent: true,
                        closed: false,
                    }),
                    asynchronous: false,
                    allowPicking: false,
                    releaseGeometryInstances: true,
                }),
            );
        }
        if (outlineInstances.length > 0) {
            addToGroup(
                'no_fly_zones',
                new Cesium.Primitive({
                    geometryInstances: outlineInstances,
                    appearance: new Cesium.PerInstanceColorAppearance({
                        flat: true,
                        translucent: false,
                    }),
                    asynchronous: false,
                    allowPicking: false,
                    releaseGeometryInstances: true,
                }),
            );
        }
        addToGroup('no_fly_zones', rimLines);
        addToGroup('no_fly_zones', labels);
        requestRender();
    };

    const renderObstacles = features => {
        const viewer = viewerRef.value;
        if (!viewer || viewer.isDestroyed?.()) return;
        removeGroup('obstacles');
        stats.obstacles = features.length;

        const fillInstances = [];
        const outlineInstances = [];
        const labels = new Cesium.LabelCollection({ scene: viewer.scene });

        const bldgColorAttr = Cesium.ColorGeometryInstanceAttribute.fromColor(
            Cesium.Color.fromCssColorString('#E89A3C').withAlpha(0.68),
        );
        const bldgOutlineAttr = Cesium.ColorGeometryInstanceAttribute.fromColor(
            Cesium.Color.fromCssColorString('#FFD28A'),
        );
        const towerColorAttr = Cesium.ColorGeometryInstanceAttribute.fromColor(
            Cesium.Color.fromCssColorString('#FF6B35').withAlpha(0.84),
        );
        const towerOutlineAttr = Cesium.ColorGeometryInstanceAttribute.fromColor(
            Cesium.Color.WHITE.withAlpha(0.55),
        );
        const bldgLabelColor = Cesium.Color.fromCssColorString('#FFE0B2');
        const towerLabelColor = Cesium.Color.fromCssColorString('#FFD2B8');
        const bldgDistCond = new Cesium.DistanceDisplayCondition(0, 2200);
        const towerDistCond = new Cesium.DistanceDisplayCondition(0, 2800);

        features.forEach(feat => {
            const props = feat.properties || {};
            const geom = feat.geometry;
            if (!geom) return;
            const isTower = props.type === 'tower';
            const heightNum = Math.round(Number(props.height ?? 50));
            // 精简短标签仅涉及十余个复用字形，避免 200 个长中文标签触发数百次 TinySDF 计算
            const labelText = `${isTower ? '高塔' : '建筑'} ${heightNum}m`;

            if (geom.type === 'Polygon' && Array.isArray(geom.coordinates?.[0])) {
                const rawRing = geom.coordinates[0];
                const ring = rawRing.length > 3 ? rawRing.slice(0, -1) : rawRing;
                if (ring.length < 3) return;

                let sumLon = 0;
                let sumLat = 0;
                ring.forEach(([lon, lat]) => {
                    sumLon += lon;
                    sumLat += lat;
                });
                const cLon = sumLon / ring.length;
                const cLat = sumLat / ring.length;
                const baseHae = aslToHae(props.ground_height ?? 780);
                const topHae = aslToHae(props.top_height ?? 830);
                const hierarchy = new Cesium.PolygonHierarchy(ring.map(([lon, lat]) => Cesium.Cartesian3.fromDegrees(lon, lat, 0)));

                fillInstances.push(
                    new Cesium.GeometryInstance({
                        geometry: new Cesium.PolygonGeometry({
                            polygonHierarchy: hierarchy,
                            height: baseHae,
                            extrudedHeight: topHae,
                            perPositionHeight: false,
                        }),
                        attributes: { color: bldgColorAttr },
                    }),
                );

                outlineInstances.push(
                    new Cesium.GeometryInstance({
                        geometry: new Cesium.PolygonOutlineGeometry({
                            polygonHierarchy: hierarchy,
                            height: baseHae,
                            extrudedHeight: topHae,
                            perPositionHeight: false,
                        }),
                        attributes: { color: bldgOutlineAttr },
                    }),
                );

                labels.add({
                    position: Cesium.Cartesian3.fromDegrees(cLon, cLat, topHae + 3),
                    text: labelText,
                    font: SHARED_LABEL_FONT,
                    scale: 0.8,
                    fillColor: bldgLabelColor,
                    outlineColor: Cesium.Color.BLACK,
                    outlineWidth: 2,
                    style: Cesium.LabelStyle.FILL_AND_OUTLINE,
                    verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
                    pixelOffset: new Cesium.Cartesian2(0, -2),
                    distanceDisplayCondition: bldgDistCond,
                    disableDepthTestDistance: Number.POSITIVE_INFINITY,
                });
            } else if (geom.type === 'Point' && Array.isArray(geom.coordinates)) {
                const [lon, lat] = geom.coordinates;
                const height = Number(props.height ?? 50);
                const baseHae = aslToHae(props.ground_height ?? 780);
                const centerHae = baseHae + height / 2;
                const topHae = baseHae + height;
                const modelMatrix = Cesium.Transforms.eastNorthUpToFixedFrame(
                    Cesium.Cartesian3.fromDegrees(lon, lat, centerHae),
                );

                fillInstances.push(
                    new Cesium.GeometryInstance({
                        geometry: new Cesium.CylinderGeometry({
                            length: height,
                            topRadius: 4,
                            bottomRadius: 10,
                            slices: 12,
                        }),
                        modelMatrix,
                        attributes: { color: towerColorAttr },
                    }),
                );

                outlineInstances.push(
                    new Cesium.GeometryInstance({
                        geometry: new Cesium.CylinderOutlineGeometry({
                            length: height,
                            topRadius: 4,
                            bottomRadius: 10,
                            slices: 12,
                            numberOfVerticalLines: 4,
                        }),
                        modelMatrix,
                        attributes: { color: towerOutlineAttr },
                    }),
                );

                labels.add({
                    position: Cesium.Cartesian3.fromDegrees(lon, lat, topHae + 3),
                    text: labelText,
                    font: SHARED_LABEL_FONT,
                    scale: 0.82,
                    fillColor: towerLabelColor,
                    outlineColor: Cesium.Color.BLACK,
                    outlineWidth: 2,
                    style: Cesium.LabelStyle.FILL_AND_OUTLINE,
                    verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
                    pixelOffset: new Cesium.Cartesian2(0, -2),
                    distanceDisplayCondition: towerDistCond,
                    disableDepthTestDistance: Number.POSITIVE_INFINITY,
                });
            }
        });

        if (fillInstances.length > 0) {
            addToGroup(
                'obstacles',
                new Cesium.Primitive({
                    geometryInstances: fillInstances,
                    appearance: new Cesium.PerInstanceColorAppearance({
                        translucent: true,
                        closed: false,
                    }),
                    asynchronous: false,
                    allowPicking: false,
                    releaseGeometryInstances: true,
                }),
            );
        }
        if (outlineInstances.length > 0) {
            addToGroup(
                'obstacles',
                new Cesium.Primitive({
                    geometryInstances: outlineInstances,
                    appearance: new Cesium.PerInstanceColorAppearance({
                        flat: true,
                        translucent: false,
                    }),
                    asynchronous: false,
                    allowPicking: false,
                    releaseGeometryInstances: true,
                }),
            );
        }
        addToGroup('obstacles', labels);
        requestRender();
    };

    /**
     * 方案 A（ground）：GroundPolylinePrimitive + TERRAIN 贴地 + 并发闸门(<=2) + secondary/minor 懒加载
     */
    const renderRoadsGround = (features, parentToken) => {
        const viewer = viewerRef.value;
        if (!viewer || viewer.isDestroyed?.()) return;
        if (!isGroundPolylineSupported(viewer)) {
            console.warn('[useGeoLayers] 当前环境不支持 GroundPolylinePrimitive，自动降级为方案 B (polyline)');
            roadRenderMode.value = ROAD_RENDER_MODES.POLYLINE;
            return renderRoadsPolyline(features, parentToken);
        }

        removeGroup('roads');
        const activeToken = roadRenderToken;
        stats.roads = features.length;

        const { buckets, majorLabels } = categorizeRoadFeatures(features);
        groundTierBuckets = buckets;
        groundTierState = { major: 'idle', secondary: 'idle', minor: 'idle' };

        const labels = buildMajorRoadLabels(viewer, majorLabels);
        labels.show = Boolean(getRoadLodFlags().labels);
        viewer.scene.primitives.add(labels);
        layerGroups.roads.push(labels);
        roadTierPrims.labels.push(labels);

        ensureRoadLodListener();
        // 首屏立即构建主干道；secondary / minor 由相机拉近到预热阈值时按需懒加载
        enqueueGroundTier('major', activeToken);
        maybeTriggerGroundLazyTiers();
        requestRender();
    };

    /**
     * 方案 B（polyline）：保留的原方案 — PolylineGeometry + ArcType.NONE + z+1.5m + depthFailAppearance
     */
    const renderRoadsPolyline = async (features, parentToken) => {
        const viewer = viewerRef.value;
        if (!viewer || viewer.isDestroyed?.()) return;
        removeGroup('roads');
        const activeToken = roadRenderToken;
        stats.roads = features.length;

        const tierStyles = createRoadTierAppearances();
        const { buckets, majorLabels } = categorizeRoadFeatures(features);

        const isCancelled = () =>
            parentToken !== loadToken ||
            activeToken !== roadRenderToken ||
            !viewerRef.value ||
            viewerRef.value.isDestroyed?.();

        ensureRoadLodListener();
        for (const tierKey of ['major', 'secondary', 'minor']) {
            const style = tierStyles[tierKey];
            const coordsList = buckets[tierKey];
            for (let i = 0; i < coordsList.length; i += POLYLINE_CHUNK_SIZE) {
                if (isCancelled()) return;
                const slice = coordsList.slice(i, i + POLYLINE_CHUNK_SIZE).map(coords => {
                    const positions = coords.map(([lon, lat, z]) => Cesium.Cartesian3.fromDegrees(lon, lat, z + 1.5));
                    return new Cesium.GeometryInstance({
                        geometry: new Cesium.PolylineGeometry({
                            positions,
                            width: style.width,
                            arcType: Cesium.ArcType.NONE,
                            vertexFormat: Cesium.PolylineMaterialAppearance.VERTEX_FORMAT,
                        }),
                    });
                });
                const prim = new Cesium.Primitive({
                    geometryInstances: slice,
                    appearance: style.appearance,
                    depthFailAppearance: style.depthFailAppearance,
                    asynchronous: false,
                    allowPicking: false,
                    releaseGeometryInstances: true,
                });
                prim.show = Boolean(getRoadLodFlags()[tierKey]);
                viewerRef.value.scene.primitives.add(prim);
                layerGroups.roads.push(prim);
                roadTierPrims[tierKey].push(prim);
                requestRender();
                await nextFrame();
            }
        }

        if (isCancelled()) return;
        const labels = buildMajorRoadLabels(viewerRef.value, majorLabels);
        labels.show = Boolean(getRoadLodFlags().labels);
        viewerRef.value.scene.primitives.add(labels);
        layerGroups.roads.push(labels);
        roadTierPrims.labels.push(labels);
        applyRoadLod();
    };

    /**
     * 方案 C（raster）：纯前端内存矢量 → 透明 Canvas 瓦片 ImageryProvider
     * - 插入在天地图 img_w 之上、cia_w 地名注记之下
     * - 零 Worker、零阴影体、零 Overdraw、100% 严格贴合任意地形 LOD
     */
    const renderRoadsRaster = features => {
        const viewer = viewerRef.value;
        if (!viewer || viewer.isDestroyed?.()) return;
        removeGroup('roads');
        stats.roads = features.length;

        const { buckets, majorLabels } = categorizeRoadFeatures(features);
        roadImageryProvider = createRoadCanvasImageryProvider(buckets, ROAD_TIER_STYLES);

        // img_w 在 index 0，cia_w 通常在 index 1；插到 index 1 保证路网贴在地表且不压住天地图地名注记
        const insertIndex = Math.min(1, viewer.imageryLayers.length);
        roadImageryLayer = viewer.imageryLayers.addImageryProvider(roadImageryProvider, insertIndex);
        roadImageryLayer.show = Boolean(visibility.roads);

        ensureRoadLodListener();
        const labels = buildMajorRoadLabels(viewer, majorLabels);
        labels.show = Boolean(getRoadLodFlags().labels);
        viewer.scene.primitives.add(labels);
        layerGroups.roads.push(labels);
        roadTierPrims.labels.push(labels);
        applyRoadLod();
    };

    /**
     * 按当前 roadRenderMode 分发路网渲染
     */
    const renderRoadsByMode = async (features, parentToken) => {
        if (roadRenderMode.value === ROAD_RENDER_MODES.POLYLINE) {
            await renderRoadsPolyline(features, parentToken);
            return;
        }
        if (roadRenderMode.value === ROAD_RENDER_MODES.RASTER) {
            renderRoadsRaster(features);
            return;
        }
        renderRoadsGround(features, parentToken);
    };

    /**
     * 运行时零网络请求切换路网渲染方案（供代码/控制台/后续 UI 开关调用）
     */
    const setRoadRenderMode = async mode => {
        if (!Object.values(ROAD_RENDER_MODES).includes(mode)) {
            console.warn(`[useGeoLayers] 未知路网渲染模式: ${mode}，可选值:`, Object.values(ROAD_RENDER_MODES));
            return roadRenderMode.value;
        }
        roadRenderMode.value = mode;
        if (viewerRef.value && !viewerRef.value.isDestroyed?.() && cachedRoadFeatures.length > 0) {
            await renderRoadsByMode(cachedRoadFeatures, loadToken);
        }
        console.info(`[useGeoLayers] 路网渲染模式已切换为: ${roadRenderMode.value}`);
        return roadRenderMode.value;
    };

    // 挂载调试切换入口，方便在控制台直接对比 ground / polyline 效果与 FPS
    if (typeof window !== 'undefined') {
        window.__setRoadRenderMode = setRoadRenderMode;
    }

    const renderPlaces = features => {
        const viewer = viewerRef.value;
        if (!viewer || viewer.isDestroyed?.()) return;
        removeGroup('places');

        // 地图常驻仅渲染绿色机巢起降点，普通地标文字由天地图 cia_w 底图注记承担，避免双重重影；
        // 全部地点仍保留在后端供下拉框与 AI 检索。
        const takeoffFeatures = features.filter(feat => feat.properties?.type === 'takeoff');
        stats.places = takeoffFeatures.length;

        const points = new Cesium.PointPrimitiveCollection();
        const labels = new Cesium.LabelCollection({ scene: viewer.scene });
        const takeoffDistCond = new Cesium.DistanceDisplayCondition(0, 12000);
        const takeoffLabelColor = Cesium.Color.fromCssColorString('#7CFFCB');

        takeoffFeatures.forEach(feat => {
            const coords = feat.geometry?.coordinates;
            if (!Array.isArray(coords) || coords.length < 2) return;
            const [lon, lat, rawZ] = coords;
            const props = feat.properties || {};

            const z = Number.isFinite(rawZ) ? rawZ : 785;
            const ptPos = Cesium.Cartesian3.fromDegrees(lon, lat, z + 1.5);

            points.add({
                position: ptPos,
                pixelSize: 10,
                color: Cesium.Color.fromCssColorString('#00D98B'),
                outlineColor: Cesium.Color.WHITE,
                outlineWidth: 2,
                disableDepthTestDistance: Number.POSITIVE_INFINITY,
            });

            labels.add({
                position: ptPos,
                text: props.name || '',
                font: SHARED_LABEL_FONT,
                scale: 0.92,
                fillColor: takeoffLabelColor,
                outlineColor: Cesium.Color.BLACK,
                outlineWidth: 2,
                style: Cesium.LabelStyle.FILL_AND_OUTLINE,
                verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
                pixelOffset: new Cesium.Cartesian2(0, -10),
                distanceDisplayCondition: takeoffDistCond,
                disableDepthTestDistance: Number.POSITIVE_INFINITY,
            });
        });

        addToGroup('places', points);
        addToGroup('places', labels);
        requestRender();
    };

    const loadLayers = async () => {
        if (!viewerRef.value) return;
        const token = ++loadToken;
        loading.value = true;
        try {
            const res = await getGeoLayers('no_fly_zones,obstacles,roads,places');
            if (token !== loadToken || !viewerRef.value || viewerRef.value.isDestroyed?.()) return;
            const payload = res?.data ?? res;
            hasSimulated.value = Boolean(payload?.hasSimulated);
            dataVersion.value = payload?.dataVersion || '';

            const layers = payload?.layers || {};
            cachedRoadFeatures = layers.roads?.features || [];

            // 渐进分帧挂载（轻 -> 重）：禁飞区 -> 地标 -> 障碍物 -> 分片路网，留出喘息间隔避免首屏抢帧
            renderNoFlyZones(layers.no_fly_zones?.features || []);
            await waitStage(180);
            if (token !== loadToken || !viewerRef.value || viewerRef.value.isDestroyed?.()) return;

            renderPlaces(layers.places?.features || []);
            await waitStage(180);
            if (token !== loadToken || !viewerRef.value || viewerRef.value.isDestroyed?.()) return;

            renderObstacles(layers.obstacles?.features || []);
            await waitStage(220);
            if (token !== loadToken || !viewerRef.value || viewerRef.value.isDestroyed?.()) return;

            await renderRoadsByMode(cachedRoadFeatures, token);
        } finally {
            if (token === loadToken) {
                loading.value = false;
            }
        }
    };

    const destroyLayers = () => {
        if (typeof window !== 'undefined' && window.__setRoadRenderMode === setRoadRenderMode) {
            delete window.__setRoadRenderMode;
        }
        cachedRoadFeatures = [];
        detachRoadLodListener();
        clearAllLayers();
    };

    return {
        loading,
        hasSimulated,
        dataVersion,
        stats,
        visibility,
        roadRenderMode,
        loadLayers,
        setLayerVisible,
        setRoadRenderMode,
        clearAllLayers,
        destroyLayers,
    };
}
