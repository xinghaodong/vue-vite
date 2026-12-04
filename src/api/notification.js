import { oGet, oPost } from '@/utils/request';

export const NOTIFICATION_STREAM_URL = `${(import.meta.env.VITE_PROXY_DOMAIN || '/api').replace(/\/$/, '')}/notifications/stream`;

/**
 * 分页查询当前登录用户的站内信列表
 */
export function getNotificationList(params = {}) {
    return oGet('/notifications/list', params);
}

/**
 * 获取当前登录用户的未读站内信数量
 */
export function getNotificationUnreadCount() {
    return oGet('/notifications/unread-count');
}

/**
 * 标记单条站内信为已读
 */
export function markNotificationRead(id) {
    return oPost('/notifications/read', { id });
}

/**
 * 一键标记全部未读站内信为已读
 */
export function markAllNotificationsRead() {
    return oPost('/notifications/read-all');
}

/**
 * 删除单条站内信记录
 */
export function deleteNotificationItem(id) {
    return oPost('/notifications/delete', { id });
}
