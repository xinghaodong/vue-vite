<template>
    <div class="dict-management-page">
        <div class="dict-split-grid">
            <!-- 左侧：字典类型管理 -->
            <section class="dict-pane">
                <ProTable
                    ref="typeTableRef"
                    title="数据字典类型"
                    :columns="typeColumns"
                    :request-api="fetchDictTypes"
                    row-key="id"
                    :border="true"
                    highlight-current-row
                    @row-click="handleSelectTypeRow"
                >
                    <template #tableHeader>
                        <el-button type="primary" :icon="Plus" @click="openTypeDialog()">新增字典</el-button>
                    </template>

                    <template #dictType="{ row }">
                        <el-link type="primary" :underline="false" @click.stop="handleSelectTypeRow(row)">
                            {{ row.dictType }}
                        </el-link>
                    </template>

                    <template #operation="{ row }">
                        <div class="dict-op-actions">
                            <el-button link type="primary" size="small" @click.stop="handleSelectTypeRow(row)">
                                字典项
                            </el-button>
                            <el-button link type="primary" size="small" @click.stop="openTypeDialog(row)">
                                编辑
                            </el-button>
                            <el-button link type="danger" size="small" @click.stop="handleDeleteType(row)">
                                删除
                            </el-button>
                        </div>
                    </template>
                </ProTable>
            </section>

            <!-- 右侧：当前选中字典的明细数据 -->
            <section class="dict-pane">
                <ProTable
                    ref="dataTableRef"
                    :title="currentDictType ? `字典项明细 · ${currentDictType.dictName} (${currentDictType.dictType})` : '请先从左侧选择字典类型'"
                    :columns="dataColumns"
                    :request-api="fetchDictData"
                    row-key="id"
                    :border="true"
                    :is-show-search="false"
                >
                    <template #tableHeader>
                        <el-button
                            type="primary"
                            :icon="Plus"
                            :disabled="!currentDictType"
                            @click="openDataDialog()"
                        >
                            新增字典项
                        </el-button>
                        <span v-if="currentDictType" class="active-dict-badge">
                            当前编码：{{ currentDictType.dictType }}
                        </span>
                    </template>

                    <template #dictLabel="{ row }">
                        <el-tag v-if="row.tagType" :type="row.tagType" effect="light">
                            {{ row.dictLabel }}
                        </el-tag>
                        <span v-else>{{ row.dictLabel }}</span>
                    </template>

                    <template #operation="{ row }">
                        <div class="dict-op-actions">
                            <el-button link type="primary" size="small" @click="openDataDialog(row)">编辑</el-button>
                            <el-button link type="danger" size="small" @click="handleDeleteData(row)">删除</el-button>
                        </div>
                    </template>
                </ProTable>
            </section>
        </div>

        <!-- 字典类型新增/编辑弹窗 -->
        <ProDialog
            v-model="typeDialogVisible"
            :title="typeForm.id ? '编辑字典类型' : '新增字典类型'"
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
            width="540px"
            :on-confirm="submitDataForm"
        >
            <el-form ref="dataFormRef" :model="dataForm" :rules="dataRules" label-width="96px">
                <el-form-item label="所属字典">
                    <el-input :model-value="`${currentDictType?.dictName || ''} (${dataForm.dictType})`" disabled />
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
import { ref, reactive, nextTick } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { Plus } from '@element-plus/icons-vue';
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

const typeTableRef = ref(null);
const dataTableRef = ref(null);
const currentDictType = ref(null);

const typeColumns = [
    {
        prop: 'dictName',
        label: '字典名称',
        minWidth: 110,
        search: {
            el: 'input',
            key: 'keyword',
            order: 1,
            span: { xs: 24, sm: 24, md: 15, lg: 15, xl: 15 },
            props: { placeholder: '搜索名称或编码', clearable: true },
        },
    },
    { prop: 'dictType', label: '字典编码', minWidth: 130 },
    {
        prop: 'status',
        label: '状态',
        width: 76,
        align: 'center',
        tag: true,
        enum: [
            { label: '正常', value: '1', tagType: 'success' },
            { label: '停用', value: '0', tagType: 'info' },
        ],
    },
    { prop: 'operation', label: '操作', width: 145, align: 'center', showOverflowTooltip: false },
];

const dataColumns = [
    { prop: 'dictLabel', label: '字典标签', minWidth: 120 },
    { prop: 'dictValue', label: '字典键值', minWidth: 100 },
    { prop: 'sort', label: '排序', width: 70, align: 'center' },
    {
        prop: 'status',
        label: '状态',
        width: 82,
        align: 'center',
        tag: true,
        enum: [
            { label: '正常', value: '1', tagType: 'success' },
            { label: '停用', value: '0', tagType: 'info' },
        ],
    },
    { prop: 'operation', label: '操作', width: 120, align: 'center', showOverflowTooltip: false },
];

const fetchDictTypes = async (params = {}) => {
    const { pageNum, pageSize, ...rest } = params;
    const res = await listDictTypes({ page: pageNum, pageSize, ...rest });
    const rows = res?.data?.data || res?.data?.list || [];
    const total = res?.data?.total ?? rows.length;
    if (!currentDictType.value && rows.length > 0) {
        currentDictType.value = rows[0];
        nextTick(() => dataTableRef.value?.refresh());
    }
    return {
        data: {
            list: rows,
            total,
        },
    };
};

const fetchDictData = async (params = {}) => {
    if (!currentDictType.value?.dictType) {
        return { data: { list: [], total: 0 } };
    }
    const { pageNum, pageSize, ...rest } = params;
    const res = await listDictData({
        dictType: currentDictType.value.dictType,
        page: pageNum,
        pageSize,
        ...rest,
    });
    const rows = res?.data?.list || res?.data?.data || [];
    const total = res?.data?.total ?? rows.length;
    return {
        data: {
            list: rows,
            total,
        },
    };
};

const handleSelectTypeRow = row => {
    if (!row) return;
    currentDictType.value = row;
    dataTableRef.value?.refresh();
};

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

const openTypeDialog = async row => {
    Object.assign(typeForm, {
        id: row?.id,
        dictName: row?.dictName || '',
        dictType: row?.dictType || '',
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
        const res = typeForm.id ? await updateDictType({ ...typeForm }) : await createDictType({ ...typeForm });
        if (res?.code !== 200) {
            ElMessage.error(res?.message || '保存字典类型失败');
            return false;
        }
        ElMessage.success(typeForm.id ? '字典类型已更新' : '字典类型已创建');
        if (typeForm.id && currentDictType.value?.id === typeForm.id) {
            currentDictType.value = res.data;
        } else if (!typeForm.id && res?.data) {
            currentDictType.value = res.data;
        }
        typeTableRef.value?.refresh();
        dataTableRef.value?.refresh();
        return true;
    } catch {
        return false;
    }
};

const handleDeleteType = async row => {
    try {
        await ElMessageBox.confirm(`确认删除字典「${row.dictName}」(${row.dictType}) 及其全部字典项吗？`, '删除字典', {
            type: 'warning',
            confirmButtonText: '确认删除',
            cancelButtonText: '取消',
        });
        const res = await deleteDictType({ id: row.id });
        if (res?.code === 200) {
            ElMessage.success('字典已删除');
            if (currentDictType.value?.id === row.id) {
                currentDictType.value = null;
            }
            typeTableRef.value?.refresh();
            dataTableRef.value?.refresh();
        }
    } catch {
        // 取消
    }
};

const dataDialogVisible = ref(false);
const dataFormRef = ref(null);
const dataForm = reactive({
    id: undefined,
    dictType: '',
    dictLabel: '',
    dictValue: '',
    tagType: '',
    sort: 0,
    status: '1',
    remark: '',
});
const dataRules = {
    dictLabel: [{ required: true, message: '请输入展示标签', trigger: 'blur' }],
    dictValue: [{ required: true, message: '请输入字典键值', trigger: 'blur' }],
};

const openDataDialog = async row => {
    if (!currentDictType.value?.dictType) return;
    Object.assign(dataForm, {
        id: row?.id,
        dictType: currentDictType.value.dictType,
        dictLabel: row?.dictLabel || '',
        dictValue: row?.dictValue || '',
        tagType: row?.tagType || '',
        sort: row?.sort ?? 0,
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
        dataTableRef.value?.refresh();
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
            dataTableRef.value?.refresh();
        }
    } catch {
        // 取消
    }
};
</script>

<style scoped>
.dict-management-page {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    overflow: hidden;
}

.dict-split-grid {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: 1fr 1.15fr;
    gap: 12px;
}

.dict-pane {
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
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

.active-dict-badge {
    font-size: 12px;
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
    padding: 4px 10px;
    border-radius: 999px;
}

@media (max-width: 1024px) {
    .dict-split-grid {
        grid-template-columns: 1fr;
        overflow-y: auto;
    }
}
</style>
