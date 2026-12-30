<template>
    <div class="validation-pane">
        <div v-if="!report" class="empty-card">
            <div class="empty-title">暂无校验报告</div>
            <div class="empty-desc">在左侧生成航线，或通过「AI 助手」发起规划后自动输出合规校验结论。</div>
        </div>

        <template v-else>
            <div class="fh-card status-card">
                <div class="status-left">
                    <span class="status-dot" :class="statusClass"></span>
                    <span class="status-text">
                        {{ validating ? '正在服务端复核...' : report.passed ? '合规校验通过' : '存在阻断项，已拦截导出' }}
                    </span>
                </div>
                <span class="mode-tag">{{ returnToHome ? '机巢闭环' : '点对点' }}</span>
            </div>

            <!-- 司空 2 风格竖线分隔大数字（天蓝数值 + 白色单位） -->
            <div class="fh-card metrics-card">
                <div class="metric-cell">
                    <div class="m-val">{{ (report.totalDistanceM / 1000).toFixed(2) }}<small>km</small></div>
                    <div class="m-label">航线长度</div>
                </div>
                <i class="m-sep"></i>
                <div class="metric-cell">
                    <div class="m-val m-val-sm">{{ formatDuration(report.estimatedTimeSec) }}</div>
                    <div class="m-label">预计耗时</div>
                </div>
                <i class="m-sep"></i>
                <div class="metric-cell">
                    <div class="m-val">{{ report.waypointCount }}<small>个</small></div>
                    <div class="m-label">航点数</div>
                </div>
            </div>

            <div v-if="metaLine" class="fh-card meta-card">{{ metaLine }}</div>

            <div v-if="returnToHome" class="fh-card note-card">
                返航段已计入里程与避障校验，地图仅显示去程作业线（飞控 <code>goHome</code> 自动返航）。
            </div>

            <div v-if="report.isSimulated" class="fh-card sim-card">
                当前航线含模拟禁飞区/障碍物数据，导出文件将自动以「模拟.kmz」结尾，仅限司空 2 演示导入。
            </div>

            <div v-if="report.errors?.length" class="fh-card issue-card is-err">
                <div class="issue-title">阻断错误（{{ report.errors.length }}）</div>
                <div v-for="(err, idx) in report.errors" :key="idx" class="issue-item">
                    {{ err.message }}
                </div>
            </div>

            <div v-if="report.warnings?.length" class="fh-card issue-card is-warn">
                <div class="issue-title">提示告警（{{ report.warnings.length }}）</div>
                <div v-for="(w, idx) in report.warnings" :key="idx" class="issue-item">
                    {{ w.message }}
                </div>
            </div>

            <div v-if="!report.errors?.length && !report.warnings?.length" class="fh-card clean-card">
                无禁飞侵入、无障碍碰撞风险，高度与净距满足 Matrice 4TD 约束。
            </div>

            <div class="export-section">
                <div class="save-row">
                    <button
                        v-if="savedRouteId"
                        type="button"
                        class="save-btn is-primary"
                        :disabled="saving || validating"
                        @click="$emit('update-saved')"
                    >
                        {{ saving ? '保存中…' : '更新保存' }}
                    </button>
                    <button
                        type="button"
                        class="save-btn"
                        :disabled="saving || validating"
                        @click="$emit('save-route')"
                    >
                        {{ savedRouteId ? '另存为' : saving ? '保存中…' : '保存航线' }}
                    </button>
                </div>
                <button
                    type="button"
                    class="export-btn"
                    :disabled="!report.passed || validating || exporting"
                    @click="$emit('export-kmz')"
                >
                    {{
                        exporting
                            ? '正在打包 KMZ...'
                            : report.isSimulated
                              ? '导出 M4TD KMZ（模拟数据）'
                              : '导出 M4TD KMZ'
                    }}
                </button>
                <div class="export-note">
                    {{
                        report.passed
                            ? '文件名已自动去除下划线与特殊符号，可直接导入大疆司空 2'
                            : '请先调整航点或参数修复上述阻断错误，方可导出 KMZ'
                    }}
                </div>
            </div>

            <div class="footer-meta">
                <div v-if="report.coverageNote">覆盖范围：{{ report.coverageNote }}</div>
                <div v-if="inputHash" class="hash-row">
                    <span>确定性指纹</span>
                    <code>{{ inputHash }}</code>
                </div>
            </div>
        </template>
    </div>
</template>

<script setup>
import { computed } from 'vue';

const props = defineProps({
    report: { type: Object, default: null },
    gridMeta: { type: Object, default: null },
    inputHash: { type: String, default: '' },
    returnToHome: { type: Boolean, default: false },
    validating: { type: Boolean, default: false },
    exporting: { type: Boolean, default: false },
    saving: { type: Boolean, default: false },
    savedRouteId: { type: [Number, String, null], default: null },
});

defineEmits(['export-kmz', 'save-route', 'update-saved']);

const statusClass = computed(() => {
    if (props.validating) return 'is-pending';
    return props.report?.passed ? 'is-pass' : 'is-fail';
});

const metaLine = computed(() => {
    if (!props.gridMeta) return '';
    return `网格 ${props.gridMeta.gridStepM}m · 走廊 ±${props.gridMeta.corridorWidthM}m · 扩展 ${props.gridMeta.expandedNodes} · 贴路段 ${props.gridMeta.viaRoadSegmentsUsed}`;
});

const formatDuration = sec => {
    const s = Math.max(0, Math.round(sec || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m > 0 ? `${m}分${r}秒` : `${r}秒`;
};
</script>

<style scoped>
.validation-pane {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px;
    color: #efefef;
    background: transparent;
    font-size: 13px;
}

.fh-card {
    padding: 11px 12px;
    border-radius: 8px;
    background: #222222;
    border: none;
}

.empty-card {
    padding: 32px 16px;
    text-align: center;
    background: #222222;
    border-radius: 8px;
}

.empty-title {
    font-size: 14px;
    font-weight: 600;
    color: #efefef;
    margin-bottom: 6px;
}

.empty-desc {
    font-size: 12.5px;
    line-height: 1.55;
    color: #7c7c7c;
}

.status-card {
    display: flex;
    align-items: center;
    justify-content: space-between;
}

.status-left {
    display: flex;
    align-items: center;
    gap: 8px;
}

.status-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
}

.status-dot.is-pass { background: #22c55e; }
.status-dot.is-fail { background: #ef4444; }
.status-dot.is-pending { background: #1f9dff; }

.status-text {
    font-size: 13.5px;
    font-weight: 600;
    color: #efefef;
}

.mode-tag {
    font-size: 11.5px;
    padding: 2px 8px;
    border-radius: 4px;
    background: #303030;
    color: #b8b8b8;
}

.metrics-card {
    display: flex;
    align-items: center;
    padding: 12px 6px;
}

.metric-cell {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
}

.m-sep {
    display: inline-block;
    width: 1px;
    height: 28px;
    background: #2b2b2b;
    flex-shrink: 0;
}

.m-val {
    font-size: 20px;
    font-weight: 700;
    color: #22a6ff;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-variant-numeric: tabular-nums;
    line-height: 1.25;
}

.m-val-sm {
    font-size: 16.5px;
}

.m-val small {
    font-size: 12px;
    font-weight: 500;
    color: #efefef;
    margin-left: 2px;
}

.m-label {
    font-size: 11.5px;
    color: #7c7c7c;
}

.meta-card {
    font-size: 12px;
    color: #b8b8b8;
    font-variant-numeric: tabular-nums;
}

.note-card {
    font-size: 12.5px;
    line-height: 1.5;
    color: #93c5fd;
    background: #1d2733;
}

.note-card code {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    color: #efefef;
}

.sim-card {
    font-size: 12.5px;
    line-height: 1.5;
    color: #fde68a;
    background: #2b2519;
}

.issue-card {
    font-size: 12.5px;
    line-height: 1.55;
    display: flex;
    flex-direction: column;
    gap: 4px;
}

.issue-card.is-err {
    background: #2e1f20;
    color: #fca5a5;
}

.issue-card.is-warn {
    background: #2b2519;
    color: #fde68a;
}

.issue-title {
    font-weight: 600;
    color: #efefef;
}

.issue-item {
    padding-left: 9px;
    position: relative;
}

.issue-item::before {
    content: '';
    position: absolute;
    left: 0;
    top: 7px;
    width: 3px;
    height: 3px;
    border-radius: 50%;
    background: currentColor;
}

.clean-card {
    font-size: 12.5px;
    color: #86efac;
    background: #1b2820;
    line-height: 1.5;
}

.export-section {
    display: flex;
    flex-direction: column;
    gap: 8px;
}

.save-row {
    display: flex;
    gap: 6px;
}

.save-btn {
    flex: 1;
    height: 34px;
    border: 1px solid #383b45;
    border-radius: 6px;
    background: #26282f;
    color: #e5e7eb;
    font-size: 12.5px;
    font-weight: 500;
    cursor: pointer;
    transition: background-color 0.15s ease;
}

.save-btn:hover:not(:disabled) {
    background: #32353f;
    color: #ffffff;
}

.save-btn.is-primary {
    border-color: #2563eb;
    background: #1d3557;
    color: #93c5fd;
}

.save-btn.is-primary:hover:not(:disabled) {
    background: #24436e;
    color: #dbeafe;
}

.save-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
}

.export-btn {
    width: 100%;
    height: 38px;
    border: none;
    border-radius: 6px;
    background: #1f9dff;
    color: #ffffff;
    font-size: 13.5px;
    font-weight: 600;
    cursor: pointer;
    transition: background-color 0.15s ease;
}

.export-btn:hover:not(:disabled) {
    background: #3dadff;
}

.export-btn:disabled {
    background: #2a2a2a;
    color: #6b6b6b;
    cursor: not-allowed;
}

.export-note {
    font-size: 11.5px;
    color: #7c7c7c;
    text-align: center;
    line-height: 1.45;
}

.footer-meta {
    padding: 4px 2px 0;
    font-size: 11.5px;
    color: #7c7c7c;
    line-height: 1.55;
    display: flex;
    flex-direction: column;
    gap: 4px;
}

.hash-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
}

.hash-row code {
    color: #b8b8b8;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    background: #222222;
    padding: 1px 6px;
    border-radius: 4px;
}
</style>
