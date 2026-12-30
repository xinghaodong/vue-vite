# 路网渲染方案对比与切换指南

本文档记录 `aiRoutePlan` 模块下太原路网（当前约 **5,216 条** `LineStringZ`）的三种 Cesium 渲染方案、切换方式、`secondary / minor` 懒加载阈值设计，以及 `createGeometry.js` 的缓存验证方式。

> **为什么需要多方案并存？**
> 数据库里的 `roads` 已从本地 **12.5m DEM（HAE）** 采样了真实 Z 轴高程（对后端航线规划与高程校验非常关键），但在前端渲染时，Cesium 在中远景（3~15 km）加载的是**简化后的地形 LOD 三角网**，与 12.5m DEM 之间存在 **2~10 m** 的局部偏差。因此静态写死 Z 轴的普通折线会出现局部浮空或钻地。

---

## 一、三种方案总览

| 维度 | 方案 A（当前默认）：`ground` | 方案 B（已保留，未改动）：`polyline` | 方案 C（已实现）：`raster` |
| :--- | :--- | :--- | :--- |
| **核心技术** | `GroundPolylinePrimitive`（挂 `groundPrimitives`）+ `PolylineColorAppearance` + 网格分块(`0.025°`) + DP 抽稀(`1.5m`) + 并发闸门(`concurrency = 2`) + AGL 懒加载 | `PolylineGeometry` + `ArcType.NONE` + `z + 1.5m` + `depthFailAppearance` + `asynchronous: false` | 纯前端内存矢量 → `512×512` 透明 Canvas 瓦片 `ImageryProvider`（`WebMercatorTilingScheme` + 空间桶索引 + LRU 缓存） |
| **地形贴合度** | ⭐⭐⭐⭐⭐ 随任意地形 LOD 严格贴合 | ⭐⭐ 中远景仍会局部浮空或钻地变淡 | ⭐⭐⭐⭐⭐ 纹理级贴合，零穿模/零 Z-fighting |
| **首屏流畅度** | ⭐⭐⭐⭐ 首屏 AGL≈5.4km 仅建 `major`，按相机近→远调度 | ⭐⭐⭐⭐⭐ 零 Worker、分帧同步挂载最轻 | ⭐⭐⭐⭐⭐ 零 Worker、零阴影体、仅绘视口瓦片 |
| **低空 GPU 开销** | ⭐⭐⭐ 阴影体 + 模板测试（优化后仍受限于 GPU 填充率） | ⭐⭐⭐⭐⭐ 普通线带最轻 | ⭐⭐⭐⭐⭐ 合并进影像纹理渲染，5 万条也不卡 |
| **改动/维护成本** | 低（已优化） | 极低（原样保留） | 低（零后端改动，已独立封装为 `utils/roadCanvasImagery.js`） |
| **适用阶段** | 对比测试 `GroundPolylinePrimitive` 性能天花板 | 性能极限对比、低端机/集显降级兜底 | **推荐生产/日常默认**：兼具贴地精度与极限帧率 |

---

## 二、如何快速切换方案

实现位置：[useGeoLayers.js](./composables/useGeoLayers.js)

### 方式 1：修改默认常量（永久生效）

打开 [useGeoLayers.js](./composables/useGeoLayers.js)，修改顶部常量：

```js
export const DEFAULT_ROAD_RENDER_MODE = ROAD_RENDER_MODES.RASTER;   // 方案 C：透明 Canvas 瓦片（当前默认，零阴影体贴地）
// export const DEFAULT_ROAD_RENDER_MODE = ROAD_RENDER_MODES.GROUND;   // 方案 A：贴地阴影体（优化版）
// export const DEFAULT_ROAD_RENDER_MODE = ROAD_RENDER_MODES.POLYLINE; // 方案 B：静态 Z 轴折线（原样保留）
```

### 方式 2：浏览器控制台实时对比（无需改代码、无需重启、不重新请求后端）

打开 `/#/ai-route-plan` 页面后，在 DevTools Console 直接执行：

```js
// 切到方案 C（纯前端透明 Canvas 瓦片，推荐对比）
window.__setRoadRenderMode('raster')

// 切到方案 B（静态 Z 轴折线 + depthFail）
window.__setRoadRenderMode('polyline')

// 切回方案 A（优化版 GroundPolylinePrimitive）
window.__setRoadRenderMode('ground')
```

> 切换时会直接复用已缓存在内存里的 `cachedRoadFeatures`，瞬间重建路网图层，方便在同一机位直接肉眼对比贴合度与 FPS。
> 注：若当前浏览器/WebGL 环境不支持 `GroundPolylinePrimitive`（`isSupported` 返回 `false`），方案 A 会自动降级到方案 B 并在控制台告警。

### 方式 3：方案 C（`raster`）实现说明

实现位置：[roadCanvasImagery.js](./utils/roadCanvasImagery.js)

- 采用 `WebMercatorTilingScheme`，与天地图 `img_w` / `cia_w` 投影完全一致；
- 图层插入 `viewer.imageryLayers` 的 `index = 1`（`img_w` 之上、`cia_w` 地名注记之下），保证路网贴合地表且不压住天地图标注；
- `512×512` 瓦片（`level 9~20` 按需内存绘制）+ `LEVEL 12` 轻量空间桶索引 + `192` 张 LRU 缓存 + 空白区域共享 `1×1` 透明 Canvas；
- 按缩放级别自动切换路网层级与克制线宽：`level <= 10` 仅 `major`，`11~12` 为 `major + secondary`，`level >= 13` 全等级绘制（`level 17~20` 维持精细线宽，低空放大不发虚不变粗）；
- 保留主干道 `LabelCollection` 路名标注。

---

## 三、方案 A 最优参数说明（修复 + 网格分块 + 抽稀 + AGL 懒加载）

### 1. 相机高度 LOD 与预热懒加载阈值（已修正为 AGL 离地高口径）

> 重要修正：页面首屏默认 `camera.setView` 高度为 **6,200 m 椭球高**（太原地面约 790 m，即 **AGL ≈ 5,400 m**）。此前 `secondaryLoadHeight = 9500` 导致首屏其实直接触发了 `major + secondary`。现方案 A 已独立使用 `GROUND_LOD_CONFIG`（AGL 口径，与底部状态栏 `cameraHeight` 一致），方案 B 仍保留原 `ROAD_LOD_CONFIG`（椭球高口径）不变。

| 路网等级 | 包含 `road_class` | **方案 A 触发构建（AGL）** | **方案 A 控制显示（AGL）** | **方案 B 显示（椭球高，未改）** |
| :--- | :--- | :--- | :--- | :--- |
| `major` | `motorway` / `trunk` / `primary` | **首屏立即构建** | `hAgl <= 18,000 m` | `h <= 18,000 m` |
| `secondary` | `secondary` | `hAgl <= 4,900 m` | `hAgl <= 4,200 m` | `h <= 8,000 m` |
| `minor` | 其余支路/次级路 | `hAgl <= 3,000 m` | `hAgl <= 2,400 m` | `h <= 4,500 m` |
| `labels` | 主干道抽稀路名 | 随 `major` 一起构建 | `hAgl <= 4,500 m` | `h <= 4,800 m` |

### 2. `GroundPolylinePrimitive` 优化项

- **挂载集合修正**：改为挂载到 `viewer.scene.groundPrimitives`（销毁时对应从 `groundPrimitives` 移除）。
- **空间网格分块**：按每条折线中点划入 **`0.025° × 0.025°`**（约 `2.2 km × 2.8 km`）网格桶，每桶超过 `GROUND_CHUNK_SIZE = 220` 条再切分，恢复 Cesium 原生视锥剔除；队列按距当前相机**近 → 远**排序。
- **轻度共线抽稀**：构建前执行 **`1.5 m` 容差 Douglas-Peucker** 抽稀，减少碎线段与阴影体三角形。
- **更轻的 Appearance**：从 `PolylineMaterialAppearance` 改为 **`PolylineColorAppearance` + `ColorGeometryInstanceAttribute`**（纯色线无 Material shader 开销）。
- **并发闸门**：`GROUND_MAX_CONCURRENCY = 2`，每完成一批隔 1 帧再放下一批（含 `15s` 超时兜底）。
- **外围渲染配合**：`aiRoutePlan` 页传入 `resolutionScale: 1.0`（避免高分屏像素填充率平方放大）；[useCesiumViewer.js](../../../composables/useCesiumViewer.js) 对 `MOUSE_MOVE` 的 `scene.pickPosition` 增加 `50ms` 节流（保留 trailing 确保停下时坐标准确）。
- **`arcType: Cesium.ArcType.GEODESIC`**（Cesium `1.137.0` 中 `GroundPolylineGeometry` 不支持 `ArcType.NONE`）、`classificationType: ClassificationType.TERRAIN`、`allowPicking: false`、`releaseGeometryInstances: true`。

### 3. 方案 B（保留）参数说明

- `PolylineGeometry` + `ArcType.NONE` + `z + 1.5m`
- `depthFailAppearance` 让被低分辨率地形坡面遮挡的小段以略低透明度连续透出（不断线）
- `CHUNK_SIZE = 500`、`asynchronous: false`（零 Worker，逐帧同步挂载）

---

## 四、`createGeometry.js` 体积实测与缓存验证方式

### 实测数据（当前项目 `public/Cesium/Workers/`）

- 文件总数：**100 个**
- 总体积：**0.89 MB**
  - `createGeometry.js`：`5.8 KB`
  - `createGroundPolylineGeometry.js`：`16.3 KB`
  - 最大共享依赖 `chunk-YWRPWWKI.js`：`149 KB`

之前在 Network 里看到的“几十 MB”，并不是单个 Worker 文件很大，而是：
1. 开发模式 / 勾选 `Disable cache` 时，浏览器反复请求多个 Worker 及各自的 `chunk-*.js`；
2. 大量未合批的独立 `GroundPolylinePrimitive` 同时触发 Worker 初始化叠加而成。

### DevTools 缓存验证步骤（标准验收流程）

1. 打开 Chrome DevTools → **Network** 面板。
2. **确认未勾选 `Disable cache`**（测试真实用户/同事访问体验时必须关闭此项）。
3. 筛选框输入：`Workers`（或 `createGeometry`）。
4. **首次打开（冷缓存）**：刷新页面，记录请求次数与总传输量（`Transferred` 列）。正常在合批 + 并发 2 下，仅加载极少数 `createGeometry.js` / `createGroundPolylineGeometry.js` 及 `chunk-*.js`，总传输量应在 **< 1 MB**。
5. **二次刷新（热缓存）**：再次刷新（`F5`，不要按 `Ctrl+F5` 强制清缓存），检查 `Size` 列应显示 **`(disk cache)`** / **`(memory cache)`** 或 HTTP **`304`**，`Transferred` 接近 **`0 B`**。
6. **切到方案 A 下拉视角**：继续观察 `Workers` 请求，在拉近触发 `secondary` / `minor` 懒加载时，只会有极少量 Worker 复用消息（**不会重新下载几十 MB JS**）。
7. **帧率对照**：打开页面右上角 FPS 指示器，在相同机位下执行 `window.__setRoadRenderMode('polyline')` 与 `window.__setRoadRenderMode('ground')` 对比 FPS 与 ms/frame。

### 生产环境 Nginx 缓存配置（推荐）

`/Cesium/Workers/` 与 `/Cesium/Assets/` 属于版本固定的静态资源，部署时给 Nginx 加长缓存即可让同事**终身只下载一次（< 1 MB）**：

```nginx
location /Cesium/ {
    # 生产环境建议按 Cesium 版本号做长期强缓存；若后续升级 Cesium，同步更换路径或带 ?v=1.137.0
    expires 30d;
    add_header Cache-Control "public, max-age=2592000, immutable";
    access_log off;
}
```

### 本地开发环境缓存优化（已启用）

已在 [vite.config.js](../../../vite.config.js) 中添加 `cesiumStaticCachePlugin`，仅针对 `/Cesium/` 请求返回 `Cache-Control: public, max-age=86400`，避免本地频繁刷新重复下载 `public/Cesium/Workers/`（不影响业务代码热更新）：

```js
const cesiumStaticCachePlugin = {
    name: 'cesium-static-cache',
    configureServer(server) {
        server.middlewares.use((req, res, next) => {
            if (req.url && req.url.startsWith('/Cesium/')) {
                res.setHeader('Cache-Control', 'public, max-age=86400');
            }
            next();
        });
    },
};
```
> 注：若后续在本地升级或替换 `public/Cesium/`，刷新时按一次 `Ctrl+Shift+R` 即可。

---

## 五、后续优化备忘（方案 C 路线）

当路网数据继续扩容（如导入全太原 `residential`/`service` 等级达到数万条）时，按以下顺序演进：

1. **优先尝试方案 A 轻度抽稀**：在构建 `GroundPolylineGeometry` 前，对直线段做轻度共线抽稀（Douglas-Peucker，阈值 `1~2m`），进一步减少顶点与阴影体三角形。
2. **切方案 C（路线 A）**：前端离屏 Canvas 栅格化 + `SingleTileImageryProvider`，直接把路网烤成透明 PNG 贴图叠在天地图影像之上（零 Worker、零阴影体）。
3. **切方案 C（路线 B）**：后端 PostGIS `ST_AsMVT` / 服务端透明 PNG 瓦片接口（`/{z}/{x}/{y}.png`），支持全省/全国级海量路网按视口流式加载。
