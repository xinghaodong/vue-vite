<template>
    <div class="crud-runtime-page">
        <!-- 加载中骨架屏 -->
        <div v-if="pageLoading" class="runtime-loading-card">
            <el-skeleton :rows="8" animated />
        </div>

        <!-- 异常兜底 -->
        <div v-else-if="loadError" class="runtime-error-card">
            <el-result icon="warning" title="未能加载低代码模块" :sub-title="loadError">
                <template #extra>
                    <el-button type="primary" @click="loadPageMeta">重新加载</el-button>
                    <el-button @click="goFactory">返回 AI CRUD 工厂</el-button>
                </template>
            </el-result>
        </div>

        <!-- 运行时 ProTable -->
        <ProTable
            v-else-if="pageMeta"
            ref="proTableRef"
            :key="tableInstanceKey"
            :title="compiled.tableConfig.title || pageMeta.name"
            :columns="compiled.columns"
            :request-api="fetchRecords"
            :pagination="compiled.tableConfig.pagination"
            row-key="id"
            :border="true"
        >
            <!-- 顶部批量与新建操作 -->
            <template #tableHeader="{ selectedListIds }">
                <el-button type="primary" :icon="Plus" @click="openCreateDialog">
                    新建{{ pageMeta.name ? ` · ${pageMeta.name}` : '' }}
                </el-button>
                <el-button
                    v-if="compiled.tableConfig.showSelection"
                    type="danger"
                    plain
                    :icon="Delete"
                    :disabled="!selectedListIds.length"
                    @click="handleBatchDelete(selectedListIds)"
                >
                    批量删除{{ selectedListIds.length ? ` (${selectedListIds.length})` : '' }}
                </el-button>
            </template>

            <!-- 工具栏右侧快捷操作 -->
            <template #toolButton>
                <el-tooltip
                    v-if="pageMeta?.formDesignId && boundWorkflows.length === 0"
                    content="当前模块尚未绑定审批流，点击前往流程设计器绑定"
                    placement="top"
                >
                    <el-button :icon="Connection" circle @click="goWorkflowDesigner" />
                </el-tooltip>
                <el-tooltip content="返回 AI CRUD 工厂" placement="top">
                    <el-button :icon="MagicStick" circle @click="goFactory" />
                </el-tooltip>
            </template>

            <!-- 审批状态列插槽 -->
            <template #approvalStatus="{ row }">
                <el-tag v-if="!row.approvalInstanceId" type="info" effect="plain">未发起</el-tag>
                <el-tag v-else-if="row.approvalStatus == '0'" type="primary" effect="light">
                    <el-icon class="is-loading" style="vertical-align: -1px; margin-right: 2px"><Loading /></el-icon>
                    AI审核中
                </el-tag>
                <el-tag v-else-if="row.approvalStatus == '1' && row.approvalSuspended" type="warning" effect="dark">
                    待特批放行
                </el-tag>
                <el-tag v-else-if="row.approvalStatus == '1'" type="warning" effect="light">待审批</el-tag>
                <el-tag v-else-if="row.approvalStatus == '2'" type="success" effect="light">审批通过</el-tag>
                <el-tag v-else-if="row.approvalStatus == '3'" type="danger" effect="light">已驳回</el-tag>
                <el-tag v-else-if="row.approvalStatus == '4'" type="info" effect="light">已撤回</el-tag>
                <el-tag v-else type="info" effect="plain">未知状态</el-tag>
            </template>

            <!-- 行内操作列 -->
            <template #operation="{ row }">
                <div class="crud-op-actions">
                    <el-button link type="info" size="small" :icon="View" @click="openViewDialog(row)">
                        查看
                    </el-button>
                    <el-button
                        v-if="row.approvalInstanceId"
                        link
                        type="primary"
                        size="small"
                        :icon="Connection"
                        @click="openApprovalProgress(row)"
                    >
                        审批进度
                    </el-button>
                    <el-button
                        v-if="canStartApproval(row)"
                        link
                        type="warning"
                        size="small"
                        :icon="Promotion"
                        @click="handleRowStartApproval(row)"
                    >
                        {{ ['3', '4'].includes(String(row.approvalStatus)) ? '重提审批' : '发起审批' }}
                    </el-button>
                    <el-button
                        v-if="row.canOperate !== false"
                        link
                        type="primary"
                        size="small"
                        :icon="Edit"
                        :disabled="isRecordApprovalLocked(row)"
                        :title="isRecordApprovalLocked(row) ? '审批中或已通过的记录不可编辑' : ''"
                        @click="openEditDialog(row)"
                    >
                        编辑
                    </el-button>
                    <el-button
                        v-if="row.canOperate !== false"
                        link
                        type="danger"
                        size="small"
                        :icon="Delete"
                        :disabled="isRecordApprovalLocked(row)"
                        :title="isRecordApprovalLocked(row) ? '审批中或已通过的记录不可删除' : ''"
                        @click="handleDelete(row)"
                    >
                        删除
                    </el-button>
                </div>
            </template>
        </ProTable>

        <!-- 动态新增 / 编辑 / 查看弹窗 -->
        <ProDialog
            v-model="dialogVisible"
            :title="dialogTitle"
            :sub-title="pageMeta?.description || pageMeta?.code"
            :width="compiled.uiConfig.dialogWidth || '740px'"
            :show-confirm="dialogMode !== 'view'"
            :confirm-text="dialogMode === 'edit' ? '保存修改' : '确认创建'"
            :cancel-text="dialogMode === 'view' ? '关闭' : '取消'"
            :on-confirm="handleSubmitRecord"
            destroy-on-close
        >
            <DynamicForm
                v-if="dialogVisible"
                ref="dynamicFormRef"
                :schema="compiled.formSchema"
                :ui-config="compiled.uiConfig"
                :no-approval="dialogMode === 'view'"
                v-model="formModel"
            />

            <template #footer-left v-if="dialogMode !== 'view' && boundWorkflows.length > 0">
                <el-select
                    v-if="boundWorkflows.length > 1"
                    v-model="selectedWorkflowId"
                    placeholder="请选择审批流程"
                    size="default"
                    style="width: 220px"
                >
                    <el-option v-for="w in boundWorkflows" :key="w.id" :label="w.name" :value="w.id" />
                </el-select>
                <el-tag v-else type="success" effect="plain">
                    已绑定审批流：{{ boundWorkflows[0]?.name }}
                </el-tag>
            </template>

            <template #footer-right v-if="dialogMode !== 'view' && boundWorkflows.length > 0">
                <el-button :disabled="submittingWithApproval" @click="dialogVisible = false">取消</el-button>
                <el-button :loading="submittingWithApproval" @click="handleSubmitFromFooter(false)">
                    {{ dialogMode === 'edit' ? '仅保存修改' : '仅保存记录' }}
                </el-button>
                <el-button
                    type="primary"
                    :icon="Promotion"
                    :loading="submittingWithApproval"
                    @click="handleSubmitFromFooter(true)"
                >
                    保存并提交审批
                </el-button>
            </template>
        </ProDialog>

        <!-- 发起审批流程选择弹窗（多条绑定流程时使用） -->
        <ProDialog
            v-model="workflowPickVisible"
            title="选择审批流程"
            sub-title="当前表单绑定了多个审批流程，请选择本次发起使用的流程模板"
            width="460px"
            confirm-text="确认发起审批"
            :on-confirm="confirmPickWorkflowAndStart"
        >
            <el-form label-width="92px">
                <el-form-item label="审批流程">
                    <el-select v-model="selectedWorkflowId" placeholder="请选择审批流程" style="width: 100%">
                        <el-option v-for="w in boundWorkflows" :key="w.id" :label="w.name" :value="w.id" />
                    </el-select>
                </el-form-item>
            </el-form>
        </ProDialog>

        <!-- 复用工作流审批进度抽屉 -->
        <ApprovalDrawer
            v-if="approvalDrawerVisible"
            v-model:visible="approvalDrawerVisible"
            :form-name="approvalDrawerState.formName"
            :form-schema="approvalDrawerState.formSchema"
            :ui-config="approvalDrawerState.uiConfig"
            :form-data="approvalDrawerState.formData"
            :row-id="approvalDrawerState.rowId"
            :workflow-id="approvalDrawerState.workflowId"
            :noApproval="false"
            :noreq="true"
            @close="approvalDrawerVisible = false"
        />
    </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import { Plus, Delete, Edit, View, MagicStick, Promotion, Connection, Loading } from '@element-plus/icons-vue';
import DynamicForm from '@/pages/formDesign/components/DynamicForm.vue';
import ApprovalDrawer from '@/pages/workbench/components/ApprovalDrawer.vue';
import { oGet } from '@/utils/request';
import { extractArrayFromResponse, normalizeRemoteTreeOptions } from '@/utils/optionNormalizer';
import { batchGetDictDataByTypes } from '@/api/dict';
import { getWorkflowsByFormId, getApprovalHistory } from '@/api/workflow';
import {
    getCrudPageDetail,
    listCrudRecords,
    getCrudRecordDetail,
    createCrudRecord,
    updateCrudRecord,
    deleteCrudRecord,
    batchDeleteCrudRecords,
    startCrudRecordApproval,
} from '@/api/lowcodeCrud';
import {
    compileCrudModule,
    buildInitialFormData,
} from './utils/crudCompiler';

defineOptions({
    name: 'CrudRuntimePage',
});

const route = useRoute();
const router = useRouter();

const proTableRef = ref(null);
const dynamicFormRef = ref(null);

const pageLoading = ref(false);
const loadError = ref('');
const pageMeta = ref(null);
const remoteOptionsMap = ref({});
const tableInstanceKey = ref(0);

const dialogVisible = ref(false);
const dialogMode = ref('create'); // 'create' | 'edit' | 'view'
const editingRecordId = ref(null);
const formModel = ref({});
const submittingWithApproval = ref(false);

const boundWorkflows = ref([]);
const selectedWorkflowId = ref(null);
const workflowPickVisible = ref(false);
const pendingApprovalRow = ref(null);

const approvalDrawerVisible = ref(false);
const approvalDrawerState = ref({
    formName: '',
    formSchema: [],
    uiConfig: {},
    formData: {},
    rowId: null,
    workflowId: null,
});

// 支持 /home/lowcode-runtime/:code、?code=、?pageId= 以及动态发布菜单路径 /home/lowcode-runtime/<code_literal>
const resolvedCode = computed(() => {
    if (route.params?.code) return String(route.params.code);
    if (route.query?.code) return String(route.query.code);
    const match = route.path.match(/\/lowcode-runtime\/([^/?#]+)/);
    return match ? decodeURIComponent(match[1]) : '';
});

const resolvedPageId = computed(() => {
    const raw = route.query?.pageId || route.query?.id || route.params?.pageId;
    if (raw === undefined || raw === null || raw === '') return null;
    const num = Number(raw);
    return Number.isNaN(num) ? String(raw) : num;
});

// 单一 FieldMetadata IR 统一编译为 ProTable columns + DynamicForm schema + uiConfig
const compiled = computed(() => {
    if (!pageMeta.value) {
        return {
            fieldsIr: [],
            columns: [],
            formSchema: [],
            uiConfig: {},
            tableConfig: {},
        };
    }
    const base = compileCrudModule(pageMeta.value, {
        remoteOptionsMap: remoteOptionsMap.value,
    });
    if (Array.isArray(base.columns)) {
        const cols = [...base.columns];
        const opIdx = cols.findIndex(c => c?.prop === 'operation');
        const hasWorkflow = boundWorkflows.value.length > 0;
        const minOperationWidth = hasWorkflow ? 320 : 220;

        if (opIdx >= 0) {
            cols[opIdx] = {
                ...cols[opIdx],
                width: Math.max(Number(cols[opIdx].width) || 0, minOperationWidth),
                showOverflowTooltip: false,
            };
        }

        if (hasWorkflow) {
            const approvalStatusCol = {
                prop: 'approvalStatus',
                label: '审批状态',
                width: 125,
                align: 'center',
                showOverflowTooltip: false,
            };
            if (opIdx >= 0) {
                cols.splice(opIdx, 0, approvalStatusCol);
            } else {
                cols.push(approvalStatusCol);
            }
        }
        base.columns = cols;
    }
    return base;
});

const dialogTitle = computed(() => {
    const moduleName = pageMeta.value?.name || '记录';
    if (dialogMode.value === 'create') return `新建 · ${moduleName}`;
    if (dialogMode.value === 'edit') return `编辑 · ${moduleName}`;
    return `查看 · ${moduleName}`;
});

// 从表格行中提取纯净业务字段数据（避免把 id/created_at 等元数据污染进 data）
const extractFormPayload = (source = {}) => {
    const payload = {};
    const fields = compiled.value.fieldsIr || [];
    fields.forEach(field => {
        if (!field?.key) return;
        if (source[field.key] !== undefined) {
            payload[field.key] = source[field.key];
        }
    });
    return payload;
};

const preloadRemoteFieldOptions = async fieldsIr => {
    if (!Array.isArray(fieldsIr) || fieldsIr.length === 0) return {};

    const nextMap = {};

    // 1. 优先批量预加载绑定了数据字典 (dictCode) 的字段（单次批量请求）
    const dictFields = fieldsIr.filter(f => f?.key && f.dictCode);
    if (dictFields.length > 0) {
        const dictCodes = Array.from(new Set(dictFields.map(f => String(f.dictCode).trim()).filter(Boolean)));
        try {
            const res = await batchGetDictDataByTypes(dictCodes);
            const dictMap = res?.data && typeof res.data === 'object' ? res.data : res || {};
            dictFields.forEach(field => {
                const list = dictMap[field.dictCode];
                if (Array.isArray(list) && list.length > 0) {
                    nextMap[field.key] = list.map(d => ({
                        label: d.label ?? d.dictLabel,
                        value: d.value ?? d.dictValue,
                        ...(d.tagType ? { tagType: d.tagType } : {}),
                    }));
                }
            });
        } catch (err) {
            console.warn('[CrudRuntimePage] 批量预加载数据字典失败:', err);
        }
    }

    // 2. 预加载默认当前人、默认当前部门及自定义动态 apiUrl 字段
    const targetFields = fieldsIr.filter(
        f => f?.key && !f.dictCode && (f.defaultCurrentUser || f.defaultCurrentOrg || Boolean(f.apiUrl))
    );
    if (targetFields.length === 0) return nextMap;

    const urlPromiseCache = new Map();

    await Promise.all(
        targetFields.map(async field => {
            const isUserEndpoint =
                Boolean(field.defaultCurrentUser) ||
                field.apiUrl?.includes('/internalusers/getUserInfo') ||
                field.apiUrl?.includes('/internalusers/findAll');
            const isOrgEndpoint =
                !isUserEndpoint &&
                (Boolean(field.defaultCurrentOrg) || field.apiUrl?.includes('/orgManagement'));

            const targetUrl = isUserEndpoint
                ? '/internalusers/findAll'
                : isOrgEndpoint && !field.apiUrl
                  ? '/orgManagement'
                  : field.apiUrl;
            if (!targetUrl) return;

            if (!urlPromiseCache.has(targetUrl)) {
                urlPromiseCache.set(
                    targetUrl,
                    oGet(targetUrl)
                        .then(res => extractArrayFromResponse(res))
                        .catch(err => {
                            console.warn(`[CrudRuntimePage] 预加载字典失败 [${targetUrl}]:`, err);
                            return [];
                        })
                );
            }

            const rawList = await urlPromiseCache.get(targetUrl);
            nextMap[field.key] = normalizeRemoteTreeOptions(rawList, { isUserEndpoint });
        })
    );

    return nextMap;
};

const loadPageMeta = async () => {
    const code = resolvedCode.value;
    const id = resolvedPageId.value;
    if (!code && !id) {
        loadError.value = '缺少页面标识（code 或 pageId）';
        pageMeta.value = null;
        remoteOptionsMap.value = {};
        return;
    }

    pageLoading.value = true;
    loadError.value = '';
    try {
        const res = await getCrudPageDetail(id ? { id } : { code });
        if (res?.code !== 200 || !res?.data) {
            throw new Error(res?.message || '未找到对应的低代码页面定义');
        }
        remoteOptionsMap.value = await preloadRemoteFieldOptions(res.data.fieldsIr);
        if (res.data.formDesignId) {
            try {
                const wfRes = await getWorkflowsByFormId({ formId: res.data.formDesignId });
                boundWorkflows.value = wfRes?.code === 200 && Array.isArray(wfRes.data) ? wfRes.data : [];
                selectedWorkflowId.value = boundWorkflows.value.length === 1 ? boundWorkflows.value[0].id : null;
            } catch {
                boundWorkflows.value = [];
                selectedWorkflowId.value = null;
            }
        } else {
            boundWorkflows.value = [];
            selectedWorkflowId.value = null;
        }
        pageMeta.value = res.data;
        tableInstanceKey.value += 1;
    } catch (err) {
        pageMeta.value = null;
        remoteOptionsMap.value = {};
        loadError.value = err?.message || '加载低代码页面配置失败';
    } finally {
        pageLoading.value = false;
    }
};

watch(
    () => [resolvedCode.value, resolvedPageId.value],
    () => {
        loadPageMeta();
    },
    { immediate: true }
);

// ProTable 数据请求驱动
const fetchRecords = async (params = {}) => {
    if (!pageMeta.value) return { list: [], total: 0 };
    const res = await listCrudRecords({
        pageId: pageMeta.value.id,
        pageCode: pageMeta.value.code,
        ...params,
    });
    return res;
};

const openCreateDialog = () => {
    if (String(pageMeta.value?.status ?? '1') === '0') {
        ElMessage.warning('该模块当前已停用，禁止新增数据');
        return;
    }
    dialogMode.value = 'create';
    editingRecordId.value = null;
    formModel.value = buildInitialFormData(compiled.value.fieldsIr);
    dialogVisible.value = true;
};

const openRecordDialogWithDetail = async (row, mode) => {
    dialogMode.value = mode;
    editingRecordId.value = row.id;

    let detailRow = row;
    try {
        const res = await getCrudRecordDetail({
            id: row.id,
            pageId: pageMeta.value?.id,
            pageCode: pageMeta.value?.code,
        });
        if (res?.code === 200 && res?.data) {
            detailRow = res.data;
        }
    } catch (err) {
        console.warn('[CrudRuntimePage] 获取单条记录详情失败，回退使用行数据:', err);
    }

    const base = buildInitialFormData(compiled.value.fieldsIr);
    const rowData = detailRow.data && typeof detailRow.data === 'object' ? { ...detailRow, ...detailRow.data } : detailRow;
    formModel.value = { ...base, ...extractFormPayload(rowData) };
    dialogVisible.value = true;
};

const openEditDialog = row => {
    if (String(pageMeta.value?.status ?? '1') === '0') {
        ElMessage.warning('该模块当前已停用，禁止编辑数据');
        return;
    }
    return openRecordDialogWithDetail(row, 'edit');
};

const openViewDialog = row => openRecordDialogWithDetail(row, 'view');

const handleSubmitRecord = async () => {
    if (dialogMode.value === 'view') return true;
    try {
        await dynamicFormRef.value?.validate();
    } catch (err) {
        ElMessage.warning(err?.message || '请完善必填表单项');
        return false;
    }

    const cleanData = extractFormPayload(formModel.value);
    try {
        if (dialogMode.value === 'create') {
            const res = await createCrudRecord({
                pageId: pageMeta.value.id,
                pageCode: pageMeta.value.code,
                data: cleanData,
            });
            if (res?.code !== 200) return false;
            ElMessage.success('创建成功');
        } else {
            const res = await updateCrudRecord({
                id: editingRecordId.value,
                pageId: pageMeta.value.id,
                pageCode: pageMeta.value.code,
                data: cleanData,
            });
            if (res?.code !== 200) return false;
            ElMessage.success('更新成功');
        }
        proTableRef.value?.refresh();
        return true;
    } catch (err) {
        ElMessage.error(err?.message || '提交失败');
        return false;
    }
};

const isRecordApprovalLocked = row => {
    return ['0', '1', '2'].includes(String(row?.approvalStatus ?? ''));
};

const canStartApproval = row => {
    if (row?.canOperate === false) return false;
    if (boundWorkflows.value.length === 0) return false;
    if (String(pageMeta.value?.status ?? '1') === '0') return false;
    return !row?.approvalInstanceId || ['3', '4'].includes(String(row.approvalStatus));
};

const handleSubmitFromFooter = async withApproval => {
    if (dialogMode.value === 'view') return;
    if (withApproval && boundWorkflows.value.length > 1 && !selectedWorkflowId.value) {
        ElMessage.warning('请先在左下角选择要提交的审批流程');
        return;
    }
    try {
        await dynamicFormRef.value?.validate();
    } catch (err) {
        ElMessage.warning(err?.message || '请完善必填表单项');
        return;
    }

    submittingWithApproval.value = true;
    try {
        const cleanData = extractFormPayload(formModel.value);
        let savedRecordId = editingRecordId.value;
        if (dialogMode.value === 'create') {
            const res = await createCrudRecord({
                pageId: pageMeta.value.id,
                pageCode: pageMeta.value.code,
                data: cleanData,
            });
            if (res?.code !== 200 || !res?.data?.id) return;
            savedRecordId = res.data.id;
        } else {
            const res = await updateCrudRecord({
                id: editingRecordId.value,
                pageId: pageMeta.value.id,
                pageCode: pageMeta.value.code,
                data: cleanData,
            });
            if (res?.code !== 200) return;
        }

        if (withApproval && savedRecordId) {
            const wfId = selectedWorkflowId.value || boundWorkflows.value[0]?.id;
            const appRes = await startCrudRecordApproval({
                id: savedRecordId,
                pageId: pageMeta.value.id,
                pageCode: pageMeta.value.code,
                ...(wfId ? { workflowId: wfId } : {}),
            });
            if (appRes?.code === 200) {
                ElMessage.success(appRes?.data?.message || '已保存并提交审批流程');
            }
        } else {
            ElMessage.success(dialogMode.value === 'edit' ? '更新成功' : '创建成功');
        }

        dialogVisible.value = false;
        proTableRef.value?.refresh();
    } catch (err) {
        ElMessage.error(err?.message || '提交失败');
    } finally {
        submittingWithApproval.value = false;
    }
};

const executeStartApprovalForRow = async (row, workflowId) => {
    const res = await startCrudRecordApproval({
        id: row.id,
        pageId: pageMeta.value.id,
        pageCode: pageMeta.value.code,
        ...(workflowId ? { workflowId } : {}),
    });
    if (res?.code === 200) {
        ElMessage.success(res?.data?.message || '审批流程已发起');
        proTableRef.value?.refresh();
        return true;
    }
    return false;
};

const handleRowStartApproval = async row => {
    if (!boundWorkflows.value.length) {
        ElMessage.warning('该模块尚未绑定审批流程，请先在流程设计器中配置');
        return;
    }
    if (boundWorkflows.value.length > 1) {
        pendingApprovalRow.value = row;
        selectedWorkflowId.value = boundWorkflows.value[0]?.id ?? null;
        workflowPickVisible.value = true;
        return;
    }
    try {
        await ElMessageBox.confirm(
            `确认使用流程「${boundWorkflows.value[0].name}」对该记录发起审批吗？`,
            '发起审批确认',
            {
                type: 'info',
                confirmButtonText: '确认发起',
                cancelButtonText: '取消',
            }
        );
        await executeStartApprovalForRow(row, boundWorkflows.value[0].id);
    } catch {
        // 用户取消
    }
};

const confirmPickWorkflowAndStart = async () => {
    if (!selectedWorkflowId.value) {
        ElMessage.warning('请选择审批流程');
        return false;
    }
    if (!pendingApprovalRow.value) return false;
    try {
        return await executeStartApprovalForRow(pendingApprovalRow.value, selectedWorkflowId.value);
    } catch (err) {
        ElMessage.error(err?.message || '发起审批失败');
        return false;
    }
};

const openApprovalProgress = async row => {
    if (!row?.approvalInstanceId) return;
    try {
        const [detailRes, historyRes] = await Promise.all([
            getCrudRecordDetail({
                id: row.id,
                pageId: pageMeta.value?.id,
                pageCode: pageMeta.value?.code,
            }).catch(() => null),
            getApprovalHistory({ id: row.approvalInstanceId }).catch(() => null),
        ]);

        const snapshotSchema = historyRes?.data?.formSchemaSnapshot;
        const parsedSchema = snapshotSchema
            ? typeof snapshotSchema === 'string'
                ? JSON.parse(snapshotSchema)
                : snapshotSchema
            : compiled.value.formSchema;
        const snapshotUi = historyRes?.data?.uiConfigSnapshot || compiled.value.uiConfig;
        const detailRow = detailRes?.code === 200 && detailRes?.data ? detailRes.data : row;
        const recordPayload =
            detailRow.data && typeof detailRow.data === 'object' ? { ...detailRow, ...detailRow.data } : detailRow;

        approvalDrawerState.value = {
            formName: pageMeta.value?.name || '审批详情',
            formSchema: parsedSchema,
            uiConfig: snapshotUi,
            formData: { ...buildInitialFormData(compiled.value.fieldsIr), ...extractFormPayload(recordPayload) },
            rowId: row.approvalInstanceId,
            workflowId: historyRes?.data?.workflowId || row.approvalWorkflowId || boundWorkflows.value[0]?.id,
        };
        approvalDrawerVisible.value = true;
    } catch (err) {
        ElMessage.error(err?.message || '加载审批进度失败');
    }
};

const goWorkflowDesigner = () => {
    router.push('/home/logicFlowList');
};

const handleDelete = async row => {
    try {
        await ElMessageBox.confirm('确认删除该条记录吗？删除后不可恢复。', '删除确认', {
            type: 'warning',
            confirmButtonText: '确认删除',
            cancelButtonText: '取消',
        });
        const res = await deleteCrudRecord({
            id: row.id,
            pageId: pageMeta.value.id,
            pageCode: pageMeta.value.code,
        });
        if (res?.code === 200) {
            ElMessage.success('删除成功');
            proTableRef.value?.refresh();
        }
    } catch (err) {
        if (err !== 'cancel' && err !== 'close') {
            ElMessage.error(err?.message || '删除失败');
        }
    }
};

const handleBatchDelete = async ids => {
    if (!ids?.length) return;
    try {
        await ElMessageBox.confirm(`确认批量删除选中的 ${ids.length} 条记录吗？`, '批量删除确认', {
            type: 'warning',
            confirmButtonText: '确认删除',
            cancelButtonText: '取消',
        });
        const res = await batchDeleteCrudRecords({
            ids,
            pageId: pageMeta.value.id,
            pageCode: pageMeta.value.code,
        });
        if (res?.code === 200) {
            ElMessage.success(`已删除 ${res?.data?.deletedCount ?? ids.length} 条记录`);
            proTableRef.value?.clearSelection();
            proTableRef.value?.refresh();
        }
    } catch (err) {
        if (err !== 'cancel' && err !== 'close') {
            ElMessage.error(err?.message || '批量删除失败');
        }
    }
};

const goFactory = () => {
    router.push('/home/lowcode-factory');
};
</script>

<style scoped>
.crud-runtime-page {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    overflow: hidden;
}

.runtime-loading-card,
.runtime-error-card {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 32px;
    background: var(--el-bg-color-overlay);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 8px;
}

.runtime-loading-card {
    display: block;
}
.crud-op-actions {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-wrap: nowrap;
    gap: 8px;
}

.crud-op-actions :deep(.el-button + .el-button) {
    margin-left: 0;
}

.crud-op-actions :deep(.el-button) {
    flex-shrink: 0;
}

.crud-op-actions :deep(.el-button > span) {
    display: inline-flex;
    align-items: center;
    color: inherit;
    opacity: 1;
    visibility: visible;
}
</style>
