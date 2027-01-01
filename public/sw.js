/**
 * Service Worker 配置文件
 *
 * 作用：
 * 1. 拦截并缓存 Cesium 重型静态资源（核心库、山西地形、z19 超分瓦片、外部底图切片、3D Tiles 模型）。
 * 2. 避免重复拉取大流量切片，提升二次打开速度。
 *
 * 注意：
 * 1. 必须存放在 public 目录下，作用域覆盖根路径。
 * 2. 仅在 localhost 或 HTTPS 环境下生效。
 * 3. 更新资源版本时递增 CACHE_NAME 即可自动清理旧缓存。
 */

const CACHE_NAME = 'cesium-resource-cache-v1';

// 需要走 Cache-First 的地图资源特征
const CACHE_MATCH_URLS = [
    '/Cesium/', // 本地 Cesium 核心库
    '/terrain/', // 本地/同域山西 Quantized-Mesh 地形
    '/sr-tiles/', // Real-ESRGAN z19 超分瓦片
    '/models/', // 实景三维 3D Tiles (.b3dm / .glb)
    'tianditu.gov.cn', // 天地图影像与注记
    'arcgisonline.com', // ArcGIS 影像
];

// 动态索引/接口始终不缓存，确保数据更新立即可见
const CACHE_EXCLUDE_URLS = ['/api/', 'layer.json', 'meta.json', 'tileset.json'];

self.addEventListener('install', () => {
    self.skipWaiting();
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches
            .keys()
            .then(cacheNames =>
                Promise.all(
                    cacheNames.map(cacheName => {
                        if (cacheName !== CACHE_NAME) {
                            return caches.delete(cacheName);
                        }
                        return undefined;
                    }),
                ),
            )
            .then(() => self.clients.claim()),
    );
});

self.addEventListener('fetch', event => {
    const req = event.request;
    if (req.method !== 'GET') return;

    const url = req.url;
    if (CACHE_EXCLUDE_URLS.some(ex => url.includes(ex))) return;

    const shouldCache = CACHE_MATCH_URLS.some(match => url.includes(match));
    if (!shouldCache) return;

    event.respondWith(
        caches.open(CACHE_NAME).then(cache =>
            cache.match(req).then(cached => {
                if (cached) return cached;
                return fetch(req).then(networkResponse => {
                    if (networkResponse && networkResponse.status === 200) {
                        cache.put(req, networkResponse.clone());
                    }
                    return networkResponse;
                });
            }),
        ),
    );
});
