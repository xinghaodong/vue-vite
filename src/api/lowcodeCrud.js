import { oGet, oPost } from '@/utils/request';

const BASE_URL = (import.meta.env.VITE_PROXY_DOMAIN || '/api').replace(/\/$/, '');

/**
 * AI 同步生成 / 增量微调 CRUD Schema（非流式兜底）
 * @param {{
 *   prompt: string,
 *   existingCode?: string,
 *   currentFieldsIr?: Array<any>,
 *   currentName?: string,
 *   currentDescription?: string
 * }} params
 */
export function generateCrudSchema(params) {
    return oPost('/lowcode-crud/generate', params);
}

/**
 * SSE 流式生成 / 增量微调 CRUD Schema（POST + ReadableStream，支持 JWT 鉴权与长 Prompt）
 * 事件格式: event: think | field | done | error
 *
 * @param {{
 *   prompt: string,
 *   existingCode?: string,
 *   currentFieldsIr?: Array<any>,
 *   currentName?: string,
 *   currentDescription?: string
 * }} payload
 * @param {{
 *   onThink?: (data: any) => void,
 *   onField?: (data: any) => void,
 *   onDone?: (data: any) => void,
 *   onError?: (err: Error | any) => void,
 *   signal?: AbortSignal
 * }} handlers
 */
export async function streamGenerateCrudSchema(payload, handlers = {}) {
    const { onThink, onField, onDone, onError, signal } = handlers;
    const token = sessionStorage.getItem('token') || '';

    const dispatchEvent = (eventName, rawData) => {
        if (!rawData) return;
        let parsed = rawData;
        try {
            parsed = JSON.parse(rawData);
        } catch {
            // 保留原始文本
        }
        const type = parsed?.type || eventName || 'message';
        if (type === 'think') {
            onThink?.(parsed);
        } else if (type === 'field') {
            onField?.(parsed);
        } else if (type === 'done') {
            onDone?.(parsed);
        } else if (type === 'error') {
            onError?.(parsed);
        }
    };

    try {
        const response = await fetch(`${BASE_URL}/lowcode-crud/generate/stream`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'text/event-stream',
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify(payload),
            signal,
        });

        if (!response.ok) {
            const errText = await response.text().catch(() => '');
            let errMsg = `AI 生成请求失败 (${response.status})`;
            try {
                const errJson = JSON.parse(errText);
                errMsg = errJson?.message || errMsg;
            } catch {
                if (errText) errMsg = errText;
            }
            throw new Error(errMsg);
        }

        if (!response.body) {
            throw new Error('浏览器不支持流式响应读取');
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';

        const processBlock = block => {
            const lines = block.split(/\r?\n/);
            let eventName = 'message';
            const dataLines = [];

            for (const line of lines) {
                if (!line || line.startsWith(':')) continue;
                if (line.startsWith('event:')) {
                    eventName = line.slice(6).trim();
                } else if (line.startsWith('data:')) {
                    dataLines.push(line.slice(5).trimStart());
                }
            }

            if (dataLines.length > 0) {
                dispatchEvent(eventName, dataLines.join('\n'));
            }
        };

        while (true) {
            const { done, value } = await reader.read();
            if (done) {
                if (buffer.trim()) {
                    processBlock(buffer);
                }
                break;
            }
            buffer += decoder.decode(value, { stream: true });
            const parts = buffer.split(/\r?\n\r?\n/);
            buffer = parts.pop() || '';
            for (const block of parts) {
                if (block.trim()) {
                    processBlock(block);
                }
            }
        }
    } catch (err) {
        if (err?.name === 'AbortError') {
            return;
        }
        onError?.(err);
        throw err;
    }
}

/**
 * 保存/更新低代码 CRUD 页面定义
 */
export function saveCrudPage(params) {
    return oPost('/lowcode-crud/savePage', params);
}

/**
 * 分页查询低代码 CRUD 页面列表
 */
export function listCrudPages(params = {}) {
    return oGet('/lowcode-crud/listPages', params);
}

/**
 * 获取低代码 CRUD 页面详情（支持 id 或 code）
 */
export function getCrudPageDetail(params) {
    return oGet('/lowcode-crud/getPageDetail', params);
}

/**
 * 删除低代码 CRUD 页面
 */
export function deleteCrudPage(params) {
    return oPost('/lowcode-crud/deletePage', params);
}

/**
 * 一键发布页面到系统菜单
 */
export function getPublishedCrudMenu(params) {
    return oGet('/lowcode-crud/publishedMenu', params);
}

export function syncParentCrudMenuRoles(params) {
    return oPost('/lowcode-crud/publishedMenu/syncParentRoles', params);
}

export function publishCrudMenu(params) {
    return oPost('/lowcode-crud/publishMenu', params);
}

/**
 * 运行时动态记录列表查询（分页 + 白名单过滤）
 */
export function listCrudRecords(params = {}) {
    return oPost('/lowcode-crud/records/list', params);
}

/**
 * 运行时单条记录完整详情查询（按需拉取大字段/附件）
 */
export function getCrudRecordDetail(params) {
    return oPost('/lowcode-crud/records/detail', params);
}

/**
 * 运行时新建记录
 */
export function createCrudRecord(params) {
    return oPost('/lowcode-crud/records/create', params);
}

/**
 * 运行时更新记录
 */
export function updateCrudRecord(params) {
    return oPost('/lowcode-crud/records/update', params);
}

/**
 * 运行时删除单条记录
 */
export function deleteCrudRecord(params) {
    return oPost('/lowcode-crud/records/delete', params);
}

/**
 * 运行时批量删除记录
 */
export function batchDeleteCrudRecords(params) {
    return oPost('/lowcode-crud/records/batch-delete', params);
}

/**
 * 基于运行态记录一键发起关联工作流审批
 */
export function startCrudRecordApproval(params) {
    return oPost('/lowcode-crud/records/startApproval', params);
}

/**
 * 将传统表单设计模型一键转化为低代码 CRUD 台账页面（幂等）
 */
export function convertFormDesignToCrudPage(params) {
    return oPost('/lowcode-crud/convertFromFormDesign', params);
}

/**
 * 获取低代码统一内置格式校验规则预设
 */
export function getRulePresets() {
    return oGet('/lowcode-crud/rule-presets');
}
