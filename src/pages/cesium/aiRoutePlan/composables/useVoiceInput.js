import { ref, onBeforeUnmount } from 'vue';
import toWav from 'audiobuffer-to-wav';
import { transcribeAiRouteAudio } from '@/api/aiRoute';

const TARGET_SAMPLE_RATE = 16000;
const MAX_RECORD_SECONDS = 60;

/**
 * 航线 AI 语音输入 composable（复用项目已有 audiobuffer-to-wav）
 * - 录音期间按 16kHz 单声道采集 PCM
 * - 停止时先编码 WAV Blob，再释放 AudioContext / 麦克风音轨（修复老页面 close 后再 createBuffer 的 bug）
 * - 直接内存上传到 /route/stt，不落盘不存表
 */
export function useVoiceInput({ onResult, onError } = {}) {
    const isRecording = ref(false);
    const isTranscribing = ref(false);
    const recordSeconds = ref(0);
    const lastMeta = ref(null); // { provider, model, elapsedMs, fallbackUsed }
    const errorMsg = ref('');

    let mediaStream = null;
    let audioContext = null;
    let sourceNode = null;
    let processorNode = null;
    let muteGainNode = null;
    let audioChunks = [];
    let recordTimer = null;
    let actualSampleRate = TARGET_SAMPLE_RATE;

    const cleanupAudio = () => {
        if (recordTimer) {
            clearInterval(recordTimer);
            recordTimer = null;
        }
        try {
            processorNode?.disconnect();
            sourceNode?.disconnect();
            muteGainNode?.disconnect();
        } catch {}
        processorNode = null;
        sourceNode = null;
        muteGainNode = null;

        if (mediaStream) {
            mediaStream.getTracks().forEach(t => {
                try {
                    t.stop();
                } catch {}
            });
            mediaStream = null;
        }

        if (audioContext) {
            const ctx = audioContext;
            audioContext = null;
            ctx.close?.().catch(() => {});
        }
    };

    const startRecording = async () => {
        if (isRecording.value || isTranscribing.value) return;
        errorMsg.value = '';
        lastMeta.value = null;

        if (!navigator?.mediaDevices?.getUserMedia) {
            const isInsecureLan =
                typeof window !== 'undefined' &&
                !window.isSecureContext &&
                window.location.hostname !== 'localhost' &&
                window.location.hostname !== '127.0.0.1';
            const msg = isInsecureLan
                ? '当前非 HTTPS 访问，浏览器已禁用麦克风（请用 localhost 或配置 HTTPS）'
                : '当前浏览器不支持麦克风录音';
            errorMsg.value = msg;
            onError?.(msg);
            return;
        }

        try {
            mediaStream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    channelCount: 1,
                    echoCancellation: true,
                    noiseSuppression: true,
                    autoGainControl: true,
                },
            });

            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            try {
                audioContext = new AudioCtx({ sampleRate: TARGET_SAMPLE_RATE });
            } catch {
                audioContext = new AudioCtx();
            }
            actualSampleRate = audioContext.sampleRate || TARGET_SAMPLE_RATE;

            audioChunks = [];
            sourceNode = audioContext.createMediaStreamSource(mediaStream);
            processorNode = audioContext.createScriptProcessor(4096, 1, 1);
            // 接入零增益节点避免扬声器回啸，同时保持 onaudioprocess 持续触发
            muteGainNode = audioContext.createGain();
            muteGainNode.gain.value = 0;

            processorNode.onaudioprocess = event => {
                if (!isRecording.value) return;
                const channelData = event.inputBuffer.getChannelData(0);
                audioChunks.push(new Float32Array(channelData));
            };

            sourceNode.connect(processorNode);
            processorNode.connect(muteGainNode);
            muteGainNode.connect(audioContext.destination);

            isRecording.value = true;
            recordSeconds.value = 0;
            recordTimer = setInterval(() => {
                recordSeconds.value += 1;
                if (recordSeconds.value >= MAX_RECORD_SECONDS) {
                    stopAndTranscribe();
                }
            }, 1000);
        } catch (err) {
            cleanupAudio();
            isRecording.value = false;
            const name = err?.name || '';
            const msg =
                name === 'NotAllowedError' || name === 'PermissionDeniedError'
                    ? '麦克风权限被拒绝，请在浏览器地址栏允许访问'
                    : name === 'NotFoundError'
                      ? '未检测到可用麦克风设备'
                      : `启动录音失败：${err?.message || err}`;
            errorMsg.value = msg;
            onError?.(msg);
        }
    };

    const stopAndTranscribe = async () => {
        if (!isRecording.value) return;
        isRecording.value = false;

        // 先合并采样并在 close 前完成 WAV 编码
        const chunks = audioChunks;
        audioChunks = [];
        let wavBlob = null;

        let totalLength = 0;
        for (const c of chunks) totalLength += c.length;

        if (totalLength > actualSampleRate * 0.25 && audioContext) {
            const pcm = new Float32Array(totalLength);
            let offset = 0;
            for (const c of chunks) {
                pcm.set(c, offset);
                offset += c.length;
            }
            const audioBuffer = audioContext.createBuffer(1, totalLength, actualSampleRate);
            audioBuffer.getChannelData(0).set(pcm);
            const wavBuffer = toWav(audioBuffer);
            wavBlob = new Blob([wavBuffer], { type: 'audio/wav' });
        }

        cleanupAudio();
        recordSeconds.value = 0;

        if (!wavBlob) {
            const msg = '录音时间太短，请再说一遍';
            errorMsg.value = msg;
            onError?.(msg);
            return;
        }

        isTranscribing.value = true;
        try {
            const res = await transcribeAiRouteAudio(wavBlob, 'route-voice.wav');
            const payload = res?.data ?? res;
            const text = String(payload?.text || '').trim();
            if (!text) {
                const msg = '未识别出有效文字，请靠近麦克风重试';
                errorMsg.value = msg;
                onError?.(msg);
                return;
            }
            lastMeta.value = {
                provider: payload.provider || '',
                model: payload.model || '',
                elapsedMs: Number(payload.elapsedMs || 0),
                fallbackUsed: Boolean(payload.fallbackUsed),
            };
            errorMsg.value = '';
            onResult?.(text, lastMeta.value);
        } catch (err) {
            const msg = err?.response?.data?.message || err?.message || '语音识别失败';
            errorMsg.value = msg;
            onError?.(msg);
        } finally {
            isTranscribing.value = false;
        }
    };

    const toggleRecording = () => {
        if (isRecording.value) {
            stopAndTranscribe();
        } else {
            startRecording();
        }
    };

    const cancelRecording = () => {
        if (!isRecording.value) return;
        isRecording.value = false;
        audioChunks = [];
        recordSeconds.value = 0;
        cleanupAudio();
    };

    onBeforeUnmount(() => {
        isRecording.value = false;
        audioChunks = [];
        cleanupAudio();
    });

    return {
        isRecording,
        isTranscribing,
        recordSeconds,
        lastMeta,
        errorMsg,
        startRecording,
        stopAndTranscribe,
        toggleRecording,
        cancelRecording,
    };
}
