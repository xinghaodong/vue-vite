import * as Cesium from 'cesium';

const MAX_MERC_LAT = 85.05112878;
const TILE_SIZE = 512;
const DEFAULT_MAX_CACHE_SIZE = 192;
const TILE_PAD_PX = 6;
const INDEX_LEVEL = 12; // 空间网格桶粒度（2^12 = 4096，单格约 9.8km，太原城区约 3x3 格）

const lonToMercX = lon => (lon + 180) / 360;
const latToMercY = lat => {
    const clamped = Math.max(-MAX_MERC_LAT, Math.min(MAX_MERC_LAT, lat));
    const sinLat = Math.sin((clamped * Math.PI) / 180);
    return 0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI);
};

/**
 * 将分组路网坐标预处理为 WebMercator 归一化坐标 + 包围盒 + 轻量空间桶索引
 * 避免每个瓦片 requestImage 都遍历全量 5,216 条道路
 */
function buildRoadTileIndex(buckets) {
    const indexedByTier = {
        minor: [],
        secondary: [],
        major: [],
    };
    const grid = new Map();
    const gridN = 1 << INDEX_LEVEL;

    // 整体覆盖范围（供 ImageryProvider.rectangle 限制只请求太原范围内瓦片，零全球空请求）
    let overallMinLon = Infinity;
    let overallMaxLon = -Infinity;
    let overallMinLat = Infinity;
    let overallMaxLat = -Infinity;

    for (const tier of ['minor', 'secondary', 'major']) {
        const list = buckets[tier] || [];
        list.forEach(coords => {
            if (!Array.isArray(coords) || coords.length < 2) return;
            const mercPts = new Float64Array(coords.length * 2);
            let minX = Infinity;
            let maxX = -Infinity;
            let minY = Infinity;
            let maxY = -Infinity;

            for (let i = 0; i < coords.length; i++) {
                const [lon, lat] = coords[i];
                const mx = lonToMercX(lon);
                const my = latToMercY(lat);
                mercPts[i * 2] = mx;
                mercPts[i * 2 + 1] = my;
                if (mx < minX) minX = mx;
                if (mx > maxX) maxX = mx;
                if (my < minY) minY = my;
                if (my > maxY) maxY = my;
                if (lon < overallMinLon) overallMinLon = lon;
                if (lon > overallMaxLon) overallMaxLon = lon;
                if (lat < overallMinLat) overallMinLat = lat;
                if (lat > overallMaxLat) overallMaxLat = lat;
            }

            const item = { tier, mercPts, minX, maxX, minY, maxY };
            indexedByTier[tier].push(item);

            const gx0 = Math.max(0, Math.floor(minX * gridN));
            const gx1 = Math.min(gridN - 1, Math.floor(maxX * gridN));
            const gy0 = Math.max(0, Math.floor(minY * gridN));
            const gy1 = Math.min(gridN - 1, Math.floor(maxY * gridN));
            for (let gx = gx0; gx <= gx1; gx++) {
                for (let gy = gy0; gy <= gy1; gy++) {
                    const key = `${gx}:${gy}`;
                    let cell = grid.get(key);
                    if (!cell) {
                        cell = { minor: [], secondary: [], major: [] };
                        grid.set(key, cell);
                    }
                    cell[tier].push(item);
                }
            }
        });
    }

    const hasData = Number.isFinite(overallMinLon);
    // 稍微外扩 0.02° 避免边缘粗线被 rectangle 裁剪
    const padDeg = 0.02;
    const rectangle = hasData
        ? Cesium.Rectangle.fromDegrees(
              overallMinLon - padDeg,
              overallMinLat - padDeg,
              overallMaxLon + padDeg,
              overallMaxLat + padDeg,
          )
        : Cesium.Rectangle.fromDegrees(112.2, 37.6, 112.9, 38.1);

    return { indexedByTier, grid, gridN, rectangle, hasData };
}

/**
 * 从索引中查出与指定瓦片 WebMercator 范围相交的路网
 */
function queryTileRoads(index, minX, minY, maxX, maxY, visibleTiers) {
    const out = { minor: [], secondary: [], major: [] };
    if (!index.hasData) return out;

    const { grid, gridN } = index;
    const gx0 = Math.max(0, Math.floor(minX * gridN));
    const gx1 = Math.min(gridN - 1, Math.floor(maxX * gridN));
    const gy0 = Math.max(0, Math.floor(minY * gridN));
    const gy1 = Math.min(gridN - 1, Math.floor(maxY * gridN));
    const multiCell = gx0 !== gx1 || gy0 !== gy1;

    for (const tier of visibleTiers) {
        const seen = multiCell ? new Set() : null;
        for (let gx = gx0; gx <= gx1; gx++) {
            for (let gy = gy0; gy <= gy1; gy++) {
                const cell = grid.get(`${gx}:${gy}`);
                if (!cell) continue;
                const list = cell[tier];
                for (let i = 0; i < list.length; i++) {
                    const item = list[i];
                    if (seen) {
                        if (seen.has(item)) continue;
                        seen.add(item);
                    }
                    if (item.maxX < minX || item.minX > maxX || item.maxY < minY || item.minY > maxY) {
                        continue;
                    }
                    out[tier].push(item);
                }
            }
        }
    }
    return out;
}

/**
 * 按缩放级别决定显示的路网等级和 512px 瓦片内的线宽
 * - 克制的比例缩放，避免拉近后路网显得过粗（接近 polyline 的精细观感）
 */
function getLevelDrawConfig(level, styles) {
    if (level <= 10) {
        return {
            tiers: ['major'],
            widths: { major: Math.max(1.5, styles.major.width * 0.85) },
            alphas: { major: Math.min(0.85, styles.major.alpha + 0.1) },
        };
    }
    if (level === 11) {
        return {
            tiers: ['secondary', 'major'],
            widths: {
                major: styles.major.width * 1.05,
                secondary: styles.secondary.width * 0.8,
            },
            alphas: {
                major: Math.min(0.85, styles.major.alpha + 0.1),
                secondary: styles.secondary.alpha * 0.8,
            },
        };
    }
    if (level === 12) {
        return {
            tiers: ['secondary', 'major'],
            widths: {
                major: styles.major.width * 1.18,
                secondary: styles.secondary.width * 0.92,
            },
            alphas: {
                major: Math.min(0.88, styles.major.alpha + 0.12),
                secondary: styles.secondary.alpha * 0.92,
            },
        };
    }
    // level >= 13：全等级绘制，比 1.0 略粗约 20%~25%，清晰且不臃肿
    const scaleMajor = level >= 17 ? 1.38 : level >= 15 ? 1.32 : 1.25;
    const scaleSecondary = level >= 17 ? 1.2 : level >= 15 ? 1.15 : 1.08;
    const scaleMinor = level >= 17 ? 1.08 : level >= 15 ? 1.02 : 0.96;
    return {
        tiers: ['minor', 'secondary', 'major'],
        widths: {
            minor: styles.minor.width * scaleMinor,
            secondary: styles.secondary.width * scaleSecondary,
            major: styles.major.width * scaleMajor,
        },
        alphas: {
            minor: Math.min(0.75, styles.minor.alpha + 0.1),
            secondary: Math.min(0.82, styles.secondary.alpha + 0.12),
            major: Math.min(0.9, styles.major.alpha + 0.14),
        },
    };
}

/**
 * 构建纯前端内存矢量 → 透明 Canvas 瓦片 ImageryProvider（方案 C：raster）
 * - 零后端改动、零 Worker、零阴影体、零 Overdraw
 * - 使用 WebMercatorTilingScheme，与天地图 img_w / cia_w 投影完全一致
 * - 100% 严格贴合任意地形 LOD（纹理级贴合，无浮空/钻地/Z-fighting）
 */
export function createRoadCanvasImageryProvider(buckets, styles, options = {}) {
    const tileSize = options.tileSize || TILE_SIZE;
    const maxCacheSize = options.maxCacheSize || DEFAULT_MAX_CACHE_SIZE;
    const tilingScheme = new Cesium.WebMercatorTilingScheme();
    const index = buildRoadTileIndex(buckets);
    const errorEvent = new Cesium.Event();
    const credit = new Cesium.Credit('');

    // 预生成 RGB 字符串，避免每个瓦片重复解析十六进制颜色
    const tierRgb = {};
    Object.entries(styles).forEach(([key, cfg]) => {
        const c = Cesium.Color.fromCssColorString(cfg.color);
        tierRgb[key] = `${Math.round(c.red * 255)}, ${Math.round(c.green * 255)}, ${Math.round(c.blue * 255)}`;
    });

    // 空白瓦片共享单个 1x1 透明 Canvas，极大节省无道路区域的内存
    const emptyCanvas = document.createElement('canvas');
    emptyCanvas.width = 1;
    emptyCanvas.height = 1;

    // 简易 LRU 缓存（Map 保持插入顺序）
    const tileCache = new Map();
    const setCache = (key, canvas) => {
        if (canvas === emptyCanvas) return;
        if (tileCache.size >= maxCacheSize) {
            const oldestKey = tileCache.keys().next().value;
            tileCache.delete(oldestKey);
        }
        tileCache.set(key, canvas);
    };

    const drawTile = (x, y, level) => {
        const key = `${level}/${x}/${y}`;
        if (tileCache.has(key)) {
            const cached = tileCache.get(key);
            if (cached !== emptyCanvas) {
                tileCache.delete(key);
                tileCache.set(key, cached);
            }
            return cached;
        }

        const n = 1 << level;
        const padNorm = TILE_PAD_PX / (tileSize * n);
        const minX = x / n - padNorm;
        const maxX = (x + 1) / n + padNorm;
        const minY = y / n - padNorm;
        const maxY = (y + 1) / n + padNorm;

        const levelCfg = getLevelDrawConfig(level, styles);
        const hit = queryTileRoads(index, minX, minY, maxX, maxY, levelCfg.tiers);
        const hasAny = levelCfg.tiers.some(t => hit[t].length > 0);
        if (!hasAny) {
            setCache(key, emptyCanvas);
            return emptyCanvas;
        }

        const canvas = document.createElement('canvas');
        canvas.width = tileSize;
        canvas.height = tileSize;
        const ctx = canvas.getContext('2d');
        if (!ctx) return emptyCanvas;

        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        const scale = tileSize * n;
        for (const tier of levelCfg.tiers) {
            const roads = hit[tier];
            if (!roads.length) continue;

            ctx.beginPath();
            ctx.strokeStyle = `rgba(${tierRgb[tier]}, ${levelCfg.alphas[tier]})`;
            ctx.lineWidth = levelCfg.widths[tier];

            for (let r = 0; r < roads.length; r++) {
                const pts = roads[r].mercPts;
                if (pts.length < 4) continue;
                ctx.moveTo(pts[0] * scale - x * tileSize, pts[1] * scale - y * tileSize);
                for (let i = 2; i < pts.length; i += 2) {
                    ctx.lineTo(pts[i] * scale - x * tileSize, pts[i + 1] * scale - y * tileSize);
                }
            }
            ctx.stroke();
        }

        setCache(key, canvas);
        return canvas;
    };

    const provider = {
        tileWidth: tileSize,
        tileHeight: tileSize,
        minimumLevel: options.minimumLevel ?? 9,
        maximumLevel: options.maximumLevel ?? 20,
        tilingScheme,
        rectangle: index.rectangle,
        tileDiscardPolicy: undefined,
        errorEvent,
        credit,
        proxy: undefined,
        hasAlphaChannel: true,
        getTileCredits: () => [],
        pickFeatures: () => undefined,
        requestImage(x, y, level) {
            return Promise.resolve(drawTile(x, y, level));
        },
        clearCache() {
            tileCache.clear();
        },
    };

    return provider;
}
