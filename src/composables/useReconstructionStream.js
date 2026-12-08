/**
 * ========================================================================
 * 文件名称: useReconstructionStream.js
 * 所属模块: 组合式 API (src/composables)
 * 功能说明:
 *   实景三维建模任务 SSE 状态机（接入全站统一鉴权 sseHub 通道）：
 *   1. 【复用全站唯一长连接】：不再单独创建 EventSource，统一消费 event: reconstruction；
 *   2. 【本地订阅者分发与任务状态追踪】：维护 activeTaskIds 与组件级回调集合；
 *   3. 【全局跨页面完成通知】：任务成功生成 3D Tiles 后自动弹出带漫游入口的桌面级通知。
 * ========================================================================
 */

import { ref, computed, h } from 'vue';
import { ElNotification, ElButton } from 'element-plus';
import router from '@/router';
import { sseHub } from '@/utils/sseStream';
import { getReconstructionList } from '@/api/reconstruction';

// 模块级单例状态
const activeTaskIds = ref(new Set());
const subscriberCallbacks = new Set();
const subscriberCount = ref(0);
const lastEvent = ref(null);
let unsubHub = null;

const isSseConnected = computed(() => sseHub.connected.value);
const hasActiveTasks = computed(() => activeTaskIds.value.size > 0);

const isTaskWorking = status => {
    return status === 'PENDING' || status === 'EXTRACTING' || status === 'UPLOADING' || status === 'PROCESSING';
};

const showGlobalSuccessNotification = taskData => {
    ElNotification.success({
        title: '🎉 实景三维建模完成！',
        message: h('div', { class: 'global-task-notify' }, [
            h('p', { style: 'margin: 0 0 8px 0; font-size: 13px;' }, `任务【${taskData.name}】已成功生成 3D Tiles 模型！`),
            taskData.tilesetUrl
                ? h(
                      ElButton,
                      {
                          type: 'primary',
                          size: 'small',
                          style: 'margin-top: 4px;',
                          onClick: () => {
                              const routeData = router.resolve({
                                  path: '/newcesium',
                                  query: {
                                      modelUrl: taskData.tilesetUrl,
                                      modelName: taskData.name,
                                      token: sessionStorage.getItem('token') || '',
                                  },
                              });
                              window.open(routeData.href, '_blank');
                          },
                      },
                      () => '立即三维漫游'
                  )
                : null,
        ]),
        duration: 9000,
        position: 'top-right',
    });
};

const handleGlobalMessage = payload => {
    const { type, data } = payload || {};
    if (!type || type === 'ping') return;

    lastEvent.value = payload;

    // 1. 维护正在执行中的任务状态机
    if (type === 'task_created') {
        if (data?.id) activeTaskIds.value.add(data.id);
    } else if (type === 'task_updated') {
        if (data?.id && !isTaskWorking(data.status)) {
            activeTaskIds.value.delete(data.id);
        } else if (data?.id && isTaskWorking(data.status)) {
            activeTaskIds.value.add(data.id);
        }
    } else if (type === 'task_completed') {
        if (data?.id) activeTaskIds.value.delete(data.id);
        showGlobalSuccessNotification(data);
    } else if (type === 'task_failed') {
        if (data?.id) activeTaskIds.value.delete(data.id);
        ElNotification.error({
            title: '实景三维建模异常',
            message: `任务【${data.name || data.id}】执行失败: ${data.errorMessage || data.stage || '未知错误'}`,
            duration: 8000,
            position: 'top-right',
        });
    } else if (type === 'task_deleted') {
        if (data?.id) activeTaskIds.value.delete(data.id);
    }

    // 2. 分发给订阅列表页（如 reconstructionList.vue）
    subscriberCallbacks.forEach(cb => {
        try {
            cb(payload);
        } catch (cbErr) {
            console.error('[ReconstructionStream] 订阅者处理异常:', cbErr);
        }
    });
};

const ensureConnection = () => {
    if (!unsubHub) {
        unsubHub = sseHub.on('reconstruction', handleGlobalMessage);
    }
    sseHub.connect();
};

const immediateClose = () => {
    if (unsubHub) {
        unsubHub();
        unsubHub = null;
    }
};

export function useReconstructionStream() {
    const subscribe = callback => {
        if (typeof callback === 'function') {
            subscriberCallbacks.add(callback);
        }
        subscriberCount.value += 1;
        ensureConnection();

        return () => {
            if (typeof callback === 'function') {
                subscriberCallbacks.delete(callback);
            }
            subscriberCount.value = Math.max(0, subscriberCount.value - 1);
        };
    };

    const syncActiveTasks = (taskList = []) => {
        if (!Array.isArray(taskList)) return;

        let foundWorking = false;
        taskList.forEach(task => {
            if (task?.id && isTaskWorking(task.status)) {
                activeTaskIds.value.add(task.id);
                foundWorking = true;
            } else if (task?.id && !isTaskWorking(task.status)) {
                activeTaskIds.value.delete(task.id);
            }
        });

        if (foundWorking) {
            ensureConnection();
        }
    };

    const notifyTaskCreated = taskId => {
        if (taskId) {
            activeTaskIds.value.add(taskId);
            ensureConnection();
        }
    };

    const checkBackgroundTasks = async () => {
        ensureConnection();
        try {
            const res = await getReconstructionList({ page: 1, pageSize: 20 });
            const list = res?.data?.list || res?.list || [];
            syncActiveTasks(list);
        } catch {
            // 静默处理，不影响主流程
        }
    };

    return {
        isSseConnected,
        hasActiveTasks,
        activeTaskCount: computed(() => activeTaskIds.value.size),
        lastEvent,
        subscribe,
        syncActiveTasks,
        notifyTaskCreated,
        checkBackgroundTasks,
        ensureConnection,
        immediateClose,
    };
}
