import { request, oGet, oPost } from '@/utils/request';

/**
 * 分页获取三维建模任务列表
 */
export function getReconstructionList(params = {}) {
    return oGet('/reconstruction/list', params);
}

/**
 * 获取任务详情与实时进度
 */
export function getReconstructionDetail(id) {
    return oGet(`/reconstruction/detail/${id}`);
}

/**
 * 获取底层 NodeODM 运行日志
 */
export function getReconstructionLogs(id, lines = 60) {
    return oGet(`/reconstruction/logs/${id}`, { lines });
}

/**
 * 获取任务的结构化中文质检报告数据
 */
export function getReconstructionReport(id) {
    return oGet(`/reconstruction/report/${id}`);
}

/**
 * 手动或补齐生成离线 Quantized-Mesh 地形瓦片
 */
export function generateReconstructionTerrain(id, force = false) {
    return oPost(`/reconstruction/terrain/${id}/generate`, null, {
        params: force ? { force: '1' } : {},
        timeout: 10 * 60 * 1000,
    });
}

/**
 * 鼠标悬停单点查询 DTM / DSM / 地物净高
 */
export function sampleReconstructionDem(odmUuid, lon, lat) {
    return oGet(`/reconstruction/dem-sample/${encodeURIComponent(odmUuid)}`, { lon, lat });
}

/**
 * 手动取消正在进行的建模任务
 */
export function cancelReconstructionTask(id) {
    return oPost(`/reconstruction/cancel/${id}`);
}

/**
 * 删除任务记录与缓存
 */
export function deleteReconstructionTask(id) {
    return request.delete(`/reconstruction/${id}`);
}

/**
 * 获取 NodeODM 引擎支持的动态参数定义（含中文说明与分组）
 */
export function getReconstructionEngineOptions(refresh = false) {
    return oGet('/reconstruction/engine-options', refresh ? { refresh: '1' } : {});
}

/**
 * 上传无人机相片压缩包并创建建模任务（支持上传进度回调）
 * @param {FormData} formData
 * @param {Function} onProgress 上传进度回调 (0-100)
 */
export function uploadReconstructionZip(formData, onProgress) {
    return request.post('/reconstruction/upload-zip', formData, {
        headers: {
            'Content-Type': 'multipart/form-data',
        },
        timeout: 10 * 60 * 1000, // 允许大文件上传 10 分钟超时
        onUploadProgress: (progressEvent) => {
            if (onProgress && progressEvent.total) {
                const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
                onProgress(percent);
            }
        },
    });
}
