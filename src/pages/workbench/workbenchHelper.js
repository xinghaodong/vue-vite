import { ElMessage } from 'element-plus';
import { getApprovalHistory } from '@/api/workflow';
import { getFormDesignDetail } from '@/api/formDesign';

/**
 * 加载工作台流程实例详情抽屉所需的表单结构与业务数据，避免多页面重复实现且统一报错去重
 */
export async function loadApprovalDrawerPayload(row, fallbackTitle = '审批详情') {
    try {
        const historyRes = await getApprovalHistory({ id: row.id });
        if (historyRes?.code && historyRes.code !== 200) return null;

        const data = historyRes?.data || {};
        const targetFormId = row.formId || data.formId;
        const targetWorkflowId = row.workflowId || data.workflowId || '';

        let formSchema = {};
        let uiConfig = {};
        let formName = row.title || fallbackTitle;

        if (data.formSchemaSnapshot) {
            formSchema =
                typeof data.formSchemaSnapshot === 'string'
                    ? JSON.parse(data.formSchemaSnapshot)
                    : data.formSchemaSnapshot;
            uiConfig = data.uiConfigSnapshot || {};
            formName = data.title || formName;
        } else if (targetFormId) {
            const res = await getFormDesignDetail({ id: targetFormId });
            if (res?.data) {
                formSchema = res.data.schema ? JSON.parse(res.data.schema) : {};
                uiConfig = res.data.ui_config || {};
                formName = res.data.name || formName;
            }
        }

        return {
            rowId: row.id,
            workflowId: targetWorkflowId,
            formSchema,
            uiConfig,
            formName,
            formData: data.formData || {},
        };
    } catch (err) {
        console.error('获取流程详情失败:', err);
        const handledMsg = err?.data?.message || err?.response?.data?.message;
        if (!handledMsg) {
            ElMessage.error(`加载${fallbackTitle}失败`);
        }
        return null;
    }
}

/**
 * 格式化时间展示为 YYYY-MM-DD HH:mm
 */
export function formatShortDateTime(val) {
    if (!val) return '-';
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return String(val);
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * 格式化相对时间（用于工作台待办/消息动态展示）
 */
export function formatRelativeTime(val) {
    if (!val) return '-';
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return String(val);
    const diffMs = Date.now() - d.getTime();
    if (diffMs < 0) return formatShortDateTime(val);
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1) return '刚刚';
    if (diffMin < 60) return `${diffMin} 分钟前`;
    const diffHour = Math.floor(diffMin / 60);
    if (diffHour < 24) return `${diffHour} 小时前`;
    const diffDay = Math.floor(diffHour / 24);
    if (diffDay < 7) return `${diffDay} 天前`;
    const pad = n => String(n).padStart(2, '0');
    return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const normalizeMenuUrl = url => {
    if (!url) return '';
    return url.startsWith('/') ? url : `/${url}`;
};

/**
 * 在当前用户已授权菜单树中按 component 路径查找对应菜单项
 */
export function findAuthorizedMenuByComponent(menus = [], targetComponent) {
    if (!Array.isArray(menus) || !targetComponent) return null;
    for (const item of menus) {
        if (!item) continue;
        if (item.component === targetComponent && item.url) {
            return {
                ...item,
                url: normalizeMenuUrl(item.url),
            };
        }
        if (Array.isArray(item.children) && item.children.length > 0) {
            const childHit = findAuthorizedMenuByComponent(item.children, targetComponent);
            if (childHit) return childHit;
        }
    }
    return null;
}

/**
 * 从当前登录用户已授权菜单树中递归提取动态发布的低代码 CRUD 业务台账入口
 */
export function extractAuthorizedLowcodeApps(menus = []) {
    const result = [];
    const seenUrls = new Set();

    const walk = (nodes, ancestors = []) => {
        if (!Array.isArray(nodes)) return;
        for (const item of nodes) {
            if (!item) continue;
            const currentPathNames = item.name ? [...ancestors, item.name] : ancestors;
            const url = normalizeMenuUrl(item.url);
            const isLowcodeRuntime =
                item.component === 'lowcodeCrud/CrudRuntimePage' ||
                (url && url.includes('/lowcode-runtime/'));

            if (isLowcodeRuntime && url && !seenUrls.has(url)) {
                seenUrls.add(url);
                const codeMatch = url.match(/\/lowcode-runtime\/([^/?#]+)/);
                const pageCode =
                    codeMatch?.[1] ||
                    (typeof item.code === 'string' ? item.code.replace(/^lowcode_/, '') : '');
                result.push({
                    id: item.id,
                    name: item.name || pageCode || '业务台账',
                    url,
                    icon: item.icon || 'Grid',
                    code: item.code || '',
                    pageCode,
                    groupLabel: ancestors.length > 0 ? ancestors.join(' / ') : '业务应用',
                });
            }

            if (Array.isArray(item.children) && item.children.length > 0) {
                walk(item.children, currentPathNames);
            }
        }
    };

    walk(menus, []);
    return result;
}

/**
 * 根据目标菜单项或兜底路由跳转，并同步更新顶部多标签页
 */
export async function navigateToAuthorizedMenu(router, menuStore, menuItem, fallbackPath = '', query = undefined) {
    const targetUrl = normalizeMenuUrl(menuItem?.url || fallbackPath);
    if (!targetUrl) return false;

    if (menuItem && menuStore?.changeMenu) {
        menuStore.changeMenu({
            name: menuItem.name,
            url: targetUrl,
            icon: menuItem.icon,
            code: menuItem.code,
        });
        menuStore.changeTabsValue?.(targetUrl);
    }

    await router.push({
        path: targetUrl,
        ...(query ? { query } : {}),
    });
    return true;
}
