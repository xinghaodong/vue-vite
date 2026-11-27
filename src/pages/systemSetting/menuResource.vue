<template>
    <div class="menu-resource-container">
        <!-- 接入大厂级超级表格 ProTable (仅展开顶级菜单) -->
        <ProTable
            ref="proTableRef"
            title="菜单与权限资源管理"
            :columns="columns"
            :request-api="getMenuList"
            row-key="id"
            :pagination="false"
            :is-show-search="false"
            :border="true"
            :expand-row-keys="expandRowKeys"
        >
            <!-- 头部操作按钮区域 -->
            <template #tableHeader>
                <el-button v-has-permi="['menu:add']" type="primary" :icon="Plus" @click="add">
                    新增菜单
                </el-button>
                <el-button type="primary" plain :icon="Sort" @click="handleSort()">
                    一级资源排序
                </el-button>
                <span v-if="aimessage" class="ml-2 text-sm text-gray-500">{{ aimessage }}</span>
            </template>

            <!-- 操作列插槽 (使用具名插槽支持业务判断与权限指令，移除写死的 size 以联动全局尺寸) -->
            <template #operation="{ row }">
                <el-button
                    v-has-permi="['menu:add']"
                    v-if="row.id"
                    type="primary"
                    link
                    @click="handleEdit(row)"
                >
                    编辑
                </el-button>
                <el-button
                    v-has-permi="['menu:add']"
                    v-if="row.id"
                    type="danger"
                    link
                    @click="handleDelete(row.id)"
                >
                    删除
                </el-button>
                <el-button
                    link
                    type="primary"
                    v-show="row.children && row.id != 0"
                    @click.stop="handleSort(row.id)"
                >
                    子资源排序
                </el-button>
            </template>
        </ProTable>

        <MenuFormDialog
            v-model="dialogVisible"
            :initial-data="menuFormInitialData"
            :tree-data="treeData"
            :role-list="roleList"
            @success="getTreeData"
        />

        <ProDialog
            v-model="dialogSortTree"
            title="资源排序"
            sub-title="拖拽行可调整资源上下层级与展示顺序"
            width="820px"
            :on-confirm="submitSort"
        >
            <el-table :data="tableData" ref="sortTableRef" border style="width: 100%" row-key="id">
                <el-table-column prop="name" width="200px" label="名称"></el-table-column>
                <el-table-column prop="url" label="地址"></el-table-column>
                <el-table-column prop="code" label="code"></el-table-column>
                <el-table-column label="资源类型">
                    <template #default="{ row }">
                        <el-tag v-if="row.menutype == '1'" type="success">菜单</el-tag>
                        <el-tag v-if="row.menutype == '2'">按钮</el-tag>
                    </template>
                </el-table-column>
            </el-table>
        </ProDialog>
    </div>
</template>

<script setup>
defineOptions({
    name: 'resourceManagement',
});
import { ref, onMounted, nextTick } from 'vue';
import { Plus, Sort } from '@element-plus/icons-vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import useUserInfoStore from '@/stores/user'; //引入仓库
import { storeToRefs } from 'pinia'; //引入pinia转换
import Sortable from 'sortablejs';
import MenuFormDialog from './components/MenuFormDialog.vue';
import {
    getMenuList as fetchMenuList,
    deleteMenu,
    getMenuDetail,
    getMenusByPid,
    saveMenuSort,
} from '@/api/menu';
import { getRoleList } from '@/api/role';
const dialogVisible = ref(false);
const menuFormInitialData = ref({});
const userInfoStore = useUserInfoStore();

const { userInfo } = storeToRefs(userInfoStore); // 响应式
const proTableRef = ref(null);
const expandRowKeys = ref([]);
const sortTableRef = ref(null);
const aimessage = ref('');

// ProTable 列配置
const columns = [
    {
        prop: 'name',
        label: '菜单名称',
        minWidth: 180,
        align: 'left'
    },
    {
        prop: 'url',
        label: '路由地址',
        minWidth: 160,
        align: 'left'
    },
    {
        prop: 'code',
        label: '资源编码',
        minWidth: 140,
        align: 'left'
    },
    {
        prop: 'component',
        label: '组件路径',
        minWidth: 180,
        align: 'left'
    },
    {
        prop: 'menutype',
        label: '资源类型',
        width: 100,
        align: 'center',
        // 动态通用组件 el-tag 声明式配置
        component: 'el-tag',
        props: (row) => ({
            type: row.menutype == '1' ? 'success' : 'primary',
            round: true
        }),
        formatter: (row) => (row.menutype == '1' ? '菜单' : row.menutype == '2' ? '按钮' : '--')
    },
    {
        prop: 'operation',
        label: '操作',
        width: 220,
        fixed: 'right',
        align: 'center'
    }
];
const dialogSortTree = ref(false);
const tableData = ref([]);
const treeData = ref(null);
const roleList = ref([]);

const dragSort = () => {
    console.log(sortTableRef.value.$el);
    const tableEl = sortTableRef.value.$el;
    const tbody = tableEl.querySelector('.el-table__body tbody');
    Sortable.create(tbody, {
        ghostClass: 'sortable-ghost',
        animation: 150,
        onEnd: event => {
            const { oldIndex, newIndex } = event;
            if (oldIndex === newIndex) return;
            // 移动数据
            const targetRow = tableData.value.splice(oldIndex, 1)[0];
            tableData.value.splice(newIndex, 0, targetRow);
        },
    });
};

const add = () => {
    menuFormInitialData.value = {};
    dialogVisible.value = true;
};

// 菜单排序保存
const submitSort = async () => {
    let ids = tableData.value.map(elem => elem.id);
    console.log(ids);
    const data = await saveMenuSort(ids);
    if (data.code == 200) {
        ElMessage.success(data.message);
        dialogSortTree.value = false;
        getTreeData();
    }
};

const handleSort = pid => {
    dialogSortTree.value = true;
    tableData.value = [];
    getSortData(pid);
};
const getSortData = async pid => {
    console.log(pid);
    const data = await getMenusByPid({ pid });
    if (data.code == 200) {
        tableData.value = data.data;
        await nextTick(() => {
            setTimeout(() => {
                dragSort();
            }, 100);
        });
    }
};

// 删除菜单
const handleDelete = async row => {
    ElMessageBox
        .confirm('确定要删除吗?', '提示', {
            type: 'warning',
        })
        .then(async () => {
            const data = await deleteMenu({ id: row });
            if (data.code == 200) {
                ElMessage.success(data.message);
                getTreeData();
            }
        });
};

// 修改菜单
const handleEdit = async row => {
    const data = await getMenuDetail({ id: row.id });
    const detail = data?.data || {};
    menuFormInitialData.value = {
        ...detail,
        parentId: detail.parentId ?? 0,
    };
    dialogVisible.value = true;
};

// 获取菜单树列表（透传给 ProTable 的 request-api）
const getMenuList = async () => {
    try {
        const res = await fetchMenuList();
        const list = res?.data || [];
        const treedata = getParentMenuTree(list);
        treeData.value = treedata; // 同步给新增/编辑弹窗中的 el-tree-select 使用

        // 在表格数据就绪并挂载后，精准展开顶级菜单（根节点）
        setTimeout(() => {
            expandRowKeys.value = [0, '0'];
            const rootNode = proTableRef.value?.tableData?.[0] || treedata[0];
            if (rootNode && proTableRef.value) {
                proTableRef.value.toggleRowExpansion(rootNode, true);
            }
        }, 100);

        return {
            data: {
                list: treedata,
                total: treedata.length
            }
        };
    } catch (error) {
        console.error('获取菜单树列表失败:', error);
        return {
            data: {
                list: [],
                total: 0
            }
        };
    }
};

// 获取/刷新菜单（兼容弹窗保存、删除、排序后的统一触发）
const getTreeData = async () => {
    if (proTableRef.value) {
        await proTableRef.value.getTableList();
    } else {
        const res = await fetchMenuList();
        treeData.value = getParentMenuTree(res?.data || []);
    }
};

const getParentMenuTree = tableTreeDdata => {
    let parent = {
        parentId: '',
        name: '顶级菜单',
        id: 0,
        children: tableTreeDdata,
    };
    return [parent];
};

onMounted(async () => {
    try {
        // 加载角色下拉列表
        const res = await getRoleList();
        roleList.value = res.data || [];
    } catch (error) {
        console.error('失败信息:', error);
    }
});
</script>

<style scoped>
.menu-resource-container {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    box-sizing: border-box;
}

:deep(.el-popper) {
    height: 500px !important;
}

.iconsStyle {
    top: 9px;
    right: 3px;
    cursor: pointer;
}

.mod-menu__icon-list {
    overflow: auto;
    height: 100%;
}

.mod-menu__icon-popover {
    width: 510px;
    height: 350px !important;
    overflow: hidden !important;
}
.buttonP {
    margin-left: 10px !important;
    margin-bottom: 10px !important;
}

.el-button--medium {
    padding: 10px 20px;
    font-size: 13px;
    border-radius: 4px;
}
.popover-title {
    margin-bottom: 12px;
    font-size: 14px;
    padding-left: 9px;
    color: #303133;
}
</style>
