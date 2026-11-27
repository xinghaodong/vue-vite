import { oGet, oPost } from '@/utils/request';

/**
 * 分页查询字典类型
 */
export function listDictTypes(params = {}) {
    return oGet('/dict/type/list', params);
}

/**
 * 获取全部启用中的字典类型（供设计器/AI 工厂下拉选用）
 */
export function listAllDictTypes() {
    return oGet('/dict/type/all');
}

/**
 * 新增字典类型
 */
export function createDictType(params) {
    return oPost('/dict/type/create', params);
}

/**
 * 更新字典类型
 */
export function updateDictType(params) {
    return oPost('/dict/type/update', params);
}

/**
 * 删除字典类型（级联清理字典项）
 */
export function deleteDictType(params) {
    return oPost('/dict/type/delete', params);
}

/**
 * 分页查询字典数据项
 */
export function listDictData(params = {}) {
    return oGet('/dict/data/list', params);
}

/**
 * 按单个 dictType 获取启用字典项（返回 { label, value, tagType, ... }）
 */
export function getDictDataByType(dictType) {
    return oGet('/dict/data/byType', { dictType });
}

/**
 * 批量按多个 dictTypes 获取启用字典项映射
 */
export function batchGetDictDataByTypes(dictTypes = []) {
    return oPost('/dict/data/batchByTypes', { dictTypes });
}

/**
 * 新增字典项
 */
export function createDictData(params) {
    return oPost('/dict/data/create', params);
}

/**
 * 更新字典项
 */
export function updateDictData(params) {
    return oPost('/dict/data/update', params);
}

/**
 * 删除字典项
 */
export function deleteDictData(params) {
    return oPost('/dict/data/delete', params);
}
