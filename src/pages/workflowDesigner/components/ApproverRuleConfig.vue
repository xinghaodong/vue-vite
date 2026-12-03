<template>
    <div class="approver-rule-config">
        <!-- 1. 审批人来源类型 -->
        <el-form-item :label="isHitl ? '特批人来源 (HITL)' : '审批人来源'" required>
            <el-radio-group v-model="rule.assigneeType" size="small" class="type-radio-group" @change="handleTypeChange">
                <el-radio-button value="user">指定成员</el-radio-button>
                <el-radio-button value="dept_leader">部门负责人</el-radio-button>
                <el-radio-button value="role">按角色</el-radio-button>
                <el-radio-button value="form_field">表单字段</el-radio-button>
            </el-radio-group>
        </el-form-item>

        <!-- 2A. 指定成员 -->
        <template v-if="rule.assigneeType === 'user'">
            <el-form-item :label="isHitl ? '选择特批人' : '审批人'" required>
                <el-select
                    v-model="rule.assignees"
                    multiple
                    filterable
                    collapse-tags
                    collapse-tags-tooltip
                    :placeholder="isHitl ? '请选择特批复核人 (支持多选或签)' : '请选择审批人 (支持多选)'"
                    style="width: 100%"
                >
                    <el-option v-for="item in users" :key="item.id" :label="`${item.name} (${item.username})`" :value="item.id" />
                </el-select>
            </el-form-item>
        </template>

        <!-- 2B. 部门负责人 -->
        <template v-else-if="rule.assigneeType === 'dept_leader'">
            <el-form-item label="目标部门">
                <el-radio-group v-model="rule.deptSource" size="small">
                    <el-radio value="applicant">发起人所在部门</el-radio>
                    <el-radio value="specific">指定固定部门</el-radio>
                </el-radio-group>
            </el-form-item>

            <el-form-item v-if="rule.deptSource === 'specific'" label="选择部门" required>
                <el-tree-select
                    v-model="rule.targetOrgId"
                    :data="orgTree"
                    node-key="organid"
                    :props="{ children: 'children', label: 'organame', value: 'organid' }"
                    check-strictly
                    default-expand-all
                    filterable
                    placeholder="请选择组织或部门节点"
                    style="width: 100%"
                />
            </el-form-item>

            <el-form-item label="主管层级">
                <el-select v-model="rule.leaderLevel" style="width: 100%">
                    <el-option :value="1" label="直接部门负责人（第 1 级）" />
                    <el-option :value="2" label="上级分管负责人（第 2 级）" />
                    <el-option :value="3" label="再上一级负责人（第 3 级）" />
                </el-select>
            </el-form-item>

            <el-form-item label="若审批人为发起人本人">
                <el-select v-model="rule.selfApprovalStrategy" style="width: 100%">
                    <el-option value="escalate" label="自动向上一级部门负责人提交（推荐）" />
                    <el-option v-if="!isHitl" value="skip" label="自动跳过该节点" />
                    <el-option value="allow" label="允许本人审批通过" />
                </el-select>
            </el-form-item>
        </template>

        <!-- 2C. 按角色 -->
        <template v-else-if="rule.assigneeType === 'role'">
            <el-form-item label="选择角色" required>
                <el-select v-model="rule.roleId" filterable placeholder="请选择目标角色（如财务经理、部门主管）" style="width: 100%">
                    <el-option
                        v-for="r in activeRoles"
                        :key="r.id"
                        :label="r.name"
                        :value="r.id"
                    />
                </el-select>
            </el-form-item>

            <el-form-item label="角色匹配范围">
                <el-select v-model="rule.roleScope" style="width: 100%">
                    <el-option value="global" label="全公司范围（拥有该角色的全部人员）" />
                    <el-option value="dept" label="仅发起人所在直属部门内的该角色" />
                    <el-option value="dept_and_children" label="发起人部门及下级子部门内的该角色" />
                </el-select>
                <div class="rule-hint">
                    若使用通用角色（如「部门主管」），建议选后两项按发起人组织边界自动隔离。
                </div>
            </el-form-item>
        </template>

        <!-- 2D. 表单字段 -->
        <template v-else-if="rule.assigneeType === 'form_field'">
            <el-form-item label="关联表单字段" required>
                <el-select
                    v-model="rule.fieldKey"
                    filterable
                    placeholder="请选择表单中的部门或人员字段"
                    style="width: 100%"
                    @change="handleFieldKeyChange"
                >
                    <el-option
                        v-for="field in formFields"
                        :key="field.id"
                        :label="`${field.label} (${field.id})`"
                        :value="field.id"
                    />
                </el-select>
            </el-form-item>

            <el-form-item label="字段取值语义">
                <el-radio-group v-model="rule.fieldValueKind" size="small">
                    <el-radio value="org">部门/组织（找该部门负责人）</el-radio>
                    <el-radio value="user">系统人员（直接由该人审批）</el-radio>
                </el-radio-group>
            </el-form-item>
        </template>

        <!-- 3. 实时命中预览 / 空员告警（静态可确定范围） -->
        <div v-if="staticPreview.isDeterministic && rule.assigneeType !== 'user'" class="hit-preview-box" :class="{ 'is-empty': staticPreview.matchedUsers.length === 0 }">
            <template v-if="staticPreview.matchedUsers.length > 0">
                <div class="hit-preview-title">当前命中 {{ staticPreview.matchedUsers.length }} 人：</div>
                <div class="hit-preview-tags">
                    <el-tag v-for="u in staticPreview.matchedUsers" :key="u.id" size="small" type="success" effect="light">
                        {{ u.name }}
                    </el-tag>
                </div>
            </template>
            <template v-else>
                <div class="hit-preview-warn">
                    {{ staticPreview.warningText || '当前条件命中 0 人，请先配置人员或指定下方兜底审批人' }}
                </div>
            </template>
        </div>

        <!-- 4. 动态节点无人兜底策略 -->
        <template v-if="rule.assigneeType !== 'user'">
            <el-form-item label="无人审批时兜底策略">
                <el-select v-model="rule.emptyFallback" style="width: 100%">
                    <el-option value="escalate" label="沿组织树向上追溯上级负责人（推荐）" />
                    <el-option value="fallback_user" label="转交指定兜底审批人" />
                    <el-option v-if="!isHitl" value="auto_skip" label="无匹配审批人时自动跳过本节点" />
                </el-select>
                <div v-if="isHitl" class="rule-hint rule-hint--warn">
                    AI 异常挂起特批属于风控强制人工关口，不支持“自动跳过”。
                </div>
            </el-form-item>

            <el-form-item
                v-if="rule.emptyFallback === 'fallback_user' || rule.emptyFallback === 'escalate'"
                :label="rule.emptyFallback === 'fallback_user' ? '指定兜底审批人' : '最终兜底人（可选，顶层仍无人时触发）'"
                :required="rule.emptyFallback === 'fallback_user'"
            >
                <el-select
                    v-model="rule.fallbackUserId"
                    filterable
                    clearable
                    placeholder="请选择兜底人员（如超级管理员或行政主管）"
                    style="width: 100%"
                >
                    <el-option v-for="item in users" :key="item.id" :label="`${item.name} (${item.username})`" :value="item.id" />
                </el-select>
            </el-form-item>
        </template>

        <!-- 5. 多人审批方式 -->
        <el-form-item
            v-if="showApprovalMode"
            :label="isHitl ? '多人特批方式' : '多人审批方式'"
        >
            <el-radio-group v-model="rule.approvalMode">
                <el-radio value="or">或签 / 抢办（任意 1 人同意即可）</el-radio>
                <el-radio value="and">会签（所有审批人必须全部同意）</el-radio>
            </el-radio-group>
            <div class="rule-hint">
                {{
                    rule.approvalMode === 'and'
                        ? '会签模式：当前节点匹配的所有人都同意后，流程才推进。'
                        : '或签/抢办：任意 1 位匹配审批人同意后，流程即刻推进。'
                }}
            </div>
        </el-form-item>
    </div>
</template>

<script setup>
import { computed } from 'vue';
import { computeStaticPreviewUsers } from './approverRuleHelper';

const props = defineProps({
    modelValue: {
        type: Object,
        required: true,
    },
    isHitl: {
        type: Boolean,
        default: false,
    },
    users: {
        type: Array,
        default: () => [],
    },
    orgTree: {
        type: Array,
        default: () => [],
    },
    roles: {
        type: Array,
        default: () => [],
    },
    formFields: {
        type: Array,
        default: () => [],
    },
});

const rule = computed(() => props.modelValue);

const activeRoles = computed(() =>
    (props.roles || []).filter(r => Number(r.states ?? 1) !== 0),
);

const staticPreview = computed(() =>
    computeStaticPreviewUsers(rule.value, {
        users: props.users,
        orgTree: props.orgTree,
    }),
);

const showApprovalMode = computed(() => {
    if (rule.value.assigneeType === 'user') {
        return Array.isArray(rule.value.assignees) && rule.value.assignees.length > 1;
    }
    return rule.value.assigneeType === 'role' || (rule.value.assigneeType === 'form_field' && rule.value.fieldValueKind === 'user');
});

const handleTypeChange = nextType => {
    if (nextType === 'role' && !['fallback_user', 'escalate'].includes(rule.value.emptyFallback)) {
        rule.value.emptyFallback = 'fallback_user';
    } else if (nextType === 'dept_leader' && !rule.value.emptyFallback) {
        rule.value.emptyFallback = 'escalate';
    }
};

const handleFieldKeyChange = fieldKey => {
    const matched = (props.formFields || []).find(f => String(f.id) === String(fieldKey));
    if (!matched) return;
    if (matched.isOrgField || matched.type === 'cascader') {
        rule.value.fieldValueKind = 'org';
    } else if (matched.isUserField) {
        rule.value.fieldValueKind = 'user';
    }
};
</script>

<style scoped>
.approver-rule-config {
    width: 100%;
}

.type-radio-group {
    display: flex;
    flex-wrap: wrap;
}

.rule-hint {
    margin-top: 6px;
    font-size: 12px;
    line-height: 1.4;
    color: var(--el-text-color-secondary);
}

.rule-hint--warn {
    color: var(--el-color-warning);
}

.hit-preview-box {
    margin-bottom: 16px;
    padding: 10px 12px;
    border-radius: 6px;
    background-color: var(--el-fill-color-light);
    border: 1px solid var(--el-border-color-lighter);
}

.hit-preview-box.is-empty {
    border-color: var(--el-color-danger-light-5);
    background-color: var(--el-color-danger-light-9);
}

.hit-preview-title {
    font-size: 12px;
    font-weight: 600;
    color: var(--el-text-color-regular);
    margin-bottom: 6px;
}

.hit-preview-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
}

.hit-preview-warn {
    font-size: 12px;
    line-height: 1.45;
    color: var(--el-color-danger);
}
</style>
