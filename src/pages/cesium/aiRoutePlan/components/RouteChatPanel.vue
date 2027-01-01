<template>
    <div class="chat-pane">
        <!-- Muse 同款顶部居中悬浮小熊（无笨重横栏，消息自然从背后滚过） -->
        <div v-if="messages.length > 0" class="muse-float-head">
            <AiBearAvatar :mood="bearMood" :look="bearLook" :size="74" />
            <div class="muse-pill" :class="`is-${bearMood}`">{{ musePillText }}</div>
        </div>

        <div ref="scrollRef" class="chat-stream" :class="{ 'has-muse-head': messages.length > 0 }">
            <!-- 空状态：大圆熊居中欢迎 -->
            <div v-if="messages.length === 0" class="chat-empty">
                <div class="empty-hero">
                    <div class="empty-bear-wrap">
                        <AiBearAvatar :mood="bearMood" :look="bearLook" :size="128" />
                        <div class="empty-muse-pill" :class="`is-${bearMood}`">{{ musePillText }}</div>
                    </div>
                    <div class="empty-title">需要我规划什么航线？</div>
                    <div class="empty-sub">{{ bearStatusText }}</div>
                </div>

                <div class="preset-list">
                    <button
                        v-for="(preset, idx) in presets"
                        :key="idx"
                        type="button"
                        class="preset-pill"
                        :disabled="loading"
                        @click="$emit('send', preset)"
                    >
                        {{ preset }}
                    </button>
                </div>
            </div>

            <!-- 消息流 -->
            <div
                v-for="msg in messages"
                :key="msg.id"
                class="msg-row"
                :class="msg.role === 'user' ? 'is-user' : 'is-assistant'"
            >
                <!-- 用户消息：柔和深炭胶囊 -->
                <div v-if="msg.role === 'user'" class="user-pill">
                    {{ msg.content }}
                </div>

                <!-- AI 规划结果：无气泡外壳，直接排极简卡片 -->
                <div v-else-if="msg.routeSummary" class="ai-block">
                    <div v-if="msg.intentSource" class="ai-meta-line">
                        <span class="micro-tag">{{ msg.intentSource === 'llm' ? 'LLM' : '规则' }}</span>
                    </div>

                    <div class="route-card">
                        <div class="rc-head">
                            <span class="rc-status">
                                <i class="rc-dot" :class="msg.routeSummary.passed ? 'ok' : 'err'"></i>
                                {{ msg.routeSummary.passed ? '已生成合规航线' : '航线存在阻断项' }}
                            </span>
                            <span class="rc-mode">{{ msg.routeSummary.returnToHome ? '闭环' : '点对点' }}</span>
                        </div>

                        <div v-if="msg.routeSummary.routePathText" class="rc-path">
                            {{ msg.routeSummary.routePathText }}
                        </div>
                        <div v-if="msg.routeSummary.heightText" class="rc-params">
                            {{ msg.routeSummary.heightText }}
                        </div>

                        <div class="rc-grid">
                            <div class="rc-cell">
                                <span class="rc-val">{{ msg.routeSummary.distanceKm }}<small>km</small></span>
                                <span class="rc-lbl">长度</span>
                            </div>
                            <div class="rc-cell">
                                <span class="rc-val">{{ msg.routeSummary.durationText }}</span>
                                <span class="rc-lbl">耗时</span>
                            </div>
                            <div class="rc-cell">
                                <span class="rc-val">{{ msg.routeSummary.waypointCount }}</span>
                                <span class="rc-lbl">航点</span>
                            </div>
                        </div>

                        <div v-if="msg.warnings?.length" class="card-warnings">
                            <div v-for="(w, wIdx) in msg.warnings" :key="wIdx">{{ w }}</div>
                        </div>

                        <div v-if="msg.routeSummary.returnToHome" class="rc-note">
                            返航段已计入里程与避障校验，地图仅显示去程（goHome）
                        </div>
                        <div v-if="msg.routeSummary.isSimulated" class="rc-sim">
                            含模拟障碍物/禁飞区数据，仅限司空 2 演示
                        </div>

                        <div class="rc-actions">
                            <button type="button" class="text-action is-primary" @click="$emit('view-report')">
                                查看校验报告
                            </button>
                            <button type="button" class="text-action" @click="$emit('fly-route')">
                                定位航线
                            </button>
                        </div>
                    </div>
                </div>

                <!-- AI 普通消息：完全去气泡化，直接排在 #111214 背景上 -->
                <div v-else class="ai-block">
                    <div class="ai-text">{{ msg.content }}</div>

                    <div v-if="(msg.intentSource && msg.status !== 'chat') || msg.status === 'error'" class="ai-meta-line">
                        <span v-if="msg.intentSource && msg.status !== 'chat'" class="micro-tag">
                            {{ msg.intentSource === 'llm' ? 'LLM' : '规则' }}
                        </span>
                        <span v-if="msg.status === 'need_info'" class="micro-tag is-info">待补充</span>
                        <span v-else-if="msg.status === 'need_disambiguation'" class="micro-tag is-warn">待确认</span>
                        <span v-else-if="msg.status === 'error'" class="micro-tag is-err">失败</span>
                    </div>

                    <div v-if="msg.warnings?.length" class="ai-warnings">
                        <div v-for="(w, wIdx) in msg.warnings" :key="wIdx">{{ w }}</div>
                    </div>

                    <!-- need_info 追问建议 -->
                    <div v-if="msg.questions?.length" class="question-group">
                        <div v-for="(q, qIdx) in msg.questions" :key="`${q.field}-${qIdx}`" class="question-item">
                            <div class="q-label">{{ q.label }}</div>
                            <div v-if="q.suggestions?.length" class="chip-row">
                                <button
                                    v-for="(sug, sIdx) in q.suggestions"
                                    :key="sIdx"
                                    type="button"
                                    class="sug-chip"
                                    :disabled="loading"
                                    @click="$emit('send', sug)"
                                >
                                    {{ sug }}
                                </button>
                            </div>
                        </div>
                    </div>

                    <!-- need_disambiguation 地名消歧（本地 + 天地图外部候选） -->
                    <div v-if="allAmbiguities(msg).length" class="disambig-group">
                        <div
                            v-for="(amb, aIdx) in allAmbiguities(msg)"
                            :key="`${amb.isExternal ? 'ext' : 'loc'}-${amb.role}-${amb.query}-${aIdx}`"
                            class="disambig-item"
                        >
                            <div class="d-title">
                                <template v-if="amb.isExternal">
                                    {{ roleLabel(amb.role) }}「{{ amb.query }}」天地图候选（点击自动缓存）：
                                </template>
                                <template v-else>
                                    {{ roleLabel(amb.role) }}「{{ amb.query }}」匹配到多个地点：
                                </template>
                            </div>
                            <div class="candidate-list">
                                <button
                                    v-for="cand in amb.candidates"
                                    :key="cand.id"
                                    type="button"
                                    class="cand-btn"
                                    :class="{ active: isSelected(msg, amb, cand.id) }"
                                    :disabled="loading || msg.confirmed"
                                    @click="handleSelectCandidate(msg, amb, cand)"
                                >
                                    <div class="cand-main">
                                        <div class="cand-name-row">
                                            <span class="cand-name">{{ cleanName(cand.name) }}</span>
                                            <span v-if="amb.isExternal || cand.source === 'tianditu'" class="ext-badge">天地图</span>
                                        </div>
                                        <div v-if="cand.address" class="cand-addr">{{ cand.address }}</div>
                                    </div>
                                    <span class="cand-coord">{{ cand.lon.toFixed(4) }}, {{ cand.lat.toFixed(4) }}</span>
                                </button>
                            </div>
                        </div>
                        <button
                            v-if="allAmbiguities(msg).length > 1 && !msg.confirmed"
                            type="button"
                            class="confirm-amb-btn"
                            :disabled="loading || !allAmbiguitiesSelected(msg)"
                            @click="handleConfirmAll(msg)"
                        >
                            确认所选地点并继续规划
                        </button>
                    </div>
                </div>
            </div>

            <div v-if="loading" class="msg-row is-assistant">
                <div class="ai-block is-loading">正在解析意图并校验航线…</div>
            </div>
        </div>

        <!-- 底部极简圆角胶囊输入器（无原生滚动条、无刺眼蓝框） -->
        <div class="composer-wrap">
            <div class="composer-pill" @click="focusComposer">
                <textarea
                    ref="inputRef"
                    v-model="draft"
                    rows="1"
                    class="composer-textarea"
                    placeholder="描述航线，如：迎泽公园去五一广场 120m"
                    :disabled="loading"
                    @input="autoResize"
                    @keydown.enter.exact.prevent="submit"
                ></textarea>
                <div class="composer-bar">
                    <button
                        v-if="messages.length > 0 && !voiceHint"
                        type="button"
                        class="clear-btn"
                        :disabled="loading"
                        @click="handleReset"
                    >
                        清空
                    </button>
                    <span v-else-if="voiceHint" class="voice-hint" :class="{ 'is-err': voiceHintIsErr }">
                        {{ voiceHint }}
                    </span>
                    <span v-else class="bar-spacer"></span>

                    <div class="composer-actions">
                        <button
                            type="button"
                            class="mic-circle"
                            :class="{ 'is-recording': isRecording, 'is-transcribing': isTranscribing }"
                            :title="isRecording ? '点击结束并识别' : isTranscribing ? '正在识别…' : '语音输入'"
                            :disabled="loading || isTranscribing"
                            @click="toggleRecording"
                        >
                            <span v-if="isRecording" class="voice-bars" aria-hidden="true">
                                <i></i><i></i><i></i>
                            </span>
                            <span v-else-if="isTranscribing" class="mic-spinner"></span>
                            <svg v-else viewBox="0 0 24 24" class="mic-icon" aria-hidden="true">
                                <path
                                    d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z"
                                    stroke="currentColor"
                                    stroke-width="1.9"
                                    stroke-linecap="round"
                                    stroke-linejoin="round"
                                    fill="none"
                                />
                                <path
                                    d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3"
                                    stroke="currentColor"
                                    stroke-width="1.9"
                                    stroke-linecap="round"
                                    stroke-linejoin="round"
                                    fill="none"
                                />
                            </svg>
                        </button>

                        <button
                            type="button"
                            class="send-circle"
                            title="发送"
                            :disabled="loading || isRecording || isTranscribing || !draft.trim()"
                            @click="submit"
                        >
                            <svg viewBox="0 0 24 24" class="arrow-icon" aria-hidden="true">
                                <path
                                    d="M12 19V5M12 5L6 11M12 5L18 11"
                                    stroke="currentColor"
                                    stroke-width="2.2"
                                    stroke-linecap="round"
                                    stroke-linejoin="round"
                                    fill="none"
                                />
                            </svg>
                        </button>
                    </div>
                </div>
            </div>
        </div>
    </div>
</template>

<script setup>
import { ref, reactive, computed, watch, nextTick, onBeforeUnmount } from 'vue';
import AiBearAvatar from './AiBearAvatar.vue';
import { useVoiceInput } from '../composables/useVoiceInput';

const props = defineProps({
    messages: { type: Array, default: () => [] },
    loading: { type: Boolean, default: false },
});

const emit = defineEmits(['send', 'confirm-places', 'reset', 'view-report', 'fly-route']);

const draft = ref('');
const scrollRef = ref(null);
const inputRef = ref(null);
const localSelections = reactive({});
const flashMood = ref('');
const voiceHint = ref('');
const voiceHintIsErr = ref(false);
let flashTimer = null;
let voiceHintTimer = null;

const setVoiceHint = (text, isErr = false, ms = 3200) => {
    clearTimeout(voiceHintTimer);
    voiceHint.value = text;
    voiceHintIsErr.value = isErr;
    if (text && ms > 0) {
        voiceHintTimer = setTimeout(() => {
            voiceHint.value = '';
            voiceHintIsErr.value = false;
        }, ms);
    }
};

const { isRecording, isTranscribing, toggleRecording } = useVoiceInput({
    onResult: (text, meta) => {
        const cur = draft.value.trim();
        draft.value = cur ? `${cur} ${text}` : text;
        const label =
            meta?.provider === 'siliconflow'
                ? 'SenseVoice'
                : meta?.provider === 'zhipu'
                  ? 'glm-asr'
                  : meta?.provider || 'STT';
        const sec = meta?.elapsedMs ? ` ${(meta.elapsedMs / 1000).toFixed(1)}s` : '';
        setVoiceHint(`${label}${meta?.fallbackUsed ? '兜底' : ''}${sec}`, false, 3000);
        nextTick(() => {
            autoResize();
            inputRef.value?.focus();
        });
    },
    onError: msg => {
        setVoiceHint(msg, true, 4500);
        setFlashMood('fail', 1600);
    },
});

const setFlashMood = (mood, ms = 2400) => {
    clearTimeout(flashTimer);
    flashMood.value = mood;
    flashTimer = setTimeout(() => {
        flashMood.value = '';
    }, ms);
};

const bearLook = computed(() => {
    const len = draft.value.length;
    if (len === 0) return 50;
    return Math.min(92, 12 + len * 2.8);
});

const bearMood = computed(() => {
    if (props.loading || isTranscribing.value) return 'thinking';
    if (isRecording.value) return 'typing';
    if (flashMood.value) return flashMood.value;
    if (draft.value.trim().length > 0) return 'typing';
    return 'idle';
});

const bearStatusText = computed(() => {
    if (isRecording.value) return '正在收音中，说完再点一次麦克风…';
    if (isTranscribing.value) return '正在把语音转成文字…';
    if (bearMood.value === 'thinking') return '正在解析意图并校验航线…';
    if (bearMood.value === 'typing') return '正在认真听你的指令…';
    if (bearMood.value === 'success') return '航线已生成且校验通过！';
    if (bearMood.value === 'fail') return '有点小状况，换个说法试试~';
    if (bearMood.value === 'shy') return '已准备好重新出发~';
    return props.messages.length === 0 ? '点我互动 · 打字或说话就能规划航线' : '随时可以改高度、速度或加巡检点';
});

const musePillText = computed(() => {
    if (isRecording.value) return '收音中…';
    if (isTranscribing.value) return '转写中…';
    if (bearMood.value === 'thinking') return '算路中…';
    if (bearMood.value === 'typing') return '听你说';
    if (bearMood.value === 'success') return '搞定 ✓';
    if (bearMood.value === 'fail') return '再试试';
    if (bearMood.value === 'shy') return '害羞了';
    return '航线助手';
});

const handleReset = () => {
    setFlashMood('shy', 1100);
    emit('reset');
};

const focusComposer = event => {
    if (props.loading) return;
    if (event?.target?.closest?.('button')) return;
    inputRef.value?.focus();
};

const presets = [
    '从迎泽公园南门广场起飞到太原市第四十八中南校区，高度120m 速度10m/s',
    '从迎泽公园南门广场起飞巡检五一广场和太原市第三十九中学校，120m',
    '从迎泽公园南门广场起飞沿迎泽大街去太原站西广场，高度120m',
    '从长风桥东广场起飞学府街去太原南站，高度90m 速度12m/s',
    '去山西财经大学和晋阳街',
];

const cleanName = name => String(name || '').replace(/【模拟起降点】/g, '').trim();

const roleLabel = role => {
    if (role === 'dock') return '机巢';
    if (role === 'target') return '巡检点';
    if (role === 'to') return '终点';
    return '地点';
};

const allAmbiguities = msg => [
    ...(msg?.ambiguities || []),
    ...(msg?.externalAmbiguities || []),
];

const ambKey = (msg, amb) => `${msg.id}:${amb.isExternal ? 'ext' : 'loc'}:${amb.role}:${amb.query}`;

const isSelected = (msg, amb, placeId) => localSelections[ambKey(msg, amb)] === placeId;

const allAmbiguitiesSelected = msg =>
    allAmbiguities(msg).every(amb => Boolean(localSelections[ambKey(msg, amb)]));

const handleSelectCandidate = (msg, amb, cand) => {
    if (props.loading || msg.confirmed) return;
    localSelections[ambKey(msg, amb)] = cand.id;
    if (allAmbiguities(msg).length === 1) {
        emit('confirm-places', {
            messageId: msg.id,
            sourcePrompt: msg.sourcePrompt || '',
            items: [{ role: amb.role, query: amb.query, candidate: cand, isExternal: Boolean(amb.isExternal) }],
        });
    }
};

const handleConfirmAll = msg => {
    if (props.loading || msg.confirmed || !allAmbiguitiesSelected(msg)) return;
    const items = allAmbiguities(msg)
        .map(amb => {
            const pickedId = localSelections[ambKey(msg, amb)];
            const cand = (amb.candidates || []).find(c => c.id === pickedId);
            return cand ? { role: amb.role, query: amb.query, candidate: cand, isExternal: Boolean(amb.isExternal) } : null;
        })
        .filter(Boolean);
    emit('confirm-places', {
        messageId: msg.id,
        sourcePrompt: msg.sourcePrompt || '',
        items,
    });
};

const autoResize = () => {
    const el = inputRef.value;
    if (!el) return;
    el.style.height = 'auto';
    const nextH = Math.min(96, Math.max(24, el.scrollHeight));
    el.style.height = `${nextH}px`;
};

const submit = () => {
    const text = draft.value.trim();
    if (!text || props.loading) return;
    draft.value = '';
    nextTick(autoResize);
    emit('send', text);
};

const scrollToBottom = async () => {
    await nextTick();
    const apply = () => {
        if (scrollRef.value) {
            scrollRef.value.scrollTop = scrollRef.value.scrollHeight;
        }
    };
    apply();
    requestAnimationFrame(() => {
        apply();
        requestAnimationFrame(apply);
    });
};

watch(
    () => props.messages.length,
    async (newLen, oldLen) => {
        if (newLen > oldLen) {
            const last = props.messages[newLen - 1];
            if (last?.role === 'assistant') {
                if (last.routeSummary?.passed) {
                    setFlashMood('success', 2600);
                } else if (last.status === 'error' || last.routeSummary?.passed === false) {
                    setFlashMood('fail', 2400);
                } else if (last.status === 'chat') {
                    setFlashMood('shy', 950);
                }
            }
        }
        await scrollToBottom();
    },
);

watch(
    () => props.loading,
    async () => {
        await scrollToBottom();
    },
);

onBeforeUnmount(() => {
    clearTimeout(flashTimer);
    clearTimeout(voiceHintTimer);
});
</script>

<style scoped>
.chat-pane {
    position: relative;
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    background: #141414;
    color: #efefef;
    font-size: 13px;
}

.chat-stream {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 16px 16px 12px;
    display: flex;
    flex-direction: column;
    gap: 18px;
    scrollbar-width: thin;
    scrollbar-color: #3a3a3a transparent;
}

.chat-stream.has-muse-head {
    padding-top: 106px;
}

.chat-stream::-webkit-scrollbar {
    width: 4px !important;
    height: 4px !important;
}

.chat-stream::-webkit-scrollbar-track {
    background: transparent !important;
}

.chat-stream::-webkit-scrollbar-thumb {
    background: #3a3a3a !important;
    border-radius: 2px !important;
}

.chat-stream::-webkit-scrollbar-thumb:hover {
    background: #4a4a4a !important;
}

/* 空状态 */
.chat-empty {
    margin: auto 0;
    padding: 12px 0;
    display: flex;
    flex-direction: column;
    gap: 20px;
}

.empty-hero {
    width: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
}

.empty-bear-wrap {
    position: relative;
    margin: 0 auto 18px;
    display: flex;
    flex-direction: column;
    align-items: center;
}

.empty-sub {
    margin-top: 6px;
    font-size: 12px;
    color: #9ca3af;
}

/* Muse 同款悬浮居中头像 + 贴底小胶囊（顶部加柔光渐变防止滚过文字太生硬） */
.muse-float-head {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    padding: 10px 0 18px;
    z-index: 6;
    display: flex;
    flex-direction: column;
    align-items: center;
    background: linear-gradient(to bottom, #141414 0%, rgba(20, 20, 20, 0.88) 58%, rgba(20, 20, 20, 0) 100%);
    pointer-events: none;
}

.muse-float-head :deep(.ai-bear-avatar) {
    pointer-events: auto;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.55);
}

.muse-pill,
.empty-muse-pill {
    margin-top: -12px;
    position: relative;
    z-index: 2;
    padding: 3px 12px;
    border-radius: 999px;
    background: rgba(24, 26, 31, 0.92);
    backdrop-filter: blur(8px);
    border: 1px solid rgba(255, 255, 255, 0.14);
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4);
    font-size: 11.5px;
    font-weight: 600;
    color: #f3f4f6;
    letter-spacing: 0.3px;
    white-space: nowrap;
    transition: color 0.2s ease, border-color 0.2s ease;
}

.muse-pill.is-thinking,
.empty-muse-pill.is-thinking {
    color: #7dd3fc;
    border-color: rgba(56, 189, 248, 0.55);
}

.muse-pill.is-typing,
.empty-muse-pill.is-typing {
    color: #93c5fd;
    border-color: rgba(96, 165, 250, 0.45);
}

.muse-pill.is-success,
.empty-muse-pill.is-success {
    color: #86efac;
    border-color: rgba(34, 197, 94, 0.6);
}

.muse-pill.is-fail,
.empty-muse-pill.is-fail {
    color: #fca5a5;
    border-color: rgba(248, 113, 113, 0.6);
}

.muse-pill.is-shy,
.empty-muse-pill.is-shy {
    color: #f9a8d4;
    border-color: rgba(244, 114, 182, 0.55);
}

.empty-title {
    font-size: 16px;
    font-weight: 500;
    color: #f1f5f9;
    letter-spacing: 0.2px;
}

.preset-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
}

.preset-pill {
    text-align: left;
    padding: 10px 13px;
    background: #1e1e1e;
    border: none;
    border-radius: 8px;
    color: #d4d4d4;
    font-size: 13px;
    line-height: 1.45;
    cursor: pointer;
    transition: background-color 0.15s ease, color 0.15s ease;
}

.preset-pill:hover:not(:disabled) {
    background: #2c2c2c;
    color: #efefef;
}

.preset-pill:disabled {
    opacity: 0.45;
    cursor: not-allowed;
}

/* 消息行 */
.msg-row {
    display: flex;
}

.msg-row.is-user {
    justify-content: flex-end;
}

.msg-row.is-assistant {
    justify-content: flex-start;
}

.user-pill {
    max-width: 86%;
    padding: 9px 14px;
    border-radius: 16px;
    background: #2a2a2a;
    border: none;
    color: #efefef;
    font-size: 13px;
    line-height: 1.5;
    white-space: pre-wrap;
    word-break: break-word;
}

/* AI 消息去气泡化 */
.ai-block {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 8px;
    color: #e6e8ec;
    font-size: 13px;
    line-height: 1.65;
}

.ai-block.is-loading {
    color: #8b909a;
    font-size: 12.5px;
}

.ai-text {
    white-space: pre-wrap;
    word-break: break-word;
}

.ai-meta-line {
    display: flex;
    align-items: center;
    gap: 6px;
}

.micro-tag {
    font-size: 11px;
    line-height: 1.25;
    padding: 1px 7px;
    border-radius: 999px;
    color: #8b909a;
    background: #1a1c21;
    border: 1px solid #272930;
}

.micro-tag.is-info {
    color: #93c5fd;
}

.micro-tag.is-warn {
    color: #fcd34d;
}

.micro-tag.is-err {
    color: #fca5a5;
}

.ai-warnings,
.card-warnings {
    padding: 7px 10px;
    border-radius: 8px;
    background: #231f18;
    border: 1px solid #3f3522;
    font-size: 11.5px;
    color: #fde68a;
    line-height: 1.45;
}

/* 追问建议 */
.question-group {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-top: 2px;
}

.q-label {
    font-size: 12.5px;
    color: #8b909a;
    margin-bottom: 6px;
}

.chip-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
}

.sug-chip {
    padding: 5px 11px;
    border-radius: 999px;
    border: 1px solid #2d3038;
    background: transparent;
    color: #d8dce3;
    font-size: 12.5px;
    cursor: pointer;
    transition: background-color 0.15s ease, border-color 0.15s ease;
}

.sug-chip:hover:not(:disabled) {
    background: #1c1e23;
    border-color: #464b59;
    color: #ffffff;
}

/* 消歧候选 */
.disambig-group {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-top: 2px;
}

.d-title {
    font-size: 12.5px;
    color: #d6c294;
    margin-bottom: 6px;
}

.candidate-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
}

.cand-btn {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 9px 11px;
    background: #1e1e1e;
    border: none;
    border-radius: 8px;
    color: #efefef;
    font-size: 12.5px;
    cursor: pointer;
    text-align: left;
    transition: background-color 0.15s ease;
}

.cand-btn:hover:not(:disabled) {
    background: #2c2c2c;
}

.cand-btn.active {
    background: #243242;
}

.cand-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
}

.cand-main {
    min-width: 0;
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 2px;
}

.cand-name-row {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
}

.cand-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ext-badge {
    font-size: 10.5px;
    padding: 0 5px;
    border-radius: 4px;
    background: #23262e;
    color: #93c5fd;
    flex-shrink: 0;
}

.cand-addr {
    font-size: 11.5px;
    color: #8b909a;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.cand-coord {
    font-size: 11px;
    color: #7c828d;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    flex-shrink: 0;
}

.confirm-amb-btn {
    height: 34px;
    border: none;
    border-radius: 10px;
    background: #f1f5f9;
    color: #111214;
    font-size: 12.5px;
    font-weight: 600;
    cursor: pointer;
}

.confirm-amb-btn:disabled {
    background: #272930;
    color: #6b7280;
    cursor: not-allowed;
}

/* 司空 2 统一暗灰无边框圆角结果卡片 */
.route-card {
    padding: 13px 14px;
    background: #222222;
    border: none;
    border-radius: 12px;
    display: flex;
    flex-direction: column;
    gap: 9px;
}

.rc-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
}

.rc-status {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    font-size: 13px;
    font-weight: 600;
    color: #f1f5f9;
}

.rc-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
}

.rc-dot.ok { background: #22c55e; }
.rc-dot.err { background: #ef4444; }

.rc-mode {
    font-size: 11px;
    padding: 1px 7px;
    border-radius: 999px;
    background: #23252c;
    color: #aeb4be;
}

.rc-path {
    font-size: 13px;
    color: #d8dce3;
    line-height: 1.5;
    word-break: break-word;
}

.rc-params {
    font-size: 12px;
    color: #8b909a;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.rc-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
    padding: 9px 0;
    border-top: 1px solid #2e2e2e;
    border-bottom: 1px solid #2e2e2e;
}

.rc-cell {
    display: flex;
    flex-direction: column;
    gap: 1px;
}

.rc-val {
    font-size: 16px;
    font-weight: 700;
    color: #22a6ff;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-variant-numeric: tabular-nums;
}

.rc-val small {
    font-size: 11px;
    font-weight: 500;
    color: #efefef;
    margin-left: 2px;
}

.rc-lbl {
    font-size: 11.5px;
    color: #7c828d;
}

.rc-note {
    font-size: 12px;
    color: #8b909a;
    line-height: 1.45;
}

.rc-sim {
    font-size: 12px;
    color: #d6c294;
    line-height: 1.45;
}

.rc-actions {
    display: flex;
    align-items: center;
    gap: 14px;
    margin-top: 1px;
}

.text-action {
    border: none;
    background: transparent;
    padding: 2px 0;
    font-size: 12.5px;
    font-weight: 500;
    color: #a1a7b3;
    cursor: pointer;
    transition: color 0.15s ease;
}

.text-action:hover {
    color: #f1f5f9;
}

.text-action.is-primary {
    color: #e6e8ec;
    text-decoration: underline;
    text-underline-offset: 4px;
    text-decoration-color: #464b59;
}

.text-action.is-primary:hover {
    color: #ffffff;
    text-decoration-color: #94a3b8;
}

/* 底部极简圆角胶囊输入器 */
.composer-wrap {
    padding: 8px 14px 14px;
    background: #141414;
    flex-shrink: 0;
}

.composer-pill {
    border-radius: 20px;
    background: #222222;
    border: 1px solid #2e2e2e;
    padding: 12px 14px 10px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    cursor: text;
    transition: border-color 0.18s ease;
}

.composer-pill:focus-within {
    border-color: #1f9dff;
}

.composer-textarea {
    width: 100%;
    min-height: 24px;
    max-height: 96px;
    resize: none;
    border: none;
    outline: none;
    background: transparent;
    color: #f1f5f9;
    font-size: 13px;
    line-height: 1.5;
    padding: 0;
    font-family: inherit;
    overflow-y: auto;
    scrollbar-width: none;
    -ms-overflow-style: none;
}

.composer-textarea::-webkit-scrollbar {
    display: none !important;
    width: 0 !important;
    height: 0 !important;
}

.composer-textarea::placeholder {
    color: #6b7280;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.composer-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
}

.composer-actions {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
}

.voice-hint {
    flex: 1;
    min-width: 0;
    font-size: 11.5px;
    color: #7dd3fc;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.voice-hint.is-err {
    color: #fca5a5;
}

.mic-circle {
    width: 30px;
    height: 30px;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: transparent;
    color: #a1a1aa;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition: background-color 0.16s ease, color 0.16s ease, transform 0.15s ease;
    flex-shrink: 0;
}

.mic-circle:hover:not(:disabled) {
    background: rgba(255, 255, 255, 0.08);
    color: #f4f4f5;
}

.mic-circle.is-recording {
    background: #e05252;
    color: #ffffff;
}

.mic-circle.is-recording:hover:not(:disabled) {
    background: #eb5e5e;
    transform: scale(1.03);
}

.mic-circle.is-transcribing {
    background: rgba(56, 189, 248, 0.14);
    color: #7dd3fc;
    cursor: wait;
}

.mic-circle:disabled:not(.is-transcribing) {
    opacity: 0.4;
    cursor: not-allowed;
}

.mic-icon {
    width: 16px;
    height: 16px;
}

.voice-bars {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 2.5px;
    height: 12px;
}

.voice-bars i {
    display: block;
    width: 2.2px;
    height: 5px;
    border-radius: 999px;
    background: #ffffff;
    animation: voice-wave 0.9s ease-in-out infinite;
}

.voice-bars i:nth-child(2) {
    height: 10px;
    animation-delay: 0.15s;
}

.voice-bars i:nth-child(3) {
    height: 6px;
    animation-delay: 0.3s;
}

.mic-spinner {
    width: 13px;
    height: 13px;
    border: 1.8px solid rgba(125, 211, 252, 0.25);
    border-top-color: #7dd3fc;
    border-radius: 50%;
    animation: mic-spin 0.8s linear infinite;
}

@keyframes voice-wave {
    0%, 100% { height: 4px; opacity: 0.85; }
    50% { height: 11px; opacity: 1; }
}

@keyframes mic-spin {
    to { transform: rotate(360deg); }
}

.bar-spacer {
    flex: 1;
}

.clear-btn {
    border: none;
    background: transparent;
    padding: 2px 4px;
    font-size: 11.5px;
    color: #7c828d;
    cursor: pointer;
    transition: color 0.15s ease;
}

.clear-btn:hover:not(:disabled) {
    color: #e6e8ec;
}

.send-circle {
    width: 30px;
    height: 30px;
    border: none;
    border-radius: 50%;
    background: #f1f5f9;
    color: #111214;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition: opacity 0.15s ease, transform 0.15s ease;
    flex-shrink: 0;
}

.send-circle:hover:not(:disabled) {
    transform: translateY(-1px);
    opacity: 0.92;
}

.send-circle:disabled {
    background: #2c2f37;
    color: #6b7280;
    cursor: not-allowed;
    transform: none;
}

.arrow-icon {
    width: 15px;
    height: 15px;
}
</style>
