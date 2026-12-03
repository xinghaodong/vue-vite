<template>
    <div class="role-management-container">
        <!-- 接入大厂级超级表格 ProTable -->
        <ProTable
            ref="proTableRef"
            title="角色权限管理"
            :columns="columns"
            :request-api="getRoleList"
            row-key="id"
            :pagination="false"
            :is-show-search="false"
            :border="true"
        >
            <!-- 头部操作按钮区域 -->
            <template #tableHeader>
                <el-button type="primary" :icon="Plus" @click="add">新增角色</el-button>
            </template>

            <!-- 状态列插槽 -->
            <template #states="{ row }">
                <el-tag :type="row.states == 1 ? 'success' : row.states == 2 ? 'warning' : 'danger'" disable-transitions>
                    {{ row.states == 1 ? '正常启用' : row.states == 2 ? '内置超管' : '已禁用' }}
                </el-tag>
            </template>

            <!-- 数据权限范围列插槽 -->
            <template #dataScope="{ row }">
                <el-tag :type="getDataScopeMeta(row).tagType" effect="light" disable-transitions>
                    {{ getDataScopeMeta(row).label }}
                </el-tag>
            </template>

            <!-- 操作列插槽 -->
            <template #operation="{ row }">
                <el-button type="primary" link @click="editItem(row.id)">编辑</el-button>
                <el-button type="primary" link @click="selectResource(row.id)">分配资源</el-button>
            </template>
        </ProTable>

        <!-- 1. 新增 / 修改角色弹窗 -->
        <ProDialog
            v-model="dialogVisible"
            :title="ruleForm.id ? '修改角色' : '新增角色'"
            width="600px"
            :on-confirm="() => submitForm(ruleFormRef)"
        >
            <el-form :model="ruleForm" :rules="rules" label-width="90px" ref="ruleFormRef">
                <el-row :gutter="16">
                    <el-col :span="24">
                        <el-form-item label="角色名称" prop="name">
                            <el-input v-model="ruleForm.name" placeholder="请输入角色名称" maxlength="20" clearable />
                        </el-form-item>
                    </el-col>
                    <el-col :span="24" v-if="ruleForm.states !== 2">
                        <el-form-item label="角色状态" prop="states">
                            <el-radio-group v-model="ruleForm.states">
                                <el-radio :value="1">正常启用</el-radio>
                                <el-radio :value="0">禁用停用</el-radio>
                            </el-radio-group>
                        </el-form-item>
                    </el-col>
                    <el-col :span="24">
                        <el-form-item label="数据范围" prop="dataScope">
                            <el-select
                                v-model="ruleForm.dataScope"
                                placeholder="请选择该角色可查看的业务数据范围"
                                style="width: 100%"
                                :disabled="ruleForm.states === 2 || ruleForm.name === '超级管理员'"
                            >
                                <el-option
                                    v-for="item in DATA_SCOPE_OPTIONS"
                                    :key="item.value"
                                    :label="item.label"
                                    :value="item.value"
                                />
                            </el-select>
                            <div class="data-scope-tip">
                                控制该角色在各业务台账与列表中的可见行范围（多角色取最大并集）；修改/删除/发起审批仍默认仅限记录创建人本人或超级管理员。
                            </div>
                        </el-form-item>
                    </el-col>
                </el-row>
            </el-form>
        </ProDialog>

        <!-- 2. 分配资源权限弹窗 -->
        <ProDialog
            v-model="dialogVisibleResource"
            title="分配菜单与操作资源"
            sub-title="勾选角色所属的菜单展示与操作权限"
            width="620px"
            :on-confirm="submitResource"
        >
            <div class="resource-dialog-box">
                <el-form v-if="dialogVisibleResource" :model="ruleData" label-width="100px" class="mb-3">
                    <el-form-item label="级联关联模式">
                        <el-checkbox v-model="ruleData.menucheckstrictly" :true-value="1" :false-label="0">
                            启用父子联动 (选中父级自动全选子级)
                        </el-checkbox>
                    </el-form-item>
                </el-form>

                <div class="resource-tree-wrap">
                    <el-tree
                        ref="tree"
                        :data="resourceList"
                        show-checkbox
                        node-key="id"
                        :props="{
                            children: 'children',
                            label: 'name',
                        }"
                        :check-strictly="!ruleData.menucheckstrictly"
                    />
                </div>
            </div>
        </ProDialog>
    </div>
</template>

<script setup>
defineOptions({
    name: 'roleManagement',
});
import { ref, reactive, onMounted, nextTick } from 'vue';
import { Plus } from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus';
import {
    getRoleList,
    addRoles,
    updateRoles,
    detailRoles,
    getRoleMenus,
    assignMenusToRole,
    getAllMenus,
} from '@/api/role';

const DATA_SCOPE_OPTIONS = [
    { value: '1', label: '全部数据权限', tagType: 'danger' },
    { value: '2', label: '本部门及以下数据', tagType: 'warning' },
    { value: '3', label: '仅本部门数据', tagType: 'primary' },
    { value: '4', label: '仅本人数据（默认）', tagType: 'info' },
];

const getDataScopeMeta = row => {
    if (row?.states === 2 || row?.name === '超级管理员') {
        return DATA_SCOPE_OPTIONS[0];
    }
    const matched = DATA_SCOPE_OPTIONS.find(item => item.value === String(row?.dataScope || '4'));
    return matched || DATA_SCOPE_OPTIONS[3];
};

const proTableRef = ref(null);
const dialogVisible = ref(false);
const formTemplate = { name: '', states: 1, dataScope: '4' };
let ruleForm = reactive({ ...formTemplate });

const columns = [
    { prop: 'name', label: '角色名称', minWidth: 160 },
    { prop: 'dataScope', label: '数据权限范围', width: 170, align: 'center' },
    { prop: 'states', label: '角色状态', width: 140, align: 'center' },
    { prop: 'operation', label: '操作', width: 180, fixed: 'right', align: 'center' },
];

const dialogVisibleResource = ref(false);
const resourceList = ref([]);
const ruleData = reactive({ menucheckstrictly: 0 });
const ruleFormRef = ref();
const rules = {
    name: [{ required: true, message: '请输入角色名称', trigger: 'blur' }],
};
const tree = ref(null);

const add = () => {
    Object.assign(ruleForm, formTemplate);
    delete ruleForm.id;
    dialogVisible.value = true;
};

const selectResource = async id => {
    ruleForm.id = id;
    const res = await getRoleMenus({ id });
    dialogVisibleResource.value = true;
    nextTick(() => {
        if (tree.value) {
            tree.value.setCheckedKeys(res.data || []);
        }
    });
};

const submitResource = async () => {
    if (!tree.value) return false;
    let treeArray = tree.value.getCheckedKeys();
    let treeArray1 = tree.value.getHalfCheckedKeys();
    treeArray = treeArray.concat(treeArray1);

    try {
        const res = await assignMenusToRole({ id: ruleForm.id, menuIds: treeArray || [] });
        ElMessage.success(res?.message || '资源分配成功');
        // ProDialog 自动关闭弹窗并结束 loading
    } catch (err) {
        console.error('分配资源异常:', err);
        return false;
    }
};

const submitForm = async formEl => {
    if (!formEl) return false;
    const valid = await formEl.validate().catch(() => false);
    if (!valid) return false;

    try {
        const isEdit = Boolean(ruleForm.id);
        const api = isEdit ? updateRoles : addRoles;
        const res = await api(ruleForm);
        ElMessage.success(res?.message);
        proTableRef.value?.refresh();
        // ProDialog 自动关闭弹窗并结束 loading
    } catch (err) {
        console.error('保存角色异常:', err);
        return false;
    }
};

const editItem = async id => {
    const data = await detailRoles({ id });
    Object.assign(ruleForm, {
        ...formTemplate,
        ...(data.data || {}),
        dataScope:
            data.data?.states === 2 || data.data?.name === '超级管理员'
                ? '1'
                : String(data.data?.dataScope || '4'),
    });
    dialogVisible.value = true;
};

onMounted(async () => {
    try {
        const res = await getAllMenus();
        resourceList.value = res.data || [];
    } catch (err) {
        console.error('获取菜单资源失败:', err);
    }
});
</script>

<style scoped>
.role-management-container {
    height: 100%;
    width: 100%;
}

.data-scope-tip {
    margin-top: 6px;
    font-size: 12px;
    line-height: 1.45;
    color: var(--el-text-color-secondary);
}

.resource-tree-wrap {
    max-height: 380px;
    overflow-y: auto;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 6px;
    padding: 10px;
    background: var(--el-fill-color-blank);
}
</style>
