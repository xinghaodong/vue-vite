<template>
    <transition name="copilot-slide">
        <div v-if="visible" class="workflow-copilot-panel">
            <div class="copilot-header">
                <div class="copilot-title-wrap">
                    <span class="copilot-badge">AI Copilot</span>
                    <span class="copilot-title">流式生成审批流程图</span>
                </div>
                <el-button link type="info" :icon="Close" @click="$emit('update:visible', false)" />
            </div>

            <div class="copilot-form-bind">
                <div class="form-bind-row">
                    <span class="form-bind-label">关联表单</span>
                    <el-select
                        :model-value="formId"
                        size="small"
                        clearable
                        filterable
                        :disabled="streaming"
                        placeholder="请先选择关联表单（必选）"
                        style="flex: 1"
                        @update:model-value="$emit('update:formId', $event)"
                    >
                        <el-option v-for="form in formList" :key="form.id" :label="form.name" :value="form.id" />
                    </el-select>
                    <el-button link type="primary" size="small" :disabled="!formId" @click="$emit('previewForm')">
                        预览
                    </el-button>
                </div>

                <div v-if="!formId" class="form-missing-tip">
                    请先选择关联表单，AI 才能读取真实字段（如金额、请假天数、部门）来构建菱形条件网关。
                </div>
                <div v-else-if="formFields.length > 0" class="form-fields-preview">
                    <span class="fields-tip-label">可用字段（点击插入）：</span>
                    <div class="fields-tags">
                        <el-tag
                            v-for="f in formFields"
                            :key="f.id"
                            size="small"
                            class="field-chip"
                            effect="light"
                            @click="insertFieldToPrompt(f)"
                        >
                            {{ f.label }} ({{ f.id }})
                        </el-tag>
                    </div>
                </div>
            </div>

            <div class="copilot-context-bar">
                <el-tag size="small" :type="formFieldsCount > 0 ? 'success' : 'warning'" effect="light">
                    {{ formId ? `已提取表单字段 ${formFieldsCount} 个` : '未选择关联表单' }}
                </el-tag>
                <el-tag size="small" :type="hasExistingGraph ? 'warning' : 'primary'" effect="light">
                    {{ hasExistingGraph ? `增量微调模式（${currentNodeCount} 节点）` : '全新创建模式' }}
                </el-tag>
            </div>

            <div class="copilot-prompt-box">
                <el-input
                    v-model="promptText"
                    type="textarea"
                    :rows="4"
                    :disabled="streaming"
                    placeholder="描述您的审批流程规则，例如：报销金额 <= 5000 由申请人部门负责人审批；大于 5000 先由财务发票 AI 初审，不合规转部门负责人特批，通过后再由财务角色审批..."
                    @keydown.ctrl.enter="handleStart"
                />
                <div class="copilot-actions">
                    <el-button
                        v-if="!streaming"
                        type="primary"
                        :icon="MagicStick"
                        :disabled="!formId || !promptText.trim()"
                        style="flex: 1"
                        @click="handleStart"
                    >
                        {{ !formId ? '请先选择关联表单' : hasExistingGraph ? '增量流式绘制' : '开始流式绘制' }}
                    </el-button>
                    <el-button v-else type="danger" plain :icon="VideoPause" style="flex: 1" @click="$emit('stop')">
                        停止生成
                    </el-button>
                    <el-button
                        v-if="!streaming && hasExistingGraph"
                        plain
                        type="info"
                        title="清空画布后重新从零生成"
                        @click="$emit('clearCanvas')"
                    >
                        清空画布
                    </el-button>
                </div>
            </div>

            <div class="copilot-presets">
                <div class="section-label">快捷示例</div>
                <div class="preset-list">
                    <el-tag
                        v-for="(item, idx) in presets"
                        :key="idx"
                        size="small"
                        class="preset-chip"
                        effect="plain"
                        @click="!streaming && (promptText = item.prompt)"
                    >
                        {{ item.label }}
                    </el-tag>
                </div>
            </div>

            <div class="copilot-stream-section">
                <div class="stream-header">
                    <span class="section-label" style="margin-bottom: 0">实时推演与上画进度</span>
                    <span v-if="progress.drawnNodes > 0 || progress.totalNodes > 0" class="progress-counter">
                        节点 {{ progress.drawnNodes }}{{ progress.totalNodes ? `/${progress.totalNodes}` : '' }} · 连线 {{ progress.drawnEdges }}{{ progress.totalEdges ? `/${progress.totalEdges}` : '' }}
                    </span>
                </div>

                <div ref="logListRef" class="think-log-list">
                    <div v-if="thinkLogs.length === 0" class="think-empty">
                        输入审批流转条件、选人方式（如部门负责人 / 角色 / AI 初审），点击「开始流式绘制」即可在左侧画布实时观察节点生长。
                    </div>
                    <div v-for="(log, idx) in thinkLogs" :key="idx" :class="['think-log-item', `is-${log.step || 'info'}`]">
                        <span v-if="streaming && idx === thinkLogs.length - 1" class="pulse-dot"></span>
                        <span v-else class="done-dot"></span>
                        <span class="think-msg">{{ log.message }}</span>
                    </div>
                </div>

                <div v-if="streamCode" class="raw-stream-box">
                    <div class="raw-stream-header">
                        <span>模型实时 JSON 流 ({{ streamCode.length }} 字符)</span>
                        <el-button link size="small" type="primary" @click="showRawCode = !showRawCode">
                            {{ showRawCode ? '收起' : '展开' }}
                        </el-button>
                    </div>
                    <pre v-show="showRawCode" ref="rawCodeRef" class="raw-stream-pre">{{ streamCode }}</pre>
                </div>
            </div>
        </div>
    </transition>
</template>

<script setup>
import { ref, computed, watch, nextTick } from 'vue';
import { Close, MagicStick, VideoPause } from '@element-plus/icons-vue';

const props = defineProps({
    visible: { type: Boolean, default: false },
    streaming: { type: Boolean, default: false },
    formId: { type: [Number, String, null], default: '' },
    formList: { type: Array, default: () => [] },
    formFields: { type: Array, default: () => [] },
    formFieldsCount: { type: Number, default: 0 },
    currentNodeCount: { type: Number, default: 0 },
    thinkLogs: { type: Array, default: () => [] },
    streamCode: { type: String, default: '' },
    progress: {
        type: Object,
        default: () => ({ drawnNodes: 0, totalNodes: 0, drawnEdges: 0, totalEdges: 0 }),
    },
});

const emit = defineEmits(['update:visible', 'update:formId', 'previewForm', 'clearCanvas', 'generate', 'stop']);

const promptText = ref('');
const showRawCode = ref(true);
const logListRef = ref(null);
const rawCodeRef = ref(null);
const hasExistingGraph = computed(() => props.currentNodeCount > 0);

const insertFieldToPrompt = field => {
    if (props.streaming || !field?.id) return;
    const snippet = `${field.label}(${field.id})`;
    promptText.value = promptText.value ? `${promptText.value.trimEnd()} ${snippet}` : snippet;
};

watch(
    () => props.thinkLogs.length,
    async () => {
        await nextTick();
        if (logListRef.value) {
            logListRef.value.scrollTop = logListRef.value.scrollHeight;
        }
    },
);

watch(
    () => props.streamCode,
    async () => {
        if (!showRawCode.value) return;
        await nextTick();
        if (rawCodeRef.value) {
            rawCodeRef.value.scrollTop = rawCodeRef.value.scrollHeight;
        }
    },
);

const presets = [
    {
        label: '报销金额分支 + AI发票初审',
        prompt: '报销金额 <= 5000 由申请人部门负责人审批后结束；大于 5000 先经过财务发票验真 AI 初审（不合规由申请人部门负责人特批放行），初审通过后再由财务主管或部门上级审批结束。',
    },
    {
        label: '合同合规 AI + 多级负责人',
        prompt: '先由法务商务合同 AI 节点进行合规审查（不合规由发起人直属部门负责人特批），通过后依次由部门负责人（第1级）和上级负责人（第2级）审批结束。',
    },
    {
        label: '请假天数分级审批',
        prompt: '请假天数 <= 3 天直接由申请人部门负责人审批结束；大于 3 天先由人事考勤 AI 节点核验工时冲突，再由第2级部门负责人审批结束。',
    },
];

const handleStart = () => {
    const clean = promptText.value.trim();
    if (!props.formId || !clean || props.streaming) return;
    emit('generate', clean);
};
</script>

<style scoped>
.workflow-copilot-panel {
    position: absolute;
    top: 14px;
    right: 14px;
    bottom: 14px;
    width: 368px;
    z-index: 30;
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px 16px;
    border-radius: 10px;
    background-color: var(--el-bg-color-overlay);
    border: 1px solid var(--el-border-color-light);
    box-shadow: var(--el-box-shadow);
    overflow: hidden;
}

.copilot-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
}

.copilot-title-wrap {
    display: flex;
    align-items: center;
    gap: 8px;
}

.copilot-badge {
    font-size: 11px;
    font-weight: 700;
    padding: 2px 8px;
    border-radius: 999px;
    color: #fff;
    background: linear-gradient(135deg, #6366f1, #9333ea);
}

.copilot-title {
    font-size: 14px;
    font-weight: 600;
    color: var(--el-text-color-primary);
}

.copilot-context-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
}

.copilot-form-bind {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px 10px;
    border-radius: 8px;
    background-color: var(--el-fill-color-light);
    border: 1px solid var(--el-border-color-lighter);
}

.form-bind-row {
    display: flex;
    align-items: center;
    gap: 8px;
}

.form-bind-label {
    font-size: 12px;
    font-weight: 600;
    color: var(--el-text-color-regular);
    flex-shrink: 0;
}

.form-missing-tip {
    font-size: 11px;
    line-height: 1.45;
    color: var(--el-color-warning-dark-2, #b45309);
}

.form-fields-preview {
    display: flex;
    flex-direction: column;
    gap: 4px;
}

.fields-tip-label {
    font-size: 11px;
    color: var(--el-text-color-secondary);
}

.fields-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    max-height: 54px;
    overflow-y: auto;
}

.field-chip {
    cursor: pointer;
    user-select: none;
}

.copilot-prompt-box {
    display: flex;
    flex-direction: column;
    gap: 8px;
}

.copilot-actions {
    display: flex;
    gap: 8px;
}

.section-label {
    font-size: 12px;
    font-weight: 600;
    color: var(--el-text-color-secondary);
    margin-bottom: 6px;
}

.preset-list {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
}

.preset-chip {
    cursor: pointer;
    user-select: none;
    transition: transform 0.15s ease;
}

.preset-chip:hover {
    transform: translateY(-1px);
}

.copilot-stream-section {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
}

.stream-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
}

.progress-counter {
    font-size: 12px;
    font-weight: 600;
    color: var(--el-color-primary);
}

.think-log-list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 10px;
    border-radius: 8px;
    background-color: var(--el-fill-color-light);
    border: 1px solid var(--el-border-color-lighter);
    display: flex;
    flex-direction: column;
    gap: 8px;
}

.think-empty {
    font-size: 12px;
    line-height: 1.6;
    color: var(--el-text-color-secondary);
}

.think-log-item {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    font-size: 12px;
    line-height: 1.5;
    color: var(--el-text-color-regular);
}

.think-log-item.is-error {
    color: var(--el-color-danger);
}

.think-log-item.is-done {
    color: var(--el-color-success);
    font-weight: 600;
}

.pulse-dot {
    width: 8px;
    height: 8px;
    margin-top: 5px;
    border-radius: 50%;
    flex-shrink: 0;
    background-color: var(--el-color-primary);
    animation: copilot-pulse 1.2s infinite ease-in-out;
}

.done-dot {
    width: 6px;
    height: 6px;
    margin: 6px 1px 0;
    border-radius: 50%;
    flex-shrink: 0;
    background-color: var(--el-border-color-darker);
}

.raw-stream-box {
    border-radius: 8px;
    border: 1px solid var(--el-border-color-lighter);
    background-color: var(--el-bg-color);
    overflow: hidden;
    flex-shrink: 0;
}

.raw-stream-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 4px 10px;
    font-size: 11px;
    font-weight: 600;
    color: var(--el-text-color-secondary);
    background-color: var(--el-fill-color-light);
    border-bottom: 1px solid var(--el-border-color-lighter);
}

.raw-stream-pre {
    margin: 0;
    padding: 8px 10px;
    max-height: 140px;
    overflow-y: auto;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 11px;
    line-height: 1.45;
    white-space: pre-wrap;
    word-break: break-all;
    color: var(--el-text-color-regular);
}

@keyframes copilot-pulse {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: 0.4; transform: scale(1.3); }
}

.copilot-slide-enter-active,
.copilot-slide-leave-active {
    transition: all 0.22s ease;
}

.copilot-slide-enter-from,
.copilot-slide-leave-to {
    opacity: 0;
    transform: translateX(18px);
}
</style>
