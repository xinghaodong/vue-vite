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
 * 上传无人机相片压缩包并创建建模任务（兼容小包直传）
 * @param {FormData} formData
 * @param {Function} onProgress 上传进度回调 (0-100)
 */
export function uploadReconstructionZip(formData, onProgress) {
    return request.post('/reconstruction/upload-zip', formData, {
        headers: {
            'Content-Type': 'multipart/form-data',
        },
        timeout: 30 * 60 * 1000,
        onUploadProgress: (progressEvent) => {
            if (onProgress && progressEvent.total) {
                const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
                onProgress(percent);
            }
        },
    });
}

/**
 * 文件夹直传：初始化草稿任务
 */
export function initReconstructionDraft(payload) {
    return oPost('/reconstruction/draft/init', payload);
}

/**
 * 文件夹直传：查询已落盘图片清单（断点续传比对）
 */
export function getReconstructionDraftUploaded(taskId) {
    return oGet(`/reconstruction/draft/${encodeURIComponent(taskId)}/uploaded`);
}

/**
 * 文件夹直传：上传单个批次航拍相片
 */
export function uploadReconstructionDraftBatch(taskId, formData, config = {}) {
    return request
        .post(`/reconstruction/draft/${encodeURIComponent(taskId)}/batch`, formData, {
            timeout: 5 * 60 * 1000,
            ...config,
        })
        .then((res) => res?.data);
}

/**
 * 文件夹直传：确认传完并启动建模流水线
 */
export function commitReconstructionDraft(taskId, payload = {}) {
    return oPost(`/reconstruction/draft/${encodeURIComponent(taskId)}/commit`, payload);
}

/**
 * 大 ZIP 分片上传：初始化或恢复既有分片会话
 */
export function initZipChunkUpload(payload) {
    return oPost('/reconstruction/zip-chunk/init', payload);
}

/**
 * 大 ZIP 分片上传：查询已上传分片下标
 */
export function getZipChunkStatus(uploadId) {
    return oGet(`/reconstruction/zip-chunk/${encodeURIComponent(uploadId)}/status`);
}

/**
 * 大 ZIP 分片上传：上传单个切片
 */
export function uploadZipChunkPart(uploadId, formData, config = {}) {
    return request
        .post(`/reconstruction/zip-chunk/${encodeURIComponent(uploadId)}/chunk`, formData, {
            timeout: 5 * 60 * 1000,
            ...config,
        })
        .then((res) => res?.data);
}

/**
 * 大 ZIP 分片上传：通知合并并启动流水线
 */
export function completeZipChunkUpload(uploadId) {
    return oPost(`/reconstruction/zip-chunk/${encodeURIComponent(uploadId)}/complete`, {});
}
