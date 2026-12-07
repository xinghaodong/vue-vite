<!-- 首页 / 实时业务驾驶舱 -->
<template>
    <div class="dashboard-page">
        <el-scrollbar class="dashboard-scrollbar">
            <div class="dashboard-inner">
                <!-- 1. 顶部个人欢迎与实时连接状态横幅 -->
        <section class="dashboard-hero">
            <div class="dashboard-hero__left">
                <div class="dashboard-hero__badges">
                    <span class="dashboard-tag">AI & Low-Code Cockpit</span>
                    <span class="sse-status-pill" :class="{ 'is-online': notificationStore.connected }">
                        <span class="sse-dot"></span>
                        {{ notificationStore.connected ? 'SSE 实时推送在线' : '实时通道重连中' }}
                    </span>
                </div>
                <h2 class="dashboard-title">欢迎回来，{{ displayUserName }}</h2>
                <p class="dashboard-desc">{{ heroSubtitle }}</p>
            </div>
            <div class="dashboard-hero__actions">
                <el-button :icon="Refresh" :loading="loadingSummary" @click="loadSummary({ silent: false })">
                    刷新数据
                </el-button>
                <el-button
                    v-if="primaryCtaMenu"
                    type="primary"
                    :icon="MagicStick"
                    @click="openMenuTarget(primaryCtaMenu)"
                >
                    进入 {{ primaryCtaMenu.name }}
                </el-button>
            </div>
        </section>

        <!-- 2. 个人实时统计概览卡（联动 SSE lastEventVersion 零刷新跳数） -->
        <section class="stat-grid" v-loading="loadingSummary && !hasLoadedOnce">
            <div class="stat-card stat-card--warning" @click="openWorkbenchMenu('workbench/myAgent', '/home/myAgent')">
                <div class="stat-card__top">
                    <span class="stat-card__label">待我审批</span>
                    <div class="stat-card__icon stat-card__icon--warning">
                        <el-icon :size="18"><Stamp /></el-icon>
                    </div>
                </div>
                <div class="stat-card__value-row">
                    <span class="stat-card__value">{{ summary.todoCount }}</span>
                    <el-tag
                        v-if="summary.hitlPendingCount > 0"
                        type="warning"
                        effect="dark"
                        size="small"
                    >
                        含 {{ summary.hitlPendingCount }} 条特批
                    </el-tag>
                </div>
                <div class="stat-card__foot">
                    <span>{{ summary.todoCount > 0 ? '点击前往待办工作台' : '当前暂无待办单据' }}</span>
                    <el-icon class="stat-card__arrow"><ArrowRight /></el-icon>
                </div>
            </div>

            <div class="stat-card stat-card--primary" @click="openWorkbenchMenu('workbench/initiatedByMe', '/home/initiatedByMe')">
                <div class="stat-card__top">
                    <span class="stat-card__label">我发起进行中</span>
                    <div class="stat-card__icon stat-card__icon--primary">
                        <el-icon :size="18"><Promotion /></el-icon>
                    </div>
                </div>
                <div class="stat-card__value-row">
                    <span class="stat-card__value">{{ summary.inProgressInitiatedCount }}</span>
                    <span class="stat-card__unit">条在途</span>
                </div>
                <div class="stat-card__foot">
                    <span>查看进度、催办与撤回</span>
                    <el-icon class="stat-card__arrow"><ArrowRight /></el-icon>
                </div>
            </div>

            <div class="stat-card stat-card--danger" @click="handleClickUnreadCard">
                <div class="stat-card__top">
                    <span class="stat-card__label">未读站内信</span>
                    <div class="stat-card__icon stat-card__icon--danger">
                        <el-icon :size="18"><BellFilled /></el-icon>
                    </div>
                </div>
                <div class="stat-card__value-row">
                    <span class="stat-card__value">{{ notificationStore.unreadCount }}</span>
                    <el-tag
                        v-if="notificationStore.unreadCount > 0"
                        type="danger"
                        effect="light"
                        size="small"
                    >
                        实时同步
                    </el-tag>
                </div>
                <div class="stat-card__foot">
                    <span class="stat-card__ellipsis">{{ latestUnreadPreview }}</span>
                    <el-icon class="stat-card__arrow"><ArrowRight /></el-icon>
                </div>
            </div>

            <div class="stat-card stat-card--success" @click="openWorkbenchMenu('workbench/approvedByMe', '/home/approvedByMe')">
                <div class="stat-card__top">
                    <span class="stat-card__label">我已办结审批</span>
                    <div class="stat-card__icon stat-card__icon--success">
                        <el-icon :size="18"><CircleCheck /></el-icon>
                    </div>
                </div>
                <div class="stat-card__value-row">
                    <span class="stat-card__value">{{ summary.doneCount }}</span>
                    <span class="stat-card__unit">条记录</span>
                </div>
                <div class="stat-card__foot">
                    <span>回溯批示与 AI 审查快照</span>
                    <el-icon class="stat-card__arrow"><ArrowRight /></el-icon>
                </div>
            </div>
        </section>

        <!-- 3. 主工作区双栏等高：左侧最新待办快速审批，右侧实时消息 + 授权构建工具 -->
        <section class="dashboard-main-grid">
            <!-- 3.1 我的最新待办快捷区（最近 5 条，支持原地唤起 ApprovalDrawer） -->
            <div class="panel-card panel-card--stretch">
                <div class="panel-card__header">
                    <div class="panel-card__title-group">
                        <span class="panel-card__accent"></span>
                        <span class="panel-card__title">我的最新待办</span>
                        <el-tag v-if="summary.todoCount > 0" type="warning" size="small" effect="light" round>
                            {{ summary.todoCount }}
                        </el-tag>
                    </div>
                    <el-button
                        link
                        type="primary"
                        @click="openWorkbenchMenu('workbench/myAgent', '/home/myAgent')"
                    >
                        查看全部
                        <el-icon class="el-icon--right"><ArrowRight /></el-icon>
                    </el-button>
                </div>

                <div v-if="loadingSummary && !hasLoadedOnce" class="panel-skeleton">
                    <el-skeleton :rows="5" animated />
                </div>

                <div v-else-if="summary.recentTodos.length === 0" class="panel-empty-fill">
                    <el-empty description="当前没有需要您审批的单据" :image-size="78">
                        <el-button
                            v-if="initiatedMenu"
                            type="primary"
                            plain
                            size="small"
                            @click="openMenuTarget(initiatedMenu)"
                        >
                            查看我发起的流程
                        </el-button>
                    </el-empty>
                </div>

                <template v-else>
                    <div class="todo-list">
                        <div
                            v-for="item in summary.recentTodos"
                            :key="item.id"
                            class="todo-row"
                            :class="{ 'is-suspended': item.isSuspended }"
                            @click="openQuickApproval(item)"
                        >
                            <div class="todo-row__avatar" :class="{ 'is-suspended': item.isSuspended }">
                                {{ getAvatarText(item.userName) }}
                            </div>

                            <div class="todo-row__main">
                                <div class="todo-row__title-line">
                                    <span class="todo-row__title">{{ item.title || `审批单 #${item.id}` }}</span>
                                    <el-tag
                                        v-if="item.isSuspended"
                                        type="warning"
                                        effect="dark"
                                        size="small"
                                    >
                                        AI 特批放行
                                    </el-tag>
                                    <el-tag v-else type="info" effect="plain" size="small">
                                        常规审批
                                    </el-tag>
                                    <el-tag
                                        v-if="item.approvalMode === 'and'"
                                        type="primary"
                                        effect="plain"
                                        size="small"
                                    >
                                        会签
                                    </el-tag>
                                </div>
                                <div class="todo-row__meta">
                                    <span>申请人：{{ item.userName || '-' }}</span>
                                    <span class="meta-dot">·</span>
                                    <span :title="formatShortDateTime(item.updated_at || item.created_at)">
                                        {{ formatRelativeTime(item.updated_at || item.created_at) }}
                                    </span>
                                </div>
                            </div>

                            <div class="todo-row__action">
                                <el-button
                                    :type="item.isSuspended ? 'warning' : 'primary'"
                                    :plain="!item.isSuspended"
                                    size="small"
                                    :loading="openingRowId === item.id"
                                    @click.stop="openQuickApproval(item)"
                                >
                                    {{ item.isSuspended ? '特批放行' : '立即审批' }}
                                </el-button>
                            </div>
                        </div>
                    </div>

                    <div class="panel-card__footer-bar">
                        <span class="footer-hint">点击任意待办行即可在当前页展开表单快照与 AI 审查报告</span>
                        <el-button
                            link
                            type="primary"
                            size="small"
                            @click="openWorkbenchMenu('workbench/myAgent', '/home/myAgent')"
                        >
                            前往待办列表 →
                        </el-button>
                    </div>
                </template>
            </div>

            <!-- 3.2 右栏：实时消息动态 + 研发设计工具 -->
            <div class="right-column">
                <!-- 最新站内消息动态 -->
                <div class="panel-card">
                    <div class="panel-card__header">
                        <div class="panel-card__title-group">
                            <span class="panel-card__accent panel-card__accent--info"></span>
                            <span class="panel-card__title">实时消息动态</span>
                            <el-tag v-if="notificationStore.unreadCount > 0" type="danger" size="small" effect="light" round>
                                {{ notificationStore.unreadCount }} 未读
                            </el-tag>
                        </div>
                    </div>

                    <div v-if="recentNotifications.length === 0" class="feed-empty">
                        暂无站内消息动态，后续审批流转将通过 SSE 实时推送至此
                    </div>
                    <div v-else class="feed-list">
                        <div
                            v-for="msg in recentNotifications"
                            :key="msg.id"
                            class="feed-row"
                            :class="{ 'is-unread': !msg.isRead }"
                            @click="handleClickNotification(msg)"
                        >
                            <span class="feed-dot" :class="{ 'is-unread': !msg.isRead }"></span>
                            <div class="feed-row__body">
                                <div class="feed-row__top">
                                    <span class="feed-row__title">{{ msg.title || '系统消息' }}</span>
                                    <span class="feed-row__time">{{ formatRelativeTime(msg.created_at) }}</span>
                                </div>
                                <div class="feed-row__desc">{{ msg.content || '点击查看关联流程详情' }}</div>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- 平台构建与设计工具（不与顶部统计卡重复，按菜单权限动态过滤） -->
                <div v-if="authorizedBuilderTools.length > 0" class="panel-card panel-card--grow">
                    <div class="panel-card__header">
                        <div class="panel-card__title-group">
                            <span class="panel-card__accent panel-card__accent--primary"></span>
                            <span class="panel-card__title">建模与流程工作台</span>
                        </div>
                    </div>
                    <div class="tool-grid">
                        <div
                            v-for="tool in authorizedBuilderTools"
                            :key="tool.url"
                            class="tool-tile"
                            @click="openMenuTarget(tool)"
                        >
                            <div class="tool-tile__icon">
                                <el-icon :size="18">
                                    <component :is="resolveIcon(tool.icon, Document)" />
                                </el-icon>
                            </div>
                            <div class="tool-tile__body">
                                <div class="tool-tile__name">{{ tool.name }}</div>
                                <div class="tool-tile__desc">{{ tool.desc }}</div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </section>

        <!-- 4. 通栏动态有权限业务台账入口（彻底替换原静态演示卡片） -->
        <section class="panel-card">
            <div class="panel-card__header">
                <div class="panel-card__title-group">
                    <span class="panel-card__accent panel-card__accent--success"></span>
                    <span class="panel-card__title">已授权业务台账</span>
                    <el-tag type="info" size="small" effect="plain" round>
                        {{ authorizedLowcodeApps.length }} 个应用
                    </el-tag>
                </div>
                <el-button
                    v-if="aiFactoryMenu"
                    link
                    type="primary"
                    @click="openMenuTarget(aiFactoryMenu)"
                >
                    在 AI 工厂新建或管理
                    <el-icon class="el-icon--right"><Plus /></el-icon>
                </el-button>
            </div>

            <div v-if="authorizedLowcodeApps.length > 0" class="apps-grid">
                <div
                    v-for="(app, index) in authorizedLowcodeApps"
                    :key="app.url"
                    class="app-tile"
                    @click="openMenuTarget(app)"
                >
                    <div class="app-tile__icon" :class="`app-tone-${index % 4}`">
                        <el-icon :size="20">
                            <component :is="resolveIcon(app.icon, Grid)" />
                        </el-icon>
                    </div>
                    <div class="app-tile__content">
                        <div class="app-tile__name">{{ app.name }}</div>
                        <div class="app-tile__sub">{{ app.groupLabel }} · 数据权限受控台账</div>
                    </div>
                    <span class="app-tile__enter">
                        进入
                        <el-icon><ArrowRight /></el-icon>
                    </span>
                </div>

                <!-- 当已授权台账较少且用户拥有工厂权限时，补充一张引导创建卡保持视觉均衡 -->
                <div
                    v-if="aiFactoryMenu && authorizedLowcodeApps.length < 3"
                    class="app-tile app-tile--create"
                    @click="openMenuTarget(aiFactoryMenu)"
                >
                    <div class="app-tile__icon app-tile__icon--create">
                        <el-icon :size="20"><Plus /></el-icon>
                    </div>
                    <div class="app-tile__content">
                        <div class="app-tile__name">新建业务台账</div>
                        <div class="app-tile__sub">一句话生成 SearchForm + ProTable + 审批流</div>
                    </div>
                </div>
            </div>

            <el-empty
                v-else
                description="当前账号暂无已发布的低代码业务台账"
                :image-size="68"
            >
                <el-button
                    v-if="aiFactoryMenu"
                    type="primary"
                    size="small"
                    :icon="MagicStick"
                    @click="openMenuTarget(aiFactoryMenu)"
                >
                    前往 AI 工厂创建并发布台账
                </el-button>
            </el-empty>
        </section>
            </div>
        </el-scrollbar>

        <!-- 5. 原地快速审批抽屉（复用 ApprovalDrawer） -->
        <ApprovalDrawer
            v-if="drawerVisible"
            :key="activeDrawerPayload.rowId"
            v-model:visible="drawerVisible"
            :form-name="activeDrawerPayload.formName"
            :form-schema="activeDrawerPayload.formSchema"
            :ui-config="activeDrawerPayload.uiConfig"
            :form-data="activeDrawerPayload.formData"
            :row-id="activeDrawerPayload.rowId"
            :workflow-id="activeDrawerPayload.workflowId"
            :noApproval="true"
            :noreq="true"
            @close="drawerVisible = false"
            @submit="handleSubmitApproval"
        />
    </div>
</template>

<script setup>
import { computed, onActivated, onMounted, reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import * as ElementPlusIconsVue from '@element-plus/icons-vue';
import {
    ArrowRight,
    BellFilled,
    CircleCheck,
    Document,
    Grid,
    MagicStick,
    Plus,
    Promotion,
    Refresh,
    Stamp,
} from '@element-plus/icons-vue';
import useUserInfoStore from '@/stores/user.js';
import useMenuStore from '@/stores/menu.js';
import { useNotificationStore } from '@/stores/notification.js';
import { approveWorkflow, getWorkbenchSummary } from '@/api/workflow';
import ApprovalDrawer from './workbench/components/ApprovalDrawer.vue';
import {
    extractAuthorizedLowcodeApps,
    findAuthorizedMenuByComponent,
    formatRelativeTime,
    formatShortDateTime,
    loadApprovalDrawerPayload,
    navigateToAuthorizedMenu,
} from './workbench/workbenchHelper';

defineOptions({
    name: 'DashboardIndex',
});

const router = useRouter();
const userInfoStore = useUserInfoStore();
const menuStore = useMenuStore();
const notificationStore = useNotificationStore();

const loadingSummary = ref(false);
const hasLoadedOnce = ref(false);
const openingRowId = ref(null);
const drawerVisible = ref(false);

const summary = reactive({
    todoCount: 0,
    hitlPendingCount: 0,
    inProgressInitiatedCount: 0,
    doneCount: 0,
    recentTodos: [],
});

const activeDrawerPayload = reactive({
    rowId: null,
    workflowId: '',
    formSchema: {},
    uiConfig: {},
    formName: '',
    formData: {},
});

const displayUserName = computed(() => {
    const info = userInfoStore.userInfo || {};
    return info.nickname || info.realName || info.username || '同事';
});

const heroSubtitle = computed(() => {
    if (summary.todoCount > 0) {
        return `当前有 ${summary.todoCount} 项待审批任务、${summary.inProgressInitiatedCount} 条发起中的流程，可在下方直接审批或进入业务台账处理。`;
    }
    return '待办已清空，状态数据已通过 SSE 与后台实时联动，可随时进入授权业务台账或工作区开展工作。';
});

const recentNotifications = computed(() => {
    return (notificationStore.recentItems || []).slice(0, 3);
});

const latestUnreadItem = computed(() => {
    return (notificationStore.recentItems || []).find(item => item && !item.isRead) || null;
});

const latestUnreadPreview = computed(() => {
    if (latestUnreadItem.value) {
        return latestUnreadItem.value.title || latestUnreadItem.value.content || '点击直达最新未读消息';
    }
    if (notificationStore.unreadCount > 0) {
        return `共有 ${notificationStore.unreadCount} 条未读站内信提醒`;
    }
    return '全部站内信已读';
});

// 基于当前登录用户已授权菜单动态提取入口（严格受限于 RBAC 菜单权限）
const aiFactoryMenu = computed(() =>
    findAuthorizedMenuByComponent(menuStore.allArray, 'lowcodeCrud/AiCrudFactory'),
);
const initiatedMenu = computed(() =>
    findAuthorizedMenuByComponent(menuStore.allArray, 'workbench/initiatedByMe'),
);
const primaryCtaMenu = computed(() => aiFactoryMenu.value || initiatedMenu.value);

const authorizedLowcodeApps = computed(() => extractAuthorizedLowcodeApps(menuStore.allArray));

// 建模与设计类授权快捷工具（不与顶部 4 张审批统计卡重复）
const BUILDER_TOOL_SPECS = [
    { component: 'lowcodeCrud/AiCrudFactory', desc: 'AI 流式字段推演与台账发布' },
    { component: 'workflowDesigner/logicFlowList', desc: 'AI 绘图与智能体审批流编排' },
    { component: 'formDesign/formDesignList', desc: '可视化表单与统一校验建模' },
    { component: 'systemSetting/management', desc: '部门树与负责人动态选人基座' },
];

const authorizedBuilderTools = computed(() => {
    const hits = [];
    const seenUrls = new Set();
    for (const spec of BUILDER_TOOL_SPECS) {
        const hit = findAuthorizedMenuByComponent(menuStore.allArray, spec.component);
        if (hit && hit.url && !seenUrls.has(hit.url)) {
            seenUrls.add(hit.url);
            hits.push({
                ...hit,
                desc: spec.desc,
            });
        }
    }
    return hits.slice(0, 4);
});

const getAvatarText = name => {
    const clean = String(name || '').trim();
    return clean ? clean.slice(0, 1).toUpperCase() : '审';
};

const resolveIcon = (iconName, fallbackComp) => {
    if (iconName && ElementPlusIconsVue[iconName]) {
        return ElementPlusIconsVue[iconName];
    }
    return fallbackComp;
};

const loadSummary = async ({ silent = false } = {}) => {
    const userId = userInfoStore?.userInfo?.id;
    if (!userId) return;
    if (!silent) {
        loadingSummary.value = true;
    }
    try {
        const res = await getWorkbenchSummary({ userId, limit: 5 });
        if (res?.code === 200 && res?.data) {
            summary.todoCount = Number(res.data.todoCount || 0);
            summary.hitlPendingCount = Number(res.data.hitlPendingCount || 0);
            summary.inProgressInitiatedCount = Number(res.data.inProgressInitiatedCount || 0);
            summary.doneCount = Number(res.data.doneCount || 0);
            summary.recentTodos = Array.isArray(res.data.recentTodos) ? res.data.recentTodos : [];
            hasLoadedOnce.value = true;
        }
    } catch {
        // 交由全局拦截器或静态兜底处理
    } finally {
        loadingSummary.value = false;
    }
};

const openMenuTarget = async menuItem => {
    if (!menuItem?.url) return;
    await navigateToAuthorizedMenu(router, menuStore, menuItem);
};

const openWorkbenchMenu = async (targetComponent, fallbackPath) => {
    const menuHit = findAuthorizedMenuByComponent(menuStore.allArray, targetComponent);
    if (!menuHit && !fallbackPath) {
        ElMessage.warning('当前账号暂无该页面访问权限');
        return;
    }
    await navigateToAuthorizedMenu(router, menuStore, menuHit, fallbackPath);
};

const handleClickUnreadCard = async () => {
    if (latestUnreadItem.value?.bizId) {
        await notificationStore.navigateToNotification(latestUnreadItem.value);
        return;
    }
    await openWorkbenchMenu('workbench/myAgent', '/home/myAgent');
};

const handleClickNotification = async msg => {
    await notificationStore.navigateToNotification(msg);
};

const openQuickApproval = async row => {
    if (!row?.id || openingRowId.value === row.id) return;
    openingRowId.value = row.id;
    try {
        const payload = await loadApprovalDrawerPayload(row, '待办审批');
        if (!payload) return;
        activeDrawerPayload.rowId = payload.rowId;
        activeDrawerPayload.workflowId = payload.workflowId;
        activeDrawerPayload.formSchema = payload.formSchema;
        activeDrawerPayload.uiConfig = payload.uiConfig;
        activeDrawerPayload.formName = payload.formName;
        activeDrawerPayload.formData = payload.formData;
        drawerVisible.value = true;
    } finally {
        openingRowId.value = null;
    }
};

const handleSubmitApproval = async payload => {
    try {
        const res = await approveWorkflow(payload);
        if (res?.code === 200) {
            ElMessage.success('审批处理成功');
            drawerVisible.value = false;
            await Promise.all([
                loadSummary({ silent: true }),
                notificationStore.fetchUnreadCount(),
            ]);
        }
    } catch (error) {
        console.error('首页快捷审批提交失败:', error);
    }
};

// 联动 SSE 实时通知：收到新待办、审批结果、撤回或催办推送时零刷新更新数字与最新待办
watch(
    () => notificationStore.lastEventVersion,
    () => {
        loadSummary({ silent: true });
    },
);

onMounted(() => {
    loadSummary({ silent: false });
});

onActivated(() => {
    loadSummary({ silent: true });
});
</script>

<style scoped>
.dashboard-page {
    height: 100%;
    min-height: 0;
    overflow: hidden;
}

.dashboard-scrollbar {
    height: 100%;
}

.dashboard-inner {
    padding: 8px 8px 24px;
    display: flex;
    flex-direction: column;
    gap: 16px;
}

/* 1. 顶部欢迎横幅 */
.dashboard-hero {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 16px;
    padding: 20px 24px;
    border-radius: 12px;
    background: var(--el-bg-color-overlay);
    border: 1px solid var(--el-border-color-lighter);
}

.dashboard-hero__badges {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
    margin-bottom: 8px;
}

.dashboard-tag {
    display: inline-block;
    padding: 2px 10px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 600;
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
}

.sse-status-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 2px 10px;
    border-radius: 999px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
    background: var(--el-fill-color-light);
}

.sse-status-pill.is-online {
    color: var(--el-color-success);
    background: var(--el-color-success-light-9);
}

.sse-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: currentColor;
}

.dashboard-title {
    margin: 0;
    font-size: 20px;
    font-weight: 600;
    color: var(--el-text-color-primary);
}

.dashboard-desc {
    margin: 6px 0 0;
    font-size: 13px;
    color: var(--el-text-color-secondary);
}

.dashboard-hero__actions {
    display: flex;
    align-items: center;
    gap: 10px;
}

/* 2. 统计概览卡 */
.stat-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(200px, 1fr));
    gap: 14px;
}

.stat-card {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 10px;
    padding: 18px 20px;
    border-radius: 12px;
    background: var(--el-bg-color-overlay);
    border: 1px solid var(--el-border-color-lighter);
    cursor: pointer;
    transition: transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
}

.stat-card:hover {
    transform: translateY(-2px);
    border-color: var(--el-color-primary-light-5);
    box-shadow: 0 8px 20px rgba(0, 0, 0, 0.05);
}

.stat-card:hover .stat-card__arrow {
    transform: translateX(3px);
    color: var(--el-color-primary);
}

.stat-card__top {
    display: flex;
    align-items: center;
    justify-content: space-between;
}

.stat-card__label {
    font-size: 13px;
    font-weight: 500;
    color: var(--el-text-color-secondary);
}

.stat-card__icon {
    width: 34px;
    height: 34px;
    border-radius: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
}

.stat-card__icon--warning {
    background: var(--el-color-warning-light-9);
    color: var(--el-color-warning);
}

.stat-card__icon--primary {
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
}

.stat-card__icon--danger {
    background: var(--el-color-danger-light-9);
    color: var(--el-color-danger);
}

.stat-card__icon--success {
    background: var(--el-color-success-light-9);
    color: var(--el-color-success);
}

.stat-card__value-row {
    display: flex;
    align-items: baseline;
    gap: 10px;
    flex-wrap: wrap;
}

.stat-card__value {
    font-size: 28px;
    line-height: 1.15;
    font-weight: 700;
    color: var(--el-text-color-primary);
    font-variant-numeric: tabular-nums;
}

.stat-card__unit {
    font-size: 12px;
    color: var(--el-text-color-secondary);
}

.stat-card__foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
}

.stat-card__arrow {
    flex-shrink: 0;
    transition: transform 0.2s ease, color 0.2s ease;
}

.stat-card__ellipsis {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

/* 3. 主双栏区（等高对称） */
.dashboard-main-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
    gap: 16px;
    align-items: stretch;
}

.right-column {
    display: flex;
    flex-direction: column;
    gap: 16px;
}

.panel-card {
    padding: 18px 20px;
    border-radius: 12px;
    background: var(--el-bg-color-overlay);
    border: 1px solid var(--el-border-color-lighter);
    display: flex;
    flex-direction: column;
}

.panel-card--stretch {
    height: 100%;
}

.panel-card--grow {
    flex: 1;
}

.panel-card__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 12px;
}

.panel-card__title-group {
    display: flex;
    align-items: center;
    gap: 8px;
}

.panel-card__accent {
    width: 3px;
    height: 14px;
    border-radius: 2px;
    background: var(--el-color-warning);
}

.panel-card__accent--info {
    background: var(--el-color-danger);
}

.panel-card__accent--primary {
    background: var(--el-color-primary);
}

.panel-card__accent--success {
    background: var(--el-color-success);
}

.panel-card__title {
    font-size: 15px;
    font-weight: 600;
    color: var(--el-text-color-primary);
}

.panel-skeleton {
    padding: 8px 0;
}

.panel-empty-fill {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 180px;
}

/* 3.1 最新待办无外框分隔线列表 */
.todo-list {
    display: flex;
    flex-direction: column;
}

.todo-row {
    position: relative;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 10px;
    border-radius: 8px;
    border-bottom: 1px solid var(--el-border-color-extra-light);
    cursor: pointer;
    transition: background-color 0.18s ease;
}

.todo-row:last-child {
    border-bottom: none;
}

.todo-row:hover {
    background: var(--el-fill-color-light);
}

.todo-row.is-suspended::before {
    content: '';
    position: absolute;
    left: 0;
    top: 10px;
    bottom: 10px;
    width: 3px;
    border-radius: 2px;
    background: var(--el-color-warning);
}

.todo-row__avatar {
    width: 38px;
    height: 38px;
    border-radius: 50%;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 14px;
    font-weight: 600;
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
}

.todo-row__avatar.is-suspended {
    color: var(--el-color-warning);
    background: var(--el-color-warning-light-9);
}

.todo-row__main {
    flex: 1;
    min-width: 0;
}

.todo-row__title-line {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
}

.todo-row__title {
    font-size: 14px;
    font-weight: 600;
    color: var(--el-text-color-primary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.todo-row__meta {
    margin-top: 4px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
    display: flex;
    align-items: center;
    gap: 6px;
}

.meta-dot {
    opacity: 0.5;
}

.todo-row__action {
    flex-shrink: 0;
}

.panel-card__footer-bar {
    margin-top: auto;
    padding-top: 12px;
    border-top: 1px dashed var(--el-border-color-lighter);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
}

.footer-hint {
    font-size: 12px;
    color: var(--el-text-color-placeholder);
}

/* 3.2 实时消息动态 */
.feed-empty {
    padding: 18px 8px;
    text-align: center;
    font-size: 12px;
    color: var(--el-text-color-secondary);
}

.feed-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
}

.feed-row {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 9px 10px;
    border-radius: 8px;
    cursor: pointer;
    transition: background-color 0.18s ease;
}

.feed-row:hover {
    background: var(--el-fill-color-light);
}

.feed-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    margin-top: 6px;
    flex-shrink: 0;
    background: var(--el-border-color);
}

.feed-dot.is-unread {
    background: var(--el-color-danger);
    box-shadow: 0 0 0 3px var(--el-color-danger-light-9);
}

.feed-row__body {
    flex: 1;
    min-width: 0;
}

.feed-row__top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
}

.feed-row__title {
    font-size: 13px;
    font-weight: 500;
    color: var(--el-text-color-primary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.feed-row.is-unread .feed-row__title {
    font-weight: 600;
}

.feed-row__time {
    flex-shrink: 0;
    font-size: 11px;
    color: var(--el-text-color-placeholder);
}

.feed-row__desc {
    margin-top: 2px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

/* 建模与流程工作台 2 列网格 */
.tool-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
}

.tool-tile {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 12px;
    border-radius: 10px;
    background: var(--el-fill-color-light);
    border: 1px solid transparent;
    cursor: pointer;
    transition: all 0.2s ease;
}

.tool-tile:hover {
    background: var(--el-bg-color-overlay);
    border-color: var(--el-color-primary-light-5);
    transform: translateY(-1px);
}

.tool-tile__icon {
    width: 34px;
    height: 34px;
    flex-shrink: 0;
    border-radius: 8px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--el-bg-color-overlay);
    color: var(--el-color-primary);
}

.tool-tile__body {
    min-width: 0;
    flex: 1;
}

.tool-tile__name {
    font-size: 13px;
    font-weight: 600;
    color: var(--el-text-color-primary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.tool-tile__desc {
    margin-top: 2px;
    font-size: 11px;
    color: var(--el-text-color-secondary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

/* 4. 通栏业务台账磁贴网格 */
.apps-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
}

.app-tile {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 14px 16px;
    border-radius: 10px;
    background: var(--el-fill-color-light);
    border: 1px solid transparent;
    cursor: pointer;
    transition: all 0.2s ease;
}

.app-tile:hover {
    background: var(--el-bg-color-overlay);
    border-color: var(--el-color-primary-light-5);
    box-shadow: 0 6px 16px rgba(0, 0, 0, 0.04);
    transform: translateY(-2px);
}

.app-tile--create {
    background: transparent;
    border: 1px dashed var(--el-border-color);
}

.app-tile--create:hover {
    border-color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
}

.app-tile__icon {
    width: 42px;
    height: 42px;
    flex-shrink: 0;
    border-radius: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
}

.app-tone-0 {
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
}

.app-tone-1 {
    background: var(--el-color-success-light-9);
    color: var(--el-color-success);
}

.app-tone-2 {
    background: var(--el-color-warning-light-9);
    color: var(--el-color-warning);
}

.app-tone-3 {
    background: var(--el-color-danger-light-9);
    color: var(--el-color-danger);
}

.app-tile__icon--create {
    background: var(--el-fill-color);
    color: var(--el-text-color-secondary);
}

.app-tile--create:hover .app-tile__icon--create {
    background: var(--el-color-primary);
    color: #ffffff;
}

.app-tile__content {
    flex: 1;
    min-width: 0;
}

.app-tile__name {
    font-size: 14px;
    font-weight: 600;
    color: var(--el-text-color-primary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.app-tile__sub {
    margin-top: 3px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.app-tile__enter {
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    gap: 2px;
    font-size: 12px;
    color: var(--el-color-primary);
    opacity: 0;
    transform: translateX(-4px);
    transition: all 0.2s ease;
}

.app-tile:hover .app-tile__enter {
    opacity: 1;
    transform: translateX(0);
}

@media (max-width: 1200px) {
    .stat-grid {
        grid-template-columns: repeat(2, minmax(180px, 1fr));
    }
    .dashboard-main-grid {
        grid-template-columns: 1fr;
    }
    .apps-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }
}

@media (max-width: 680px) {
    .stat-grid,
    .tool-grid,
    .apps-grid {
        grid-template-columns: 1fr;
    }
}
</style>
