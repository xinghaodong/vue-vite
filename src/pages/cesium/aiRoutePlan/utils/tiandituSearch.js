/**
 * 浏览器端天地图太原 POI 检索工具
 * - 注意：现有天地图密钥权限类型为「浏览器端」，仅允许浏览器直接调用 v2/search
 * - 优先使用 queryType: 12 + specify: '156140100' 行政区划检索；若正常返回空，再兜底 queryType: 1 + mapBound
 * - 严格限定太原市地理范围 (TAIYUAN_BBOX)，并做同名近距去重
 * - 严禁在日志中打印密钥
 */

export const TAIYUAN_BBOX = {
    minLon: 111.5,
    maxLon: 113.15,
    minLat: 37.45,
    maxLat: 38.45,
};

export const TDT_KEY = '789e558be762ff832392a0393fd8a4f1';
// 789e558be762ff832392a0393fd8a4f1
// ae8fb126683eaf6841ccd6d009cc8cae

export function isInTaiyuanBbox(lon, lat) {
    return (
        Number.isFinite(lon) &&
        Number.isFinite(lat) &&
        lon >= TAIYUAN_BBOX.minLon &&
        lon <= TAIYUAN_BBOX.maxLon &&
        lat >= TAIYUAN_BBOX.minLat &&
        lat <= TAIYUAN_BBOX.maxLat
    );
}

function normalizePoiKey(name) {
    return String(name || '')
        .replace(/[\s()（）[\]【】·\-—_]/g, '')
        .toLowerCase();
}

function approxDistanceM(a, b) {
    const dLat = (b.lat - a.lat) * 111320;
    const dLon = (b.lon - a.lon) * 111320 * Math.cos(((a.lat + b.lat) * Math.PI) / 360);
    return Math.hypot(dLon, dLat);
}

function parseLonLat(raw) {
    if (typeof raw !== 'string') return null;
    const parts = raw.trim().split(/[\s,]+/);
    if (parts.length < 2) return null;
    const lon = Number(parts[0]);
    const lat = Number(parts[1]);
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;
    return { lon, lat };
}

function parseAndFilterPois(pois, count) {
    if (!Array.isArray(pois) || pois.length === 0) return [];
    const kept = [];
    for (const p of pois) {
        const name = String(p?.name || '').trim();
        if (!name) continue;
        const coord = parseLonLat(p?.lonlat);
        if (!coord || !isInTaiyuanBbox(coord.lon, coord.lat)) continue;

        const key = normalizePoiKey(name);
        const dup = kept.some(k => k.key === key && approxDistanceM(k.item, coord) < 500);
        if (dup) continue;

        kept.push({
            key,
            item: {
                id: `tdt-${String(p?.hotPointID || p?.poiid || `${kept.length}-${coord.lon.toFixed(5)}-${coord.lat.toFixed(5)}`)}`,
                name,
                address: String(p?.address || '').trim(),
                lon: Number(coord.lon.toFixed(6)),
                lat: Number(coord.lat.toFixed(6)),
                source: 'tianditu',
            },
        });
        if (kept.length >= count) break;
    }
    return kept.map(k => k.item);
}

async function queryTiandituOnce(postObj) {
    const url = `https://api.tianditu.gov.cn/v2/search?postStr=${encodeURIComponent(JSON.stringify(postObj))}&type=query&tk=${encodeURIComponent(TDT_KEY)}`;
    const resp = await fetch(url, { method: 'GET' });
    if (!resp.ok) {
        return { ok: false, error: `HTTP ${resp.status}`, pois: [] };
    }
    const json = await resp.json();
    const statusCode = json?.status?.infocode;
    if (statusCode !== undefined && Number(statusCode) !== 1000) {
        return { ok: false, error: String(json?.status?.cndesc || `infocode ${statusCode}`), pois: [] };
    }
    return {
        ok: true,
        error: '',
        pois: Array.isArray(json?.pois) ? json.pois : [],
    };
}

/**
 * 调用天地图 v2/search 检索太原市内 POI，带状态区分（正常未收录 vs 服务异常）
 * - 优先 queryType: 12 + specify: '156140100'
 * - 正常返回空时兜底 queryType: 1 + mapBound
 */
export async function searchTiandituTaiyuanWithStatus(keyword, count = 6) {
    const trimmed = String(keyword || '').trim();
    if (!trimmed) return { items: [], failed: false, error: '' };

    const reqCount = Math.max(count, 10);
    const mapBound = `${TAIYUAN_BBOX.minLon.toFixed(2)},${TAIYUAN_BBOX.minLat.toFixed(2)},${TAIYUAN_BBOX.maxLon.toFixed(2)},${TAIYUAN_BBOX.maxLat.toFixed(2)}`;

    try {
        const primary = await queryTiandituOnce({
            keyWord: trimmed,
            level: 12,
            mapBound,
            queryType: 12,
            specify: '156140100',
            start: 0,
            count: reqCount,
        });
        if (!primary.ok) {
            console.warn('[tiandituSearch] primary query failed:', primary.error);
            return { items: [], failed: true, error: primary.error };
        }
        const primaryItems = parseAndFilterPois(primary.pois, count);
        if (primaryItems.length > 0) {
            return { items: primaryItems, failed: false, error: '' };
        }

        // 行政区划检索正常但无结果时，兜底一次范围检索
        const fallback = await queryTiandituOnce({
            keyWord: trimmed,
            level: 12,
            mapBound,
            queryType: 1,
            specify: '156140100',
            start: 0,
            count: reqCount,
        });
        if (!fallback.ok) {
            console.warn('[tiandituSearch] fallback query failed:', fallback.error);
            return { items: [], failed: true, error: fallback.error };
        }
        return {
            items: parseAndFilterPois(fallback.pois, count),
            failed: false,
            error: '',
        };
    } catch (err) {
        const msg = err?.message || '网络异常';
        console.warn('[tiandituSearch] request error:', msg);
        return { items: [], failed: true, error: msg };
    }
}

/**
 * 兼容导出：仅返回命中结果数组
 */
export async function searchTiandituTaiyuan(keyword, count = 6) {
    const res = await searchTiandituTaiyuanWithStatus(keyword, count);
    return res.items;
}
