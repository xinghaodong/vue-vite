<template>
    <!-- 1. 多级表头 / 树形嵌套列 (递归渲染) -->
    <el-table-column
        v-if="column.isShow !== false && column.children && column.children.length"
        v-bind="column"
        :align="column.align || 'center'"
    >
        <template #default>
            <TableColumn
                v-for="child in column.children"
                :key="child.prop || child.label"
                :column="child"
            >
                <template v-for="slotName in Object.keys($slots)" #[slotName]="scope">
                    <slot :name="slotName" v-bind="scope" />
                </template>
            </TableColumn>
        </template>
    </el-table-column>

    <!-- 2. 特殊列（多选 selection、序号 index、展开行 expand） -->
    <el-table-column
        v-else-if="column.isShow !== false && ['selection', 'index', 'expand'].includes(column.type)"
        v-bind="column"
        :width="column.width || (column.type === 'selection' ? 50 : 60)"
        :align="column.align || 'center'"
        :selectable="column.selectable"
    >
        <template v-if="column.type === 'expand'" #default="scope">
            <slot name="expand" v-bind="scope" />
        </template>
    </el-table-column>

    <!-- 3. 常规业务列 (纯 template 模板驱动，告别生硬的 h() 渲染函数) -->
    <el-table-column
        v-else-if="column.isShow !== false"
        v-bind="column"
        :min-width="column.minWidth || 100"
        :show-overflow-tooltip="
            column.showOverflowTooltip ??
            (column.prop !== 'operation' && !$slots[column.slotName || column.prop])
        "
    >
        <!-- 表头自定义渲染 -->
        <template v-if="$slots[`${column.prop}Header`] || column.renderHeader" #header="scope">
            <slot v-if="$slots[`${column.prop}Header`]" :name="`${column.prop}Header`" v-bind="scope" />
            <component v-else-if="column.renderHeader" :is="column.renderHeader(scope)" />
        </template>

        <!-- 单元格内容渲染 -->
        <template #default="scope">
            <!-- (1) 业务页面具名作用域插槽优先（最高自由度） -->
            <slot
                v-if="$slots[column.slotName || column.prop]"
                :name="column.slotName || column.prop"
                v-bind="scope"
            />

            <!-- (2) 动态通用组件 (基于 <component :is="...">，支持 el-tag, el-link, 自定义组件等) -->
            <component
                v-else-if="column.component"
                :is="getDynamicComponent(column, scope.row)"
                v-bind="getComponentProps(column, scope.row, scope.$index)"
                v-on="getComponentEvents(column, scope.row, scope.$index)"
            >
                {{ getCellValue(column, scope.row) }}
            </component>

            <!-- (3) 兼容函数式 render -->
            <component
                v-else-if="column.render && typeof column.render === 'function'"
                :is="column.render(scope)"
            />

            <!-- (4) 声明式字典 / 标签渲染 (enum + tag，兼容数组多选、级联路径与 0/false 边界值) -->
            <template v-else-if="column.enum || column.tag">
                <template v-if="Array.isArray(scope.row?.[column.prop])">
                    <span v-if="!scope.row[column.prop].length">--</span>
                    <span v-else-if="isTreeEnum(column.enum)">
                        {{ getEnumLabelForValue(column, scope.row[column.prop]) }}
                    </span>
                    <div v-else-if="column.tag" class="table-tag-group">
                        <el-tag
                            v-for="(itemVal, idx) in scope.row[column.prop]"
                            :key="`${idx}_${String(itemVal)}`"
                            v-bind="getTagPropsForValue(column, itemVal)"
                        >
                            {{ getEnumLabelForValue(column, itemVal) }}
                        </el-tag>
                    </div>
                    <span v-else>
                        {{ scope.row[column.prop].map(v => getEnumLabelForValue(column, v)).join('、') }}
                    </span>
                </template>
                <template v-else>
                    <el-tag
                        v-if="column.tag && hasDisplayValue(column, scope.row)"
                        v-bind="getTagPropsForValue(column, scope.row?.[column.prop])"
                    >
                        {{ getEnumLabelForValue(column, scope.row?.[column.prop]) }}
                    </el-tag>
                    <span v-else>
                        {{ getEnumLabelForValue(column, scope.row?.[column.prop]) }}
                    </span>
                </template>
            </template>

            <!-- (5) 自定义纯函数 Formatter -->
            <span v-else-if="column.formatter">
                {{ column.formatter(scope.row, scope.column, scope.row[column.prop], scope.$index) }}
            </span>

            <!-- (6) 默认常规纯文本展示（含空值兜底） -->
            <span v-else>
                {{ getCellValue(column, scope.row) }}
            </span>
        </template>
    </el-table-column>
</template>

<script setup>
import { resolveComponent } from 'vue';

defineOptions({
    name: 'TableColumn'
});

const props = defineProps({
    column: {
        type: Object,
        required: true,
        default: () => ({})
    }
});

const VALID_TAG_TYPES = new Set(['primary', 'success', 'info', 'warning', 'danger']);

const isEmptyValue = (val) => val === null || val === undefined || val === '';

const normalizeObjectEnumEntry = (entryVal) => {
    if (entryVal && typeof entryVal === 'object') {
        return {
            label: entryVal.label ?? entryVal.text ?? '--',
            tagType: entryVal.tagType ?? entryVal.type
        };
    }
    return { label: entryVal ?? '--' };
};

/**
 * 在 column.enum 中安全查找字典项（优先严格匹配，兼容数字/字符串互转与树形 children 递归）
 */
const findEnumEntryByValue = (column, rawVal) => {
    const enumData = column?.enum;
    if (!enumData) return null;

    if (Array.isArray(enumData)) {
        const searchTree = (nodes) => {
            for (const item of nodes) {
                if (!item || typeof item !== 'object') continue;
                if (item.value === rawVal) return item;
                if (!isEmptyValue(rawVal) && !isEmptyValue(item.value) && String(item.value) === String(rawVal)) {
                    return item;
                }
                if (Array.isArray(item.children) && item.children.length > 0) {
                    const childMatch = searchTree(item.children);
                    if (childMatch) return childMatch;
                }
            }
            return null;
        };
        return searchTree(enumData);
    }

    if (typeof enumData === 'object') {
        if (isEmptyValue(rawVal)) {
            return Object.prototype.hasOwnProperty.call(enumData, '')
                ? normalizeObjectEnumEntry(enumData[''])
                : null;
        }
        const key = String(rawVal);
        if (Object.prototype.hasOwnProperty.call(enumData, key)) {
            return normalizeObjectEnumEntry(enumData[key]);
        }
    }

    return null;
};

const hasDisplayValue = (column, row) => {
    const rawVal = row?.[column.prop];
    if (!isEmptyValue(rawVal)) return true;
    return Boolean(findEnumEntryByValue(column, rawVal));
};

const isTreeEnum = (enumData) =>
    Array.isArray(enumData) && enumData.some(item => Array.isArray(item?.children) && item.children.length > 0);

const findNodeInList = (list, targetVal) => {
    if (!Array.isArray(list)) return null;
    const exact = list.find(item => item && item.value === targetVal);
    if (exact) return exact;
    if (!isEmptyValue(targetVal)) {
        return list.find(item => item && !isEmptyValue(item.value) && String(item.value) === String(targetVal)) || null;
    }
    return null;
};

const getEnumLabelForValue = (column, rawVal) => {
    if (Array.isArray(rawVal) && isTreeEnum(column?.enum)) {
        if (rawVal.length === 0) return '--';
        let currentList = column.enum;
        const labels = [];
        for (const seg of rawVal) {
            const matched = findNodeInList(currentList, seg);
            if (matched) {
                labels.push(matched.label ?? String(seg));
                currentList = Array.isArray(matched.children) ? matched.children : [];
            } else {
                labels.push(String(seg));
                currentList = [];
            }
        }
        return labels.join(' / ');
    }
    const entry = findEnumEntryByValue(column, rawVal);
    if (entry && entry.label !== undefined && entry.label !== null && entry.label !== '') {
        return entry.label;
    }
    if (typeof rawVal === 'boolean') {
        return rawVal ? '是' : '否';
    }
    return !isEmptyValue(rawVal) ? rawVal : '--';
};

const getTagPropsForValue = (column, rawVal) => {
    const entry = findEnumEntryByValue(column, rawVal);
    const baseProps = typeof column.tag === 'object' && column.tag !== null ? { ...column.tag } : {};
    const rawType = entry?.tagType ?? entry?.type ?? baseProps.type;
    if (rawType && VALID_TAG_TYPES.has(rawType)) {
        baseProps.type = rawType;
    } else if (!baseProps.type) {
        baseProps.type = 'info';
    }
    return baseProps;
};

/**
 * 解析动态组件：支持字符串（'el-link' / 'a' / 'span'）或实际 Vue 组件对象
 */
const getDynamicComponent = (column, row) => {
    const comp = typeof column.component === 'function' ? column.component(row) : column.component;
    if (typeof comp === 'string') {
        // 原生 HTML 标签直接使用小写标签名，避免 Vue 报 resolveComponent 找不到组件警告
        const nativeTags = ['span', 'a', 'div', 'p', 'b', 'strong', 'i', 'button', 'small'];
        if (nativeTags.includes(comp.toLowerCase())) {
            return comp.toLowerCase();
        }
        try {
            return resolveComponent(comp);
        } catch {
            return comp;
        }
    }
    return comp;
};

/**
 * 获取动态组件 Props（支持静态对象或函数 (row, index) => ({...})）
 */
const getComponentProps = (column, row, index) => {
    if (!column.props) return {};
    return typeof column.props === 'function' ? column.props(row, index) : column.props;
};

/**
 * 获取动态组件事件监听集合（支持静态对象或函数 (row, index) => ({ click: ... })）
 */
const getComponentEvents = (column, row, index) => {
    const events = {};
    if (column.events) {
        const customEvents = typeof column.events === 'function' ? column.events(row, index) : column.events;
        if (customEvents && typeof customEvents === 'object') {
            Object.assign(events, customEvents);
        }
    }
    return events;
};

const stripHtmlTags = (val) => {
    if (typeof val !== 'string') return val;
    return val
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&amp;/gi, '&')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'")
        .replace(/\s+/g, ' ')
        .trim();
};

/**
 * 获取单元格纯文本值与兜底
 */
const getCellValue = (column, row) => {
    if (column.formatter && typeof column.formatter === 'function') {
        return column.formatter(row);
    }
    let rawVal = row[column.prop];
    if (Array.isArray(rawVal)) {
        if (rawVal.length === 0) return '--';
        if (isTreeEnum(column?.enum)) {
            return getEnumLabelForValue(column, rawVal);
        }
        return rawVal.join(' / ');
    }
    if (column.stripHtml && typeof rawVal === 'string') {
        rawVal = stripHtmlTags(rawVal);
    }
    return (rawVal !== null && rawVal !== undefined && rawVal !== '') ? rawVal : '--';
};
</script>

<style scoped>
.table-tag-group {
    display: inline-flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 4px;
}
</style>
