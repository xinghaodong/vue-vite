<template>
    <div class="dict-workbench">
        <!-- 左侧：字典分类目录树 -->
        <aside class="dict-tree-panel">
            <div class="dict-tree-header">
                <div class="dict-tree-title">
                    <el-icon><Collection /></el-icon>
                    <span>数据字典</span>
                </div>
                <el-button type="primary" size="small" :icon="Plus" @click="openTypeDialog()">新增</el-button>
            </div>

            <div class="dict-tree-search">
                <el-input
                    v-model="treeFilterText"
                    placeholder="搜索字典名称或编码"
                    :prefix-icon="Search"
                    clearable
                />
            </div>

            <!-- 全部字典项快捷入口 -->
            <div
                class="dict-all-node"
                :class="{ 'is-active': selectedDictTypeCode === null }"
                @click="handleSelectAllDicts"
            >
                <span class="dict-all-node__left">
                    <el-icon><Files /></el-icon>
                    <span>全部字典项</span>
                </span>
                <span class="dict-all-node__tip">共 {{ allDictTypes.length }} 类</span>
            </div>

            <div class="dict-tree-scroll" v-loading="treeLoading">
                <el-tree
                    ref="dictTreeRef"
                    :data="dictTreeData"
                    node-key="nodeKey"
                    :props="treeProps"
                    default-expand-all
                    highlight-current
                    :expand-on-click-node="false"
                    :filter-node-method="filterDictNode"
                    @node-click="handleDictNodeClick"
                >
                    <template #default="{ data }">
                        <!-- 分组目录节点 -->
                        <div v-if="data.isGroup" class="dict-tree-node is-group">
                            <div class="dict-tree-node__main">
                                <el-icon class="dict-tree-node__icon is-group">
                                    <FolderOpened />
                                </el-icon>
                                <span class="dict-tree-node__label is-group">{{ data.label }}</span>
                                <span class="dict-tree-node__count">{{ data.children?.length || 0 }}</span>
                            </div>
                            <div class="dict-tree-node__actions" @click.stop>
                                <el-tooltip content="新增字典类型" placement="top" :show-after="350">
                                    <el-button
                                        link
                                        type="primary"
                                        size="small"
                                        :icon="Plus"
                                        @click="openTypeDialog(null, data.groupKey)"
                                    />
                                </el-tooltip>
                            </div>
                        </div>

                        <!-- 字典类型叶子节点 -->
                        <div v-else class="dict-tree-node">
                            <div class="dict-tree-node__main">
                                <el-icon class="dict-tree-node__icon" :class="{ 'is-disabled': data.status === '0' }">
                                    <Document />
                                </el-icon>
                                <span class="dict-tree-node__label" :title="`${data.dictName} (${data.dictType})`">
                                    {{ data.dictName }}
                                </span>
                                <el-tag
                                    v-if="data.status === '0'"
                                    size="small"
                                    type="info"
                                    effect="plain"
                                    class="dict-tree-node__tag"
                                >
                                    停用
                                </el-tag>
                            </div>
                            <div class="dict-tree-node__actions" @click.stop>
                                <el-tooltip content="新增字典项" placement="top" :show-after="350">
                                    <el-button
                                        link
                                        type="primary"
                                        size="small"
                                        :icon="Plus"
                                        @click="openDataDialog(null, data)"
                                    />
                                </el-tooltip>
                                <el-tooltip content="编辑字典" placement="top" :show-after="350">
                                    <el-button
                                        link
                                        type="primary"
                                        size="small"
                                        :icon="Edit"
                                        @click="openTypeDialog(data)"
                                    />
                                </el-tooltip>
                                <el-tooltip content="删除字典" placement="top" :show-after="350">
                                    <el-button
                                        link
                                        type="danger"
                                        size="small"
                                        :icon="Delete"
                                        @click="handleDeleteType(data)"
                                    />
                                </el-tooltip>
                            </div>
                        </div>
                    </template>
                </el-tree>
            </div>
        </aside>

        <!-- 右侧：字典概览卡片 + 字典明细列表 -->
        <section class="dict-detail-panel">
            <!-- 顶部选中字典概览卡 -->
            <div class="dict-summary-card">
                <template v-if="selectedDict">
                    <div class="dict-summary-card__head">
                        <div class="dict-summary-card__title-wrap">
                            <span class="dict-summary-card__title">{{ selectedDict.dictName }}</span>
                            <el-tag
                                :type="selectedDict.status === '1' ? 'success' : 'info'"
                                size="small"
                                disable-transitions
                            >
                                {{ selectedDict.status === '1' ? '正常启用' : '已停用' }}
                            </el-tag>
                            <span class="dict-summary-card__code" title="点击复制字典编码" @click="copyDictCode(selectedDict.dictType)">
                                编码：<code>{{ selectedDict.dictType }}</code>
                                <el-icon class="copy-icon"><CopyDocument /></el-icon>
                            </span>
                        </div>
                        <div class="dict-summary-card__btns">
                            <el-button size="small" type="primary" :icon="Plus" @click="openDataDialog()">新增字典项</el-button>
                            <el-button size="small" plain :icon="Edit" @click="openTypeDialog(selectedDict)">编辑字典</el-button>
                            <el-button size="small" type="danger" plain :icon="Delete" @click="handleDeleteType(selectedDict)">删除</el-button>
                        </div>
                    </div>
                    <div class="dict-summary-card__meta">
                        <span class="meta-item">
                            <span class="meta-label">分类归属：</span>
                            <span>{{ selectedDict.dictType.startsWith('sys_') ? '系统内置字典' : '业务自定义字典' }}</span>
                        </span>
                        <span class="meta-divider">|</span>
                        <span class="meta-item">
                            <span class="meta-label">备注说明：</span>
                            <span :class="{ 'meta-muted': !selectedDict.remark }">
                                {{ selectedDict.remark || '暂无备注说明' }}
                            </span>
                        </span>
                    </div>
                </template>
                <template v-else>
                    <div class="dict-summary-card__head">
                        <div class="dict-summary-card__title-wrap">
                            <span class="dict-summary-card__title">全部字典项</span>
                            <el-tag size="small" type="info" disable-transitions>全量视图</el-tag>
                        </div>
                        <div class="dict-summary-card__btns">
                            <el-button size="small" type="primary" plain :icon="Plus" @click="openTypeDialog()">新增字典类型</el-button>
                        </div>
                    </div>
                    <div class="dict-summary-card__meta meta-muted">
                        在左侧字典树点击任意字典类型节点，可筛选该分类下的明细键值、复制字典编码或直接新增字典项。
                    </div>
                </template>
            </div>

            <!-- 下方：字典明细数据表 -->
            <div class="dict-data-table">
                <ProTable
                    ref="dataTableRef"
                    :title="selectedDict ? `${selectedDict.dictName} - 字典项明细` : '全部字典项明细'"
                    :columns="dataColumns"
                    :request-api="fetchDictData"
                    :immediate="false"
                    row-key="id"
                    :border="true"
                >
                    <template #tableHeader>
                        <div class="dict-toolbar">
                            <el-button
                                type="primary"
                                :icon="Plus"
                                :disabled="!allDictTypes.length"
                                @click="openDataDialog()"
                            >
                                新增字典项
                            </el-button>
                            <span v-if="selectedDict" class="active-dict-badge">
                                当前编码：{{ selectedDict.dictType }}
                            </span>
                        </div>
                    </template>

                    <template #dictType="{ row }">
                        <el-link type="primary" :underline="false" @click="selectDictByCode(row.dictType)">
                            {{ getDictNameByCode(row.dictType) }}
                            <span class="table-dict-code">({{ row.dictType }})</span>
                        </el-link>
                    </template>

                    <template #dictLabel="{ row }">
                        <el-tag v-if="row.tagType" :type="row.tagType" effect="light">
                            {{ row.dictLabel }}
                        </el-tag>
                        <span v-else>{{ row.dictLabel }}</span>
                    </template>

                    <template #dictValue="{ row }">
                        <span class="meta-mono">{{ row.dictValue }}</span>
                    </template>

                    <template #isDefault="{ row }">
                        <el-tag v-if="row.isDefault === '1'" size="small" type="warning" effect="light">默认</el-tag>
                        <span v-else class="meta-muted">否</span>
                    </template>

                    <template #operation="{ row }">
                        <div class="dict-op-actions">
                            <el-button link type="primary" size="small" @click="openDataDialog(row)">编辑</el-button>
                            <el-button link type="danger" size="small" @click="handleDeleteData(row)">删除</el-button>
                        </div>
                    </template>
                </ProTable>
            </div>
        </section>

        <!-- 字典类型新增/编辑弹窗 -->
        <ProDialog
            v-model="typeDialogVisible"
            :title="typeForm.id ? '编辑字典类型' : '新增字典类型'"
            sub-title="维护数据字典分类名称、唯一编码与启用状态"
            width="520px"
            :on-confirm="submitTypeForm"
        >
            <el-form ref="typeFormRef" :model="typeForm" :rules="typeRules" label-width="96px">
                <el-form-item label="字典名称" prop="dictName">
                    <el-input v-model="typeForm.dictName" placeholder="如：设备故障等级" />
                </el-form-item>
                <el-form-item label="字典编码" prop="dictType">
                    <el-input v-model="typeForm.dictType" placeholder="如：device_fault_level（字母开头）" />
                </el-form-item>
                <el-form-item label="状态" prop="status">
                    <el-radio-group v-model="typeForm.status">
                        <el-radio value="1" border>正常</el-radio>
                        <el-radio value="0" border>停用</el-radio>
                    </el-radio-group>
                </el-form-item>
                <el-form-item label="备注" prop="remark">
                    <el-input v-model="typeForm.remark" type="textarea" :rows="3" placeholder="可选备注说明" />
                </el-form-item>
            </el-form>
        </ProDialog>

        <!-- 字典数据项新增/编辑弹窗 -->
        <ProDialog
            v-model="dataDialogVisible"
            :title="dataForm.id ? '编辑字典项' : '新增字典项'"
            sub-title="维护字典展示标签、键值、回显样式与默认选项"
            width="540px"
            :on-confirm="submitDataForm"
        >
            <el-form ref="dataFormRef" :model="dataForm" :rules="dataRules" label-width="96px">
                <el-form-item label="所属字典" prop="dictType">
                    <el-select
                        v-model="dataForm.dictType"
                        filterable
                        :disabled="Boolean(dataForm.id || dataLockedDictType)"
                        placeholder="请选择所属字典类型"
                        style="width: 100%"
                    >
                        <el-option
                            v-for="item in allDictTypes"
                            :key="item.dictType"
                            :label="`${item.dictName} (${item.dictType})`"
                            :value="item.dictType"
                        />
                    </el-select>
                </el-form-item>
                <el-form-item label="展示标签" prop="dictLabel">
                    <el-input v-model="dataForm.dictLabel" placeholder="如：紧急 / 已完成" />
                </el-form-item>
                <el-form-item label="字典键值" prop="dictValue">
                    <el-input v-model="dataForm.dictValue" placeholder="如：urgent / 1" />
                </el-form-item>
                <el-form-item label="Tag 样式" prop="tagType">
                    <el-select v-model="dataForm.tagType" clearable placeholder="可选标签色系" style="width: 100%">
                        <el-option label="默认无颜色" value="" />
                        <el-option label="主题蓝 (primary)" value="primary" />
                        <el-option label="成功绿 (success)" value="success" />
                        <el-option label="警告橙 (warning)" value="warning" />
                        <el-option label="危险红 (danger)" value="danger" />
                        <el-option label="信息灰 (info)" value="info" />
                    </el-select>
                </el-form-item>
                <el-form-item label="显示排序" prop="sort">
                    <el-input-number v-model="dataForm.sort" :min="0" :max="9999" />
                </el-form-item>
                <el-form-item label="是否默认" prop="isDefault">
                    <el-radio-group v-model="dataForm.isDefault">
                        <el-radio value="1" border>是</el-radio>
                        <el-radio value="0" border>否</el-radio>
                    </el-radio-group>
                </el-form-item>
                <el-form-item label="状态" prop="status">
                    <el-radio-group v-model="dataForm.status">
                        <el-radio value="1" border>正常</el-radio>
                        <el-radio value="0" border>停用</el-radio>
                    </el-radio-group>
                </el-form-item>
                <el-form-item label="备注" prop="remark">
                    <el-input v-model="dataForm.remark" type="textarea" :rows="2" placeholder="可选备注" />
                </el-form-item>
            </el-form>
        </ProDialog>
    </div>
</template>

<script setup>
import { ref, reactive, computed, watch, nextTick, onMounted } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { Plus, Edit, Delete, Search, Collection, FolderOpened, Document, Files, CopyDocument } from '@element-plus/icons-vue';
import {
    listDictTypes,
    createDictType,
    updateDictType,
    deleteDictType,
    listDictData,
    createDictData,
    updateDictData,
    deleteDictData,
} from '@/api/dict';

defineOptions({
    name: 'DictManagement',
});

// ================= 左侧字典目录树状态 =================
const dictTreeRef = ref(null);
const dataTableRef = ref(null);
const treeLoading = ref(false);
const treeFilterText = ref('');
const allDictTypes = ref([]);
const selectedDictTypeCode = ref(null);

const treeProps = { children: 'children', label: 'label' };

const dictTreeData = computed(() => {
    const sysChildren = [];
    const bizChildren = [];

    for (const item of allDictTypes.value) {
        const leaf = {
            ...item,
            nodeKey: `dict:${item.dictType}`,
            label: item.dictName,
            isGroup: false,
        };
        if (String(item.dictType || '').startsWith('sys_')) {
            sysChildren.push(leaf);
        } else {
            bizChildren.push(leaf);
        }
    }

    return [
        {
            nodeKey: 'group:sys',
            groupKey: 'sys',
            label: '系统内置字典',
            isGroup: true,
            children: sysChildren,
        },
        {
            nodeKey: 'group:biz',
            groupKey: 'biz',
            label: '业务自定义字典',
            isGroup: true,
            children: bizChildren,
        },
    ];
});

const selectedDict = computed(() => {
    if (!selectedDictTypeCode.value) return null;
    return allDictTypes.value.find(item => item.dictType === selectedDictTypeCode.value) || null;
});

const dictNameMap = computed(() => {
    const map = new Map();
    for (const item of allDictTypes.value) {
        map.set(item.dictType, item.dictName);
    }
    return map;
});

const getDictNameByCode = (code) => {
    return dictNameMap.value.get(code) || code;
};

watch(treeFilterText, val => {
    dictTreeRef.value?.filter(val);
});

const filterDictNode = (value, data) => {
    if (!value) return true;
    if (data.isGroup) return false;
    const kw = value.trim().toLowerCase();
    return (
        String(data.dictName || '').toLowerCase().includes(kw) ||
        String(data.dictType || '').toLowerCase().includes(kw)
    );
};

// 加载全部字典类型（分页拉全，兼容启用与停用状态）
const loadDictTree = async (preferCode) => {
    treeLoading.value = true;
    try {
        const collected = [];
        let page = 1;
        const pageSize = 100;
        while (true) {
            const res = await listDictTypes({ page, pageSize });
            const rows = res?.data?.data || res?.data?.list || [];
            const total = res?.data?.total ?? rows.length;
            collected.push(...rows);
            if (collected.length >= total || rows.length < pageSize || page >= 20) break;
            page += 1;
        }
        allDictTypes.value = collected;

        if (preferCode !== undefined) {
            const exists = collected.some(item => item.dictType === preferCode);
            selectedDictTypeCode.value = exists ? preferCode : null;
        } else if (selectedDictTypeCode.value) {
            const exists = collected.some(item => item.dictType === selectedDictTypeCode.value);
            if (!exists) selectedDictTypeCode.value = null;
        }

        await nextTick();
        if (selectedDictTypeCode.value) {
            dictTreeRef.value?.setCurrentKey(`dict:${selectedDictTypeCode.value}`);
        } else {
            dictTreeRef.value?.setCurrentKey(null);
        }
    } catch (err) {
        console.error('加载数据字典目录失败:', err);
    } finally {
        treeLoading.value = false;
    }
};

const handleSelectAllDicts = () => {
    selectedDictTypeCode.value = null;
    dictTreeRef.value?.setCurrentKey(null);
    dataTableRef.value?.search();
};

const handleDictNodeClick = data => {
    if (!data || data.isGroup) {
        if (selectedDictTypeCode.value) {
            dictTreeRef.value?.setCurrentKey(`dict:${selectedDictTypeCode.value}`);
        } else {
            dictTreeRef.value?.setCurrentKey(null);
        }
        return;
    }
    selectedDictTypeCode.value = data.dictType;
    dataTableRef.value?.search();
};

const selectDictByCode = (code) => {
    if (!code) return;
    selectedDictTypeCode.value = code;
    nextTick(() => {
        dictTreeRef.value?.setCurrentKey(`dict:${code}`);
    });
    dataTableRef.value?.search();
};

const copyDictCode = async (code) => {
    if (!code) return;
    try {
        await navigator.clipboard.writeText(code);
        ElMessage.success(`已复制字典编码：${code}`);
    } catch {
        ElMessage.info(`字典编码：${code}`);
    }
};

// ================= 右侧字典明细表配置 =================
const dataColumns = computed(() => {
    const baseCols = [
        { type: 'index', label: '#', width: 60 },
        ...(!selectedDictTypeCode.value
            ? [{ prop: 'dictType', label: '所属字典', minWidth: 170 }]
            : []),
        {
            prop: 'dictLabel',
            label: '字典标签',
            minWidth: 130,
            search: {
                el: 'input',
                props: { placeholder: '请输入字典标签', clearable: true },
            },
        },
        { prop: 'dictValue', label: '字典键值', minWidth: 120 },
        { prop: 'sort', label: '排序', width: 76, align: 'center' },
        { prop: 'isDefault', label: '默认项', width: 84, align: 'center' },
        {
            prop: 'status',
            label: '状态',
            width: 86,
            align: 'center',
            tag: true,
            enum: [
                { label: '正常', value: '1', tagType: 'success' },
                { label: '停用', value: '0', tagType: 'info' },
            ],
            search: { el: 'select', props: { placeholder: '状态', clearable: true } },
        },
        { prop: 'remark', label: '备注', minWidth: 140 },
        { prop: 'operation', label: '操作', width: 130, align: 'center', fixed: 'right', showOverflowTooltip: false },
    ];
    return baseCols;
});

const fetchDictData = async (params = {}) => {
    try {
        const { pageNum, pageSize, ...rest } = params;
        const query = {
            page: pageNum,
            pageSize,
            ...rest,
        };
        if (selectedDictTypeCode.value) {
            query.dictType = selectedDictTypeCode.value;
        }
        Object.keys(query).forEach(key => {
            if (query[key] === '' || query[key] === undefined || query[key] === null) {
                delete query[key];
            }
        });
        const res = await listDictData(query);
        const rows = res?.data?.list || res?.data?.data || [];
        const total = res?.data?.total ?? rows.length;
        return {
            data: {
                list: rows,
                total,
            },
        };
    } catch (err) {
        console.error('查询字典项失败:', err);
        return { data: { list: [], total: 0 } };
    }
};

// ================= 字典类型弹窗 =================
const typeDialogVisible = ref(false);
const typeFormRef = ref(null);
const typeForm = reactive({ id: undefined, dictName: '', dictType: '', status: '1', remark: '' });
const typeRules = {
    dictName: [{ required: true, message: '请输入字典名称', trigger: 'blur' }],
    dictType: [
        { required: true, message: '请输入字典编码', trigger: 'blur' },
        { pattern: /^[a-zA-Z][a-zA-Z0-9_-]{0,99}$/, message: '须以字母开头，仅含字母/数字/下划线/中划线', trigger: 'blur' },
    ],
};

const openTypeDialog = async (row = null, groupKey = '') => {
    Object.assign(typeForm, {
        id: row?.id,
        dictName: row?.dictName || '',
        dictType: row?.dictType || (!row && groupKey === 'sys' ? 'sys_' : ''),
        status: row?.status ?? '1',
        remark: row?.remark || '',
    });
    typeDialogVisible.value = true;
    await nextTick();
    typeFormRef.value?.clearValidate();
};

const submitTypeForm = async () => {
    const valid = await typeFormRef.value?.validate().catch(() => false);
    if (!valid) return false;
    try {
        const isEdit = Boolean(typeForm.id);
        const res = isEdit ? await updateDictType({ ...typeForm }) : await createDictType({ ...typeForm });
        if (res?.code !== 200) {
            ElMessage.error(res?.message || '保存字典类型失败');
            return false;
        }
        ElMessage.success(isEdit ? '字典类型已更新' : '字典类型已创建');
        const nextCode = res?.data?.dictType || typeForm.dictType;
        await loadDictTree(nextCode);
        dataTableRef.value?.getTableList();
        return true;
    } catch {
        return false;
    }
};

const handleDeleteType = async row => {
    if (!row) return;
    try {
        await ElMessageBox.confirm(`确认删除字典「${row.dictName}」(${row.dictType}) 及其全部字典项吗？`, '删除字典', {
            type: 'warning',
            confirmButtonText: '确认删除',
            cancelButtonText: '取消',
        });
        const res = await deleteDictType({ id: row.id });
        if (res?.code === 200) {
            ElMessage.success('字典已删除');
            const nextPrefer = selectedDictTypeCode.value === row.dictType ? null : selectedDictTypeCode.value;
            await loadDictTree(nextPrefer);
            dataTableRef.value?.getTableList();
        }
    } catch {
        // 取消
    }
};

// ================= 字典数据项弹窗 =================
const dataDialogVisible = ref(false);
const dataFormRef = ref(null);
const dataLockedDictType = ref(false);
const dataForm = reactive({
    id: undefined,
    dictType: '',
    dictLabel: '',
    dictValue: '',
    tagType: '',
    sort: 0,
    isDefault: '0',
    status: '1',
    remark: '',
});
const dataRules = {
    dictType: [{ required: true, message: '请选择所属字典类型', trigger: 'change' }],
    dictLabel: [{ required: true, message: '请输入展示标签', trigger: 'blur' }],
    dictValue: [{ required: true, message: '请输入字典键值', trigger: 'blur' }],
};

const openDataDialog = async (row = null, targetDict = null) => {
    const fixedType = targetDict?.dictType || selectedDictTypeCode.value || '';
    dataLockedDictType.value = Boolean(!row && fixedType);
    Object.assign(dataForm, {
        id: row?.id,
        dictType: row?.dictType || fixedType,
        dictLabel: row?.dictLabel || '',
        dictValue: row?.dictValue || '',
        tagType: row?.tagType || '',
        sort: row?.sort ?? 0,
        isDefault: row?.isDefault ?? '0',
        status: row?.status ?? '1',
        remark: row?.remark || '',
    });
    dataDialogVisible.value = true;
    await nextTick();
    dataFormRef.value?.clearValidate();
};

const submitDataForm = async () => {
    const valid = await dataFormRef.value?.validate().catch(() => false);
    if (!valid) return false;
    try {
        const res = dataForm.id ? await updateDictData({ ...dataForm }) : await createDictData({ ...dataForm });
        if (res?.code !== 200) {
            ElMessage.error(res?.message || '保存字典项失败');
            return false;
        }
        ElMessage.success(dataForm.id ? '字典项已更新' : '字典项已新增');
        dataTableRef.value?.getTableList();
        return true;
    } catch {
        return false;
    }
};

const handleDeleteData = async row => {
    try {
        await ElMessageBox.confirm(`确认删除字典项「${row.dictLabel}」吗？`, '删除字典项', {
            type: 'warning',
            confirmButtonText: '确认删除',
            cancelButtonText: '取消',
        });
        const res = await deleteDictData({ id: row.id });
        if (res?.code === 200) {
            ElMessage.success('字典项已删除');
            dataTableRef.value?.getTableList();
        }
    } catch {
        // 取消
    }
};

onMounted(async () => {
    await loadDictTree();
    dataTableRef.value?.search();
});
</script>

<style scoped>
.dict-workbench {
    width: 100%;
    height: 100%;
    display: flex;
    gap: 14px;
    overflow: hidden;
    box-sizing: border-box;
}

.dict-tree-panel {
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

.dict-tree-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;
}

.dict-tree-title {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 15px;
    font-weight: 600;
    color: var(--el-text-color-primary);
}

.dict-tree-search {
    margin-bottom: 10px;
}

.dict-all-node {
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

.dict-all-node:hover {
    background-color: var(--el-fill-color);
}

.dict-all-node.is-active {
    background-color: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
    font-weight: 600;
}

.dict-all-node__left {
    display: flex;
    align-items: center;
    gap: 6px;
}

.dict-all-node__tip {
    font-size: 12px;
    color: var(--el-text-color-secondary);
}

.dict-tree-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
}

.dict-tree-node {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-right: 4px;
    gap: 6px;
}

.dict-tree-node__main {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 6px;
}

.dict-tree-node__icon {
    flex-shrink: 0;
    font-size: 14px;
    color: var(--el-color-primary);
}

.dict-tree-node__icon.is-group {
    color: var(--el-color-warning);
}

.dict-tree-node__icon.is-disabled {
    color: var(--el-text-color-placeholder);
}

.dict-tree-node__label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 13px;
}

.dict-tree-node__label.is-group {
    font-weight: 600;
    color: var(--el-text-color-primary);
}

.dict-tree-node__count {
    font-size: 11px;
    color: var(--el-text-color-secondary);
    background: var(--el-fill-color);
    padding: 0 6px;
    border-radius: 999px;
    line-height: 18px;
}

.dict-tree-node__tag {
    flex-shrink: 0;
    transform: scale(0.9);
}

.dict-tree-node__actions {
    flex-shrink: 0;
    display: none;
    align-items: center;
}

:deep(.el-tree-node__content) {
    height: 34px;
    border-radius: 6px;
    margin-bottom: 2px;
}

:deep(.el-tree-node__content:hover .dict-tree-node__actions) {
    display: flex;
}

.dict-detail-panel {
    flex: 1;
    min-width: 0;
    height: 100%;
    display: flex;
    flex-direction: column;
    gap: 12px;
    overflow: hidden;
}

.dict-summary-card {
    flex-shrink: 0;
    padding: 14px 16px;
    background-color: var(--el-bg-color-overlay);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 8px;
}

.dict-summary-card__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 8px;
}

.dict-summary-card__title-wrap {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
}

.dict-summary-card__title {
    font-size: 16px;
    font-weight: 600;
    color: var(--el-text-color-primary);
}

.dict-summary-card__code {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
    cursor: pointer;
    padding: 2px 8px;
    border-radius: 4px;
    background: var(--el-fill-color-lighter);
    transition: color 0.2s, background-color 0.2s;
}

.dict-summary-card__code:hover {
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
}

.copy-icon {
    font-size: 12px;
}

.dict-summary-card__btns {
    display: flex;
    align-items: center;
    gap: 8px;
}

.dict-summary-card__meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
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
    margin: 0 4px;
    color: var(--el-border-color);
}

.meta-mono {
    font-family: var(--app-font-family-mono, monospace);
}

.meta-muted {
    font-size: 12px;
    color: var(--el-text-color-secondary);
}

.dict-data-table {
    flex: 1;
    min-height: 0;
    overflow: hidden;
}

.dict-toolbar {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
}

.active-dict-badge {
    font-size: 12px;
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
    padding: 4px 10px;
    border-radius: 999px;
}

.table-dict-code {
    margin-left: 4px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
}

.dict-op-actions {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
}

.dict-op-actions :deep(.el-button + .el-button) {
    margin-left: 0;
}

@media (max-width: 1024px) {
    .dict-workbench {
        flex-direction: column;
        overflow-y: auto;
    }

    .dict-tree-panel {
        width: 100%;
        height: 280px;
    }
}
</style>
