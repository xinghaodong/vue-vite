<template>
    <ProDialog
        v-model="visible"
        :title="resolvedTitle"
        :sub-title="subTitle"
        width="680px"
        :on-confirm="handleConfirm"
    >
        <el-form :model="form" :label-width="labelWidth" :rules="rules" ref="ruleFormRef">
            <el-row :gutter="12">
                <el-col :xs="24" :sm="24" :md="24" :lg="24" :xl="24">
                    <el-form-item label="菜单名称" prop="name">
                        <el-input v-model="form.name" autocomplete="off" placeholder="请输入菜单名称" />
                    </el-form-item>
                </el-col>
                <el-col :xs="24" :sm="24" :md="24" :lg="24" :xl="24">
                    <el-form-item label="上级菜单" prop="parentId">
                        <el-tree-select
                            v-model="form.parentId"
                            node-key="id"
                            :data="resolvedTreeData"
                            :props="treeProps"
                            :default-expanded-keys="[0]"
                            check-strictly
                            :render-after-expand="false"
                            placeholder="请选择上级菜单"
                            style="width: 100%"
                        />
                    </el-form-item>
                </el-col>
                <el-col :xs="24" :sm="12" :md="12" :lg="12" :xl="12">
                    <el-form-item label="资源类型" prop="menutype">
                        <el-radio-group v-model="form.menutype">
                            <el-radio :value="'1'" border>菜单</el-radio>
                            <el-radio :value="'2'" border>按钮</el-radio>
                        </el-radio-group>
                    </el-form-item>
                </el-col>
                <el-col :xs="24" :sm="12" :md="12" :lg="12" :xl="12">
                    <el-form-item label="是否全屏" prop="isscreen">
                        <template #label>
                            <el-tooltip content="选择是的话打开此页面会去掉左侧菜单和头部，只展示该菜单内容" placement="top">
                                <el-icon class="iconsStyle"><InfoFilled /></el-icon>
                            </el-tooltip>
                            是否全屏
                        </template>
                        <el-radio-group v-model="form.isscreen">
                            <el-radio value="2" border>是</el-radio>
                            <el-radio value="1" border>否</el-radio>
                        </el-radio-group>
                    </el-form-item>
                </el-col>
                <el-col :xs="24" :sm="12" :md="12" :lg="12" :xl="12">
                    <el-form-item label="资源序号" prop="sorts">
                        <el-input-number v-model="form.sorts" :min="0" placeholder="请输入" />
                    </el-form-item>
                </el-col>
                <el-col :xs="24" :sm="12" :md="12" :lg="12" :xl="12">
                    <el-form-item label="是否缓存" prop="keepalive">
                        <el-radio-group v-model="form.keepalive">
                            <el-radio :value="'1'" border>是</el-radio>
                            <el-radio :value="'0'" border>否</el-radio>
                        </el-radio-group>
                    </el-form-item>
                </el-col>

                <el-col :xs="24" :sm="24" :md="24" :lg="24" :xl="24">
                    <el-form-item prop="code">
                        <template #label>
                            <el-tooltip content="资源的唯一编码，菜单的是组件名称" placement="top">
                                <el-icon class="iconsStyle"><InfoFilled /></el-icon>
                            </el-tooltip>
                            资源编码
                        </template>
                        <el-input v-model="form.code" placeholder="请输入" clearable />
                    </el-form-item>
                </el-col>
                <el-col :xs="24" :sm="24" :md="24" :lg="24" :xl="24">
                    <el-form-item prop="url">
                        <template #label>
                            <el-tooltip content="访问的路由地址，如：`/user`，如外网地址需内链访问则以`http(s)://`开头" placement="top">
                                <el-icon class="iconsStyle"><InfoFilled /></el-icon>
                            </el-tooltip>
                            路由路径
                        </template>
                        <el-input v-model="form.url" placeholder="请输入" />
                    </el-form-item>
                </el-col>
                <el-col :xs="24" :sm="24" :md="24" :lg="24" :xl="24">
                    <el-form-item prop="component">
                        <template #label>
                            <el-tooltip content="pages下组件位置" placement="top">
                                <el-icon class="iconsStyle"><InfoFilled /></el-icon>
                            </el-tooltip>
                            组件位置
                        </template>
                        <el-input v-model="form.component" placeholder="请输入" />
                    </el-form-item>
                </el-col>
                <el-col :xs="24" :sm="24" :md="24" :lg="24" :xl="24">
                    <el-form-item prop="perms">
                        <template #label>
                            <el-tooltip content="权限唯一标识，如：`user:add`，模块名：功能名" placement="top">
                                <el-icon class="iconsStyle"><InfoFilled /></el-icon>
                            </el-tooltip>
                            权限标识
                        </template>
                        <el-input v-model="form.perms" placeholder="请输入" />
                    </el-form-item>
                </el-col>
                <el-col :xs="24" :sm="24" :md="24" :lg="24" :xl="24">
                    <el-form-item label="资源角色" prop="roleIds">
                        <el-select
                            v-model="form.roleIds"
                            multiple
                            collapse-tags
                            collapse-tags-tooltip
                            placeholder="请选择可访问该菜单的角色（超级管理员默认可见全部）"
                            style="width: 100%"
                        >
                            <el-option v-for="item in resolvedRoleList" :key="item.id" :label="item.name" :value="item.id" />
                        </el-select>
                    </el-form-item>
                </el-col>
                <el-col :xs="24" :sm="24" :md="24" :lg="24" :xl="24">
                    <el-form-item label="菜单图标" prop="icon">
                        <el-popover
                            ref="iconListPopover"
                            :width="500"
                            popper-class="mod-menu__icon-popover"
                            placement="top-start"
                            trigger="click"
                            popper-style="height: 350px;"
                            :visible="iconPopoverVisible"
                            @before-leave="iconPopoverVisible = false"
                        >
                            <div class="popover-title">请选择图标</div>
                            <el-scrollbar style="height: 85%" wrap-style="overflow-x:hidden;">
                                <div class="mod-menu__icon-list">
                                    <el-button
                                        v-for="(item, index) in iconList"
                                        :key="index"
                                        class="buttonP"
                                        style="font-size: 16px"
                                        @click="iconActiveHandle(item.value)"
                                        :class="{ 'is-active': item.value === form.icon }"
                                    >
                                        <el-icon>
                                            <component :is="item.value" />
                                        </el-icon>
                                    </el-button>
                                </div>
                            </el-scrollbar>
                            <template #reference>
                                <el-input
                                    v-model="form.icon"
                                    @click="iconPopoverVisible = true"
                                    :readonly="true"
                                    placeholder="请选择菜单图标"
                                >
                                    <template #prepend>
                                        <el-icon v-if="form.icon" class="tooltip-icon">
                                            <component :is="form.icon" />
                                        </el-icon>
                                    </template>
                                </el-input>
                            </template>
                        </el-popover>
                    </el-form-item>
                </el-col>
            </el-row>
        </el-form>
    </ProDialog>
</template>

<script setup>
import { ref, reactive, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue';
import * as ElementPlusIconsVue from '@element-plus/icons-vue';
import { InfoFilled } from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus';
import { getMenuList as fetchMenuList, addMenu, updateMenu } from '@/api/menu';
import { getRoleList } from '@/api/role';

defineOptions({
    name: 'MenuFormDialog',
});

const props = defineProps({
    modelValue: {
        type: Boolean,
        default: false,
    },
    title: {
        type: String,
        default: '',
    },
    subTitle: {
        type: String,
        default: '',
    },
    initialData: {
        type: Object,
        default: () => ({}),
    },
    treeData: {
        type: Array,
        default: null,
    },
    roleList: {
        type: Array,
        default: null,
    },
});

const emit = defineEmits(['update:modelValue', 'success']);

const visible = computed({
    get: () => props.modelValue,
    set: val => emit('update:modelValue', val),
});

const DEFAULT_FORM = {
    id: undefined,
    name: '',
    parentId: 0,
    url: '',
    component: '',
    sorts: 1,
    keepalive: '1',
    icon: '',
    menutype: '1',
    perms: '',
    code: '',
    roleIds: [],
    isscreen: '1',
    vuepage: '1',
};

const labelWidth = '100px';
const ruleFormRef = ref(null);
const iconPopoverVisible = ref(false);
const localTreeData = ref([]);
const localRoleList = ref([]);

const form = reactive({ ...DEFAULT_FORM });

const resolvedTitle = computed(() => {
    if (props.title) return props.title;
    return form.id ? '修改菜单' : '新增菜单';
});

const resolvedTreeData = computed(() => {
    if (Array.isArray(props.treeData) && props.treeData.length > 0) return props.treeData;
    return localTreeData.value;
});

const resolvedRoleList = computed(() => {
    if (Array.isArray(props.roleList) && props.roleList.length > 0) return props.roleList;
    return localRoleList.value;
});

const treeProps = {
    children: 'children',
    label: 'name',
};

const rules = {
    name: [{ required: true, message: '请输入菜单名字', trigger: 'blur' }],
    parentId: [{ required: false, message: '请选择上级菜单', trigger: 'change' }],
    url: [{ required: false, message: '请输入菜单地址', trigger: 'blur' }],
    code: [{ required: true, message: '请输入菜单编码', trigger: 'blur' }],
    sorts: [{ required: true, message: '请输入菜单序号', trigger: 'blur' }],
    menutype: [{ required: true, message: '请选择菜单类型', trigger: ['change', 'blur'] }],
};

const iconList = Object.keys(ElementPlusIconsVue).map(item => ({ value: item }));

const buildMenuTree = list => [
    {
        parentId: '',
        name: '顶级菜单',
        id: 0,
        children: Array.isArray(list) ? list : [],
    },
];

const ensureOptionsLoaded = async () => {
    const tasks = [];
    if (!Array.isArray(props.treeData) || props.treeData.length === 0) {
        tasks.push(
            fetchMenuList()
                .then(res => {
                    localTreeData.value = buildMenuTree(res?.data || []);
                })
                .catch(() => {
                    localTreeData.value = buildMenuTree([]);
                })
        );
    }
    if (!Array.isArray(props.roleList) || props.roleList.length === 0) {
        tasks.push(
            getRoleList()
                .then(res => {
                    localRoleList.value = res?.data || [];
                })
                .catch(() => {
                    localRoleList.value = [];
                })
        );
    }
    if (tasks.length > 0) {
        await Promise.all(tasks);
    }
};

const syncFormFromInitialData = async () => {
    const incoming = props.initialData && typeof props.initialData === 'object' ? props.initialData : {};
    Object.assign(form, DEFAULT_FORM, {
        ...incoming,
        parentId: incoming.parentId === null || incoming.parentId === undefined || incoming.parentId === '' ? 0 : incoming.parentId,
        roleIds: Array.isArray(incoming.roleIds) ? [...incoming.roleIds] : [],
        menutype: incoming.menutype ? String(incoming.menutype) : '1',
        keepalive: incoming.keepalive ? String(incoming.keepalive) : '1',
        isscreen: incoming.isscreen ? String(incoming.isscreen) : '1',
        vuepage: incoming.vuepage ? String(incoming.vuepage) : '1',
        sorts: incoming.sorts !== undefined && incoming.sorts !== null ? Number(incoming.sorts) : 1,
    });
    await nextTick();
    ruleFormRef.value?.clearValidate();
};

watch(
    () => props.modelValue,
    async isOpen => {
        if (isOpen) {
            iconPopoverVisible.value = false;
            await Promise.all([syncFormFromInitialData(), ensureOptionsLoaded()]);
        } else {
            iconPopoverVisible.value = false;
        }
    }
);

watch(
    () => props.initialData,
    () => {
        if (props.modelValue) {
            syncFormFromInitialData();
        }
    },
    { deep: true }
);

const iconActiveHandle = iconValue => {
    iconPopoverVisible.value = false;
    form.icon = iconValue;
};

const handleClickOutside = event => {
    const popoverEl = document.querySelector('.mod-menu__icon-popover');
    if (popoverEl && !popoverEl.contains(event.target)) {
        iconPopoverVisible.value = false;
    }
};

onMounted(() => {
    document.addEventListener('mousedown', handleClickOutside);
});

onBeforeUnmount(() => {
    document.removeEventListener('mousedown', handleClickOutside);
});

const handleConfirm = async () => {
    if (!ruleFormRef.value) return false;
    const valid = await ruleFormRef.value.validate().catch(() => false);
    if (!valid) return false;

    try {
        const payload = {
            ...form,
            parentId: form.parentId === 0 || form.parentId === '' ? null : form.parentId,
        };
        const isEdit = Boolean(payload.id);
        const api = isEdit ? updateMenu : addMenu;
        const res = await api(payload);
        if (res?.code !== undefined && res.code !== 200) {
            ElMessage.error(res?.message || '保存菜单失败');
            return false;
        }
        ElMessage.success(res?.message || (isEdit ? '菜单修改成功' : '菜单创建成功'));
        emit('success', { response: res, form: payload, isEdit });
        return true;
    } catch (err) {
        console.error('保存菜单异常:', err);
        return false;
    }
};
</script>

<style scoped>
.iconsStyle {
    top: 9px;
    right: 3px;
    cursor: pointer;
}

.mod-menu__icon-list {
    overflow: auto;
    height: 100%;
}

.buttonP {
    margin-left: 10px !important;
    margin-bottom: 10px !important;
}

.popover-title {
    margin-bottom: 12px;
    font-size: 14px;
    padding-left: 9px;
    color: var(--el-text-color-primary);
}
</style>
