import { ref, reactive } from 'vue';
import * as Cesium from 'cesium';
import * as egm96 from 'egm96-universal';
import { getGeoLayers } from '@/api/aiRoute';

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

const nextFrame = () => new Promise(resolve => requestAnimationFrame(() => resolve()));
const waitStage = (ms = 160) => new Promise(resolve => setTimeout(() => requestAnimationFrame(() => resolve()), ms));

/**
 * 空间图层管理 Hook（零 createGeometry.js Worker + depthFail 不断线 + 分帧渐进加载版）
 * - 禁飞区 (no_fly_zones): 合批 Primitive (asynchronous: false) + PolylineCollection 顶框 + LabelCollection
 * - 障碍物 (obstacles):    合批 Primitive (asynchronous: false) + 描边 Primitive + 精简短标签 (共享字形图集)
 * - 路网 (roads):          分批 Primitive (PolylineGeometry + ArcType.NONE + depthFailAppearance) + 主干道抽稀路名
 *                          保留全局 depthTestAgainstTerrain: true，被地形/假山包遮挡的小段不截断而是无缝略淡透出
 * - 地标 (places):         轻量 PointPrimitiveCollection + LabelCollection
 */
export function useGeoLayers(viewerRef) {
    const loading = ref(false);
    const hasSimulated = ref(false);
    const dataVersion = ref('');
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

    // 加载代次令牌，用于中断过期/已卸载的分帧挂载任务
    let loadToken = 0;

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

    const getRoadLodFlags = () => {
        const viewer = viewerRef.value;
        if (!visibility.roads || !viewer || viewer.isDestroyed?.()) {
            return { major: false, secondary: false, minor: false, labels: false };
        }
        const h = viewer.camera.positionCartographic?.height ?? 6000;
        // >18km 隐藏全部路网；8~18km 仅主干道；4.5~8km 主+次干道；<4.5km 全部路网
        return {
            major: h <= 18000,
            secondary: h <= 8000,
            minor: h <= 4500,
            labels: h <= 4800,
        };
    };

    const applyRoadLod = () => {
        const flags = getRoadLodFlags();
        Object.keys(roadTierPrims).forEach(key => {
            const show = Boolean(flags[key]);
            roadTierPrims[key].forEach(prim => {
                if (prim) prim.show = show;
            });
        });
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
    };

    const renderRoadsProgressive = async (features, token) => {
        const viewer = viewerRef.value;
        if (!viewer || viewer.isDestroyed?.()) return;
        removeGroup('roads');
        stats.roads = features.length;

        const tiers = {
            major: {
                width: 2.6,
                instances: [],
                appearance: new Cesium.PolylineMaterialAppearance({
                    translucent: true,
                    material: Cesium.Material.fromType('Color', {
                        color: Cesium.Color.fromCssColorString('#6FA8DC').withAlpha(0.62),
                    }),
                }),
                depthFailAppearance: new Cesium.PolylineMaterialAppearance({
                    translucent: true,
                    material: Cesium.Material.fromType('Color', {
                        color: Cesium.Color.fromCssColorString('#6FA8DC').withAlpha(0.38),
                    }),
                }),
            },
            secondary: {
                width: 1.9,
                instances: [],
                appearance: new Cesium.PolylineMaterialAppearance({
                    translucent: true,
                    material: Cesium.Material.fromType('Color', {
                        color: Cesium.Color.fromCssColorString('#8EB9E0').withAlpha(0.48),
                    }),
                }),
                depthFailAppearance: new Cesium.PolylineMaterialAppearance({
                    translucent: true,
                    material: Cesium.Material.fromType('Color', {
                        color: Cesium.Color.fromCssColorString('#8EB9E0').withAlpha(0.28),
                    }),
                }),
            },
            minor: {
                width: 1.4,
                instances: [],
                appearance: new Cesium.PolylineMaterialAppearance({
                    translucent: true,
                    material: Cesium.Material.fromType('Color', {
                        color: Cesium.Color.fromCssColorString('#ADCBE6').withAlpha(0.36),
                    }),
                }),
                depthFailAppearance: new Cesium.PolylineMaterialAppearance({
                    translucent: true,
                    material: Cesium.Material.fromType('Color', {
                        color: Cesium.Color.fromCssColorString('#ADCBE6').withAlpha(0.2),
                    }),
                }),
            },
        };

        const labels = new Cesium.LabelCollection({ scene: viewer.scene });
        const majorLabelColor = Cesium.Color.fromCssColorString('#C7DDF2').withAlpha(0.82);
        const majorDistCond = new Cesium.DistanceDisplayCondition(0, 4800);
        const placedRoadLabels = new Map();
        const MIN_LABEL_SPACING_DEG = 0.015;

        // 1. 整理各等级几何实例（ArcType.NONE 跳过多余大圆弧细分，顶点已由 DEM 20m 自适应加密）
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
            const tier = tiers[tierKey];
            const positions = coords.map(([lon, lat, z]) => Cesium.Cartesian3.fromDegrees(lon, lat, z + 1.5));

            tier.instances.push(
                new Cesium.GeometryInstance({
                    geometry: new Cesium.PolylineGeometry({
                        positions,
                        width: tier.width,
                        arcType: Cesium.ArcType.NONE,
                        vertexFormat: Cesium.PolylineMaterialAppearance.VERTEX_FORMAT,
                    }),
                }),
            );

            // 仅给主干道打路名，大幅压缩首屏中文字形 SDF 生成量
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

            labels.add({
                position: Cesium.Cartesian3.fromDegrees(mid[0], mid[1], mid[2] + 5.0),
                text: roadName,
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

        // 2. 按 主干道 -> 次干道 -> 支路 分片错帧同步构建 Primitive（零 createGeometry.js Worker、主线程不卡死）
        ensureRoadLodListener();
        const CHUNK_SIZE = 500;
        for (const tierKey of ['major', 'secondary', 'minor']) {
            const tier = tiers[tierKey];
            for (let i = 0; i < tier.instances.length; i += CHUNK_SIZE) {
                if (token !== loadToken || !viewerRef.value || viewerRef.value.isDestroyed?.()) return;
                const slice = tier.instances.slice(i, i + CHUNK_SIZE);
                const prim = new Cesium.Primitive({
                    geometryInstances: slice,
                    appearance: tier.appearance,
                    depthFailAppearance: tier.depthFailAppearance,
                    asynchronous: false,
                    allowPicking: false,
                    releaseGeometryInstances: true,
                });
                prim.show = Boolean(getRoadLodFlags()[tierKey]);
                viewerRef.value.scene.primitives.add(prim);
                layerGroups.roads.push(prim);
                roadTierPrims[tierKey].push(prim);
                await nextFrame();
            }
        }

        if (token !== loadToken || !viewerRef.value || viewerRef.value.isDestroyed?.()) return;
        labels.show = Boolean(getRoadLodFlags().labels);
        viewerRef.value.scene.primitives.add(labels);
        layerGroups.roads.push(labels);
        roadTierPrims.labels.push(labels);
        applyRoadLod();
    };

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

            await renderRoadsProgressive(layers.roads?.features || [], token);
        } finally {
            if (token === loadToken) {
                loading.value = false;
            }
        }
    };

    const destroyLayers = () => {
        detachRoadLodListener();
        clearAllLayers();
    };

    return {
        loading,
        hasSimulated,
        dataVersion,
        stats,
        visibility,
        loadLayers,
        setLayerVisible,
        clearAllLayers,
        destroyLayers,
    };
}
