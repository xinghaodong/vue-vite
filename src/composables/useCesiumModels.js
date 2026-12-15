/**
 * ========================================================================
 * 文件名称: useCesiumModels.js
 * 所属模块: 组合式 API (src/composables)
 * 功能说明:
 *   实景三维与 3D Tileset 模型管控 Hook：
 *   1. 统一管理 3D Tiles 倾斜摄影实景三维模型的异步加载、缓存与卸载；
 *   2. 自动根据 Cesium 全球地形计算 ENU (东-北-天) 坐标矩阵贴地平移高差 (applyHeightOffset)；
 *   3. 提供基于包围球 (BoundingSphere) 的平滑相机聚焦与倾斜漫游视角定位。
 * ========================================================================
 */

import { ref, shallowRef } from 'vue';
import * as Cesium from 'cesium';

export function useCesiumModels() {
    const loadedTilesets = shallowRef({}); // 存储已加载的模型 primitives，Key 为 id 或 url
    const currentActiveModelId = ref(null);
    const loadedImageryLayers = shallowRef({}); // 存储已加载的二维 TMS 影像图层，Key 为 layerId
    const loadedShotsDataSource = shallowRef(null); // 航拍相机点位与轨迹数据源

    /**
     * 应用真实地形高程与用户偏移，使实景三维模型严丝合缝贴合地表
     * 首次调用会记录原始中心与基准矩阵，后续切换地形或拖拽微调滑块时可无漂移重算。
     * @param {Cesium.Viewer} viewer
     * @param {Cesium.Cesium3DTileset|Cesium.Model} tileset
     * @param {number} [additionalOffset=0] 自定义垂直微调偏移 (米)
     */
    const applyHeightOffset = async (viewer, tileset, additionalOffset = 0) => {
        if (!viewer || !tileset) return;

        if (!tileset._baseCenterCartesian) {
            const boundingSphere = tileset.boundingSphere;
            if (!boundingSphere) return;
            tileset._baseCenterCartesian = Cesium.Cartesian3.clone(boundingSphere.center);
            tileset._baseCenterCartographic = Cesium.Cartographic.fromCartesian(boundingSphere.center);
            tileset._baseModelMatrix = tileset.modelMatrix
                ? Cesium.Matrix4.clone(tileset.modelMatrix, new Cesium.Matrix4())
                : Cesium.Matrix4.clone(Cesium.Matrix4.IDENTITY, new Cesium.Matrix4());
        }

        const cartographic = Cesium.Cartographic.clone(tileset._baseCenterCartographic);
        const terrainHeight = await sampleGroundHeight(viewer, cartographic);

        // 计算需要调整的总偏移量：目标高度(地形高程 + 附加偏移) - 模型初始中心高度
        const totalOffset = terrainHeight - cartographic.height + additionalOffset;

        if (Math.abs(totalOffset) > 0.01) {
            // 在模型初始中心点构建局部东-北-天 (ENU) 坐标系进行垂直方向平移
            const enuMatrix = Cesium.Transforms.eastNorthUpToFixedFrame(tileset._baseCenterCartesian);
            const localTranslation = new Cesium.Cartesian3(0.0, 0.0, totalOffset);
            const worldTranslation = Cesium.Matrix4.multiplyByPointAsVector(
                enuMatrix,
                localTranslation,
                new Cesium.Cartesian3()
            );

            const translationMatrix = Cesium.Matrix4.fromTranslation(worldTranslation);
            const modelMatrix = Cesium.Matrix4.multiply(
                translationMatrix,
                tileset._baseModelMatrix,
                new Cesium.Matrix4()
            );
            tileset.modelMatrix = modelMatrix;
            tileset.initialModelMatrix = Cesium.Matrix4.clone(modelMatrix, new Cesium.Matrix4());
        } else {
            const restored = Cesium.Matrix4.clone(tileset._baseModelMatrix, new Cesium.Matrix4());
            tileset.modelMatrix = restored;
            tileset.initialModelMatrix = Cesium.Matrix4.clone(restored, new Cesium.Matrix4());
        }
        viewer.scene.requestRender();
    };

    /**
     * 当地形切换或手动调整垂直偏移时，重新贴合所有已加载的三维成果
     */
    const reapplyAllModelsHeightOffset = async (viewer, additionalOffset = 0) => {
        if (!viewer) return;
        const models = Object.values(loadedTilesets.value);
        for (const primitive of models) {
            if (primitive && !primitive.isDestroyed?.()) {
                await applyHeightOffset(viewer, primitive, additionalOffset);
            }
        }
    };

    /**
     * 加载单个实景三维成果（3D Tiles 模型 / 点云 / glTF 单体模型）
     * @param {Cesium.Viewer} viewer
     * @param {object} model
     * @param {string} model.id 唯一标识
     * @param {string} model.name 模型名称
     * @param {string} model.url 3D Tiles 瓦片地址 或 glTF 文件地址
     * @param {'model'|'pointcloud'|'gltf'} [model.type='model'] 成果类型
     * @param {number} [model.heightOffset=0] 高度偏移
     * @param {object} [options] 额外 Cesium3DTileset 参数
     */
    const loadModel = async (viewer, model, options = {}) => {
        if (!viewer || !model || !model.url) return null;
        const modelId = model.id || model.url;
        const type = model.type || 'model';

        // 若已加载过该模型，直接返回缓存实例
        if (loadedTilesets.value[modelId]) {
            currentActiveModelId.value = modelId;
            return loadedTilesets.value[modelId];
        }

        try {
            console.log(`正在加载实景三维成果 [${model.name || modelId}] (${type}):`, model.url);
            let primitive;
            if (type === 'gltf') {
                // 坐标系修正统一由调用方通过 modelMatrix 处理（glb 局部坐标与倾斜模型
                // 切片坐标存在轴向差异），这里保持 Cesium 默认的 Y-up，不再叠加旋转
                primitive = await Cesium.Model.fromGltfAsync({
                    url: model.url,
                    ...(options.modelMatrix ? { modelMatrix: options.modelMatrix } : {}),
                });
            } else {
                const isPointCloud = type === 'pointcloud';
                primitive = await Cesium.Cesium3DTileset.fromUrl(model.url, {
                // 1. 控制瓦片缓存上限（1GB + 溢出 512MB），避免小瓦片数量上升后占满浏览器内存
                cacheBytes: options.cacheBytes ?? 1024 * 1024 * 1024,
                maximumCacheOverflowBytes: options.maximumCacheOverflowBytes ?? 512 * 1024 * 1024,

                // 2. 屏幕空间误差设为 20（16~24 折中值，兼顾清晰度与视锥内同屏并发瓦片数）
                maximumScreenSpaceError: options.maximumScreenSpaceError ?? (isPointCloud ? 12 : 20),

                // 3. 允许跳级加载（关键）：开启后不必把 LOD-2 / LOD-1 全部常驻显存，可省下近一半显存
                skipLevelOfDetail: true,
                baseScreenSpaceError: 1024,
                skipScreenSpaceErrorFactor: 16,
                skipLevels: 1,
                immediatelyLoadDesiredLevelOfDetail: false,
                loadSiblings: false,

                // 4. 关闭子包围盒剔除，避免分块边界包围体不严密引发闪烁
                cullWithChildrenBounds: false,
                dynamicScreenSpaceError: false,
                cullRequestsWhileMoving: true,
                cullRequestsWhileMovingMultiplier: 60.0,
                preloadWhenHidden: false,
                ...options,
            });
                if (type === 'pointcloud') {
                    // 点云开启距离衰减，近处清晰远处稀疏，立体感更强
                    primitive.pointCloudShading = new Cesium.PointCloudShading({
                        attenuation: true,
                        geometricErrorScale: 1.0,
                    });
                }
            }

            // 添加到 Primitives 场景图层集合
            viewer.scene.primitives.add(primitive);
            

            // glTF 的 Model 在数据加载完成前访问 boundingSphere 会抛 DeveloperError，
            // 必须等待 readyEvent 后再做聚焦与包围体计算
            if (type === 'gltf' && !primitive.ready) {
                await new Promise(resolve => {
                    primitive.readyEvent.addEventListener(() => resolve());
                });
            }

            // 贴地高程适配：倾斜模型 / 点云 / glTF 统一处理
            // （glb 的坐标通常贴合参考高程，与真实地形之间有高差，需要同样的补偿）
            const offset = model.heightOffset !== undefined ? model.heightOffset : 0;
            await applyHeightOffset(viewer, primitive, offset);

            loadedTilesets.value = {
                ...loadedTilesets.value,
                [modelId]: primitive,
            };
            currentActiveModelId.value = modelId;

            console.log(`实景三维成果 [${model.name || modelId}] 加载就绪`);
            return primitive;
        } catch (err) {
            console.error(`渲染实景三维成果 [${model.name || modelId}] 失败:`, err);
            throw err;
        }
    };

    /**
     * 卸载指定模型
     */
    const unloadModel = (viewer, modelId) => {  
        if (!viewer || !modelId) return;
        const tileset = loadedTilesets.value[modelId];
        if (tileset) {
            if (!tileset.isDestroyed()) {
                viewer.scene.primitives.remove(tileset);
            }
            const updated = { ...loadedTilesets.value };
            delete updated[modelId];
            loadedTilesets.value = updated;
            if (currentActiveModelId.value === modelId) {
                currentActiveModelId.value = null;
            }
        }
    };

    /**
     * 卸载所有模型
     */
    const unloadAllModels = (viewer) => {
        if (!viewer) return;
        Object.keys(loadedTilesets.value).forEach((id) => {
            const tileset = loadedTilesets.value[id];
            if (tileset && !tileset.isDestroyed()) {
                viewer.scene.primitives.remove(tileset);
            }
        });
        loadedTilesets.value = {};
        currentActiveModelId.value = null;
    };

    /**
     * 相机平滑飞往/聚焦到指定模型
     * @param {Cesium.Viewer} viewer 
     * @param {string} [modelId] 模型 ID，缺省使用当前活跃模型
     * @param {number} [duration=2] 飞行耗时 (秒)
     * @param {Cesium.HeadingPitchRange} [offset] 相机视角偏移
     */
    const flyToModel = async (viewer, modelId = currentActiveModelId.value, duration = 2, offset = null) => {
        if (!viewer || !modelId) return;
        const tileset = loadedTilesets.value[modelId];
        if (!tileset) return;

        // glTF 的 Model 未就绪时访问 boundingSphere 会抛 DeveloperError
        if (typeof tileset.readyEvent !== 'undefined' && tileset.ready === false) {
            await new Promise(resolve => {
                tileset.readyEvent.addEventListener(() => resolve());
            });
        }

        const defaultOffset = offset || new Cesium.HeadingPitchRange(
            Cesium.Math.toRadians(0),
            Cesium.Math.toRadians(-45),
            0
        );

        if (tileset.boundingSphere && tileset.boundingSphere.radius > 0) {
            viewer.camera.flyToBoundingSphere(tileset.boundingSphere, {
                duration,
                offset: defaultOffset,
            });
        } else {
            // 回退到 zoomTo
            await viewer.zoomTo(tileset, defaultOffset);
        }
    };

    /**
     * 采样某地理位置的真实地表高程（优先精细地形，回退球面高度）
     */
    const sampleGroundHeight = async (viewer, cartographic) => {
        if (!viewer || !cartographic) return 0;
        let terrainHeight = viewer.scene.globe.getHeight(cartographic);
        if (viewer.terrainProvider && viewer.terrainProvider.availability) {
            try {
                const [updated] = await Cesium.sampleTerrainMostDetailed(viewer.terrainProvider, [
                    Cesium.Cartographic.clone(cartographic),
                ]);
                if (updated && updated.height !== undefined && !Number.isNaN(updated.height)) {
                    terrainHeight = updated.height;
                }
            } catch (e) {
                console.warn('精确采样地形高程失败，回退当前地表高度:', e);
            }
        }
        return terrainHeight ?? 0;
    };

    /**
     * 加载单个二维 TMS 金字塔瓦片图层（正射影像 / DSM / DTM 着色瓦片）
     * @param {Cesium.Viewer} viewer
     * @param {object} layerConfig
     * @param {string} layerConfig.id 图层唯一标识
     * @param {string} layerConfig.name 图层名称
     * @param {string} layerConfig.url TMS 瓦片根目录 URL（含 tilemapresource.xml）
     * @param {number} [layerConfig.alpha=1.0] 透明度 (0-1)
     * @param {boolean} [layerConfig.show=true] 是否显示
     */
    const loadTmsLayer = async (viewer, layerConfig) => {
        if (!viewer || !layerConfig?.url) return null;
        const layerId = layerConfig.id || layerConfig.url;

        // 若已加载同名图层则先卸载替换，避免重复叠加
        unloadTmsLayer(viewer, layerId);

        const provider = await Cesium.TileMapServiceImageryProvider.fromUrl(layerConfig.url);
        const layer = viewer.imageryLayers.addImageryProvider(provider);
        layer.alpha = layerConfig.alpha ?? 1.0;
        layer.show = layerConfig.show ?? true;

        loadedImageryLayers.value = {
            ...loadedImageryLayers.value,
            [layerId]: {
                id: layerId,
                name: layerConfig.name || layerId,
                url: layerConfig.url,
                provider,
                layer,
            },
        };
        viewer.scene.requestRender();
        return loadedImageryLayers.value[layerId];
    };

    /**
     * 飞往二维 TMS 图层的地理范围（按测区跨度与真实地形高度自动计算俯视高度）
     */
    const flyToTmsLayer = async (viewer, layerId, duration = 1.6) => {
        if (!viewer || !layerId) return;
        const record = loadedImageryLayers.value[layerId];
        const rect = record?.provider?.rectangle;
        if (!rect) return;

        const center = Cesium.Rectangle.center(rect);
        const groundHeight = await sampleGroundHeight(viewer, center);

        // 根据范围经纬度估算测区直径（米），兼顾小面积工地与大面积农林区
        const sw = Cesium.Cartographic.fromRadians(rect.west, rect.south);
        const ne = Cesium.Cartographic.fromRadians(rect.east, rect.north);
        const geodesic = new Cesium.EllipsoidGeodesic(sw, ne);
        const diagonalMeters = geodesic.surfaceDistance || 200;
        const viewHeight = groundHeight + Math.max(diagonalMeters * 1.55, 140);

        return new Promise((resolve) => {
            viewer.camera.flyTo({
                destination: Cesium.Cartesian3.fromRadians(center.longitude, center.latitude, viewHeight),
                duration,
                orientation: {
                    heading: 0,
                    pitch: Cesium.Math.toRadians(-85),
                    roll: 0,
                },
                complete: resolve,
                cancel: resolve,
            });
        });
    };

    /**
     * 调节已加载二维瓦片图层透明度
     */
    const setTmsLayerAlpha = (viewer, layerId, alpha) => {
        const record = loadedImageryLayers.value[layerId];
        if (!record?.layer) return;
        record.layer.alpha = Math.max(0, Math.min(1, Number(alpha)));
        viewer?.scene?.requestRender();
    };

    /**
     * 切换已加载二维瓦片图层显示状态
     */
    const setTmsLayerVisible = (viewer, layerId, show) => {
        const record = loadedImageryLayers.value[layerId];
        if (!record?.layer) return;
        record.layer.show = Boolean(show);
        viewer?.scene?.requestRender();
    };

    /**
     * 卸载指定二维瓦片图层
     */
    const unloadTmsLayer = (viewer, layerId) => {
        const record = loadedImageryLayers.value[layerId];
        if (!record) return;
        if (viewer && record.layer && !viewer.isDestroyed?.()) {
            try {
                viewer.imageryLayers.remove(record.layer, true);
            } catch {}
        }
        const next = { ...loadedImageryLayers.value };
        delete next[layerId];
        loadedImageryLayers.value = next;
        viewer?.scene?.requestRender();
    };

    /**
     * 卸载全部已加载的二维瓦片图层
     */
    const unloadAllTmsLayers = (viewer) => {
        Object.keys(loadedImageryLayers.value).forEach((id) => {
            unloadTmsLayer(viewer, id);
        });
    };

    /**
     * 加载航拍相机点位与飞行轨迹 (shots.geojson)
     */
    const loadShotsLayer = async (viewer, url) => {
        if (!viewer || !url) return null;
        unloadShotsLayer(viewer);

        const res = await fetch(url);
        if (!res.ok) {
            throw new Error(`加载航拍点位失败 (${res.status})`);
        }
        const geojson = await res.json();
        const features = Array.isArray(geojson?.features) ? geojson.features : [];
        if (features.length === 0) return null;

        const dataSource = new Cesium.CustomDataSource('odm_shots_layer');
        const sorted = [...features].sort(
            (a, b) => Number(a?.properties?.capture_time || 0) - Number(b?.properties?.capture_time || 0)
        );

        const trajectoryPositions = [];
        sorted.forEach((feat, idx) => {
            const coords = feat?.geometry?.coordinates;
            if (!Array.isArray(coords) || coords.length < 2) return;
            const lon = Number(coords[0]);
            const lat = Number(coords[1]);
            const alt = Number(coords[2] ?? 0);
            if (!Number.isFinite(lon) || !Number.isFinite(lat)) return;

            const pos = Cesium.Cartesian3.fromDegrees(lon, lat, alt);
            trajectoryPositions.push(pos);

            const filename = feat?.properties?.filename || `照片 #${idx + 1}`;
            dataSource.entities.add({
                name: filename,
                position: pos,
                point: {
                    pixelSize: 9,
                    color: Cesium.Color.fromCssColorString('#38bdf8'),
                    outlineColor: Cesium.Color.WHITE,
                    outlineWidth: 1.5,
                    disableDepthTestDistance: Number.POSITIVE_INFINITY,
                },
                label: {
                    text: filename.replace(/\.(jpe?g|png)$/i, ''),
                    font: '11px sans-serif',
                    fillColor: Cesium.Color.WHITE,
                    showBackground: true,
                    backgroundColor: Cesium.Color.fromCssColorString('rgba(15, 23, 42, 0.72)'),
                    backgroundPadding: new Cesium.Cartesian2(5, 2),
                    pixelOffset: new Cesium.Cartesian2(0, -14),
                    distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 600),
                    disableDepthTestDistance: Number.POSITIVE_INFINITY,
                },
            });
        });

        if (trajectoryPositions.length >= 2) {
            dataSource.entities.add({
                name: '航拍飞行轨迹',
                polyline: {
                    positions: trajectoryPositions,
                    width: 2,
                    material: new Cesium.PolylineDashMaterialProperty({
                        color: Cesium.Color.fromCssColorString('#38bdf8').withAlpha(0.85),
                        dashLength: 14,
                    }),
                },
            });
        }

        await viewer.dataSources.add(dataSource);
        loadedShotsDataSource.value = dataSource;
        viewer.scene.requestRender();
        return dataSource;
    };

    /**
     * 卸载航拍相机点位图层
     */
    const unloadShotsLayer = (viewer) => {
        if (viewer && loadedShotsDataSource.value && !viewer.isDestroyed?.()) {
            try {
                viewer.dataSources.remove(loadedShotsDataSource.value, true);
            } catch {}
        }
        loadedShotsDataSource.value = null;
        viewer?.scene?.requestRender();
    };

    /**
     * 采样某批局部边界内 Cesium 全球地形的高程网格并构建双线性插值器，
     * 用于将本地高精度地形瓦片的外圈缓冲带平滑过渡到全球地形，消除拼接黑边与断崖。
     */
    const buildWorldHeightSampler = async (worldTerrain, bounds) => {
        if (!worldTerrain?.availability || !Array.isArray(bounds) || bounds.length < 4) {
            return null;
        }
        const [bw, bs, be, bn] = bounds.map(Number);
        if (!(be > bw && bn > bs)) return null;

        const gridSteps = 24;
        const points = [];
        for (let iy = 0; iy <= gridSteps; iy++) {
            const lat = bs + (iy / gridSteps) * (bn - bs);
            for (let ix = 0; ix <= gridSteps; ix++) {
                const lon = bw + (ix / gridSteps) * (be - bw);
                points.push(Cesium.Cartographic.fromDegrees(lon, lat));
            }
        }

        try {
            const sampled = await Cesium.sampleTerrainMostDetailed(worldTerrain, points);
            const heights = sampled.map((p) => (Number.isFinite(p?.height) ? p.height : NaN));
            const validHeights = heights.filter(Number.isFinite);
            if (validHeights.length === 0) return null;
            const fallbackMean = validHeights.reduce((a, b) => a + b, 0) / validHeights.length;
            const grid = heights.map((h) => (Number.isFinite(h) ? h : fallbackMean));

            return (lonDeg, latDeg) => {
                const fx = Cesium.Math.clamp(((lonDeg - bw) / (be - bw)) * gridSteps, 0, gridSteps);
                const fy = Cesium.Math.clamp(((latDeg - bs) / (bn - bs)) * gridSteps, 0, gridSteps);
                const x0 = Math.min(Math.floor(fx), gridSteps - 1);
                const y0 = Math.min(Math.floor(fy), gridSteps - 1);
                const x1 = x0 + 1;
                const y1 = y0 + 1;
                const tx = fx - x0;
                const ty = fy - y0;
                const row = gridSteps + 1;
                const h00 = grid[y0 * row + x0];
                const h10 = grid[y0 * row + x1];
                const h01 = grid[y1 * row + x0];
                const h11 = grid[y1 * row + x1];
                return (1 - tx) * (1 - ty) * h00 + tx * (1 - ty) * h10 + (1 - tx) * ty * h01 + tx * ty * h11;
            };
        } catch (err) {
            console.warn('采样全球参考地形边界高程失败，将仅启用裙边封闭:', err);
            return null;
        }
    };

    /**
     * 计算局部瓦片边界平滑过渡权重（0 = 保留纯正无人机测区高程；1 = 完全对齐外部全球地形）
     */
    const createEdgeWeightCalculator = (bounds, rawBounds) => {
        const [bw, bs, be, bn] = bounds.map(Number);
        const [rw, rs, re, rn] = (Array.isArray(rawBounds) && rawBounds.length >= 4 ? rawBounds : bounds).map(Number);
        const spanLon = Math.max(be - bw, 1e-7);
        const spanLat = Math.max(bn - bs, 1e-7);
        const minBandLon = spanLon * 0.08;
        const minBandLat = spanLat * 0.08;

        const wBand = Math.max(rw - bw, minBandLon);
        const eBand = Math.max(be - re, minBandLon);
        const sBand = Math.max(rs - bs, minBandLat);
        const nBand = Math.max(bn - rn, minBandLat);

        const wInner = bw + wBand;
        const eInner = be - eBand;
        const sInner = bs + sBand;
        const nInner = bn - nBand;

        const smoothstep = (t) => t * t * (3 - 2 * t);

        return {
            innerBounds: [wInner, sInner, eInner, nInner],
            getWeight: (lonDeg, latDeg) => {
                const txW = lonDeg < wInner ? Cesium.Math.clamp((wInner - lonDeg) / wBand, 0, 1) : 0;
                const txE = lonDeg > eInner ? Cesium.Math.clamp((lonDeg - eInner) / eBand, 0, 1) : 0;
                const tyS = latDeg < sInner ? Cesium.Math.clamp((sInner - latDeg) / sBand, 0, 1) : 0;
                const tyN = latDeg > nInner ? Cesium.Math.clamp((latDeg - nInner) / nBand, 0, 1) : 0;
                const sx = smoothstep(Math.max(txW, txE));
                const sy = smoothstep(Math.max(tyS, tyN));
                return 1 - (1 - sx) * (1 - sy);
            },
        };
    };

    /**
     * 对跨接缝的本地 Quantized-Mesh 瓦片执行：
     * 1) 外圈缓冲带向全球地形平滑高程对齐；2) 外边界裙边加厚至 35m 彻底消除细缝露底黑边
     */
    const patchBoundaryTerrainData = (terrainData, tileRect, bounds, edgeCalc, worldSampler, ellipsoid) => {
        if (!terrainData) return terrainData;
        const [bw, bs, be, bn] = bounds;
        const tileW = Cesium.Math.toDegrees(tileRect.west);
        const tileE = Cesium.Math.toDegrees(tileRect.east);
        const tileS = Cesium.Math.toDegrees(tileRect.south);
        const tileN = Cesium.Math.toDegrees(tileRect.north);
        const edgeEps = 1e-7;

        // 对紧贴外部全球地形的四条外边统一加厚裙边（高倍缩放时原生 skirt 仅 0.2~3m，易露出球体黑底）
        const minBorderSkirt = 35;
        if (Math.abs(tileW - bw) <= edgeEps && typeof terrainData._westSkirtHeight === 'number') {
            terrainData._westSkirtHeight = Math.max(terrainData._westSkirtHeight, minBorderSkirt);
        }
        if (Math.abs(tileE - be) <= edgeEps && typeof terrainData._eastSkirtHeight === 'number') {
            terrainData._eastSkirtHeight = Math.max(terrainData._eastSkirtHeight, minBorderSkirt);
        }
        if (Math.abs(tileS - bs) <= edgeEps && typeof terrainData._southSkirtHeight === 'number') {
            terrainData._southSkirtHeight = Math.max(terrainData._southSkirtHeight, minBorderSkirt);
        }
        if (Math.abs(tileN - bn) <= edgeEps && typeof terrainData._northSkirtHeight === 'number') {
            terrainData._northSkirtHeight = Math.max(terrainData._northSkirtHeight, minBorderSkirt);
        }

        if (!worldSampler || !edgeCalc || !terrainData._quantizedVertices) {
            return terrainData;
        }

        const [wInner, sInner, eInner, nInner] = edgeCalc.innerBounds;
        // 完全位于测区核心内框的瓦片零改动、零开销
        if (tileW >= wInner && tileE <= eInner && tileS >= sInner && tileN <= nInner) {
            return terrainData;
        }

        const uValues = terrainData._uValues;
        const vValues = terrainData._vValues;
        const hValues = terrainData._heightValues;
        if (!uValues || !vValues || !hValues || hValues.length === 0) {
            return terrainData;
        }

        const oldMinH = terrainData._minimumHeight;
        const oldMaxH = terrainData._maximumHeight;
        const oldSpan = oldMaxH - oldMinH;
        const count = hValues.length;
        const nextElevs = new Float64Array(count);
        let newMinH = Infinity;
        let newMaxH = -Infinity;
        let touched = false;

        for (let i = 0; i < count; i++) {
            const lon = tileW + (uValues[i] / 32767) * (tileE - tileW);
            const lat = tileS + (vValues[i] / 32767) * (tileN - tileS);
            const origElev = oldMinH + (hValues[i] / 32767) * oldSpan;
            const w = edgeCalc.getWeight(lon, lat);
            let elev = origElev;
            if (w > 0) {
                const targetWorldH = worldSampler(lon, lat);
                elev = (1 - w) * origElev + w * targetWorldH;
                touched = true;
            }
            nextElevs[i] = elev;
            if (elev < newMinH) newMinH = elev;
            if (elev > newMaxH) newMaxH = elev;
        }

        if (!touched) return terrainData;

        const newSpan = Math.max(newMaxH - newMinH, 0.01);
        for (let i = 0; i < count; i++) {
            const q = Math.round(((nextElevs[i] - newMinH) / newSpan) * 32767);
            hValues[i] = Math.min(32767, Math.max(0, q));
        }

        terrainData._minimumHeight = newMinH;
        terrainData._maximumHeight = newMaxH;
        terrainData._orientedBoundingBox = Cesium.OrientedBoundingBox.fromRectangle(
            tileRect,
            newMinH,
            newMaxH,
            ellipsoid,
        );
        if (terrainData._boundingSphere) {
            const extraPad = Math.max(0, oldMinH - newMinH, newMaxH - oldMaxH);
            terrainData._boundingSphere.radius += extraPad;
        }
        return terrainData;
    };

    /**
     * 构建「本地高精 Quantized-Mesh 地形 + 全球 Cesium World Terrain」无缝混合地形 Provider：
     * - 仅在对齐后的局部瓦片安全边界内且层级 >= minZoom 时使用本地静态 .terrain；
     * - 外圈缓冲带平滑对齐全球地形并加厚外缘裙边，彻底消除接缝黑边与悬崖。
     */
    const createHybridTerrainProvider = (worldTerrain, localTerrain, extentMeta, worldSampler = null) => {
        const bounds = extentMeta?.bounds;
        if (!Array.isArray(bounds) || bounds.length < 4) {
            return localTerrain;
        }
        const numericBounds = bounds.map(Number);
        const [sw, ss, se, sn] = numericBounds;
        const rectRad = Cesium.Rectangle.fromDegrees(sw, ss, se, sn);
        const minZoom = Number(extentMeta?.minZoom ?? 16);
        const maxZoom = Number(extentMeta?.maxZoom ?? 21);
        const eps = 1e-9;
        const edgeCalc = createEdgeWeightCalculator(numericBounds, extentMeta?.rawBounds);

        const isInsideLocalTile = (x, y, level) => {
            if (level < minZoom || level > maxZoom) return false;
            const tileRect = localTerrain.tilingScheme.tileXYToRectangle(x, y, level);
            return (
                tileRect.west >= rectRad.west - eps &&
                tileRect.east <= rectRad.east + eps &&
                tileRect.south >= rectRad.south - eps &&
                tileRect.north <= rectRad.north + eps
            );
        };

        const worldAvail = worldTerrain?.availability;
        const localAvail = localTerrain?.availability;
        const hybridAvailability = {
            computeMaximumLevelAtPosition: (position) => {
                if (localAvail && Cesium.Rectangle.contains(rectRad, position)) {
                    const lvl = localAvail.computeMaximumLevelAtPosition(position);
                    if (lvl >= minZoom) return Math.min(lvl, maxZoom);
                }
                return worldAvail ? worldAvail.computeMaximumLevelAtPosition(position) : 0;
            },
            computeBestAvailableLevelOverRectangle: (rectangle) => {
                if (
                    localAvail &&
                    rectangle.west >= rectRad.west - eps &&
                    rectangle.east <= rectRad.east + eps &&
                    rectangle.south >= rectRad.south - eps &&
                    rectangle.north <= rectRad.north + eps
                ) {
                    return Math.min(localAvail.computeBestAvailableLevelOverRectangle(rectangle), maxZoom);
                }
                return worldAvail ? worldAvail.computeBestAvailableLevelOverRectangle(rectangle) : 0;
            },
            isTileAvailable: (level, x, y) => {
                if (isInsideLocalTile(x, y, level) && localAvail) {
                    return localAvail.isTileAvailable(level, x, y);
                }
                return worldAvail ? worldAvail.isTileAvailable(level, x, y) : false;
            },
        };

        return {
            get errorEvent() {
                return worldTerrain.errorEvent;
            },
            get credit() {
                return localTerrain.credit || worldTerrain.credit;
            },
            get tilingScheme() {
                return worldTerrain.tilingScheme;
            },
            get availability() {
                return hybridAvailability;
            },
            get hasWaterMask() {
                return false;
            },
            get hasVertexNormals() {
                return Boolean(worldTerrain.hasVertexNormals && localTerrain.hasVertexNormals);
            },
            getLevelMaximumGeometricError: (level) => {
                return worldTerrain.getLevelMaximumGeometricError(level);
            },
            getTileDataAvailable: (x, y, level) => {
                if (isInsideLocalTile(x, y, level)) {
                    return localTerrain.getTileDataAvailable(x, y, level);
                }
                return worldTerrain.getTileDataAvailable(x, y, level);
            },
            loadTileDataAvailability: (x, y, level) => {
                if (isInsideLocalTile(x, y, level) && typeof localTerrain.loadTileDataAvailability === 'function') {
                    return localTerrain.loadTileDataAvailability(x, y, level);
                }
                if (typeof worldTerrain.loadTileDataAvailability === 'function') {
                    return worldTerrain.loadTileDataAvailability(x, y, level);
                }
                return undefined;
            },
            requestTileGeometry: (x, y, level, request) => {
                if (isInsideLocalTile(x, y, level) && localTerrain.getTileDataAvailable(x, y, level)) {
                    const tilePromise = localTerrain.requestTileGeometry(x, y, level, request);
                    if (!tilePromise) return tilePromise;
                    const tileRect = localTerrain.tilingScheme.tileXYToRectangle(x, y, level);
                    return tilePromise.then((terrainData) =>
                        patchBoundaryTerrainData(
                            terrainData,
                            tileRect,
                            numericBounds,
                            edgeCalc,
                            worldSampler,
                            localTerrain.tilingScheme.ellipsoid,
                        ),
                    );
                }
                return worldTerrain.requestTileGeometry(x, y, level, request);
            },
        };
    };

    /**
     * 挂载本地 Quantized-Mesh 地形并与全球地形无缝融合
     */
    const applyLocalTerrain = async (viewer, worldTerrain, terrainUrl, extentUrl) => {
        if (!viewer || !terrainUrl) return null;
        let extentMeta = null;
        if (extentUrl) {
            try {
                const res = await fetch(extentUrl);
                if (res.ok) extentMeta = await res.json();
            } catch {}
        }

        const [localTerrain, worldSampler] = await Promise.all([
            Cesium.CesiumTerrainProvider.fromUrl(terrainUrl, {
                requestVertexNormals: true,
            }),
            worldTerrain && extentMeta?.bounds
                ? buildWorldHeightSampler(worldTerrain, extentMeta.bounds)
                : Promise.resolve(null),
        ]);

        const nextProvider = worldTerrain
            ? createHybridTerrainProvider(worldTerrain, localTerrain, extentMeta, worldSampler)
            : localTerrain;
        viewer.terrainProvider = nextProvider;
        viewer.scene.requestRender();
        return extentMeta;
    };

    /**
     * 恢复默认的 Cesium 全球地形
     */
    const restoreWorldTerrain = (viewer, worldTerrain) => {
        if (!viewer || !worldTerrain) return;
        viewer.terrainProvider = worldTerrain;
        viewer.scene.requestRender();
    };

    return {
        loadedTilesets,
        currentActiveModelId,
        loadedImageryLayers,
        loadedShotsDataSource,
        loadModel,
        unloadModel,
        unloadAllModels,
        flyToModel,
        applyHeightOffset,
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
    };
}
