// 这个也可以用 hooks 写法挂载到最外层
import { defineStore } from 'pinia';
import { ElNotification } from 'element-plus';
import router from '@/router';
import useMenuStore from '@/stores/menu';
import { sseHub } from '@/utils/sseStream';
import {
    getNotificationList,
    getNotificationUnreadCount,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotificationItem,
} from '@/api/notification';

const findMenuUrlByComponent = (menus = [], targetComponent) => {
    if (!Array.isArray(menus) || !targetComponent) return null;
    for (const item of menus) {
        if (!item) continue;
        if (item.component === targetComponent && item.url) {
            return item;
        }
        if (Array.isArray(item.children) && item.children.length > 0) {
            const childHit = findMenuUrlByComponent(item.children, targetComponent);
            if (childHit) return childHit;
        }
    }
    return null;
};

let unsubNotification = null;
let unsubLegacyMessage = null;

export const useNotificationStore = defineStore('notification', {
    state: () => ({
        unreadCount: 0,
        recentItems: [],
        loading: false,
        lastEventVersion: 0,
        lastNotification: null,
        seenLiveIds: new Set(),
    }),

    getters: {
        connected: () => sseHub.connected.value,
    },

    actions: {
        async init() {
            const token = sessionStorage.getItem('token');
            if (!token) return;
            await Promise.all([
                this.fetchUnreadCount(),
                this.fetchRecent({ readFilter: 'all', page: 1, pageSize: 12 }),
            ]);
            this.startStream();
        },

        async fetchUnreadCount() {
            try {
                const res = await getNotificationUnreadCount();
                if (res?.code === 200) {
                    this.unreadCount = Number(res.data?.unreadCount || 0);
                }
            } catch {
                // 静默容错，避免干扰主页面
            }
        },

        async fetchRecent(params = { readFilter: 'all', page: 1, pageSize: 12 }) {
            this.loading = true;
            try {
                const res = await getNotificationList(params);
                if (res?.code === 200 && res?.data) {
                    this.recentItems = res.data.data || [];
                    if (res.data.unreadCount !== undefined) {
                        this.unreadCount = Number(res.data.unreadCount || 0);
                    }
                    return res.data;
                }
            } catch {
                // ignore
            } finally {
                this.loading = false;
            }
            return { data: [], total: 0, unreadCount: this.unreadCount };
        },

        async markAsRead(id) {
            if (!id) return;
            try {
                const res = await markNotificationRead(id);
                if (res?.code === 200) {
                    this.unreadCount = Number(res.data?.unreadCount ?? Math.max(0, this.unreadCount - 1));
                    const target = this.recentItems.find(item => Number(item.id) === Number(id));
                    if (target) {
                        target.isRead = true;
                    }
                }
            } catch {
                // ignore
            }
        },

        async markAllAsRead() {
            try {
                const res = await markAllNotificationsRead();
                if (res?.code === 200) {
                    this.unreadCount = 0;
                    this.recentItems.forEach(item => {
                        item.isRead = true;
                    });
                }
            } catch {
                // ignore
            }
        },

        async removeItem(id) {
            try {
                const res = await deleteNotificationItem(id);
                if (res?.code === 200) {
                    this.recentItems = this.recentItems.filter(item => Number(item.id) !== Number(id));
                    if (res.data?.unreadCount !== undefined) {
                        this.unreadCount = Number(res.data.unreadCount);
                    }
                    return true;
                }
            } catch {
                // ignore
            }
            return false;
        },

        async navigateToNotification(item) {
            if (!item) return;
            if (!item.isRead && item.id) {
                await this.markAsRead(item.id);
            }
            const targetComp =
                item.targetComponent ||
                (item.type === 'todo' ? 'workbench/myAgent' : 'workbench/initiatedByMe');

            const menuStore = useMenuStore();
            const menuHit = findMenuUrlByComponent(menuStore.allArray, targetComp);
            let targetPath = menuHit?.url || '';
            if (targetPath && !targetPath.startsWith('/')) {
                targetPath = `/${targetPath}`;
            }

            if (!targetPath) {
                const keyword = targetComp.includes('myAgent') ? 'myagent' : 'initiatedbyme';
                const routeHit = router.getRoutes().find(r => r.path?.toLowerCase().includes(keyword));
                targetPath = routeHit?.path || '';
            }

            if (!targetPath) return;

            if (menuHit) {
                menuStore.changeMenu({
                    name: menuHit.name,
                    url: menuHit.url,
                    icon: menuHit.icon,
                    code: menuHit.code,
                });
            }
            menuStore.changeTabsValue(menuHit?.url || targetPath);

            await router.push({
                path: targetPath,
                query: item.bizId
                    ? { instanceId: String(item.bizId), _notifyAt: String(Date.now()) }
                    : undefined,
            });
        },

        handleIncomingSseNotification(msg) {
            if (!msg || !msg.id) return;
            if (this.seenLiveIds.has(msg.id)) return;
            this.seenLiveIds.add(msg.id);

            this.unreadCount = Number(this.unreadCount || 0) + (msg.isRead ? 0 : 1);
            this.recentItems = [msg, ...this.recentItems.filter(i => i.id !== msg.id)].slice(0, 20);
            this.lastNotification = msg;
            this.lastEventVersion += 1;

            const notifyType =
                msg.type === 'rejected'
                    ? 'error'
                    : msg.type === 'approved'
                      ? 'success'
                      : 'warning';

            const notifInstance = ElNotification({
                title: msg.title || '系统消息提醒',
                message: `${msg.content || ''}${msg.bizId ? '（点击查看详情）' : ''}`,
                type: notifyType,
                duration: 6500,
                position: 'top-right',
                onClick: () => {
                    this.navigateToNotification(msg);
                    notifInstance?.close?.();
                },
            });
        },

        bindSseListeners() {
            if (!unsubNotification) {
                unsubNotification = sseHub.on('notification', parsed => {
                    if (parsed && typeof parsed === 'object') {
                        this.handleIncomingSseNotification(parsed);
                    }
                });
            }
            if (!unsubLegacyMessage) {
                unsubLegacyMessage = sseHub.on('message', parsed => {
                    if (parsed && typeof parsed === 'object' && parsed.id && parsed.title) {
                        this.handleIncomingSseNotification(parsed);
                    }
                });
            }
        },

        unbindSseListeners() {
            unsubNotification?.();
            unsubNotification = null;
            unsubLegacyMessage?.();
            unsubLegacyMessage = null;
        },

        startStream() {
            const token = sessionStorage.getItem('token');
            if (!token) return;
            this.bindSseListeners();
            sseHub.connect();
        },

        stopStream(isManual = true) {
            if (isManual) {
                this.unbindSseListeners();
                sseHub.disconnect();
            }
        },

        resetAll() {
            this.stopStream(true);
            this.unreadCount = 0;
            this.recentItems = [];
            this.lastEventVersion = 0;
            this.lastNotification = null;
            this.seenLiveIds.clear();
        },
    },
});
