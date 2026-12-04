// 这个也可以用 hooks 写法挂载到最外层
import { defineStore } from 'pinia';
import { ElNotification } from 'element-plus';
import router from '@/router';
import useMenuStore from '@/stores/menu';
import {
    NOTIFICATION_STREAM_URL,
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

let streamAbortController = null;
let reconnectTimer = null;
let reconnectAttempt = 0;
let manualStop = false;

export const useNotificationStore = defineStore('notification', {
    state: () => ({
        unreadCount: 0,
        recentItems: [],
        loading: false,
        connected: false,
        lastEventVersion: 0,
        lastNotification: null,
        seenLiveIds: new Set(),
    }),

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

        startStream() {
            const token = sessionStorage.getItem('token');
            if (!token) return;

            this.stopStream(false);
            manualStop = false;

            const authHeader = token.startsWith('Bearer ') ? token : `Bearer ${token}`;
            const controller = new AbortController();
            streamAbortController = controller;

            const connect = async () => {
                try {
                    const response = await fetch(NOTIFICATION_STREAM_URL, {
                        method: 'GET',
                        headers: {
                            Accept: 'text/event-stream',
                            Authorization: authHeader,
                        },
                        signal: controller.signal,
                    });

                    if (response.status === 401) {
                        this.connected = false;
                        return;
                    }
                    if (!response.ok || !response.body) {
                        throw new Error(`HTTP ${response.status}`);
                    }

                    this.connected = true;
                    reconnectAttempt = 0;

                    const reader = response.body.getReader();
                    const decoder = new TextDecoder('utf-8');
                    let buffer = '';

                    while (true) {
                        const { done, value } = await reader.read();
                        if (done) break;

                        buffer += decoder.decode(value, { stream: true });
                        const blocks = buffer.split(/\r?\n\r?\n/);
                        buffer = blocks.pop() || '';

                        for (const block of blocks) {
                            const lines = block.split(/\r?\n/);
                            let eventName = 'message';
                            const dataLines = [];
                            for (const line of lines) {
                                if (line.startsWith('event:')) {
                                    eventName = line.slice(6).trim();
                                } else if (line.startsWith('data:')) {
                                    dataLines.push(line.slice(5).trim());
                                }
                            }
                            if (dataLines.length === 0) continue;
                            const rawData = dataLines.join('\n');
                            let parsed = rawData;
                            try {
                                parsed = JSON.parse(rawData);
                            } catch {
                                // ignore non-JSON chunk
                            }
                            if (eventName === 'notification' && parsed && typeof parsed === 'object') {
                                this.handleIncomingSseNotification(parsed);
                            } else if (
                                eventName === 'message' &&
                                parsed &&
                                typeof parsed === 'object' &&
                                parsed.id &&
                                parsed.title
                            ) {
                                this.handleIncomingSseNotification(parsed);
                            }
                        }
                    }

                    this.connected = false;
                    if (!manualStop) {
                        this.scheduleReconnect();
                    }
                } catch (err) {
                    this.connected = false;
                    if (controller.signal.aborted || manualStop) return;
                    console.warn('[NotificationSSE] 连接中断，准备重连:', err?.message || err);
                    this.scheduleReconnect();
                }
            };

            connect();
        },

        scheduleReconnect() {
            if (manualStop) return;
            if (reconnectTimer) clearTimeout(reconnectTimer);
            const delay = Math.min(30000, 2000 * Math.pow(2, reconnectAttempt));
            reconnectAttempt += 1;
            reconnectTimer = setTimeout(() => {
                if (!manualStop && sessionStorage.getItem('token')) {
                    this.startStream();
                }
            }, delay);
        },

        stopStream(isManual = true) {
            if (isManual) {
                manualStop = true;
            }
            if (reconnectTimer) {
                clearTimeout(reconnectTimer);
                reconnectTimer = null;
            }
            if (streamAbortController) {
                streamAbortController.abort();
                streamAbortController = null;
            }
            this.connected = false;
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
