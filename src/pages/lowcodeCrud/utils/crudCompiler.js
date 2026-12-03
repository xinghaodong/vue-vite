import { getWidget } from '@/pages/formDesign/widgets/index.js';

const DEFAULT_TAG_PALETTE = ['primary', 'success', 'warning', 'info', 'danger'];
const VALID_TAG_TYPES = new Set(DEFAULT_TAG_PALETTE);
const VALID_SPANS = new Set([6, 8, 12, 24]);

const WIDGET_ALIAS_MAP = {
    text: 'input',
    string: 'input',
    input: 'input',
    number: 'number',
    integer: 'number',
    float: 'number',
    textarea: 'textarea',
    select: 'select',
    enum: 'select',
    radio: 'radio',
    checkbox: 'checkbox',
    switch: 'switch',
    boolean: 'switch',
    date: 'date-picker',
    datetime: 'date-picker',
    'date-picker': 'date-picker',
    slider: 'slider',
    upload: 'upload',
    file: 'upload',
    richtext: 'richtext',
    rich_text: 'richtext',
    cascader: 'cascader',
};

/**
 * 依据语义关键词推断状态标签色系（纯声明式，无脚本执行）
 */
function inferTagType(label, index) {
    const text = String(label || '').toLowerCase();
    if (/启用|正常|完成|已发布|通过|成功|在线|已支付|同意|是/.test(text)) return 'success';
    if (/禁用|停用|关闭|取消|归档|离线|草稿|否/.test(text)) return 'info';
    if (/待|审核|处理中|进行中|预警|中/.test(text)) return 'warning';
    if (/失败|异常|驳回|拒绝|紧急|高|逾期|错误/.test(text)) return 'danger';
    return DEFAULT_TAG_PALETTE[index % DEFAULT_TAG_PALETTE.length];
}

function normalizeOptionNode(opt, idx) {
    if (opt && typeof opt === 'object') {
        const label = opt.label ?? String(opt.value ?? '');
        const rawTag = opt.tagType ?? opt.type;
        const node = {
            label: String(label),
            value: opt.value !== undefined ? opt.value : String(label),
            tagType: VALID_TAG_TYPES.has(rawTag) ? rawTag : inferTagType(label, idx),
        };
        if (Array.isArray(opt.children) && opt.children.length > 0) {
            node.children = opt.children.map((child, childIdx) => normalizeOptionNode(child, childIdx));
        }
        return node;
    }
    return {
        label: String(opt),
        value: opt,
        tagType: inferTagType(opt, idx),
    };
}

function stripTagTypeFromOptions(options = []) {
    return options.map(opt => {
        const clean = { label: opt.label, value: opt.value };
        if (Array.isArray(opt.children) && opt.children.length > 0) {
            clean.children = stripTagTypeFromOptions(opt.children);
        }
        return clean;
    });
}

/**
 * 标准化选项字典（确保包含 label/value/tagType，支持 cascader 多级 children 树）
 */
export function normalizeFieldOptions(field) {
    if (Array.isArray(field?.options) && field.options.length > 0) {
        return field.options.map((opt, idx) => normalizeOptionNode(opt, idx));
    }

    if (field?.widgetType === 'switch' || field?.dataType === 'boolean') {
        return [
            { label: '是', value: true, tagType: 'success' },
            { label: '否', value: false, tagType: 'info' },
        ];
    }

    return [];
}

/**
 * 推导标准物料类型
 */
export function resolveWidgetType(field) {
    const raw = String(field?.widgetType || '').toLowerCase().trim();
    if (WIDGET_ALIAS_MAP[raw]) return WIDGET_ALIAS_MAP[raw];

    const dataType = String(field?.dataType || '').toLowerCase().trim();
    if (dataType === 'number') return 'number';
    if (dataType === 'boolean') return 'switch';
    if (dataType === 'date' || dataType === 'datetime') return 'date-picker';
    if (dataType === 'enum') return 'select';
    if (dataType === 'array') return 'checkbox';
    return 'input';
}

function getDefaultColumnWidth(field, widgetType) {
    if (field?.width) return field.width;
    if (widgetType === 'switch') return 100;
    if (widgetType === 'number' || widgetType === 'slider') return 110;
    if (widgetType === 'date-picker') return field?.dataType === 'datetime' ? 170 : 130;
    if (widgetType === 'select' || widgetType === 'radio') return 120;
    if (widgetType === 'cascader') return 170;
    if (widgetType === 'textarea' || widgetType === 'richtext') return 200;
    return 140;
}

export function isOrgCascaderField(field) {
    return Boolean(field?.defaultCurrentOrg || String(field?.apiUrl || '').includes('/orgManagement'));
}

function cloneOptionTree(options = []) {
    if (!Array.isArray(options)) return [];
    return options.map(opt => {
        const clean = { label: opt.label, value: opt.value };
        if (Array.isArray(opt.children) && opt.children.length > 0) {
            clean.children = cloneOptionTree(opt.children);
        }
        return clean;
    });
}

function buildSearchConfig(field, widgetType, enumOptions, order) {
    if (!field?.searchable) return undefined;

    if (widgetType === 'cascader') {
        const isOrg = isOrgCascaderField(field);
        return {
            el: 'cascader',
            order,
            props: {
                options: stripTagTypeFromOptions(enumOptions),
                placeholder: field.placeholder || `请选择${field.label || field.key}`,
                clearable: true,
                filterable: true,
                props: {
                    checkStrictly: true,
                    emitPath: !isOrg,
                },
            },
        };
    }

    if (
        ['select', 'radio', 'checkbox', 'switch'].includes(widgetType) ||
        enumOptions.length > 0 ||
        field.defaultCurrentUser ||
        field.apiUrl
    ) {
        return {
            el: 'select',
            order,
            options: enumOptions,
            props: {
                placeholder: `请选择${field.label || field.key}`,
                clearable: true,
                filterable: true,
            },
        };
    }

    if (widgetType === 'date-picker' || field.dataType === 'date' || field.dataType === 'datetime') {
        return {
            el: 'date',
            order,
            props: {
                type: 'daterange',
                valueFormat: 'YYYY-MM-DD',
                rangeSeparator: '至',
                startPlaceholder: '开始日期',
                endPlaceholder: '结束日期',
                clearable: true,
            },
        };
    }

    if (widgetType === 'number' || field.dataType === 'number') {
        return {
            el: 'input',
            order,
            props: {
                placeholder: `请输入${field.label || field.key}`,
                clearable: true,
            },
        };
    }

    return {
        el: 'input',
        order,
        props: {
            placeholder: field.placeholder || `请输入${field.label || field.key}`,
            clearable: true,
        },
    };
}

/**
 * 将单一 FieldMetadata IR 编译为 ProTable columns 配置
 */
export function compileTableColumns(fieldsIr = [], tableConfig = {}, options = {}) {
    if (!Array.isArray(fieldsIr)) return [];

    const { includeOperation = true, remoteOptionsMap = {} } = options;
    const cols = [];

    if (tableConfig?.showSelection !== false) {
        cols.push({ type: 'selection', fixed: 'left', width: 50 });
    }
    if (tableConfig?.showIndex !== false) {
        cols.push({ type: 'index', label: '#', width: 60, align: 'center' });
    }

    let searchOrder = 1;
    fieldsIr.forEach(field => {
        if (!field || !field.key) return;

        const showInTable = field.showInTable !== false;
        const searchable = Boolean(field.searchable);
        if (!showInTable && !searchable) return;

        const widgetType = resolveWidgetType(field);
        const staticEnumOptions = normalizeFieldOptions(field);
        const remoteEnumOptions = Array.isArray(remoteOptionsMap?.[field.key])
            ? remoteOptionsMap[field.key]
            : [];
        const hasDictRemote = Boolean(field.dictCode) && remoteEnumOptions.length > 0;
        const enumOptions = hasDictRemote
            ? remoteEnumOptions
            : staticEnumOptions.length > 0
              ? staticEnumOptions
              : remoteEnumOptions;
        const isRemoteOnlyEnum = !hasDictRemote && staticEnumOptions.length === 0 && remoteEnumOptions.length > 0;

        const shouldTag =
            field.tag !== undefined
                ? Boolean(field.tag)
                : Boolean(
                      (hasDictRemote
                          ? enumOptions.some(o => Boolean(o?.tagType))
                          : !isRemoteOnlyEnum) &&
                          enumOptions.length > 0 &&
                          ['select', 'radio', 'checkbox', 'switch'].includes(widgetType)
                  );

        const col = {
            prop: String(field.key),
            label: field.label || String(field.key),
            minWidth: getDefaultColumnWidth(field, widgetType),
            isShow: showInTable,
        };

        if (widgetType === 'richtext') {
            col.stripHtml = true;
        }

        if (field.width) {
            col.width = field.width;
        }

        if (enumOptions.length > 0) {
            col.enum = enumOptions;
            col.align = 'center';
        }

        if (shouldTag) {
            col.tag = true;
            col.align = 'center';
        } else if (['number', 'slider', 'date-picker', 'switch'].includes(widgetType)) {
            col.align = 'center';
        }

        const searchCfg = buildSearchConfig(field, widgetType, enumOptions, searchOrder);
        if (searchCfg) {
            col.search = searchCfg;
            searchOrder += 1;
        }

        cols.push(col);
    });

    if (includeOperation) {
        cols.push({
            prop: 'operation',
            label: '操作',
            width: tableConfig?.operationWidth || 160,
            fixed: 'right',
            align: 'center',
        });
    }

    return cols;
}

/**
 * 将单个 FieldMetadata IR 编译为 DynamicForm 表单物料节点
 * 使用确定性 ID（直接映射为 field.key），严禁动态脚本/eval
 */
function compileFieldToWidget(field) {
    const widgetType = resolveWidgetType(field);
    const widgetDef = getWidget(widgetType) || getWidget('input');
    const baseNode = widgetDef ? widgetDef.createDefault() : { type: 'input', component: 'el-input', props: {} };

    const safeProps = { ...(baseNode.props || {}) };
    // 移除设计器默认的计算表达式及可能不合理的数字上下限
    delete safeProps.isComputed;
    delete safeProps.dependencies;
    delete safeProps.computedExpression;
    if (widgetType === 'number') {
        delete safeProps.min;
        delete safeProps.max;
        safeProps.precision = undefined;
    }

    const label = field.label || String(field.key);
    const isSelectLike = ['select', 'radio', 'checkbox', 'cascader', 'date-picker'].includes(widgetType);

    safeProps.label = label;
    safeProps.required = Boolean(field.required);
    safeProps.disabled = field.editable === false;
    safeProps.placeholder =
        field.placeholder || (isSelectLike ? `请选择${label}` : `请输入${label}`);

    if (['select', 'radio', 'checkbox', 'cascader'].includes(widgetType)) {
        const opts = normalizeFieldOptions(field);
        safeProps.options = stripTagTypeFromOptions(opts);
    }

    if (field.apiUrl) {
        safeProps.apiUrl = String(field.apiUrl);
    }

    if (field.dictCode) {
        safeProps.dictCode = String(field.dictCode);
    }

    if (field.defaultCurrentUser !== undefined) {
        safeProps.defaultCurrentUser = Boolean(field.defaultCurrentUser);
    }

    if (field.defaultCurrentOrg !== undefined) {
        safeProps.defaultCurrentOrg = Boolean(field.defaultCurrentOrg);
    }

    if (widgetType === 'cascader' && isOrgCascaderField(field)) {
        safeProps.apiUrl = safeProps.apiUrl || '/orgManagement';
        safeProps.props = {
            ...(safeProps.props || {}),
            checkStrictly: true,
            emitPath: false,
        };
    }

    if (widgetType === 'date-picker') {
        const isDateTime = field.dataType === 'datetime';
        safeProps.type = isDateTime ? 'datetime' : 'date';
        safeProps.format = isDateTime ? 'YYYY-MM-DD HH:mm:ss' : 'YYYY-MM-DD';
        safeProps.valueFormat = isDateTime ? 'YYYY-MM-DD HH:mm:ss' : 'YYYY-MM-DD';
    }

    if (widgetType === 'input') {
        safeProps.maxlength = field.maxlength || 200;
        safeProps.ruleType = field.ruleType || 'none';
    }

    return {
        id: String(field.key),
        type: baseNode.type || widgetType,
        component: baseNode.component || 'el-input',
        props: safeProps,
    };
}

/**
 * 将字段列表按 span 分组编译为连续的 Grid 行或整行节点
 */
function compileFieldListToGridRows(targetFields = [], rowIdPrefix = 'grid_row') {
    const schema = [];
    let pendingRow = [];
    let pendingSpan = 0;
    let rowIdx = 0;

    const flushRow = () => {
        if (pendingRow.length === 0) return;
        if (pendingRow.length === 1 && pendingRow[0].span >= 24) {
            schema.push(pendingRow[0].node);
        } else {
            const cols = [];
            const slots = {};
            pendingRow.forEach((entry, idx) => {
                const slotName = `col_${idx}`;
                cols.push({ span: entry.span, slot: slotName });
                slots[slotName] = [entry.node];
            });
            schema.push({
                id: `${rowIdPrefix}_${rowIdx}`,
                type: 'grid',
                category: 'layout',
                isContainer: true,
                props: {
                    gutter: 16,
                    columns: cols,
                },
                slots,
            });
            rowIdx += 1;
        }
        pendingRow = [];
        pendingSpan = 0;
    };

    targetFields.forEach(field => {
        const widgetType = resolveWidgetType(field);
        const rawSpan = Number(field.span);
        const span =
            widgetType === 'textarea' || widgetType === 'richtext' || widgetType === 'upload'
                ? 24
                : VALID_SPANS.has(rawSpan)
                  ? rawSpan
                  : 12;

        const node = compileFieldToWidget(field);

        if (span >= 24) {
            flushRow();
            schema.push(node);
            return;
        }

        if (pendingSpan + span > 24) {
            flushRow();
        }
        pendingRow.push({ span, node });
        pendingSpan += span;
        if (pendingSpan === 24) {
            flushRow();
        }
    });

    flushRow();
    return schema;
}

/**
 * 按 field.group 归组（保持原始出现顺序）
 */
function groupFieldsBySection(targetFields = []) {
    const groupMap = new Map();
    targetFields.forEach(field => {
        const groupName = String(field.group || '').trim() || '基本信息';
        if (!groupMap.has(groupName)) {
            groupMap.set(groupName, []);
        }
        groupMap.get(groupName).push(field);
    });
    return Array.from(groupMap.entries()).map(([name, fields]) => ({ name, fields }));
}

/**
 * 将 FieldMetadata IR 编译为 DynamicForm schema（支持 flat 平铺 / card 分组卡片 / tabs 标签页）
 */
export function compileFormSchema(fieldsIr = [], options = {}) {
    if (!Array.isArray(fieldsIr)) return [];

    const { includeReadonly = true, layoutMode = 'flat' } = options;
    const targetFields = includeReadonly
        ? fieldsIr.filter(f => f && f.key)
        : fieldsIr.filter(f => f && f.key && f.editable !== false);

    if (targetFields.length === 0) return [];

    if (layoutMode === 'card') {
        const groups = groupFieldsBySection(targetFields);
        return groups.map((group, gIdx) => ({
            id: `card_group_${gIdx}`,
            type: 'card',
            category: 'layout',
            isContainer: true,
            props: {
                title: group.name,
                shadow: 'never',
                bordered: true,
            },
            slots: {
                default: compileFieldListToGridRows(group.fields, `card_${gIdx}_row`),
            },
        }));
    }

    if (layoutMode === 'tabs') {
        const groups = groupFieldsBySection(targetFields);
        const panes = [];
        const slots = {};
        groups.forEach((group, gIdx) => {
            const slotKey = `tab_${gIdx}`;
            panes.push({ label: group.name, slot: slotKey });
            slots[slotKey] = compileFieldListToGridRows(group.fields, `tab_${gIdx}_row`);
        });
        return [
            {
                id: 'tabs_main',
                type: 'tabs',
                category: 'layout',
                isContainer: true,
                props: {
                    tabType: 'border-card',
                    tabPosition: 'top',
                    activeTab: panes[0]?.slot || 'tab_0',
                    panes,
                },
                slots,
            },
        ];
    }

    return compileFieldListToGridRows(targetFields, 'grid_row');
}

/**
 * 标准化 DynamicForm uiConfig
 */
export function compileUiConfig(uiConfig = {}) {
    return {
        labelWidth: Number(uiConfig?.labelWidth) || 100,
        labelPosition: uiConfig?.labelPosition || 'right',
        size: uiConfig?.size || 'default',
        dialogWidth: uiConfig?.dialogWidth || '740px',
        layoutMode: ['flat', 'card', 'tabs'].includes(uiConfig?.layoutMode) ? uiConfig.layoutMode : 'flat',
    };
}

/**
 * 根据 IR 构建新建记录的默认表单值
 */
export function buildInitialFormData(fieldsIr = []) {
    const data = {};
    if (!Array.isArray(fieldsIr)) return data;

    fieldsIr.forEach(field => {
        if (!field || !field.key) return;
        const widgetType = resolveWidgetType(field);

        if (field.defaultValue !== undefined) {
            data[field.key] = field.defaultValue;
            return;
        }

        if (
            widgetType === 'checkbox' ||
            widgetType === 'upload' ||
            (widgetType === 'cascader' && !isOrgCascaderField(field))
        ) {
            data[field.key] = [];
        } else if (widgetType === 'cascader') {
            data[field.key] = null;
        } else if (widgetType === 'switch') {
            data[field.key] = false;
        } else if (widgetType === 'slider') {
            data[field.key] = 0;
        } else if (widgetType === 'number') {
            data[field.key] = undefined;
        } else {
            data[field.key] = '';
        }
    });

    return data;
}

/**
 * 递归为持久化精修过的 formSchema 注入远端动态选项（如系统人员、字典接口）
 */
function hydrateFormSchemaWithRemoteOptions(nodes = [], remoteOptionsMap = {}) {
    if (!Array.isArray(nodes)) return [];
    return nodes.map(node => {
        if (!node || typeof node !== 'object') return node;
        const cloned = {
            ...node,
            props: node.props ? { ...node.props } : {},
        };

        if (cloned.id && Array.isArray(remoteOptionsMap[cloned.id]) && remoteOptionsMap[cloned.id].length > 0) {
            cloned.props.options = cloneOptionTree(remoteOptionsMap[cloned.id]);
        }

        if (cloned.slots && typeof cloned.slots === 'object') {
            const nextSlots = {};
            for (const [slotName, children] of Object.entries(cloned.slots)) {
                nextSlots[slotName] = Array.isArray(children)
                    ? hydrateFormSchemaWithRemoteOptions(children, remoteOptionsMap)
                    : children;
            }
            cloned.slots = nextSlots;
        }

        return cloned;
    });
}

function parseSavedFormSchema(rawSchema) {
    let list = rawSchema;
    if (typeof list === 'string') {
        try {
            list = JSON.parse(list);
        } catch {
            return null;
        }
    }
    if (!Array.isArray(list) || list.length === 0) return null;
    const hasInvalid = list.some(
        item => !item || typeof item !== 'object' || Array.isArray(item) || (!item.props && !item.slots)
    );
    return hasInvalid ? null : list;
}

/**
 * 一站式编译完整模块配置（Single Source of Truth）
 */
export function compileCrudModule(schemaPayload = {}, options = {}) {
    const fieldsIr = Array.isArray(schemaPayload.fieldsIr) ? schemaPayload.fieldsIr : [];
    const tableConfig = schemaPayload.tableConfig || {};
    const uiConfig = compileUiConfig(schemaPayload.uiConfig || {});
    const remoteOptionsMap = options?.remoteOptionsMap || {};
    const savedFormSchema = options?.preferFieldsIr ? null : parseSavedFormSchema(schemaPayload.formSchema);

    const compiledFormSchema = savedFormSchema
        ? hydrateFormSchemaWithRemoteOptions(savedFormSchema, remoteOptionsMap)
        : hydrateFormSchemaWithRemoteOptions(
              compileFormSchema(fieldsIr, { layoutMode: uiConfig.layoutMode }),
              remoteOptionsMap
          );

    return {
        fieldsIr,
        columns: compileTableColumns(fieldsIr, tableConfig, { remoteOptionsMap }),
        previewColumns: compileTableColumns(fieldsIr, tableConfig, {
            includeOperation: true,
            remoteOptionsMap,
        }),
        formSchema: compiledFormSchema,
        uiConfig,
        tableConfig: {
            title: tableConfig.title || schemaPayload.name || '数据列表',
            pagination: tableConfig.pagination !== false,
            showSelection: tableConfig.showSelection !== false,
            showIndex: tableConfig.showIndex !== false,
            operationWidth: tableConfig.operationWidth || 160,
            visibilityMode: tableConfig.visibilityMode === 'public_readonly' ? 'public_readonly' : 'rbac',
        },
    };
}

function pickFirstLeafPath(options = []) {
    if (!Array.isArray(options) || options.length === 0) return [];
    const first = options[0];
    if (!first || first.value === undefined) return [];
    if (Array.isArray(first.children) && first.children.length > 0) {
        return [first.value, ...pickFirstLeafPath(first.children)];
    }
    return [first.value];
}

/**
 * 基于 FieldMetadata IR 生成纯本地预览示例行（供 AI 工厂实时沙盒预览）
 */
export function generateSampleRows(fieldsIr = [], count = 3) {
    if (!Array.isArray(fieldsIr) || fieldsIr.length === 0) return [];
    const rows = [];
    for (let i = 0; i < count; i++) {
        const row = { id: i + 1 };
        fieldsIr.forEach(field => {
            if (!field || !field.key) return;
            const widgetType = resolveWidgetType(field);
            const opts = normalizeFieldOptions(field);
            if (widgetType === 'cascader') {
                if (isOrgCascaderField(field)) {
                    const picked = opts[i % Math.max(1, opts.length)];
                    row[field.key] = picked ? picked.value : null;
                } else {
                    const picked = opts[i % Math.max(1, opts.length)];
                    row[field.key] = picked ? pickFirstLeafPath([picked]) : [];
                }
            } else if (opts.length > 0) {
                const pick = opts[i % opts.length];
                row[field.key] = widgetType === 'checkbox' ? [pick.value] : pick.value;
            } else if (widgetType === 'switch') {
                row[field.key] = i % 2 === 0;
            } else if (widgetType === 'number' || widgetType === 'slider') {
                row[field.key] = (i + 1) * 10;
            } else if (widgetType === 'date-picker') {
                row[field.key] = field.dataType === 'datetime' ? `2026-11-2${i + 1} 10:30:00` : `2026-11-2${i + 1}`;
            } else if (widgetType === 'upload') {
                row[field.key] = [];
            } else {
                row[field.key] = `${field.label || field.key}示例 ${i + 1}`;
            }
        });
        rows.push(row);
    }
    return rows;
}
