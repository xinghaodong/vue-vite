import {
    commitReconstructionDraft,
    completeZipChunkUpload,
    getReconstructionDraftUploaded,
    initReconstructionDraft,
    initZipChunkUpload,
    uploadReconstructionDraftBatch,
    uploadZipChunkPart,
} from '@/api/reconstruction';

const ALLOWED_IMAGE_RE = /\.(jpe?g)$/i;

/**
 * 格式化字节大小为人类可读文本
 */
export function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let idx = 0;
    let val = bytes;
    while (val >= 1024 && idx < units.length - 1) {
        val /= 1024;
        idx += 1;
    }
    return `${val.toFixed(idx === 0 ? 0 : 2)} ${units[idx]}`;
}

/**
 * 过滤并统计文件夹/多选相片中的有效 JPG/JPEG 航拍图像（保留子目录相对路径）
 */
export function filterAerialImageFiles(fileList) {
    const valid = [];
    const folderSet = new Set();
    let totalBytes = 0;

    for (const file of Array.from(fileList || [])) {
        if (!file || file.size <= 0) continue;
        const relRaw = (file.webkitRelativePath || file.name || '').replace(/\\/g, '/').replace(/^\/+/, '');
        if (!relRaw || relRaw.includes('__MACOSX/')) continue;
        const baseName = relRaw.split('/').pop() || '';
        if (baseName.startsWith('._') || !ALLOWED_IMAGE_RE.test(baseName)) continue;

        const dirPart = relRaw.includes('/') ? relRaw.slice(0, relRaw.lastIndexOf('/')) : '';
        if (dirPart) folderSet.add(dirPart);
        totalBytes += file.size;
        valid.push({
            file,
            relativePath: relRaw,
            size: file.size,
        });
    }

    valid.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
    return {
        files: valid,
        count: valid.length,
        totalBytes,
        folderCount: folderSet.size,
    };
}

/**
 * 为大文件生成秒级轻量指纹（兼容 HTTP 局域网非安全上下文：crypto.subtle 不可用时自动回退 FNV 哈希）
 */
export async function computeQuickFileFingerprint(file) {
    const sampleSize = 1024 * 1024; // 首、中、尾各取 1MB
    const midStart = Math.max(0, Math.floor(file.size / 2 - sampleSize / 2));
    const tailStart = Math.max(0, file.size - sampleSize);
    const slices = [
        file.slice(0, Math.min(sampleSize, file.size)),
        file.size > sampleSize * 2 ? file.slice(midStart, midStart + sampleSize) : new Blob([]),
        file.size > sampleSize ? file.slice(tailStart, file.size) : new Blob([]),
    ];

    const headerStr = `${file.name}|${file.size}|${file.lastModified}`;
    const headerBytes = new TextEncoder().encode(headerStr);
    const bufs = await Promise.all(slices.map((s) => s.arrayBuffer()));

    const totalLen = headerBytes.byteLength + bufs.reduce((sum, b) => sum + b.byteLength, 0);
    const merged = new Uint8Array(totalLen);
    let offset = 0;
    merged.set(headerBytes, offset);
    offset += headerBytes.byteLength;
    for (const b of bufs) {
        merged.set(new Uint8Array(b), offset);
        offset += b.byteLength;
    }

    if (typeof window !== 'undefined' && window.crypto?.subtle?.digest) {
        const digest = await window.crypto.subtle.digest('SHA-256', merged);
        return Array.from(new Uint8Array(digest))
            .map((b) => b.toString(16).padStart(2, '0'))
            .join('');
    }

    // 局域网 HTTP 环境降级：双路 FNV-1a 64-bit 伪指纹 + 元数据摘要
    let h1 = 0x811c9dc5;
    let h2 = 0x9e3779b9;
    const step = Math.max(1, Math.floor(merged.length / 65536));
    for (let i = 0; i < merged.length; i += step) {
        h1 ^= merged[i];
        h1 = Math.imul(h1, 0x01000193);
        h2 ^= merged[merged.length - 1 - i];
        h2 = Math.imul(h2, 0x85ebca6b);
    }
    return `${(h1 >>> 0).toString(16)}_${(h2 >>> 0).toString(16)}_${file.size}_${file.lastModified}`;
}

async function runConcurrentPool(items, concurrency, signal, workerFn) {
    let cursor = 0;
    const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
        while (cursor < items.length) {
            if (signal?.aborted) {
                throw new DOMException('已暂停上传', 'AbortError');
            }
            const idx = cursor++;
            await workerFn(items[idx], idx);
        }
    });
    await Promise.all(workers);
}

/**
 * 大 ZIP 压缩包分片并发上传（10MB/片，自动支持断点续传）
 */
export async function uploadZipWithChunks({
    file,
    taskMeta,
    chunkSize = 10 * 1024 * 1024,
    concurrency = 3,
    signal,
    onProgress,
}) {
    const fileFingerprint = await computeQuickFileFingerprint(file);
    const totalChunks = Math.max(1, Math.ceil(file.size / chunkSize));

    const initRes = await initZipChunkUpload({
        ...taskMeta,
        fileName: file.name,
        fileSize: file.size,
        fileFingerprint,
        chunkSize,
        totalChunks,
    });
    const initData = initRes?.data || initRes;
    const uploadId = initData.uploadId;
    const uploadedSet = new Set(initData.uploadedChunks || []);

    const pendingIndices = [];
    let completedBytes = 0;
    for (let i = 0; i < totalChunks; i++) {
        const partLen = Math.min(chunkSize, file.size - i * chunkSize);
        if (uploadedSet.has(i)) {
            completedBytes += partLen;
        } else {
            pendingIndices.push(i);
        }
    }

    const activeChunkLoaded = new Map();
    const emitProgress = () => {
        const inFlight = Array.from(activeChunkLoaded.values()).reduce((a, b) => a + b, 0);
        const totalLoaded = Math.min(file.size, completedBytes + inFlight);
        const percent = Math.min(99, Math.round((totalLoaded / Math.max(file.size, 1)) * 100));
        onProgress?.({
            percent,
            uploadedBytes: totalLoaded,
            totalBytes: file.size,
            completedChunks: uploadedSet.size,
            totalChunks,
            resumed: Boolean(initData.resumed && uploadedSet.size > 0),
        });
    };

    emitProgress();

    await runConcurrentPool(pendingIndices, concurrency, signal, async (chunkIndex) => {
        const start = chunkIndex * chunkSize;
        const end = Math.min(file.size, start + chunkSize);
        const slice = file.slice(start, end);

        let lastErr = null;
        for (let attempt = 1; attempt <= 3; attempt++) {
            if (signal?.aborted) {
                throw new DOMException('已暂停上传', 'AbortError');
            }
            try {
                const fd = new FormData();
                fd.append('chunkIndex', String(chunkIndex));
                fd.append('chunk', slice, `${file.name}.part${chunkIndex}`);
                await uploadZipChunkPart(uploadId, fd, {
                    signal,
                    onUploadProgress: (evt) => {
                        activeChunkLoaded.set(chunkIndex, Math.min(evt.loaded || 0, end - start));
                        emitProgress();
                    },
                });
                activeChunkLoaded.delete(chunkIndex);
                uploadedSet.add(chunkIndex);
                completedBytes += end - start;
                emitProgress();
                return;
            } catch (err) {
                activeChunkLoaded.delete(chunkIndex);
                if (signal?.aborted || err?.name === 'AbortError' || err?.code === 'ERR_CANCELED') {
                    throw new DOMException('已暂停上传', 'AbortError');
                }
                lastErr = err;
                if (attempt < 3) {
                    await new Promise((r) => setTimeout(r, attempt * 1000));
                }
            }
        }
        throw lastErr || new Error(`分片 ${chunkIndex + 1} 上传失败`);
    });

    const completeRes = await completeZipChunkUpload(uploadId);
    onProgress?.({
        percent: 100,
        uploadedBytes: file.size,
        totalBytes: file.size,
        completedChunks: totalChunks,
        totalChunks,
    });
    return completeRes?.data || completeRes;
}

/**
 * 文件夹/多图并发分批直传（自动比对已传清单实现断点续传）
 */
export async function uploadFolderWithResume({
    existingTaskId = '',
    items,
    taskMeta,
    concurrency = 3,
    batchMaxFiles = 10,
    batchMaxBytes = 40 * 1024 * 1024,
    signal,
    onTaskReady,
    onProgress,
}) {
    const totalCount = items.length;
    const totalBytes = items.reduce((sum, item) => sum + item.size, 0);
    let taskId = existingTaskId;
    const uploadedKeySet = new Set();

    if (taskId) {
        try {
            const existingRes = await getReconstructionDraftUploaded(taskId);
            const existingData = existingRes?.data || existingRes;
            for (const f of existingData?.uploadedFiles || []) {
                uploadedKeySet.add(`${f.relativePath}::${f.size}`);
            }
        } catch {
            // 若旧草稿已不存在则重新初始化新任务
            taskId = '';
        }
    }

    if (!taskId) {
        const initRes = await initReconstructionDraft(taskMeta);
        const initData = initRes?.data || initRes;
        taskId = initData.taskId || initData.task?.id;
        if (!taskId) throw new Error('初始化文件夹建模草稿任务失败');
    }

    onTaskReady?.(taskId);

    const remaining = [];
    let completedCount = 0;
    let completedBytes = 0;
    for (const item of items) {
        if (uploadedKeySet.has(`${item.relativePath}::${item.size}`)) {
            completedCount += 1;
            completedBytes += item.size;
        } else {
            remaining.push(item);
        }
    }

    // 打包批次（每批 <= 10 张且 <= 40MB）
    const batches = [];
    let cur = [];
    let curBytes = 0;
    for (const item of remaining) {
        if (cur.length > 0 && (cur.length >= batchMaxFiles || curBytes + item.size > batchMaxBytes)) {
            batches.push(cur);
            cur = [];
            curBytes = 0;
        }
        cur.push(item);
        curBytes += item.size;
    }
    if (cur.length > 0) batches.push(cur);

    const activeBatchLoaded = new Map();
    const emitProgress = () => {
        const inFlight = Array.from(activeBatchLoaded.values()).reduce((a, b) => a + b, 0);
        const loadedBytes = Math.min(totalBytes, completedBytes + inFlight);
        const percent = Math.min(99, Math.round((loadedBytes / Math.max(totalBytes, 1)) * 100));
        onProgress?.({
            percent,
            uploadedCount: completedCount,
            totalCount,
            uploadedBytes: loadedBytes,
            totalBytes,
            resumedCount: totalCount - remaining.length,
        });
    };

    emitProgress();

    await runConcurrentPool(batches, concurrency, signal, async (batch, batchIdx) => {
        const batchBytes = batch.reduce((s, it) => s + it.size, 0);
        let lastErr = null;

        for (let attempt = 1; attempt <= 3; attempt++) {
            if (signal?.aborted) {
                throw new DOMException('已暂停上传', 'AbortError');
            }
            try {
                const fd = new FormData();
                const relPaths = batch.map((it) => it.relativePath);
                fd.append('relativePaths', JSON.stringify(relPaths));
                for (const it of batch) {
                    fd.append('files', it.file, it.file.name);
                }
                await uploadReconstructionDraftBatch(taskId, fd, {
                    signal,
                    onUploadProgress: (evt) => {
                        activeBatchLoaded.set(batchIdx, Math.min(evt.loaded || 0, batchBytes));
                        emitProgress();
                    },
                });
                activeBatchLoaded.delete(batchIdx);
                completedCount += batch.length;
                completedBytes += batchBytes;
                emitProgress();
                return;
            } catch (err) {
                activeBatchLoaded.delete(batchIdx);
                if (signal?.aborted || err?.name === 'AbortError' || err?.code === 'ERR_CANCELED') {
                    throw new DOMException('已暂停上传', 'AbortError');
                }
                lastErr = err;
                if (attempt < 3) {
                    await new Promise((r) => setTimeout(r, attempt * 1000));
                }
            }
        }
        throw lastErr || new Error(`第 ${batchIdx + 1} 批相片上传失败`);
    });

    const commitRes = await commitReconstructionDraft(taskId, taskMeta);
    onProgress?.({
        percent: 100,
        uploadedCount: totalCount,
        totalCount,
        uploadedBytes: totalBytes,
        totalBytes,
    });
    return commitRes?.data || commitRes;
}
