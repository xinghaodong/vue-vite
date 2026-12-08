import { oGet } from '@/utils/request';

/**
 * 分页查询全局操作审计日志（仅管理员可访问）
 */
export function getAuditLogList(params = {}) {
    return oGet('/audit-log/list', params);
}

/**
 * 获取审计日志已记录的模块下拉选项
 */
export function getAuditLogModules() {
    return oGet('/audit-log/modules');
}
