<template>
    <div class="approved-by-me-container">
        <ProTable
            ref="proTableRef"
            title="我已办的流程"
            :columns="columns"
            :request-api="getDoneList"
            row-key="id"
            :border="true"
        >
            <!-- 我的处理结论插槽 -->
            <template #myDecision="{ row }">
                <div v-if="row.myDecision" class="decision-cell">
                    <el-tag :type="row.myDecision.status == '2' ? 'success' : 'danger'" size="small" effect="light">
                        {{ row.myDecision.status == '2' ? '已同意' : '已驳回' }}
                    </el-tag>
                    <span class="decision-node">{{ row.myDecision.title }}</span>
                </div>
                <span v-else>-</span>
            </template>

            <!-- 流程当前总状态插槽 -->
            <template #status="{ row }">
                <el-tag v-if="row.status == 0" type="primary" effect="light">
                    <el-icon class="is-loading" style="vertical-align: -1px; margin-right: 2px;"><Loading /></el-icon>AI审核中
                </el-tag>
                <el-tag v-else-if="row.status == 1" type="warning">待审批</el-tag>
                <el-tag v-else-if="row.status == 2" type="success">通过</el-tag>
                <el-tag v-else-if="row.status == 3" type="danger">驳回</el-tag>
                <el-tag v-else-if="row.status == 4" type="info">已撤回</el-tag>
            </template>

            <!-- 我的审批时间 -->
            <template #approvedAt="{ row }">
                <span>{{ row.myDecision?.approvedAt || row.updated_at || '-' }}</span>
            </template>

            <!-- 操作列 -->
            <template #operation="{ row }">
                <el-button type="primary" link @click="govueFlow(row)">查看流程</el-button>
            </template>
        </ProTable>

        <!-- 只读流程进度与表单快照抽屉 -->
        <ApprovalDrawer
            v-if="showCodeDialog"
            :key="rowId"
            v-model:visible="showCodeDialog"
            :form-name="formName"
            :form-schema="formSchema"
            :ui-config="uiConfig"
            :form-data="formData"
            :row-id="rowId"
            :workflow-id="workflowId"
            :noApproval="false"
            :noreq="true"
            @close="showCodeDialog = false"
        />
    </div>
</template>

<script setup>
import { ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Loading } from '@element-plus/icons-vue';
import useUserInfoStore from '@/stores/user.js';
import { useNotificationStore } from '@/stores/notification.js';
import ApprovalDrawer from './components/ApprovalDrawer.vue';
import { getMyDoneInstances } from '@/api/workflow';
import { loadApprovalDrawerPayload } from './workbenchHelper';

const route = useRoute();
const router = useRouter();
const userInfoStore = useUserInfoStore();
const notificationStore = useNotificationStore();
const proTableRef = ref(null);

const showCodeDialog = ref(false);
const formSchema = ref({});
const uiConfig = ref({});
const formName = ref('');
const formData = ref({});
const rowId = ref(null);
const workflowId = ref('');

const columns = [
    { type: 'index', label: '#', width: 60, align: 'center' },
    {
        prop: 'title',
        label: '流程名称',
        minWidth: 200,
        search: {
            el: 'input',
            props: { placeholder: '请输入流程名称' },
        },
    },
    { prop: 'userName', label: '申请人', width: 120, align: 'center' },
    { prop: 'myDecision', label: '我的处理', width: 200, align: 'center' },
    { prop: 'status', label: '当前流程状态', width: 130, align: 'center' },
    { prop: 'approvedAt', label: '我的办理时间', width: 180, align: 'center' },
    { prop: 'operation', label: '操作', width: 120, fixed: 'right', align: 'center' },
];

const getDoneList = async (params = {}) => {
    const { pageNum, pageSize, title } = params;
    const res = await getMyDoneInstances({
        userId: userInfoStore?.userInfo?.id,
        page: pageNum,
        pageSize,
        title,
    });
    return {
        data: {
            list: res?.data?.data || [],
            total: res?.data?.total || 0,
        },
    };
};

const govueFlow = async (row) => {
    const payload = await loadApprovalDrawerPayload(row, '已办详情');
    if (!payload) return;
    formSchema.value = payload.formSchema;
    uiConfig.value = payload.uiConfig;
    formName.value = payload.formName;
    formData.value = payload.formData;
    workflowId.value = payload.workflowId;
    rowId.value = payload.rowId;
    showCodeDialog.value = true;
};

// 收到流程相关实时状态通知时静默刷新已办列表总状态
watch(
    () => notificationStore.lastEventVersion,
    () => {
        if (notificationStore.lastNotification?.bizType === 'workflow') {
            proTableRef.value?.refresh();
        }
    },
);

const selfRoutePath = route.path;
watch(
    () => [route.path, route.query.instanceId, route.query._notifyAt],
    async ([currentPath, instanceId]) => {
        if (currentPath !== selfRoutePath) return;
        const numericId = Number(instanceId);
        if (!Number.isFinite(numericId) || numericId <= 0) return;
        await govueFlow({ id: numericId });
        if (route.path === selfRoutePath && (route.query.instanceId || route.query._notifyAt)) {
            router.replace({ path: route.path });
        }
    },
    { immediate: true },
);
</script>

<style scoped>
.approved-by-me-container {
    width: 100%;
    height: 100%;
}

.decision-cell {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
}

.decision-node {
    font-size: 13px;
    color: var(--el-text-color-regular);
    max-width: 120px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
</style>
