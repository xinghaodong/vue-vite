import { oGet, oPost, request } from '@/utils/request';

/**
 * PostGIS 空间数据源健康检查
 */
export function getGeoHealth() {
    return oGet('/geo/health');
}

/**
 * 获取前端展示用空间图层 GeoJSON (WGS84 / EPSG:4326)
 */
export function getGeoLayers(types = 'no_fly_zones,obstacles,roads,places') {
    return oGet('/geo/layers', { types });
}

/**
 * 确定性航线规划（支持 returnToHome 机巢闭环）
 */
export function planAiRoute(payload) {
    return oPost('/route/plan', payload);
}

/**
 * AI 自然语言对话规划航线（LLM 意图解析 + 规则兜底 + 消歧 + 确定性规划）
 */
export function chatAiRoute(payload) {
    return oPost('/route/chat', payload, { timeout: 55000 });
}

/**
 * 航线 AI 语音转文字（直传内存缓冲至后端 /route/stt，支持硅基流动 SenseVoiceSmall / 智谱 glm-asr-2512）
 */
export async function transcribeAiRouteAudio(blob, filename = 'voice.wav', options = {}) {
    const formData = new FormData();
    formData.append('file', blob, filename);
    if (options?.provider) {
        formData.append('provider', options.provider);
    }
    const res = await request.post('/route/stt', formData, { timeout: 40000 });
    return res.data;
}

/**
 * 航点微调后的服务端强制合规校验
 */
export function validateAiRoute(payload) {
    return oPost('/route/validate', payload);
}

/**
 * 导出 DJI Matrice 4TD 标准 WPML 1.0.6 (.kmz)
 * 服务端会强制复核校验，未通过时返回 HTTP 400
 */
export async function exportRouteKmz(payload) {
    const res = await request.post('/route/export-kmz', payload, {
        responseType: 'blob',
    });
    const rawName = res.headers?.['x-route-filename'];
    let fileName = rawName ? decodeURIComponent(rawName) : '';
    if (!fileName) {
        const disp = res.headers?.['content-disposition'] || '';
        const match = disp.match(/filename\*=UTF-8''([^;]+)/i) || disp.match(/filename="?([^";]+)"?/i);
        fileName = match ? decodeURIComponent(match[1]) : 'M4TDRoute.kmz';
    }
    const isSimulated = res.headers?.['x-route-simulated'] === 'true';
    return {
        blob: res.data,
        fileName,
        isSimulated,
    };
}

/**
 * 检索地点库（起降点 + OSM 地标）
 */
export function searchRoutePlaces(params = {}) {
    return oGet('/route/places', params);
}

/**
 * 缓存天地图太原 POI 到本地 PostGIS places 表（服务端幂等去重 + 采 DEM 高程）
 */
export function cacheRoutePlace(payload) {
    return oPost('/route/places/cache', payload);
}

/**
 * 检索路网名称（沿某条路飞）
 */
export function searchRouteRoads(params = {}) {
    return oGet('/route/roads', params);
}

/**
 * 保存新航线到 MySQL（复用既有 /cesium/create）
 */
export function saveAiRoute(payload) {
    return oPost('/cesium/create', payload);
}

/**
 * 覆盖更新已保存航线（复用既有 /cesium/update）
 */
export function updateSavedRoute(payload) {
    return oPost('/cesium/update', payload);
}

/**
 * 查询已保存航线列表（复用既有 /cesium/list，按更新时间倒序）
 */
export function listSavedRoutes(params = { page: 1, pageSize: 50 }) {
    return oGet('/cesium/list', params);
}

/**
 * 查询已保存航线详情（复用既有 /cesium/detail，含按 seq 排序的航点与动作）
 */
export function getSavedRouteDetail(id) {
    return oGet('/cesium/detail', { id });
}

/**
 * 删除已保存航线（复用既有 /cesium/delete）
 */
export function deleteSavedRoute(id) {
    return oPost('/cesium/delete', { id });
}
