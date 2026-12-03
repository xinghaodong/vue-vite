const toPositiveIdList = (raw) => {
    if (Array.isArray(raw)) {
        return Array.from(new Set(raw.map(v => Number(v)).filter(id => Number.isFinite(id) && id > 0)));
    }
    const single = Number(raw);
    return Number.isFinite(single) && single > 0 ? [single] : [];
};

export const findOrgInTree = (tree = [], targetId) => {
    if (!targetId) return null;
    for (const node of tree || []) {
        if (!node) continue;
        if (Number(node.organid) === Number(targetId)) return node;
        if (Array.isArray(node.children) && node.children.length > 0) {
            const found = findOrgInTree(node.children, targetId);
            if (found) return found;
        }
    }
    return null;
};

/**
 * 从节点 properties 提取标准审批人规则对象（统一兼容 rect 节点与 ai-agent HITL 特批人）
 */
export function extractApproverRule(properties = {}, isHitl = false) {
    if (isHitl) {
        const assigneeType = ['user', 'dept_leader', 'role', 'form_field'].includes(properties.specialAssigneeType)
            ? properties.specialAssigneeType
            : 'user';
        const assignees = toPositiveIdList(
            Array.isArray(properties.specialApprovers) && properties.specialApprovers.length > 0
                ? properties.specialApprovers
                : properties.specialApproverId,
        );
        const rawFallback = ['escalate', 'fallback_user'].includes(properties.specialEmptyFallback)
            ? properties.specialEmptyFallback
            : 'escalate';

        return {
            assigneeType,
            assignees,
            deptSource: properties.specialDeptSource === 'specific' ? 'specific' : 'applicant',
            targetOrgId: Number(properties.specialTargetOrgId) > 0 ? Number(properties.specialTargetOrgId) : null,
            leaderLevel: Math.max(1, Number(properties.specialLeaderLevel) || 1),
            selfApprovalStrategy:
                properties.specialSelfApprovalStrategy === 'allow' ? 'allow' : 'escalate',
            roleId: Number(properties.specialRoleId) > 0 ? Number(properties.specialRoleId) : null,
            roleScope: ['global', 'dept', 'dept_and_children'].includes(properties.specialRoleScope)
                ? properties.specialRoleScope
                : 'global',
            fieldKey: typeof properties.specialFieldKey === 'string' ? properties.specialFieldKey : '',
            fieldValueKind: properties.specialFieldValueKind === 'user' ? 'user' : 'org',
            emptyFallback: rawFallback,
            fallbackUserId: Number(properties.specialFallbackUserId) > 0 ? Number(properties.specialFallbackUserId) : null,
            approvalMode: properties.specialApprovalMode === 'and' ? 'and' : 'or',
        };
    }

    const assigneeType = ['user', 'dept_leader', 'role', 'form_field'].includes(properties.assigneeType)
        ? properties.assigneeType
        : 'user';
    const assignees = toPositiveIdList(
        Array.isArray(properties.assignees) && properties.assignees.length > 0
            ? properties.assignees
            : properties.assignee,
    );
    const defaultFallback = assigneeType === 'role' ? 'fallback_user' : 'escalate';
    const emptyFallback = ['escalate', 'fallback_user', 'auto_skip'].includes(properties.emptyFallback)
        ? properties.emptyFallback
        : defaultFallback;

    return {
        assigneeType,
        assignees,
        deptSource: properties.deptSource === 'specific' ? 'specific' : 'applicant',
        targetOrgId: Number(properties.targetOrgId) > 0 ? Number(properties.targetOrgId) : null,
        leaderLevel: Math.max(1, Number(properties.leaderLevel) || 1),
        selfApprovalStrategy: ['escalate', 'skip', 'allow'].includes(properties.selfApprovalStrategy)
            ? properties.selfApprovalStrategy
            : 'escalate',
        roleId: Number(properties.roleId) > 0 ? Number(properties.roleId) : null,
        roleScope: ['global', 'dept', 'dept_and_children'].includes(properties.roleScope)
            ? properties.roleScope
            : 'global',
        fieldKey: typeof properties.fieldKey === 'string' ? properties.fieldKey : '',
        fieldValueKind: properties.fieldValueKind === 'user' ? 'user' : 'org',
        emptyFallback,
        fallbackUserId: Number(properties.fallbackUserId) > 0 ? Number(properties.fallbackUserId) : null,
        approvalMode: properties.approvalMode === 'and' ? 'and' : 'or',
    };
}

/**
 * 实时预览静态可确定范围（指定成员 / 指定固定部门负责人 / 全公司角色）的命中人名单
 */
export function computeStaticPreviewUsers(rule, { users = [], orgTree = [] } = {}) {
    if (!rule) return { isDeterministic: false, matchedUsers: [] };

    if (rule.assigneeType === 'user') {
        const matched = (rule.assignees || [])
            .map(id => users.find(u => Number(u.id) === Number(id)))
            .filter(Boolean);
        return { isDeterministic: true, matchedUsers: matched };
    }

    if (rule.assigneeType === 'dept_leader' && rule.deptSource === 'specific') {
        if (!rule.targetOrgId) {
            return { isDeterministic: true, matchedUsers: [], warningText: '请先选择目标部门' };
        }
        const org = findOrgInTree(orgTree, rule.targetOrgId);
        if (!org) {
            return { isDeterministic: true, matchedUsers: [], warningText: '未找到选中的组织节点' };
        }
        const leaderId = Number(org.leaderUserId || org.leaderUser?.id || 0);
        if (!leaderId) {
            return {
                isDeterministic: true,
                matchedUsers: [],
                warningText: `「${org.organame}」暂未设置部门负责人，请前往组织架构设置负责人或配置下方兜底策略`,
            };
        }
        const matchedUser = users.find(u => Number(u.id) === leaderId) || org.leaderUser;
        return {
            isDeterministic: true,
            matchedUsers: matchedUser ? [{ id: leaderId, name: matchedUser.name || matchedUser.username }] : [],
        };
    }

    if (rule.assigneeType === 'role' && rule.roleScope === 'global') {
        if (!rule.roleId) {
            return { isDeterministic: true, matchedUsers: [], warningText: '请先选择审批角色' };
        }
        const matched = users.filter(
            u => Array.isArray(u.roles) && u.roles.some(r => Number(r.id) === Number(rule.roleId)),
        );
        return {
            isDeterministic: true,
            matchedUsers: matched,
            ...(matched.length === 0
                ? { warningText: '当前没有任何员工分配此角色，请前往员工管理分配或配置下方兜底策略' }
                : {}),
        };
    }

    return { isDeterministic: false, matchedUsers: [] };
}

/**
 * 生成画布节点右上角徽章与未流转历史展示用的简洁标签
 */
export function buildApproverBadgeLabel(rule, { users = [], orgTree = [], roles = [], formFields = [] } = {}) {
    if (!rule) return '';

    if (rule.assigneeType === 'user') {
        const names = (rule.assignees || [])
            .map(id => users.find(u => Number(u.id) === Number(id))?.name)
            .filter(Boolean);
        return names.join(', ');
    }

    if (rule.assigneeType === 'dept_leader') {
        if (rule.deptSource === 'specific') {
            const org = findOrgInTree(orgTree, rule.targetOrgId);
            return org ? `${org.organame}主管` : '指定部门主管';
        }
        return rule.leaderLevel > 1 ? `上${rule.leaderLevel}级主管` : '部门主管';
    }

    if (rule.assigneeType === 'role') {
        const role = roles.find(r => Number(r.id) === Number(rule.roleId));
        const roleName = role?.name || '角色';
        return rule.roleScope === 'global' ? `角色:${roleName}` : `本部门·${roleName}`;
    }

    if (rule.assigneeType === 'form_field') {
        const field = formFields.find(f => String(f.id) === String(rule.fieldKey));
        return `字段:${field?.label || rule.fieldKey || '表单'}`;
    }

    return '动态审批';
}

/**
 * 校验节点配置（同时用于抽屉确认与保存整张流程图前校验）
 */
export function validateApproverRule(rule, nodeName = '审批节点', isHitl = false, dicts = {}) {
    const label = isHitl ? `AI智能审查节点【${nodeName}】的人机协同特批人(HITL)` : `审批节点【${nodeName}】`;

    if (isHitl && rule.emptyFallback === 'auto_skip') {
        return `${label}禁止配置“自动跳过”`;
    }

    if (rule.assigneeType === 'user') {
        if (!Array.isArray(rule.assignees) || rule.assignees.length === 0) {
            return isHitl
                ? `AI智能审查节点【${nodeName}】必须配置【人机协同特批人 (HITL)】`
                : `审批节点【${nodeName}】未配置审批人`;
        }
        return null;
    }

    if (rule.assigneeType === 'dept_leader' && rule.deptSource === 'specific' && !rule.targetOrgId) {
        return `${label}选择了“指定部门负责人”，请选择目标部门`;
    }
    if (rule.assigneeType === 'role' && !rule.roleId) {
        return `${label}选择了“按角色审批”，请选择审批角色`;
    }
    if (rule.assigneeType === 'form_field' && !rule.fieldKey) {
        return `${label}选择了“读取表单字段”，请选择对应表单字段`;
    }
    if (rule.emptyFallback === 'fallback_user' && !rule.fallbackUserId) {
        return `${label}的兜底策略选择了“转交指定兜底人”，请选择兜底审批人`;
    }

    // 静态可预测场景若命中 0 人且未设 fallbackUserId / auto_skip，拦截保存防止空转
    if (dicts.users?.length) {
        const preview = computeStaticPreviewUsers(rule, dicts);
        if (
            preview.isDeterministic &&
            preview.matchedUsers.length === 0 &&
            !rule.fallbackUserId &&
            rule.emptyFallback !== 'auto_skip'
        ) {
            return `${label}当前命中 0 人（${preview.warningText || '部门无负责人或角色下无员工'}），请先配置人员或指定兜底审批人`;
        }
    }

    return null;
}

/**
 * 将标准规则写回 node.properties（兼容旧字段 assignee / assignees / specialApproverId）
 */
export function buildPropertiesFromApproverRule(rule, isHitl = false, dicts = {}) {
    const badgeLabel = buildApproverBadgeLabel(rule, dicts);
    const matchedNames = (rule.assignees || [])
        .map(id => dicts.users?.find(u => Number(u.id) === Number(id))?.name)
        .filter(Boolean);

    if (isHitl) {
        return {
            specialAssigneeType: rule.assigneeType,
            specialApprovers: rule.assigneeType === 'user' ? [...rule.assignees] : [],
            specialApproverId: rule.assigneeType === 'user' ? (rule.assignees[0] || '') : '',
            specialApproverName: rule.assigneeType === 'user' ? matchedNames.join(', ') : badgeLabel,
            specialAssigneeLabel: badgeLabel,
            specialDeptSource: rule.deptSource,
            specialTargetOrgId: rule.targetOrgId,
            specialLeaderLevel: rule.leaderLevel,
            specialSelfApprovalStrategy: rule.selfApprovalStrategy,
            specialRoleId: rule.roleId,
            specialRoleScope: rule.roleScope,
            specialFieldKey: rule.fieldKey,
            specialFieldValueKind: rule.fieldValueKind,
            specialEmptyFallback: rule.emptyFallback === 'auto_skip' ? 'escalate' : rule.emptyFallback,
            specialFallbackUserId: rule.fallbackUserId,
            specialApprovalMode: rule.approvalMode || 'or',
        };
    }

    return {
        assigneeType: rule.assigneeType,
        assignees: rule.assigneeType === 'user' ? [...rule.assignees] : [],
        assignee: rule.assigneeType === 'user' ? (rule.assignees[0] || '') : '',
        assigneeNames: rule.assigneeType === 'user' ? matchedNames : [],
        assigneeName: rule.assigneeType === 'user' ? matchedNames.join(', ') : badgeLabel,
        assigneeLabel: badgeLabel,
        deptSource: rule.deptSource,
        targetOrgId: rule.targetOrgId,
        leaderLevel: rule.leaderLevel,
        selfApprovalStrategy: rule.selfApprovalStrategy,
        roleId: rule.roleId,
        roleScope: rule.roleScope,
        fieldKey: rule.fieldKey,
        fieldValueKind: rule.fieldValueKind,
        emptyFallback: rule.emptyFallback,
        fallbackUserId: rule.fallbackUserId,
        approvalMode: rule.approvalMode || 'or',
    };
}
