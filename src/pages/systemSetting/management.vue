<template>
    <div class="org-workbench">
        <!-- 左侧：组织架构树 -->
        <aside class="org-tree-panel">
            <div class="org-tree-header">
                <div class="org-tree-title">
                    <el-icon><OfficeBuilding /></el-icon>
                    <span>组织架构</span>
                </div>
                <el-button type="primary" size="small" :icon="Plus" @click="handleAddOrg(0)">新增</el-button>
            </div>

            <div class="org-tree-search">
                <el-input
                    v-model="treeFilterText"
                    placeholder="搜索部门或公司名称"
                    :prefix-icon="Search"
                    clearable
                />
            </div>

            <!-- 全部成员快捷入口 -->
            <div
                class="org-all-node"
                :class="{ 'is-active': selectedOrgId === null }"
                @click="handleSelectAllOrgs"
            >
                <span class="org-all-node__left">
                    <el-icon><UserFilled /></el-icon>
                    <span>全部组织成员</span>
                </span>
                <span class="org-all-node__tip">不限部门</span>
            </div>

            <div class="org-tree-scroll" v-loading="treeLoading">
                <el-tree
                    ref="orgTreeRef"
                    :data="treeData"
                    node-key="organid"
                    :props="treeProps"
                    default-expand-all
                    highlight-current
                    :expand-on-click-node="false"
                    :filter-node-method="filterOrgNode"
                    @node-click="handleOrgNodeClick"
                >
                    <template #default="{ data }">
                        <div class="org-tree-node">
                            <div class="org-tree-node__main">
                                <el-icon class="org-tree-node__icon" :class="{ 'is-company': data.orgType === 'company' }">
                                    <OfficeBuilding v-if="data.orgType === 'company'" />
                                    <FolderOpened v-else />
                                </el-icon>
                                <span class="org-tree-node__label" :title="data.organame">{{ data.organame }}</span>
                                <el-tag
                                    v-if="data.leaderUser?.name"
                                    size="small"
                                    type="info"
                                    effect="plain"
                                    class="org-tree-node__leader"
                                >
                                    {{ data.leaderUser.name }}
                                </el-tag>
                            </div>
                            <div class="org-tree-node__actions" @click.stop>
                                <el-tooltip content="新增下级组织" placement="top" :show-after="350">
                                    <el-button link type="primary" size="small" :icon="Plus" @click="handleAddOrg(data.organid)" />
                                </el-tooltip>
                                <el-tooltip content="编辑组织" placement="top" :show-after="350">
                                    <el-button link type="primary" size="small" :icon="Edit" @click="handleEditOrg(data.organid)" />
                                </el-tooltip>
                                <el-tooltip content="删除组织" placement="top" :show-after="350">
                                    <el-button link type="danger" size="small" :icon="Delete" @click="handleDeleteOrg(data)" />
                                </el-tooltip>
                            </div>
                        </div>
                    </template>
                </el-tree>
            </div>
        </aside>

        <!-- 右侧：组织概览 + 下属成员表 -->
        <section class="org-detail-panel">
            <!-- 顶部选中组织概览卡 -->
            <div class="org-summary-card">
                <template v-if="selectedOrg">
                    <div class="org-summary-card__head">
                        <div class="org-summary-card__title-wrap">
                            <span class="org-summary-card__title">{{ selectedOrg.organame }}</span>
                            <el-tag :type="selectedOrg.orgType === 'company' ? 'success' : 'info'" size="small" disable-transitions>
                                {{ selectedOrg.orgType === 'company' ? '法人公司' : '部门中心' }}
                            </el-tag>
                            <span class="org-summary-card__code">编码：{{ selectedOrg.orgcode }}</span>
                        </div>
                        <div class="org-summary-card__btns">
                            <el-button size="small" :icon="Plus" @click="handleAddOrg(selectedOrg.organid)">新增下级</el-button>
                            <el-button size="small" type="primary" plain :icon="Edit" @click="handleEditOrg(selectedOrg.organid)">编辑组织</el-button>
                        </div>
                    </div>
                    <div class="org-summary-card__meta">
                        <span class="meta-item">
                            <span class="meta-label">部门负责人：</span>
                            <el-tag v-if="selectedOrg.leaderUser" size="small" type="warning" effect="light">
                                {{ selectedOrg.leaderUser.name }} ({{ selectedOrg.leaderUser.username }})
                            </el-tag>
                            <span v-else class="meta-muted">未指定（可在下方列表设为负责人或编辑组织指定）</span>
                        </span>
                        <span v-if="selectedOrg.orgType === 'company'" class="meta-item">
                            <span class="meta-label">发票抬头：</span>
                            <span>{{ selectedOrg.legalEntityName || '未设置' }}</span>
                            <span class="meta-divider">|</span>
                            <span class="meta-label">税号：</span>
                            <span class="meta-mono">{{ selectedOrg.taxCode || '未设置' }}</span>
                        </span>
                        <span v-else class="meta-item meta-muted">
                            发票抬头与税号自动向上继承所属法人公司
                        </span>
                    </div>
                </template>
                <template v-else>
                    <div class="org-summary-card__head">
                        <div class="org-summary-card__title-wrap">
                            <span class="org-summary-card__title">全部组织成员</span>
                            <el-tag size="small" type="info" disable-transitions>全公司视图</el-tag>
                        </div>
                        <div class="org-summary-card__btns">
                            <el-button size="small" type="primary" plain :icon="Plus" @click="handleAddOrg(0)">新增顶级组织</el-button>
                        </div>
                    </div>
                    <div class="org-summary-card__meta meta-muted">
                        在左侧点击任意公司或部门节点，可按组织筛选成员并设置该组织的部门负责人。
                    </div>
                </template>
            </div>

            <!-- 下方：组织成员列表 -->
            <div class="org-member-table">
                <ProTable
                    ref="userTableRef"
                    :title="selectedOrg ? `${selectedOrg.organame} - 成员列表` : '全部组织成员列表'"
                    :columns="memberColumns"
                    :request-api="getMemberTableData"
                    :immediate="false"
                    row-key="id"
                    :border="true"
                >
                    <template #tableHeader>
                        <div class="member-toolbar">
                            <el-button type="primary" :icon="Plus" @click="handleAddUser">新增成员</el-button>
                            <div v-if="selectedOrgId !== null" class="member-toolbar__switch">
                                <el-switch
                                    v-model="includeChildren"
                                    inline-prompt
                                    active-text="含下级"
                                    inactive-text="仅直属"
                                    @change="handleIncludeChildrenChange"
                                />
                                <span class="member-toolbar__hint">
                                    {{ includeChildren ? '显示当前组织及全部下级部门成员' : '仅显示直属当前组织的成员' }}
                                </span>
                            </div>
                        </div>
                    </template>

                    <template #avatar="{ row }">
                        <div class="avatar-cell">
                            <el-image
                                v-if="row?.avatar?.filePath"
                                preview-teleported
                                class="user-table-avatar"
                                :src="formatAvatarUrl(row.avatar.filePath)"
                                :preview-src-list="[formatAvatarUrl(row.avatar.filePath)]"
                                fit="cover"
                            />
                            <el-avatar v-else :size="30" class="user-table-avatar-fallback">
                                {{ row?.name ? row.name.slice(0, 1) : row?.username ? row.username.slice(0, 1) : '用' }}
                            </el-avatar>
                        </div>
                    </template>

                    <template #organization="{ row }">
                        <el-tag v-if="row?.organization?.organame" size="small" type="info" effect="plain">
                            {{ row.organization.organame }}
                        </el-tag>
                        <span v-else class="meta-muted">未分配</span>
                    </template>

                    <template #roles="{ row }">
                        <div class="role-tags-cell">
                            <el-tag
                                v-if="selectedOrg && Number(selectedOrg.leaderUserId) === Number(row.id)"
                                size="small"
                                type="warning"
                                effect="dark"
                                round
                            >
                                本节点负责人
                            </el-tag>
                            <el-tag v-for="role in row.roles || []" :key="role.id" size="small" type="primary" effect="light" round>
                                {{ role.name }}
                            </el-tag>
                            <span v-if="!(row.roles && row.roles.length)" class="meta-muted">暂无角色</span>
                        </div>
                    </template>

                    <template #operation="{ row }">
                        <el-button link type="primary" @click="handleEditUser(row)">编辑</el-button>
                        <el-button
                            v-if="selectedOrg"
                            link
                            :type="Number(selectedOrg.leaderUserId) === Number(row.id) ? 'warning' : 'success'"
                            @click="handleToggleLeader(row)"
                        >
                            {{ Number(selectedOrg.leaderUserId) === Number(row.id) ? '取消负责人' : '设为负责人' }}
                        </el-button>
                        <el-button link type="danger" @click="handleDeleteUser(row)">删除</el-button>
                    </template>
                </ProTable>
            </div>
        </section>

        <!-- 新增 / 编辑组织弹窗 -->
        <ProDialog
            v-model="orgDialogVisible"
            :title="orgForm.organid ? '修改组织架构' : '新增组织架构'"
            sub-title="维护部门中心或法人公司主体、负责人及发票纳税信息"
            width="680px"
            :on-confirm="() => onSubmitOrg(orgFormRef)"
        >
            <el-form ref="orgFormRef" :model="orgForm" :rules="orgRules" label-width="110px">
                <el-form-item label="组织名称" prop="organame">
                    <el-input v-model="orgForm.organame" autocomplete="off" placeholder="请输入部门或公司名称" />
                </el-form-item>

                <el-form-item label="上级组织" prop="parentId">
                    <el-tree-select
                        v-model="orgForm.parentId"
                        node-key="organid"
                        :data="parentOrgSelectTree"
                        :props="orgSelectProps"
                        :default-expanded-keys="[0]"
                        check-strictly
                        :render-after-expand="true"
                        placeholder="请选择上级组织"
                        style="width: 100%"
                    />
                </el-form-item>

                <el-form-item prop="orgcode">
                    <template #label>
                        <el-tooltip content="组织的唯一业务编码" placement="top">
                            <el-icon class="label-info-icon"><InfoFilled /></el-icon>
                        </el-tooltip>
                        组织编码
                    </template>
                    <el-input v-model="orgForm.orgcode" placeholder="请输入唯一编码" clearable />
                </el-form-item>

                <el-form-item label="部门负责人" prop="leaderUserId">
                    <el-select
                        v-model="orgForm.leaderUserId"
                        filterable
                        clearable
                        placeholder="可选：指定该组织主管（用于后续审批流自动找人）"
                        style="width: 100%"
                    >
                        <el-option
                            v-for="u in allUserOptions"
                            :key="u.id"
                            :label="`${u.name} (${u.username})`"
                            :value="u.id"
                        />
                    </el-select>
                </el-form-item>

                <el-form-item label="组织类型" prop="orgType">
                    <el-radio-group v-model="orgForm.orgType">
                        <el-radio label="dept">部门 / 中心</el-radio>
                        <el-radio label="company">法人公司主体</el-radio>
                    </el-radio-group>
                    <div class="form-tip-text">
                        {{
                            orgForm.orgType === 'company'
                                ? '法人公司：需维护独立发票抬头与税号，报销审计将以此为核验标准'
                                : '部门中心：无需单独维护税号，员工报销时将自动向上追溯继承归属公司的抬头与税号'
                        }}
                    </div>
                </el-form-item>

                <template v-if="orgForm.orgType === 'company'">
                    <el-form-item prop="legalEntityName">
                        <template #label>
                            <el-tooltip content="企业法定全称，用于发票购买方抬头合规校验" placement="top">
                                <el-icon class="label-info-icon"><InfoFilled /></el-icon>
                            </el-tooltip>
                            发票抬头
                        </template>
                        <el-input v-model="orgForm.legalEntityName" placeholder="例如：北京某某数字科技有限公司" clearable />
                    </el-form-item>

                    <el-form-item prop="taxCode">
                        <template #label>
                            <el-tooltip content="18位统一社会信用代码，用于发票购买方纳税人识别号校验" placement="top">
                                <el-icon class="label-info-icon"><InfoFilled /></el-icon>
                            </el-tooltip>
                            纳税人税号
                        </template>
                        <el-input v-model="orgForm.taxCode" placeholder="例如：91110108MA01XXXXXX" clearable maxlength="20" />
                    </el-form-item>
                </template>
            </el-form>
        </ProDialog>

        <!-- 新增 / 编辑成员弹窗（支持直接调整角色与所属组织） -->
        <ProDialog
            v-model="userDialogVisible"
            :title="userForm.id ? '编辑组织成员' : '新增组织成员'"
            sub-title="配置员工登录账号、角色范围与所属组织机构"
            width="580px"
            :on-confirm="() => onSubmitUser(userFormRef)"
        >
            <el-form ref="userFormRef" :model="userForm" :rules="userRules" label-width="100px">
                <el-form-item label="账号" prop="username">
                    <el-input v-model="userForm.username" placeholder="请输入用户账号" />
                </el-form-item>
                <el-form-item label="姓名" prop="name">
                    <el-input v-model="userForm.name" placeholder="请输入真实姓名" />
                </el-form-item>
                <el-form-item label="邮箱" prop="email">
                    <el-input v-model="userForm.email" placeholder="请输入企业邮箱" />
                </el-form-item>
                <el-form-item label="所属角色" prop="roleIds">
                    <el-select v-model="userForm.roleIds" multiple placeholder="请选择角色" style="width: 100%">
                        <el-option v-for="item in roleList" :key="item.id" :label="item.name" :value="item.id" />
                    </el-select>
                </el-form-item>
                <el-form-item label="所属组织" prop="organid">
                    <el-tree-select
                        v-model="userForm.organid"
                        node-key="organid"
                        :data="treeData"
                        :props="orgSelectProps"
                        default-expand-all
                        check-strictly
                        :render-after-expand="true"
                        placeholder="请选择所属组织"
                        style="width: 100%"
                    />
                </el-form-item>
            </el-form>
        </ProDialog>
    </div>
</template>

<script setup>
import { ref, reactive, computed, watch, nextTick, onMounted } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { Plus, Edit, Delete, Search, OfficeBuilding, FolderOpened, UserFilled, InfoFilled } from '@element-plus/icons-vue';
import {
    getOrganizationList,
    addOrganization,
    updateOrganization,
    deleteOrganization,
    getOrganizationDetail,
} from '@/api/organization';
import { getUserList, getAllUsers, addUser, updateUser, deleteUser, getUserDetail } from '@/api/user';
import { getRoleList } from '@/api/role';

const imgBaseUrl = import.meta.env.VITE_STATIC_URL || '';

// ================= 左侧组织树状态 =================
const orgTreeRef = ref(null);
const treeLoading = ref(false);
const treeFilterText = ref('');
const treeData = ref([]);
const selectedOrgId = ref(null);
const includeChildren = ref(true);

const treeProps = { children: 'children', label: 'organame' };
const orgSelectProps = { children: 'children', label: 'organame', value: 'organid', disabled: 'disabled' };

const findNodeInTree = (nodes, targetId) => {
    for (const node of nodes || []) {
        if (Number(node.organid) === Number(targetId)) return node;
        if (node.children?.length) {
            const found = findNodeInTree(node.children, targetId);
            if (found) return found;
        }
    }
    return null;
};

const selectedOrg = computed(() => {
    if (selectedOrgId.value === null) return null;
    return findNodeInTree(treeData.value, selectedOrgId.value);
});

watch(treeFilterText, val => {
    orgTreeRef.value?.filter(val);
});

const filterOrgNode = (value, data) => {
    if (!value) return true;
    const kw = value.trim().toLowerCase();
    return (
        String(data.organame || '').toLowerCase().includes(kw) ||
        String(data.orgcode || '').toLowerCase().includes(kw)
    );
};

// 给上级组织树下拉禁用当前正在编辑的节点及其子孙，避免循环引用
const markDisabledSelfBranch = (nodes, editingId) => {
    return (nodes || []).map(item => {
        const isSelf = editingId && Number(item.organid) === Number(editingId);
        return {
            ...item,
            disabled: Boolean(isSelf),
            children: item.children?.length ? markDisabledSelfBranch(item.children, isSelf ? item.organid : editingId) : [],
        };
    });
};

const parentOrgSelectTree = computed(() => [
    {
        parentId: null,
        organame: '顶级组织',
        organid: 0,
        children: markDisabledSelfBranch(treeData.value, orgForm.organid),
    },
]);

// ================= 下拉选项基础数据（角色 + 候选负责人） =================
const roleList = ref([]);
const allUserOptions = ref([]);

const loadDictionaries = async () => {
    try {
        const [rolesRes, usersRes] = await Promise.all([getRoleList(), getAllUsers()]);
        roleList.value = rolesRes?.data || [];
        allUserOptions.value = usersRes?.data || [];
    } catch (err) {
        console.error('加载角色或人员字典失败:', err);
    }
};

// ================= 加载与切换组织树 =================
const loadOrgTree = async (preferOrgId) => {
    treeLoading.value = true;
    try {
        const res = await getOrganizationList();
        const list = res?.data || [];
        treeData.value = list;

        if (preferOrgId !== undefined) {
            selectedOrgId.value = preferOrgId !== null && findNodeInTree(list, preferOrgId) ? preferOrgId : list[0]?.organid ?? null;
        } else if (selectedOrgId.value !== null && !findNodeInTree(list, selectedOrgId.value)) {
            selectedOrgId.value = list[0]?.organid ?? null;
        } else if (selectedOrgId.value === null && list.length > 0) {
            // 首次进入默认选中根节点（配合 includeChildren=true 可直接浏览全部成员）
            selectedOrgId.value = list[0].organid;
        }

        await nextTick();
        orgTreeRef.value?.setCurrentKey(selectedOrgId.value);
    } finally {
        treeLoading.value = false;
    }
};

const handleOrgNodeClick = (data) => {
    selectedOrgId.value = data.organid;
    userTableRef.value?.search();
};

const handleSelectAllOrgs = () => {
    selectedOrgId.value = null;
    orgTreeRef.value?.setCurrentKey(null);
    userTableRef.value?.search();
};

const handleIncludeChildrenChange = () => {
    userTableRef.value?.search();
};

// ================= 右侧成员 ProTable =================
const userTableRef = ref(null);

const memberColumns = [
    { type: 'index', label: '#', width: 55, align: 'center' },
    {
        prop: 'username',
        label: '账号',
        minWidth: 120,
        search: { el: 'input', order: 1, props: { placeholder: '按账号搜索' } },
    },
    {
        prop: 'name',
        label: '姓名',
        minWidth: 120,
        search: { el: 'input', order: 2, props: { placeholder: '按姓名搜索' } },
    },
    { prop: 'avatar', label: '头像', width: 70, align: 'center' },
    { prop: 'organization', label: '所属组织', minWidth: 140, align: 'center' },
    { prop: 'roles', label: '角色权限', minWidth: 180, align: 'center' },
    { prop: 'email', label: '邮箱', minWidth: 180 },
    { prop: 'operation', label: '操作', width: 210, fixed: 'right', align: 'center' },
];

const getMemberTableData = async (params) => {
    try {
        const query = {
            page: params.pageNum,
            pageSize: params.pageSize,
            ...params,
        };
        if (selectedOrgId.value !== null && selectedOrgId.value !== undefined) {
            query.organid = selectedOrgId.value;
            query.includeChildren = includeChildren.value;
        }
        Object.keys(query).forEach(key => {
            if (query[key] === '' || query[key] === undefined || query[key] === null) {
                delete query[key];
            }
        });
        const res = await getUserList(query);
        return {
            data: {
                list: res?.data?.data || [],
                total: res?.data?.total || 0,
            },
        };
    } catch (error) {
        console.error('获取组织成员失败:', error);
        return { data: { list: [], total: 0 } };
    }
};

const formatAvatarUrl = (path) => {
    if (!path) return '';
    if (path.startsWith('http://') || path.startsWith('https://')) return path;
    return `${imgBaseUrl}${path.replace(/^[/\\]+/, '').replace(/\\/g, '/')}`;
};

// ================= 组织弹窗：新增 / 编辑 / 删除 / 设为负责人 =================
const orgDialogVisible = ref(false);
const orgFormRef = ref(null);

const orgFormTemplate = {
    organid: undefined,
    organame: '',
    parentId: 0,
    orgcode: '',
    orgType: 'dept',
    leaderUserId: null,
    legalEntityName: '',
    taxCode: '',
};
const orgForm = reactive({ ...orgFormTemplate });

const orgRules = {
    organame: [{ required: true, message: '请输入组织名称', trigger: 'blur' }],
    orgcode: [{ required: true, message: '请输入组织编码', trigger: 'blur' }],
    legalEntityName: [
        {
            validator: (rule, value, callback) => {
                if (orgForm.orgType === 'company' && (!value || !value.trim())) {
                    return callback(new Error('法人公司必须填写发票抬头（法定全称）'));
                }
                callback();
            },
            trigger: 'blur',
        },
    ],
    taxCode: [
        {
            validator: (rule, value, callback) => {
                if (orgForm.orgType === 'company') {
                    if (!value || !value.trim()) {
                        return callback(new Error('法人公司必须填写纳税人识别号'));
                    }
                    if (!/^[0-9A-HJ-NPQRTUWXY]{18}$/.test(value.trim())) {
                        return callback(new Error('请输入18位合规统一社会信用代码'));
                    }
                }
                callback();
            },
            trigger: 'blur',
        },
    ],
};

const resetOrgForm = () => {
    Object.assign(orgForm, { ...orgFormTemplate });
    orgFormRef.value?.clearValidate();
};

const handleAddOrg = (parentId = 0) => {
    resetOrgForm();
    orgForm.parentId = parentId || 0;
    orgDialogVisible.value = true;
};

const handleEditOrg = async (organid) => {
    resetOrgForm();
    orgDialogVisible.value = true;
    try {
        const res = await getOrganizationDetail({ id: organid });
        const detail = res?.data || {};
        Object.assign(orgForm, {
            ...orgFormTemplate,
            ...detail,
            parentId: detail.parentId || 0,
            orgType: detail.orgType || 'dept',
            leaderUserId: detail.leaderUserId || null,
        });
    } catch (err) {
        console.error('获取组织详情失败:', err);
        ElMessage.error('获取组织详情失败');
    }
};

const onSubmitOrg = async (formEl) => {
    if (!formEl) return false;
    const valid = await formEl.validate().catch(() => false);
    if (!valid) return false;

    const payload = { ...orgForm };
    payload.parentId = payload.parentId === 0 || !payload.parentId ? null : payload.parentId;
    payload.leaderUserId = payload.leaderUserId || null;
    if (payload.orgType !== 'company') {
        payload.legalEntityName = payload.legalEntityName || null;
        payload.taxCode = payload.taxCode || null;
    } else {
        payload.legalEntityName = payload.legalEntityName?.trim() || null;
        payload.taxCode = payload.taxCode?.trim() || null;
    }

    try {
        if (orgForm.organid) {
            const res = await updateOrganization(payload);
            ElMessage.success(res?.message || '修改组织成功');
            await loadOrgTree(orgForm.organid);
        } else {
            delete payload.organid;
            const res = await addOrganization(payload);
            ElMessage.success(res?.message || '新增组织成功');
            const createdId = res?.data?.organid;
            await loadOrgTree(createdId ?? selectedOrgId.value);
        }
        userTableRef.value?.getTableList();
    } catch (err) {
        console.error('保存组织失败:', err);
        return false;
    }
};

const handleDeleteOrg = async (nodeData) => {
    try {
        await ElMessageBox.confirm(
            `确定删除组织「${nodeData.organame}」吗？若包含下级子组织将一并删除！`,
            '删除确认',
            { type: 'warning' },
        );
        const res = await deleteOrganization({ id: nodeData.organid });
        ElMessage.success(res?.message || '删除成功');
        const nextPrefer = Number(selectedOrgId.value) === Number(nodeData.organid) ? undefined : selectedOrgId.value;
        await loadOrgTree(nextPrefer);
        userTableRef.value?.search();
    } catch {
        // 取消或报错由拦截器提示
    }
};

const handleToggleLeader = async (row) => {
    if (!selectedOrg.value) return;
    const isCurrentLeader = Number(selectedOrg.value.leaderUserId) === Number(row.id);
    const nextLeaderId = isCurrentLeader ? null : row.id;
    try {
        await updateOrganization({
            organid: selectedOrg.value.organid,
            leaderUserId: nextLeaderId,
        });
        ElMessage.success(isCurrentLeader ? '已取消该组织的负责人' : `已将「${row.name}」设为「${selectedOrg.value.organame}」负责人`);
        await loadOrgTree(selectedOrg.value.organid);
    } catch (err) {
        console.error('设置部门负责人失败:', err);
    }
};

// ================= 右侧成员弹窗：新增 / 编辑 / 删除 =================
const userDialogVisible = ref(false);
const userFormRef = ref(null);

const userFormTemplate = {
    id: undefined,
    username: '',
    name: '',
    email: '',
    roleIds: [],
    organid: null,
};
const userForm = reactive({ ...userFormTemplate });

const userRules = {
    username: [
        { required: true, message: '请输入账号', trigger: 'blur' },
        { min: 3, message: '账号长度至少为 3 个字符', trigger: 'blur' },
    ],
    name: [{ required: true, message: '请输入姓名', trigger: 'blur' }],
    email: [
        { required: true, message: '请输入邮箱', trigger: 'blur' },
        { type: 'email', message: '请输入正确的邮箱地址', trigger: ['blur', 'change'] },
    ],
    roleIds: [{ required: true, message: '请至少选择一个角色', trigger: 'change' }],
    organid: [{ required: true, message: '请选择所属组织', trigger: 'change' }],
};

const resetUserForm = () => {
    Object.assign(userForm, { ...userFormTemplate, roleIds: [] });
    userFormRef.value?.clearValidate();
};

const handleAddUser = () => {
    resetUserForm();
    userForm.organid = selectedOrgId.value || treeData.value[0]?.organid || null;
    userDialogVisible.value = true;
};

const handleEditUser = async (row) => {
    resetUserForm();
    userDialogVisible.value = true;
    try {
        const res = await getUserDetail({ id: row.id });
        const detail = res?.data || {};
        Object.assign(userForm, {
            id: detail.id,
            username: detail.username || '',
            name: detail.name || '',
            email: detail.email || '',
            roleIds: detail.roleIds || [],
            organid: detail.organid || null,
        });
    } catch (err) {
        console.error('获取成员详情失败:', err);
        ElMessage.error('获取成员详情失败');
    }
};

const onSubmitUser = async (formEl) => {
    if (!formEl) return false;
    const valid = await formEl.validate().catch(() => false);
    if (!valid) return false;

    try {
        const isEdit = Boolean(userForm.id);
        const payload = { ...userForm };
        if (!isEdit) delete payload.id;
        const res = await (isEdit ? updateUser(payload) : addUser(payload));
        ElMessage.success(res?.message || (isEdit ? '修改成员成功' : '新增成员成功'));
        await loadDictionaries();
        await loadOrgTree(selectedOrgId.value);
        userTableRef.value?.getTableList();
    } catch (err) {
        console.error('保存成员失败:', err);
        return false;
    }
};

const handleDeleteUser = (row) => {
    ElMessageBox.confirm(`确定要删除成员「${row.name || row.username}」吗?`, '提示', {
        type: 'warning',
    })
        .then(async () => {
            const res = await deleteUser({ id: row.id });
            ElMessage.success(res?.message || '删除成功');
            await loadDictionaries();
            await loadOrgTree(selectedOrgId.value);
            userTableRef.value?.getTableList();
        })
        .catch(() => {});
};

// ================= 初始化 =================
onMounted(async () => {
    await Promise.all([loadDictionaries(), loadOrgTree()]);
    userTableRef.value?.search();
});
</script>

<style scoped>
.org-workbench {
    width: 100%;
    height: 100%;
    display: flex;
    gap: 14px;
    overflow: hidden;
    box-sizing: border-box;
}

.org-tree-panel {
    width: 310px;
    flex-shrink: 0;
    height: 100%;
    display: flex;
    flex-direction: column;
    padding: 14px;
    background-color: var(--el-bg-color-overlay);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 8px;
    box-sizing: border-box;
    overflow: hidden;
}

.org-tree-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;
}

.org-tree-title {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 15px;
    font-weight: 600;
    color: var(--el-text-color-primary);
}

.org-tree-search {
    margin-bottom: 10px;
}

.org-all-node {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 10px;
    margin-bottom: 8px;
    border-radius: 6px;
    cursor: pointer;
    font-size: 13px;
    color: var(--el-text-color-regular);
    background-color: var(--el-fill-color-lighter);
    transition: background-color 0.2s, color 0.2s;
}

.org-all-node:hover {
    background-color: var(--el-fill-color);
}

.org-all-node.is-active {
    background-color: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
    font-weight: 600;
}

.org-all-node__left {
    display: flex;
    align-items: center;
    gap: 6px;
}

.org-all-node__tip {
    font-size: 12px;
    color: var(--el-text-color-secondary);
}

.org-tree-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
}

.org-tree-node {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-right: 4px;
    gap: 6px;
}

.org-tree-node__main {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 6px;
}

.org-tree-node__icon {
    flex-shrink: 0;
    font-size: 14px;
    color: var(--el-text-color-secondary);
}

.org-tree-node__icon.is-company {
    color: var(--el-color-success);
}

.org-tree-node__label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 13px;
}

.org-tree-node__leader {
    flex-shrink: 0;
    transform: scale(0.9);
}

.org-tree-node__actions {
    flex-shrink: 0;
    display: none;
    align-items: center;
}

:deep(.el-tree-node__content) {
    height: 34px;
    border-radius: 6px;
    margin-bottom: 2px;
}

:deep(.el-tree-node__content:hover .org-tree-node__actions) {
    display: flex;
}

.org-detail-panel {
    flex: 1;
    min-width: 0;
    height: 100%;
    display: flex;
    flex-direction: column;
    gap: 12px;
    overflow: hidden;
}

.org-summary-card {
    flex-shrink: 0;
    padding: 14px 16px;
    background-color: var(--el-bg-color-overlay);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 8px;
}

.org-summary-card__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 8px;
}

.org-summary-card__title-wrap {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
}

.org-summary-card__title {
    font-size: 16px;
    font-weight: 600;
    color: var(--el-text-color-primary);
}

.org-summary-card__code {
    font-size: 12px;
    color: var(--el-text-color-secondary);
}

.org-summary-card__btns {
    display: flex;
    align-items: center;
    gap: 8px;
}

.org-summary-card__meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 16px;
    font-size: 13px;
    color: var(--el-text-color-regular);
}

.meta-item {
    display: inline-flex;
    align-items: center;
    gap: 4px;
}

.meta-label {
    color: var(--el-text-color-secondary);
}

.meta-divider {
    margin: 0 8px;
    color: var(--el-border-color);
}

.meta-mono {
    font-family: monospace;
}

.meta-muted {
    font-size: 12px;
    color: var(--el-text-color-secondary);
}

.org-member-table {
    flex: 1;
    min-height: 0;
    overflow: hidden;
}

.member-toolbar {
    display: flex;
    align-items: center;
    gap: 16px;
    flex-wrap: wrap;
}

.member-toolbar__switch {
    display: inline-flex;
    align-items: center;
    gap: 8px;
}

.member-toolbar__hint {
    font-size: 12px;
    color: var(--el-text-color-secondary);
}

.avatar-cell {
    display: flex;
    justify-content: center;
    align-items: center;
}

.user-table-avatar {
    width: 30px;
    height: 30px;
    border-radius: 50%;
}

.user-table-avatar-fallback {
    background-color: var(--el-color-primary);
    color: #fff;
    font-size: 12px;
}

.role-tags-cell {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 4px;
}

.label-info-icon {
    margin-right: 4px;
    cursor: pointer;
    vertical-align: middle;
}

.form-tip-text {
    width: 100%;
    font-size: 12px;
    color: var(--el-text-color-secondary);
    margin-top: 4px;
    line-height: 1.4;
}
</style>
