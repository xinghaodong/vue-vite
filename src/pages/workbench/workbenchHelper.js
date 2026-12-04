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
