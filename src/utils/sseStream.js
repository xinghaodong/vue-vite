const BASE_URL = (import.meta.env.VITE_PROXY_DOMAIN || '/api').replace(/\/$/, '');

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

    const dispatchEvent = (eventName, rawData) => {
        if (!rawData) return;
        let parsed = rawData;
        try {
            parsed = JSON.parse(rawData);
        } catch {
            // 保留原始字符串
        }
        const type = parsed?.type || eventName || 'message';
        onEvent?.(type, parsed);
    };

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
}
