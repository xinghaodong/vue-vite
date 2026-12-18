<template>
    <div class="form-design-list-container">
        <!-- 接入大厂级超级表格 ProTable -->
        <ProTable
            ref="proTableRef"
            title="表单模型管理"
            :columns="columns"
            :request-api="getFormDesignList"
            row-key="id"
            :border="true"
        >
            <!-- 头部操作按钮区域 -->
            <template #tableHeader>
                <el-button type="primary" @click="govueFlow()">新增表单</el-button>
                <el-button type="primary" plain :icon="MagicStick" @click="goAiCrudFactory">
                    AI 一句话生成 CRUD
                </el-button>
            </template>

            <!-- 状态插槽 -->
            <template #status="{ row }">
                <el-tag :type="row.status == 1 ? 'success' : 'info'" effect="light">
                    {{ row.status == 1 ? '启用' : '禁用' }}
                </el-tag>
            </template>

            <!-- 运行模式标签 -->
            <template #menuPublished="{ row }">
                <el-tag v-if="row.menuPublished" type="success" effect="light">已发业务菜单</el-tag>
                <el-tag v-else-if="row.crudPageCode" type="primary" effect="light">已接入台账</el-tag>
                <el-tag v-else type="info" effect="plain">纯表单模板</el-tag>
            </template>

            <!-- 操作列：高频动作直达 + 次要/高危操作收口进更多菜单 -->
            <template #operation="{ row }">
                <div class="form-op-actions">
                    <el-button type="primary" link @click="govueFlow(row)">编辑</el-button>
                    <el-button type="primary" link @click="handlePreview(row)">预览</el-button>
                    <span class="op-slot-mode">
                        <el-button
                            v-if="row.status == 1"
                            type="primary"
                            link
                            @click="row.crudPageCode ? goRuntimePage(row) : handlePreview(row, 1)"
                        >
                            {{ row.crudPageCode ? '进入台账' : '发起' }}
                        </el-button>
                    </span>
                    <el-dropdown trigger="click" @command="(cmd) => handleOperationCommand(cmd, row)">
                        <el-button type="primary" link class="op-more-btn">
                            <span>更多</span>
                            <el-icon class="el-icon--right"><ArrowDown /></el-icon>
                        </el-button>
                        <template #dropdown>
                            <el-dropdown-menu>
                                <el-dropdown-item command="toggleStatus">
                                    {{ row.status == 2 ? '启用表单' : '禁用表单' }}
                                </el-dropdown-item>
                                <el-dropdown-item
                                    command="publishMenu"
                                    :disabled="Boolean(row.menuPublished)"
                                >
                                    {{ row.menuPublished ? '已发菜单' : '发布菜单' }}
                                </el-dropdown-item>
                                <el-dropdown-item command="delete" divided class="op-danger-item">
                                    删除
                                </el-dropdown-item>
                            </el-dropdown-menu>
                        </template>
                    </el-dropdown>
                </div>
            </template>
        </ProTable>

        <!-- 复用统一菜单弹窗 -->
        <MenuFormDialog
            v-model="menuDialogVisible"
            :title="menuDialogTitle"
            sub-title="已自动预填「业务应用」目录与运行页路由，请按需勾选授权角色"
            :initial-data="menuInitialData"
            @success="handlePublishMenuSuccess"
        />

        <!-- 表单预览 / 发起审批 ProDialog -->
        <ProDialog
            v-model="showCodeDialog"
            :title="isInitiate ? '发起审批流程' : '表单结构预览'"
            :sub-title="isInitiate ? '根据配置填报业务数据并提交进入工作流引擎' : '预览表单渲染排版效果与交互组件'"
            width="750px"
            :show-confirm="isInitiate"
            confirm-text="确认发起"
            cancel-text="关闭"
            :on-confirm="handleInitiate"
        >
            <div class="preview-scroll-box">
                <h3 class="form-preview-title">{{ formName }}</h3>
                <DynamicForm
                    v-if="showCodeDialog"
                    ref="dynamicFormRef"
                    :noApproval="noApproval"
                    :schema="formSchema"
                    :ui-config="uiConfig"
                    v-model="formData"
                />
            </div>

            <!-- 发起流程时的左下角流程选择下拉 -->
            <template #footer-left v-if="isInitiate && workflowList.length > 1">
                <el-select
                    v-model="selectedWorkflowId"
                    placeholder="请选择审批流程"
                    style="width: 240px"
                >
                    <el-option v-for="w in workflowList" :key="w.id" :label="w.name" :value="w.id" />
                </el-select>
            </template>
        </ProDialog>
    </div>
</template>

<script setup>
import { ref, onActivated } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import { MagicStick, ArrowDown } from '@element-plus/icons-vue';
import DynamicForm from './components/DynamicForm.vue';
import MenuFormDialog from '@/pages/systemSetting/components/MenuFormDialog.vue';
import useUserInfoStore from '@/stores/user.js';
import { convertFormDesignToCrudPage, syncParentCrudMenuRoles } from '@/api/lowcodeCrud';
import {
    getFormDesignList as fetchDesignList,
    updateFormDesignStatus,
    deleteFormDesign,
} from '@/api/formDesign';
import { getWorkflowsByFormId, startWorkflow } from '@/api/workflow';

const router = useRouter();
const userInfoStore = useUserInfoStore();
const proTableRef = ref(null);

// 🌟 核心兼容：支持 keepalive 缓存与非缓存模式下的写操作自适应刷新
onActivated(() => {
    if (history.state?.needRefresh) {
        proTableRef.value?.refresh();
        history.replaceState({ ...history.state, needRefresh: false }, '');
    }
});

const showCodeDialog = ref(false);
const formSchema = ref([]);
const uiConfig = ref({});
const formData = ref({});
const formName = ref('');
const formId = ref('');

const isInitiate = ref(false);
const noApproval = ref(false);
const dynamicFormRef = ref(null);
const workflowList = ref([]);
const selectedWorkflowId = ref(null);

const menuDialogVisible = ref(false);
const menuDialogTitle = ref('发布到系统菜单');
const menuInitialData = ref({});

const columns = [
    { type: 'index', label: '#', width: 60, align: 'center' },
    {
        prop: 'name',
        label: '表单名称',
        minWidth: 180,
        search: {
            el: 'input',
            order: 1,
            props: { placeholder: '请输入表单名称' },
        },
    },
    {
        prop: 'status',
        label: '状态',
        width: 110,
        align: 'center',
        search: {
            el: 'select',
            order: 2,
            options: [
                { label: '草稿', value: '0' },
                { label: '发布', value: '1' },
                { label: '停用', value: '2' },
            ],
            props: { placeholder: '请选择状态' },
        },
    },
    {
        prop: 'menuPublished',
        label: '运行模式',
        width: 120,
        align: 'center',
    },
    {
        prop: 'created_at',
        label: '创建时间',
        width: 180,
        align: 'center',
        search: {
            el: 'date',
            order: 3,
            props: {
                type: 'daterange',
                startPlaceholder: '开始时间',
                endPlaceholder: '结束时间',
            },
        },
    },
    {
        prop: 'updated_at',
        label: '更新时间',
        width: 180,
        align: 'center',
        search: {
            el: 'date',
            order: 4,
            props: {
                type: 'daterange',
                startPlaceholder: '开始时间',
                endPlaceholder: '结束时间',
            },
        },
    },
    { prop: 'operation', label: '操作', width: 245, fixed: 'right', align: 'center', showOverflowTooltip: false },
];

// ProTable 数据请求驱动适配 (直接解构透传，零冗余空值清洗)
const getFormDesignList = async (params = {}) => {
    const { pageNum, pageSize, ...rest } = params;
    const res = await fetchDesignList({
        page: pageNum,
        pageSize,
        ...rest,
    });
    return {
        data: {
            list: res?.data?.data || [],
            total: res?.data?.total || 0,
        },
    };
};

const handlePreview = async (row, val) => {
    formId.value = row.id;
    isInitiate.value = Boolean(val);
    noApproval.value = !val;
    showCodeDialog.value = true;
    formSchema.value = JSON.parse(row.schema || '[]');
    uiConfig.value = row.ui_config || {};
    formName.value = row.name;
    formData.value = {};
    selectedWorkflowId.value = null;
    workflowList.value = [];

    if (val) {
        const data = await getWorkflowsByFormId({ formId: row.id });
        if (data.code == 200) {
            workflowList.value = data.data || [];
            if (workflowList.value.length === 1) {
                selectedWorkflowId.value = workflowList.value[0].id;
            } else if (workflowList.value.length === 0) {
                ElMessage.warning('该表单尚未绑定审批流程，请先在流程设计器中绑定');
            }
        }
    }
};

// 发起流程审批
const handleInitiate = async () => {
    try {
        await dynamicFormRef.value.validate();
        if (workflowList.value.length > 1 && !selectedWorkflowId.value) {
            ElMessage.warning('请先选择审批流程');
            return false;
        }

        formData.value.formId = formId.value;
        formData.value.userId = userInfoStore?.userInfo?.id;
        formData.value.applicantName = userInfoStore?.userInfo?.name;

        const obj = {
            formId: formId.value,
            formData: formData.value,
            userId: userInfoStore?.userInfo?.id,
        };
        if (selectedWorkflowId.value) obj.workflowId = selectedWorkflowId.value;

        const data = await startWorkflow(obj);
        if (data.code == 200) {
            ElMessage.success(data.message);
            showCodeDialog.value = false;
        }
    } catch (error) {
        ElMessage.error(error.message || '请填写必填项');
        return false;
    }
};

const govueFlow = row => {
    router.push({
        path: '/home/formDesign',
        query: { idkey: row ? row.id : '' },
    });
};

const goAiCrudFactory = () => {
    router.push('/home/lowcode-factory');
};

const goRuntimePage = row => {
    if (!row?.crudPageCode) return;
    router.push(`/home/lowcode-runtime/${row.crudPageCode}`);
};

const handlePublishMenu = async row => {
    if (row?.menuPublished) return;
    try {
        const res = await convertFormDesignToCrudPage({
            formDesignId: row.id,
            name: row.name,
        });
        const data = res?.code === 200 ? res.data : null;
        if (!data?.page) {
            ElMessage.error(res?.message || '转化为业务台账失败');
            return;
        }
        if (data.menuPublished) {
            ElMessage.info('该表单已经发布过菜单');
            proTableRef.value?.refresh();
            return;
        }

        const page = data.page;
        menuDialogTitle.value = `发布到系统菜单 · ${page.name}`;
        menuInitialData.value = {
            name: page.name || row.name,
            parentId: data.defaultParentId || 0,
            url: `lowcode-runtime/${page.code}`,
            component: 'lowcodeCrud/CrudRuntimePage',
            code: `lowcode_${page.code}`,
            menutype: '1',
            vuepage: '1',
            isscreen: '1',
            keepalive: '1',
            icon: 'Grid',
            sorts: 99,
            perms: '',
            roleIds: [],
        };
        menuDialogVisible.value = true;
    } catch (err) {
        ElMessage.error(err?.message || '准备发布菜单失败');
    }
};

const handlePublishMenuSuccess = async ({ form } = {}) => {
    if (form?.parentId && Array.isArray(form.roleIds) && form.roleIds.length > 0) {
        try {
            await syncParentCrudMenuRoles({
                parentId: form.parentId,
                roleIds: form.roleIds,
            });
        } catch {
            // 容错
        }
    }
    proTableRef.value?.refresh();
    ElMessage.success('已发布到系统菜单！刷新或重新登录后侧边栏可见。');
};

const startOrStop = async row => {
    const data = await updateFormDesignStatus({
        id: row.id,
        status: row.status == '2' ? '1' : '2'
    });
    if (data.code == 200) {
        ElMessage.success(data.message);
        proTableRef.value?.refresh();
    }
};

const handleOperationCommand = (command, row) => {
    if (command === 'toggleStatus') {
        startOrStop(row);
    } else if (command === 'publishMenu') {
        handlePublishMenu(row);
    } else if (command === 'delete') {
        handleDelete(row);
    }
};

const handleDelete = async row => {
    try {
        await ElMessageBox.confirm('确定要删除该表单吗?', '提示', {
            type: 'warning',
        });
        const data = await deleteFormDesign({ id: row.id });
        if (data.code == 200) {
            ElMessage.success(data.message);
            proTableRef.value?.refresh();
        }
    } catch (err) {
        // 取消删除
    }
};
</script>

<style scoped>
.form-design-list-container {
    width: 100%;
    height: 100%;
}
.preview-scroll-box {
    /* max-height: 65vh; */
    overflow-y: auto;
    padding: 10px;
    border-radius: 4px;
}
.form-preview-title {
    margin: 0 0 16px 0;
    font-size: 16px;
    font-weight: 600;
}
.form-op-actions {
    display: flex;
    width: fit-content;
    margin: 0 auto;
    align-items: center;
    justify-content: flex-start;
    gap: 10px;
    white-space: nowrap;
}
.form-op-actions .op-slot-mode {
    display: inline-flex;
    align-items: center;
    justify-content: flex-start;
    width: 64px;
    flex-shrink: 0;
}
.form-op-actions :deep(.el-button + .el-button) {
    margin-left: 0;
}
.form-op-actions :deep(.el-button) {
    flex-shrink: 0;
}
.op-more-btn {
    display: inline-flex;
    align-items: center;
}
:global(.op-danger-item) {
    color: var(--el-color-danger) !important;
}
</style>
