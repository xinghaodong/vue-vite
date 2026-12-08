<template>
    <div class="audit-log-container">
        <ProTable
            ref="proTableRef"
            title="操作审计日志"
            :columns="columns"
            :request-api="fetchAuditLogs"
            row-key="id"
            :border="true"
        >
            <template #module="{ row }">
                <el-tag type="primary" effect="light" disable-transitions>
                    {{ row.module || '-' }}
                </el-tag>
            </template>

            <template #path="{ row }">
                <div class="path-cell">
                    <el-tag size="small" type="info" effect="plain" disable-transitions>
                        {{ row.method || 'POST' }}
                    </el-tag>
                    <span class="path-text" :title="row.path">{{ row.path || '-' }}</span>
                </div>
            </template>

            <template #status="{ row }">
                <el-tooltip
                    v-if="row.status === 'FAIL' && row.errorMessage"
                    :content="row.errorMessage"
                    placement="top"
                >
                    <el-tag type="danger" effect="light" disable-transitions>失败</el-tag>
                </el-tooltip>
                <el-tag
                    v-else
                    :type="row.status === 'SUCCESS' ? 'success' : 'danger'"
                    effect="light"
                    disable-transitions
                >
                    {{ row.status === 'SUCCESS' ? '成功' : '失败' }}
                </el-tag>
            </template>

            <template #durationMs="{ row }">
                <span>{{ Number.isFinite(Number(row.durationMs)) ? `${row.durationMs} ms` : '-' }}</span>
            </template>

            <template #operation="{ row }">
                <el-button link type="primary" :icon="View" @click="openDetail(row)">详情</el-button>
            </template>
        </ProTable>

        <ProDialog
            v-model="detailVisible"
            title="审计日志详情"
            sub-title="查看脱敏请求参数快照与执行状态"
            width="680px"
            :show-confirm="false"
            cancel-text="关闭"
        >
            <div v-if="currentLog" class="audit-detail-body">
                <el-alert
                    v-if="currentLog.status === 'FAIL' && currentLog.errorMessage"
                    type="error"
                    :closable="false"
                    show-icon
                    :title="`失败原因：${currentLog.errorMessage}`"
                    class="detail-alert"
                />

                <el-descriptions :column="2" border size="small">
                    <el-descriptions-item label="日志 ID">{{ currentLog.id }}</el-descriptions-item>
                    <el-descriptions-item label="执行结果">
                        <el-tag
                            :type="currentLog.status === 'SUCCESS' ? 'success' : 'danger'"
                            size="small"
                            effect="light"
                        >
                            {{ currentLog.status === 'SUCCESS' ? '成功' : '失败' }}
                        </el-tag>
                    </el-descriptions-item>
                    <el-descriptions-item label="所属模块">{{ currentLog.module || '-' }}</el-descriptions-item>
                    <el-descriptions-item label="操作动作">{{ currentLog.action || '-' }}</el-descriptions-item>
                    <el-descriptions-item label="操作账号">
                        {{ currentLog.operatorName || '匿名/未登录' }}
                        <span v-if="currentLog.operatorId" class="muted-id">(ID: {{ currentLog.operatorId }})</span>
                    </el-descriptions-item>
                    <el-descriptions-item label="目标资源 ID">{{ currentLog.targetId || '-' }}</el-descriptions-item>
                    <el-descriptions-item label="请求方式">{{ currentLog.method || '-' }}</el-descriptions-item>
                    <el-descriptions-item label="接口耗时">{{ currentLog.durationMs ?? 0 }} ms</el-descriptions-item>
                    <el-descriptions-item label="客户端 IP">{{ currentLog.ip || '-' }}</el-descriptions-item>
                    <el-descriptions-item label="记录时间">{{ currentLog.created_at || '-' }}</el-descriptions-item>
                    <el-descriptions-item label="请求路径" :span="2">
                        <code class="inline-code">{{ currentLog.path || '-' }}</code>
                    </el-descriptions-item>
                </el-descriptions>

                <div class="payload-section">
                    <div class="payload-title">脱敏请求参数快照</div>
                    <pre class="payload-pre">{{ formattedPayload }}</pre>
                </div>
            </div>
        </ProDialog>
    </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { View } from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus';
import { getAuditLogList, getAuditLogModules } from '@/api/auditLog';

defineOptions({
    name: 'auditLog',
});

const proTableRef = ref(null);
const moduleList = ref([
    '认证中心',
    '用户管理',
    '角色管理',
    '资源管理',
    '组织架构',
    '数据字典',
    '动态表单',
    '低代码工厂',
    '低代码台账',
    '流程设计',
    '流程审批',
]);
const detailVisible = ref(false);
const currentLog = ref(null);

const columns = computed(() => [
    { type: 'index', label: '#', width: 60, align: 'center' },
    {
        prop: 'module',
        label: '所属模块',
        width: 120,
        align: 'center',
        search: {
            el: 'select',
            order: 1,
            options: moduleList.value.map(item => ({ label: item, value: item })),
            props: { placeholder: '全部模块' },
        },
    },
    {
        prop: 'action',
        label: '操作动作',
        minWidth: 150,
        search: {
            el: 'input',
            order: 2,
            props: { placeholder: '如：登录、新增菜单' },
        },
    },
    {
        prop: 'operatorName',
        label: '操作账号',
        width: 130,
        align: 'center',
        search: {
            el: 'input',
            order: 3,
            props: { placeholder: '请输入操作账号' },
        },
    },
    {
        prop: 'status',
        label: '结果',
        width: 90,
        align: 'center',
        search: {
            el: 'select',
            order: 4,
            options: [
                { label: '成功', value: 'SUCCESS' },
                { label: '失败', value: 'FAIL' },
            ],
            props: { placeholder: '全部状态' },
        },
    },
    {
        prop: 'path',
        label: '接口路径',
        minWidth: 220,
    },
    {
        prop: 'targetId',
        label: '目标 ID',
        width: 100,
        align: 'center',
    },
    {
        prop: 'ip',
        label: '客户端 IP',
        width: 135,
        align: 'center',
    },
    {
        prop: 'durationMs',
        label: '耗时',
        width: 95,
        align: 'center',
    },
    {
        prop: 'created_at',
        label: '操作时间',
        width: 175,
        align: 'center',
        search: {
            el: 'date-picker',
            order: 5,
            props: {
                type: 'datetimerange',
                valueFormat: 'YYYY-MM-DD HH:mm:ss',
                startPlaceholder: '开始时间',
                endPlaceholder: '结束时间',
            },
        },
    },
    { prop: 'operation', label: '操作', width: 90, fixed: 'right', align: 'center' },
]);

const formattedPayload = computed(() => {
    const raw = currentLog.value?.requestPayload;
    if (!raw) return '（无请求体/查询参数）';
    try {
        return JSON.stringify(JSON.parse(raw), null, 2);
    } catch {
        return String(raw);
    }
});

const fetchAuditLogs = async (params = {}) => {
    try {
        const { pageNum, pageSize, created_at, ...rest } = params;
        const query = {
            page: pageNum || 1,
            pageSize: pageSize || 10,
            ...rest,
        };
        if (Array.isArray(created_at) && created_at.length === 2) {
            query.startTime = created_at[0];
            query.endTime = created_at[1];
        }
        Object.keys(query).forEach(key => {
            if (query[key] === '' || query[key] === undefined || query[key] === null) {
                delete query[key];
            }
        });
        const res = await getAuditLogList(query);
        return {
            data: {
                list: res?.data?.data || [],
                total: res?.data?.total || 0,
            },
        };
    } catch (err) {
        ElMessage.error(err?.message || '获取操作审计日志失败');
        return {
            data: {
                list: [],
                total: 0,
            },
        };
    }
};

const openDetail = row => {
    currentLog.value = row;
    detailVisible.value = true;
};

onMounted(async () => {
    try {
        const res = await getAuditLogModules();
        const remote = Array.isArray(res?.data) ? res.data : [];
        if (remote.length > 0) {
            moduleList.value = Array.from(new Set([...moduleList.value, ...remote]));
        }
    } catch {
        // 静默回退默认模块筛选列表
    }
});
</script>

<style scoped>
.audit-log-container {
    width: 100%;
    height: 100%;
}

.path-cell {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    max-width: 100%;
}

.path-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 12px;
}

.audit-detail-body {
    display: flex;
    flex-direction: column;
    gap: 14px;
}

.detail-alert {
    margin-bottom: 2px;
}

.muted-id {
    margin-left: 4px;
    color: var(--el-text-color-secondary);
    font-size: 12px;
}

.inline-code {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 12px;
    word-break: break-all;
}

.payload-section {
    display: flex;
    flex-direction: column;
    gap: 8px;
}

.payload-title {
    font-size: 13px;
    font-weight: 600;
    color: var(--el-text-color-primary);
}

.payload-pre {
    margin: 0;
    padding: 12px;
    max-height: 280px;
    overflow: auto;
    border-radius: 8px;
    border: 1px solid var(--el-border-color-lighter);
    background: var(--el-fill-color-light);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 12px;
    line-height: 1.55;
    white-space: pre-wrap;
    word-break: break-word;
}
</style>
