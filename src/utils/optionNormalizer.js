/**
 * 从常见中后台接口响应中提取数组数据
 */
export function extractArrayFromResponse(res) {
    if (Array.isArray(res)) return res;
    if (Array.isArray(res?.data)) return res.data;
    if (Array.isArray(res?.list)) return res.list;
    if (Array.isArray(res?.data?.list)) return res.data.list;
    if (Array.isArray(res?.data?.data)) return res.data.data;
    if (res?.data && typeof res.data === 'object') return [res.data];
    return [];
}

/**
 * 递归规范化远端字典/树形选项（兼容标准 label/value、组织架构 organame/organid、用户 id/name）
 */
export function normalizeRemoteTreeOptions(list, { isUserEndpoint = false } = {}) {
    if (!Array.isArray(list)) return [];
    return list.map(d => {
        if (d === null || d === undefined || typeof d !== 'object') {
            return { label: String(d ?? ''), value: d };
        }
        if (isUserEndpoint) {
            const val = d.id ?? d.value ?? d.code ?? d;
            return {
                label: d.name || d.realName || d.username || d.label || String(val),
                value: val,
            };
        }
        const val = d.value ?? d.organid ?? d.id ?? d.code ?? d;
        const node = {
            label: d.label ?? d.organame ?? d.name ?? d.title ?? String(val),
            value: val,
        };
        if (Array.isArray(d.children) && d.children.length > 0) {
            node.children = normalizeRemoteTreeOptions(d.children, { isUserEndpoint: false });
        }
        return node;
    });
}

/**
 * 在树形选项中递归查找目标值的完整路径数组（用于 emitPath=true 的级联默认值回填）
 */
export function findOptionPathByValue(options = [], targetValue) {
    if (!Array.isArray(options) || targetValue === undefined || targetValue === null || targetValue === '') {
        return null;
    }
    for (const node of options) {
        if (!node) continue;
        if (node.value === targetValue || String(node.value) === String(targetValue)) {
            return [node.value];
        }
        if (Array.isArray(node.children) && node.children.length > 0) {
            const subPath = findOptionPathByValue(node.children, targetValue);
            if (subPath) {
                return [node.value, ...subPath];
            }
        }
    }
    return null;
}
