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

    /**
     * 应用真实地形高程与用户偏移，使实景三维模型严丝合缝贴合地表
     * @param {Cesium.Viewer} viewer 
     * @param {Cesium.Cesium3DTileset} tileset 
     * @param {number} [additionalOffset=0] 自定义垂直微调偏移 (米)
     */
    const applyHeightOffset = async (viewer, tileset, additionalOffset = 0) => {
        if (!viewer || !tileset) return;
        const boundingSphere = tileset.boundingSphere;
        if (!boundingSphere) return;

        const cartographic = Cesium.Cartographic.fromCartesian(boundingSphere.center);
        let terrainHeight = viewer.scene.globe.getHeight(cartographic);

        // 如果开启了 Cesium 真实地形，尝试采样更精细的网格高程
        if (viewer.terrainProvider && viewer.terrainProvider.availability) {
            try {
                const [updatedCarto] = await Cesium.sampleTerrainMostDetailed(viewer.terrainProvider, [cartographic]);
                if (updatedCarto && updatedCarto.height !== undefined) {
                    terrainHeight = updatedCarto.height;
                }
            } catch (e) {
                console.warn('获取精确地形高程失败，使用地表投影高度:', e);
            }
        }

        if (terrainHeight === undefined || terrainHeight === null) {
            terrainHeight = 0;
        }

        // 计算需要调整的总偏移量：目标高度(地形高程 + 附加偏移) - 模型原始中心高度
        const totalOffset = terrainHeight - cartographic.height + additionalOffset;

        if (Math.abs(totalOffset) > 0.01) {
            // 在模型中心点构建局部东-北-天 (ENU) 坐标系进行垂直方向平移
            const enuMatrix = Cesium.Transforms.eastNorthUpToFixedFrame(boundingSphere.center);
            const localTranslation = new Cesium.Cartesian3(0.0, 0.0, totalOffset);
            const worldTranslation = Cesium.Matrix4.multiplyByPointAsVector(
                enuMatrix,
                localTranslation,
                new Cesium.Cartesian3()
            );

            // 与已有模型矩阵组合（glTF 的 modelMatrix 承载了地理摆放，不能直接覆盖）
            const translationMatrix = Cesium.Matrix4.fromTranslation(worldTranslation);
            const currentMatrix = tileset.modelMatrix
                ? Cesium.Matrix4.clone(tileset.modelMatrix, new Cesium.Matrix4())
                : Cesium.Matrix4.clone(Cesium.Matrix4.IDENTITY, new Cesium.Matrix4());
            const modelMatrix = Cesium.Matrix4.multiply(translationMatrix, currentMatrix, new Cesium.Matrix4());
            tileset.modelMatrix = modelMatrix;
            tileset.initialModelMatrix = Cesium.Matrix4.clone(modelMatrix, new Cesium.Matrix4());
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
                primitive = await Cesium.Cesium3DTileset.fromUrl(model.url, {
                    maximumScreenSpaceError: options.maximumScreenSpaceError ?? 16,
                    maximumMemoryUsage: options.maximumMemoryUsage ?? 1024,
                    skipLevelOfDetail: false,
                    preferLeaves: true,
                    immediatelyLoadDesiredLevelOfDetail: true,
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

    return {
        loadedTilesets,
        currentActiveModelId,
        loadModel,
        unloadModel,
        unloadAllModels,
        flyToModel,
        applyHeightOffset,
    };
}
