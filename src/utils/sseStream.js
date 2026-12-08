import { ref } from 'vue';

const BASE_URL = (import.meta.env.VITE_PROXY_DOMAIN || '/api').replace(/\/$/, '');
export const UNIFIED_SSE_URL = `${BASE_URL}/sse/stream`;

/**
 * 通用 ReadableStream SSE 帧解码器（同时服务于 POST 单次流式生成与 GET 全站统一长连接）
 * @param {Response} response
 * @param {(eventName: string, parsedData: any) => void} onFrame
 */
export async function consumeSseResponse(response, onFrame) {
    if (!response?.body) {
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

        if (dataLines.length === 0) return;
        const rawData = dataLines.join('\n');
        let parsed = rawData;
        try {
            parsed = JSON.parse(rawData);
        } catch {
            // 保留原始文本
        }
        onFrame?.(eventName || 'message', parsed);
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
}

/**
 * 通用 POST + ReadableStream SSE 流式请求工具（自动携带 Bearer Token 与文本块解析）
 * @param {string} endpoint - 相对接口路径（如 '/logic-flow/ai/generate/stream'）
 * @param {Record<string, any>} payload - JSON 请求体
 * @param {(eventName: string, data: any) => void} onEvent - SSE 事件回调
 * @param {AbortSignal} [signal] - 可选中断信号
 */
export async function postSseStream(endpoint, payload, onEvent, signal) {
    const token = sessionStorage.getItem('token') || '';
    const url = `${BASE_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;

    const response = await fetch(url, {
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
        let errMsg = `流式请求失败 (${response.status})`;
        try {
            const errJson = JSON.parse(errText);
            errMsg = errJson?.message || errMsg;
        } catch {
            if (errText) errMsg = errText;
        }
        throw new Error(errMsg);
    }

    await consumeSseResponse(response, (eventName, parsed) => {
        const type = parsed?.type || eventName || 'message';
        onEvent?.(type, parsed);
    });
}

// =============================================================================
// 全站唯一鉴权 SSE 长连接总线 (聚合站内信/待办审批、实景三维任务进度等后台推送)
// =============================================================================
const connected = ref(false);
const listeners = new Map();
let activeController = null;
let reconnectTimer = null;
let reconnectAttempt = 0;
let manualStop = false;

const dispatchHubEvent = (eventName, payload) => {
    if (eventName === 'connected') {
        connected.value = true;
        return;
    }
    if (eventName === 'ping') {
        return;
    }
    const targetName = eventName || 'message';
    const set = listeners.get(targetName);
    if (!set || set.size === 0) return;

    for (const handler of set) {
        try {
            handler(payload, targetName);
        } catch (err) {
            console.error(`[UnifiedSSE] 事件 "${targetName}" 监听处理异常:`, err);
        }
    }
};

const scheduleReconnect = () => {
    if (manualStop) return;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    const delay = Math.min(30000, 2000 * Math.pow(2, reconnectAttempt));
    reconnectAttempt += 1;
    reconnectTimer = setTimeout(() => {
        if (!manualStop && sessionStorage.getItem('token')) {
            sseHub.connect();
        }
    }, delay);
};

export const sseHub = {
    connected,

    /**
     * 订阅指定事件通道（如 'notification' / 'reconstruction'），返回取消订阅函数
     * @param {string} eventName
     * @param {(payload: any, eventName: string) => void} handler
     * @returns {() => void}
     */
    on(eventName, handler) {
        if (!eventName || typeof handler !== 'function') {
            return () => {};
        }
        let set = listeners.get(eventName);
        if (!set) {
            set = new Set();
            listeners.set(eventName, set);
        }
        set.add(handler);
        return () => {
            set.delete(handler);
            if (set.size === 0) {
                listeners.delete(eventName);
            }
        };
    },

    /**
     * 幂等建立全局唯一鉴权 SSE 长连接
     */
    connect() {
        const token = sessionStorage.getItem('token');
        if (!token) return;

        if (activeController && !activeController.signal.aborted) {
            return;
        }

        if (reconnectTimer) {
            clearTimeout(reconnectTimer);
            reconnectTimer = null;
        }
        manualStop = false;

        const authHeader = token.startsWith('Bearer ') ? token : `Bearer ${token}`;
        const controller = new AbortController();
        activeController = controller;

        const run = async () => {
            try {
                const response = await fetch(UNIFIED_SSE_URL, {
                    method: 'GET',
                    headers: {
                        Accept: 'text/event-stream',
                        Authorization: authHeader,
                    },
                    signal: controller.signal,
                });

                if (response.status === 401) {
                    connected.value = false;
                    activeController = null;
                    return;
                }
                if (!response.ok || !response.body) {
                    throw new Error(`HTTP ${response.status}`);
                }

                connected.value = true;
                reconnectAttempt = 0;

                await consumeSseResponse(response, dispatchHubEvent);

                connected.value = false;
                if (activeController === controller) {
                    activeController = null;
                }
                if (!manualStop && !controller.signal.aborted) {
                    scheduleReconnect();
                }
            } catch (err) {
                connected.value = false;
                if (activeController === controller) {
                    activeController = null;
                }
                if (controller.signal.aborted || manualStop) return;
                console.warn('[UnifiedSSE] 连接中断，准备指数退避重连:', err?.message || err);
                scheduleReconnect();
            }
        };

        run();
    },

    /**
     * 主动关闭统一长连接并清理重连定时器
     */
    disconnect() {
        manualStop = true;
        if (reconnectTimer) {
            clearTimeout(reconnectTimer);
            reconnectTimer = null;
        }
        if (activeController) {
            activeController.abort();
            activeController = null;
        }
        connected.value = false;
    },
};
