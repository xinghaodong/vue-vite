<template>
    <div class="wp-act-editor" @click.stop>
        <div class="editor-head">
            <span class="editor-title">航点动作（按执行顺序自动排列）</span>
            <button
                v-if="modelValue.length > 0"
                type="button"
                class="editor-clear-btn"
                @click="emitActions([])"
            >
                清空
            </button>
        </div>

        <!-- 快捷预设 -->
        <div class="preset-row">
            <button type="button" class="preset-btn" @click="applyPreset('nadir')">
                垂直俯拍 (-90°)
            </button>
            <button type="button" class="preset-btn" @click="applyPreset('oblique')">
                斜拍 (-45°)
            </button>
            <button type="button" class="preset-btn" @click="applyPreset('hoverPhoto')">
                悬停5s+俯拍
            </button>
        </div>

        <!-- 添加单个动作 -->
        <div class="add-row">
            <button
                type="button"
                class="add-btn"
                :disabled="hasType('rotateYaw')"
                @click="addAction('rotateYaw')"
            >
                + 航向角
            </button>
            <button
                type="button"
                class="add-btn"
                :disabled="hasType('gimbalPitch')"
                @click="addAction('gimbalPitch')"
            >
                + 云台俯仰
            </button>
            <button
                type="button"
                class="add-btn"
                :disabled="hasType('hover')"
                @click="addAction('hover')"
            >
                + 悬停
            </button>
            <button
                type="button"
                class="add-btn"
                :disabled="modelValue.length >= 10"
                @click="addAction('takePhoto')"
            >
                + 拍照
            </button>
        </div>

        <!-- 动作明细列表 -->
        <div v-if="modelValue.length > 0" class="act-list">
            <div v-for="(act, idx) in modelValue" :key="`${act.type}-${idx}`" class="act-item">
                <div class="act-top">
                    <span class="act-badge" :class="`t-${act.type}`">{{ actionLabel(act.type) }}</span>
                    <span class="act-seq">#{{ idx + 1 }}</span>
                    <button type="button" class="act-del" title="删除动作" @click="removeAction(idx)">×</button>
                </div>

                <!-- 无人机航向角 -->
                <div v-if="act.type === 'rotateYaw'" class="act-ctrl">
                    <input
                        type="number"
                        class="act-num"
                        :value="act.headingDeg"
                        min="-180"
                        max="360"
                        step="1"
                        @change="updateField(idx, 'headingDeg', normalizeYaw($event.target.value))"
                    />
                    <span class="act-unit">° ({{ cardinalText(act.headingDeg) }})</span>
                    <div class="quick-chips">
                        <button type="button" class="chip" @click="updateField(idx, 'headingDeg', 0)">北</button>
                        <button type="button" class="chip" @click="updateField(idx, 'headingDeg', 90)">东</button>
                        <button type="button" class="chip" @click="updateField(idx, 'headingDeg', 180)">南</button>
                        <button type="button" class="chip" @click="updateField(idx, 'headingDeg', -90)">西</button>
                    </div>
                </div>

                <!-- 云台俯仰 -->
                <div v-else-if="act.type === 'gimbalPitch'" class="act-ctrl">
                    <input
                        type="number"
                        class="act-num"
                        :value="act.pitchDeg"
                        min="-90"
                        max="30"
                        step="1"
                        @change="updateField(idx, 'pitchDeg', clampPitch($event.target.value))"
                    />
                    <span class="act-unit">°</span>
                    <div class="quick-chips">
                        <button type="button" class="chip" @click="updateField(idx, 'pitchDeg', -90)">-90°</button>
                        <button type="button" class="chip" @click="updateField(idx, 'pitchDeg', -45)">-45°</button>
                        <button type="button" class="chip" @click="updateField(idx, 'pitchDeg', 0)">0°</button>
                    </div>
                </div>

                <!-- 悬停 -->
                <div v-else-if="act.type === 'hover'" class="act-ctrl">
                    <input
                        type="number"
                        class="act-num"
                        :value="act.hoverTimeSec"
                        min="1"
                        max="600"
                        step="1"
                        @change="updateField(idx, 'hoverTimeSec', clampHover($event.target.value))"
                    />
                    <span class="act-unit">秒</span>
                    <div class="quick-chips">
                        <button type="button" class="chip" @click="updateField(idx, 'hoverTimeSec', 3)">3s</button>
                        <button type="button" class="chip" @click="updateField(idx, 'hoverTimeSec', 5)">5s</button>
                        <button type="button" class="chip" @click="updateField(idx, 'hoverTimeSec', 10)">10s</button>
                    </div>
                </div>

                <!-- 拍照 -->
                <div v-else class="act-ctrl">
                    <span class="act-hint">使用全局镜头 (可见光+红外)</span>
                </div>
            </div>
        </div>
        <div v-else class="act-empty">暂未配置动作，点击上方预设或按钮添加</div>
    </div>
</template>

<script setup>
const props = defineProps({
    modelValue: { type: Array, default: () => [] },
    defaultHeading: { type: Number, default: 0 },
});

const emit = defineEmits(['update:modelValue']);

const ACTION_ORDER = {
    rotateYaw: 0,
    gimbalPitch: 1,
    hover: 2,
    takePhoto: 3,
};

const normalizeYaw = raw => {
    const n = Number(raw);
    if (!Number.isFinite(n)) return 0;
    let deg = (((n + 180) % 360) + 360) % 360 - 180;
    if (deg === -180) deg = 180;
    return Number(deg.toFixed(1));
};

const clampPitch = raw => {
    const n = Number(raw);
    if (!Number.isFinite(n)) return -90;
    return Number(Math.max(-90, Math.min(30, n)).toFixed(1));
};

const clampHover = raw => {
    const n = Number(raw);
    if (!Number.isFinite(n)) return 5;
    return Number(Math.max(1, Math.min(600, n)).toFixed(1));
};

const cardinalText = deg => {
    const d = normalizeYaw(deg);
    if (Math.abs(d) <= 22.5) return '北';
    if (d > 22.5 && d <= 67.5) return '东北';
    if (d > 67.5 && d <= 112.5) return '东';
    if (d > 112.5 && d <= 157.5) return '东南';
    if (Math.abs(d) > 157.5) return '南';
    if (d < -112.5 && d >= -157.5) return '西南';
    if (d < -67.5 && d >= -112.5) return '西';
    return '西北';
};

const actionLabel = type => {
    if (type === 'rotateYaw') return '航向角';
    if (type === 'gimbalPitch') return '云台俯仰';
    if (type === 'hover') return '悬停';
    return '拍照';
};

const hasType = type => props.modelValue.some(a => a.type === type);

const sortAndEmit = list => {
    const sorted = list
        .slice(0, 10)
        .sort((a, b) => (ACTION_ORDER[a.type] ?? 9) - (ACTION_ORDER[b.type] ?? 9));
    emit('update:modelValue', sorted);
};

const emitActions = list => sortAndEmit(list);

const applyPreset = kind => {
    if (kind === 'nadir') {
        emitActions([
            { type: 'gimbalPitch', pitchDeg: -90 },
            { type: 'takePhoto' },
        ]);
    } else if (kind === 'oblique') {
        emitActions([
            { type: 'gimbalPitch', pitchDeg: -45 },
            { type: 'takePhoto' },
        ]);
    } else if (kind === 'hoverPhoto') {
        emitActions([
            { type: 'gimbalPitch', pitchDeg: -90 },
            { type: 'hover', hoverTimeSec: 5 },
            { type: 'takePhoto' },
        ]);
    }
};

const addAction = type => {
    const next = props.modelValue.map(a => ({ ...a }));
    if (type === 'rotateYaw') {
        next.push({ type: 'rotateYaw', headingDeg: normalizeYaw(props.defaultHeading) });
    } else if (type === 'gimbalPitch') {
        next.push({ type: 'gimbalPitch', pitchDeg: -90 });
    } else if (type === 'hover') {
        next.push({ type: 'hover', hoverTimeSec: 5 });
    } else {
        next.push({ type: 'takePhoto' });
    }
    emitActions(next);
};

const updateField = (idx, key, val) => {
    const next = props.modelValue.map((a, i) => (i === idx ? { ...a, [key]: val } : { ...a }));
    emitActions(next);
};

const removeAction = idx => {
    const next = props.modelValue.filter((_, i) => i !== idx);
    emitActions(next);
};
</script>

<style scoped>
.wp-act-editor {
    padding: 9px 10px 10px;
    background: #1a1b1f;
    border-top: 1px solid #2d2f36;
    border-radius: 0 0 6px 6px;
    display: flex;
    flex-direction: column;
    gap: 8px;
}

.editor-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
}

.editor-title {
    font-size: 10.5px;
    color: #9aa0a6;
}

.editor-clear-btn {
    border: none;
    background: transparent;
    color: #f87171;
    font-size: 10.5px;
    cursor: pointer;
    padding: 0;
}

.editor-clear-btn:hover {
    text-decoration: underline;
}

.preset-row,
.add-row {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
}

.preset-btn {
    border: 1px solid #2d4261;
    background: #1d2736;
    color: #93c5fd;
    font-size: 10.5px;
    padding: 3px 7px;
    border-radius: 4px;
    cursor: pointer;
    transition: background-color 0.12s ease;
}

.preset-btn:hover {
    background: #24354c;
}

.add-btn {
    border: 1px solid #353842;
    background: #26282f;
    color: #d1d5db;
    font-size: 10.5px;
    padding: 3px 7px;
    border-radius: 4px;
    cursor: pointer;
}

.add-btn:hover:not(:disabled) {
    background: #32353f;
    color: #ffffff;
}

.add-btn:disabled {
    opacity: 0.4;
    cursor: not-allowed;
}

.act-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
}

.act-item {
    background: #22242a;
    border: 1px solid #30333c;
    border-radius: 5px;
    padding: 6px 8px;
    display: flex;
    flex-direction: column;
    gap: 5px;
}

.act-top {
    display: flex;
    align-items: center;
    gap: 6px;
}

.act-badge {
    font-size: 10px;
    font-weight: 600;
    padding: 1px 5px;
    border-radius: 3px;
}

.act-badge.t-rotateYaw {
    background: #1e2d3b;
    color: #7dd3fc;
}

.act-badge.t-gimbalPitch {
    background: #2b2438;
    color: #c4b5fd;
}

.act-badge.t-hover {
    background: #302819;
    color: #fcd34d;
}

.act-badge.t-takePhoto {
    background: #1a2e23;
    color: #86efac;
}

.act-seq {
    font-size: 10px;
    color: #7c7c7c;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.act-del {
    margin-left: auto;
    border: none;
    background: transparent;
    color: #7c7c7c;
    font-size: 14px;
    line-height: 1;
    cursor: pointer;
    padding: 0 2px;
}

.act-del:hover {
    color: #ef4444;
}

.act-ctrl {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
}

.act-num {
    width: 62px;
    padding: 2px 5px;
    border-radius: 3px;
    border: 1px solid #3a3d47;
    background: #16171a;
    color: #efefef;
    font-size: 11px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.act-unit {
    font-size: 10.5px;
    color: #9aa0a6;
}

.act-hint {
    font-size: 10.5px;
    color: #7c7c7c;
}

.quick-chips {
    margin-left: auto;
    display: inline-flex;
    gap: 3px;
}

.chip {
    border: 1px solid #353842;
    background: #2b2d36;
    color: #cbd5e1;
    font-size: 10px;
    padding: 1px 5px;
    border-radius: 3px;
    cursor: pointer;
}

.chip:hover {
    background: #3a3e4a;
    color: #ffffff;
}

.act-empty {
    font-size: 10.5px;
    color: #6b7280;
    text-align: center;
    padding: 4px 0;
}
</style>
