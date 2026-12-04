<template>
    <div class="notification-bell-wrap">
        <el-popover
            v-model:visible="popoverVisible"
            placement="bottom-end"
            :width="380"
            trigger="click"
            popper-class="notification-bell-popover"
            @show="handlePopoverShow"
        >
            <template #reference>
                <div class="action-icon-btn bell-trigger-btn" title="消息中心">
                    <el-badge :value="unreadCount" :hidden="unreadCount <= 0" :max="99" class="bell-badge">
                        <el-icon :size="19">
                            <Bell />
                        </el-icon>
                    </el-badge>
                </div>
            </template>

            <div class="notify-panel">
                <div class="notify-panel__header">
                    <div class="notify-panel__tabs">
                        <span
                            class="notify-tab"
                            :class="{ 'is-active': activeFilter === 'all' }"
                            @click="switchFilter('all')"
                        >
                            全部消息
                        </span>
                        <span
                            class="notify-tab"
                            :class="{ 'is-active': activeFilter === 'unread' }"
                            @click="switchFilter('unread')"
                        >
                            未读 ({{ unreadCount }})
                        </span>
                    </div>
                    <div class="notify-panel__ops">
                        <el-button
                            v-if="unreadCount > 0"
                            link
                            type="primary"
                            size="small"
                            @click="handleMarkAllRead"
                        >
                            全部已读
                        </el-button>
                    </div>
                </div>

                <div class="notify-panel__body" v-loading="loading">
                    <el-empty
                        v-if="!loading && displayItems.length === 0"
                        :description="activeFilter === 'unread' ? '暂无未读消息' : '暂无站内信消息'"
                        :image-size="64"
                    />
                    <div v-else class="notify-list">
                        <div
                            v-for="item in displayItems"
                            :key="item.id"
                            class="notify-item"
                            :class="{ 'is-unread': !item.isRead }"
                            @click="handleClickItem(item)"
                        >
                            <div class="notify-item__top">
                                <div class="notify-item__title-wrap">
                                    <span v-if="!item.isRead" class="unread-dot"></span>
                                    <el-tag :type="getTypeMeta(item.type).tagType" size="small" effect="light">
                                        {{ getTypeMeta(item.type).label }}
                                    </el-tag>
                                    <span class="notify-item__title">{{ item.title }}</span>
                                </div>
                                <span class="notify-item__time">{{ formatTime(item.created_at) }}</span>
                            </div>
                            <div class="notify-item__content">{{ item.content }}</div>
                        </div>
                    </div>
                </div>

                <div class="notify-panel__footer">
                    <el-button link type="primary" size="small" @click="openHistoryDialog">
                        查看全部站内信历史与已读管理
                    </el-button>
                </div>
            </div>
        </el-popover>

        <!-- 站内信历史与已读管理弹窗 -->
        <ProDialog
            v-model="historyVisible"
            title="站内信消息中心"
            sub-title="查看全部审批待办提醒、结果通知与历史已读状态管理"
            width="860px"
            :show-footer="false"
        >
            <div class="history-toolbar">
                <el-radio-group v-model="historyFilter" size="small" @change="loadHistoryPage(1)">
                    <el-radio-button value="all">全部 ({{ historyTotal }})</el-radio-button>
                    <el-radio-button value="unread">未读 ({{ unreadCount }})</el-radio-button>
                    <el-radio-button value="read">已读</el-radio-button>
                </el-radio-group>
                <el-button
                    v-if="unreadCount > 0"
                    type="primary"
                    plain
                    size="small"
                    @click="handleMarkAllReadInHistory"
                >
                    全部标为已读
                </el-button>
            </div>

            <el-table :data="historyList" v-loading="historyLoading" border size="small" max-height="420">
                <el-table-column label="状态" width="84" align="center">
                    <template #default="{ row }">
                        <el-tag :type="row.isRead ? 'info' : 'danger'" size="small" effect="light">
                            {{ row.isRead ? '已读' : '未读' }}
                        </el-tag>
                    </template>
                </el-table-column>
                <el-table-column label="类型" width="96" align="center">
                    <template #default="{ row }">
                        <el-tag :type="getTypeMeta(row.type).tagType" size="small">
                            {{ getTypeMeta(row.type).label }}
                        </el-tag>
                    </template>
                </el-table-column>
                <el-table-column prop="title" label="标题" width="150" show-overflow-tooltip />
                <el-table-column prop="content" label="消息内容" min-width="230" show-overflow-tooltip />
                <el-table-column label="通知时间" width="160" align="center">
                    <template #default="{ row }">{{ formatTime(row.created_at) }}</template>
                </el-table-column>
                <el-table-column label="操作" width="175" align="center" fixed="right">
                    <template #default="{ row }">
                        <el-button link type="primary" size="small" @click="handleJumpFromHistory(row)">
                            查看详情
                        </el-button>
                        <el-button
                            v-if="!row.isRead"
                            link
                            type="success"
                            size="small"
                            @click="handleMarkSingleRead(row)"
                        >
                            标已读
                        </el-button>
                        <el-button link type="danger" size="small" @click="handleDeleteItem(row)">
                            删除
                        </el-button>
                    </template>
                </el-table-column>
            </el-table>

            <div class="history-pagination">
                <el-pagination
                    background
                    layout="total, prev, pager, next"
                    :current-page="historyPage"
                    :page-size="historyPageSize"
                    :total="historyTotal"
                    @current-change="loadHistoryPage"
                />
            </div>
        </ProDialog>
    </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import { storeToRefs } from 'pinia';
import { Bell } from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus';
import { useNotificationStore } from '@/stores/notification';
import { getNotificationList } from '@/api/notification';

const notificationStore = useNotificationStore();
const { unreadCount, recentItems, loading } = storeToRefs(notificationStore);

const popoverVisible = ref(false);
const activeFilter = ref('all');

const displayItems = computed(() => {
    if (activeFilter.value === 'unread') {
        return recentItems.value.filter(i => !i.isRead);
    }
    return recentItems.value;
});

const getTypeMeta = type => {
    if (type === 'todo') return { label: '待审批', tagType: 'warning' };
    if (type === 'approved') return { label: '已通过', tagType: 'success' };
    if (type === 'rejected') return { label: '已驳回', tagType: 'danger' };
    return { label: '通知', tagType: 'info' };
};

const formatTime = val => {
    if (!val) return '-';
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return String(val);
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const handlePopoverShow = () => {
    notificationStore.fetchRecent({
        readFilter: activeFilter.value === 'unread' ? 'unread' : 'all',
        page: 1,
        pageSize: 12,
    });
};

const switchFilter = filter => {
    activeFilter.value = filter;
    notificationStore.fetchRecent({
        readFilter: filter === 'unread' ? 'unread' : 'all',
        page: 1,
        pageSize: 12,
    });
};

const handleMarkAllRead = async () => {
    await notificationStore.markAllAsRead();
    ElMessage.success('已全部标为已读');
};

const handleClickItem = async item => {
    popoverVisible.value = false;
    await notificationStore.navigateToNotification(item);
};

// ================= 站内信历史管理弹窗 =================
const historyVisible = ref(false);
const historyLoading = ref(false);
const historyFilter = ref('all');
const historyList = ref([]);
const historyPage = ref(1);
const historyPageSize = 10;
const historyTotal = ref(0);

const loadHistoryPage = async (page = 1) => {
    historyPage.value = page;
    historyLoading.value = true;
    try {
        const res = await getNotificationList({
            page,
            pageSize: historyPageSize,
            readFilter: historyFilter.value,
        });
        if (res?.code === 200 && res?.data) {
            historyList.value = res.data.data || [];
            historyTotal.value = Number(res.data.total || 0);
            if (res.data.unreadCount !== undefined) {
                notificationStore.unreadCount = Number(res.data.unreadCount);
            }
        }
    } finally {
        historyLoading.value = false;
    }
};

const openHistoryDialog = () => {
    popoverVisible.value = false;
    historyFilter.value = 'all';
    historyVisible.value = true;
    loadHistoryPage(1);
};

const handleMarkAllReadInHistory = async () => {
    await notificationStore.markAllAsRead();
    ElMessage.success('已全部标为已读');
    loadHistoryPage(historyPage.value);
};

const handleMarkSingleRead = async row => {
    await notificationStore.markAsRead(row.id);
    row.isRead = true;
    if (historyFilter.value === 'unread') {
        loadHistoryPage(historyPage.value);
    }
};

const handleDeleteItem = async row => {
    const ok = await notificationStore.removeItem(row.id);
    if (ok) {
        ElMessage.success('已删除');
        loadHistoryPage(historyPage.value);
    }
};

const handleJumpFromHistory = async row => {
    historyVisible.value = false;
    await notificationStore.navigateToNotification(row);
};
</script>

<style scoped>
.notification-bell-wrap {
    display: inline-flex;
    align-items: center;
}

.action-icon-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border-radius: 8px;
    cursor: pointer;
    color: var(--el-text-color-regular);
    transition: all 0.2s ease;
}

.action-icon-btn:hover {
    background: var(--el-fill-color-light);
    color: var(--el-color-primary);
}

.bell-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    line-height: 1;
}

.notify-panel {
    display: flex;
    flex-direction: column;
}

.notify-panel__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-bottom: 10px;
    border-bottom: 1px solid var(--el-border-color-lighter);
}

.notify-panel__tabs {
    display: flex;
    align-items: center;
    gap: 14px;
}

.notify-tab {
    font-size: 13px;
    color: var(--el-text-color-secondary);
    cursor: pointer;
    padding-bottom: 2px;
    border-bottom: 2px solid transparent;
    transition: all 0.15s;
}

.notify-tab.is-active {
    color: var(--el-color-primary);
    font-weight: 600;
    border-bottom-color: var(--el-color-primary);
}

.notify-panel__body {
    max-height: 360px;
    overflow-y: auto;
    padding: 8px 0;
}

.notify-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
}

.notify-item {
    padding: 9px 10px;
    border-radius: 6px;
    cursor: pointer;
    border: 1px solid transparent;
    transition: background-color 0.15s, border-color 0.15s;
}

.notify-item:hover {
    background-color: var(--el-fill-color-light);
    border-color: var(--el-border-color-lighter);
}

.notify-item.is-unread {
    background-color: var(--el-color-primary-light-9);
}

.notify-item__top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 4px;
}

.notify-item__title-wrap {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    flex: 1;
}

.unread-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background-color: var(--el-color-danger);
    flex-shrink: 0;
}

.notify-item__title {
    font-size: 13px;
    font-weight: 600;
    color: var(--el-text-color-primary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.notify-item__time {
    font-size: 11px;
    color: var(--el-text-color-secondary);
    flex-shrink: 0;
}

.notify-item__content {
    font-size: 12px;
    line-height: 1.45;
    color: var(--el-text-color-regular);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
}

.notify-panel__footer {
    padding-top: 8px;
    border-top: 1px solid var(--el-border-color-lighter);
    text-align: center;
}

.history-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;
}

.history-pagination {
    display: flex;
    justify-content: flex-end;
    margin-top: 12px;
}
</style>
