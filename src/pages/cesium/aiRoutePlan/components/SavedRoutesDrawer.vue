<template>
    <transition name="sr-slide">
        <div v-if="visible" class="sr-backdrop" @click.self="$emit('close')">
            <div class="sr-panel">
                <header class="sr-header">
                    <div class="sr-title-wrap">
                        <span class="sr-title">已保存航线</span>
                        <span class="sr-count">{{ list.length }}</span>
                    </div>
                    <div class="sr-head-ops">
                        <button type="button" class="sr-icon-btn" title="刷新列表" :disabled="loading" @click="$emit('refresh')">
                            刷新
                        </button>
                        <button type="button" class="sr-close-btn" title="关闭" @click="$emit('close')">×</button>
                    </div>
                </header>

                <div v-if="loading && !list.length" class="sr-state">正在加载已保存航线…</div>
                <div v-else-if="!list.length" class="sr-state">
                    <div class="sr-empty-title">暂无已保存航线</div>
                    <div class="sr-empty-desc">规划完成后，在右侧「校验报告」点击「保存航线」即可持久化到数据库。</div>
                </div>

                <div v-else class="sr-list">
                    <div
                        v-for="item in list"
                        :key="item.id"
                        class="sr-card"
                        :class="{ 'is-active': Number(activeId) === Number(item.id) }"
                    >
                        <div class="sr-card-top">
                            <span class="sr-name" :title="item.name">{{ item.name }}</span>
                            <span v-if="Number(activeId) === Number(item.id)" class="sr-tag is-current">当前</span>
                        </div>

                        <div v-if="item.dockName || item.endName" class="sr-route-line">
                            {{ item.dockName || '起飞点' }} → {{ item.returnToHome ? '巡检闭环' : item.endName || '终点' }}
                        </div>

                        <div class="sr-badges">
                            <span class="sr-tag">{{ item.returnToHome ? '闭环' : '点对点' }}</span>
                            <span class="sr-tag">{{ item.heightMode === 'ASL' ? '正高 ASL' : '相对起飞' }}</span>
                            <span v-if="item.actionWaypointCount > 0" class="sr-tag is-act">
                                动作点 {{ item.actionWaypointCount }}
                            </span>
                            <span v-if="item.isSimulated" class="sr-tag is-sim">模拟</span>
                            <span class="sr-tag" :class="item.validationPassed === false ? 'is-fail' : 'is-pass'">
                                {{ item.validationPassed === false ? '待复核' : '已通过' }}
                            </span>
                        </div>

                        <div class="sr-meta">
                            <span>{{ formatMileage(item.trackmileage) }}</span>
                            <i>·</i>
                            <span>{{ item.pointNum }} 航点</span>
                            <i>·</i>
                            <span>{{ formatDuration(item.time) }}</span>
                        </div>

                        <div class="sr-foot">
                            <span class="sr-time">{{ formatTime(item.updated_at || item.created_at) }}</span>
                            <div class="sr-actions">
                                <button
                                    type="button"
                                    class="sr-btn is-load"
                                    :disabled="loadingId === item.id"
                                    @click="$emit('load', item.id)"
                                >
                                    {{ loadingId === item.id ? '加载中…' : '加载' }}
                                </button>
                                <button
                                    type="button"
                                    class="sr-btn is-del"
                                    :disabled="deletingId === item.id"
                                    @click="$emit('delete', item)"
                                >
                                    删除
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </transition>
</template>

<script setup>
defineProps({
    visible: { type: Boolean, default: false },
    list: { type: Array, default: () => [] },
    loading: { type: Boolean, default: false },
    loadingId: { type: [Number, String, null], default: null },
    deletingId: { type: [Number, String, null], default: null },
    activeId: { type: [Number, String, null], default: null },
});

defineEmits(['close', 'refresh', 'load', 'delete']);

const formatMileage = raw => {
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) return String(raw || '0 m');
    return n >= 1000 ? `${(n / 1000).toFixed(2)} km` : `${Math.round(n)} m`;
};

const formatDuration = sec => {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m > 0 ? `${m}分${r}秒` : `${r}秒`;
};

const formatTime = raw => {
    if (!raw) return '';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return String(raw);
    const pad = n => String(n).padStart(2, '0');
    return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
</script>

<style scoped>
.sr-backdrop {
    position: absolute;
    inset: 0;
    z-index: 40;
    background: rgba(0, 0, 0, 0.35);
    display: flex;
}

.sr-panel {
    width: 340px;
    max-width: 90vw;
    height: 100%;
    background: #181818;
    border-right: 1px solid #2b2b2b;
    display: flex;
    flex-direction: column;
    box-shadow: 10px 0 30px rgba(0, 0, 0, 0.45);
    color: #efefef;
}

.sr-header {
    height: 48px;
    padding: 0 14px;
    border-bottom: 1px solid #262626;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-shrink: 0;
}

.sr-title-wrap {
    display: flex;
    align-items: center;
    gap: 7px;
}

.sr-title {
    font-size: 14px;
    font-weight: 600;
}

.sr-count {
    font-size: 11px;
    padding: 1px 6px;
    border-radius: 999px;
    background: #2b2d34;
    color: #a1a7b3;
}

.sr-head-ops {
    display: flex;
    align-items: center;
    gap: 8px;
}

.sr-icon-btn {
    border: 1px solid #353842;
    background: #23252b;
    color: #cbd5e1;
    font-size: 11.5px;
    padding: 3px 8px;
    border-radius: 4px;
    cursor: pointer;
}

.sr-icon-btn:hover:not(:disabled) {
    background: #2e3139;
    color: #ffffff;
}

.sr-close-btn {
    border: none;
    background: transparent;
    color: #9aa0a6;
    font-size: 20px;
    line-height: 1;
    cursor: pointer;
    padding: 0 4px;
}

.sr-close-btn:hover {
    color: #ffffff;
}

.sr-state {
    padding: 36px 20px;
    text-align: center;
    font-size: 12.5px;
    color: #7c7c7c;
}

.sr-empty-title {
    font-size: 13.5px;
    font-weight: 600;
    color: #d1d5db;
    margin-bottom: 6px;
}

.sr-empty-desc {
    line-height: 1.55;
}

.sr-list {
    flex: 1;
    overflow-y: auto;
    padding: 10px 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    scrollbar-width: thin;
    scrollbar-color: #3a3a3a transparent;
}

.sr-card {
    background: #222222;
    border: 1px solid #2c2e35;
    border-radius: 8px;
    padding: 10px 11px;
    display: flex;
    flex-direction: column;
    gap: 6px;
}

.sr-card.is-active {
    border-color: #1f9dff;
    background: #1d242c;
}

.sr-card-top {
    display: flex;
    align-items: center;
    gap: 6px;
}

.sr-name {
    flex: 1;
    font-size: 13px;
    font-weight: 600;
    color: #f3f4f6;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.sr-route-line {
    font-size: 11.5px;
    color: #9aa0a6;
}

.sr-badges {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
}

.sr-tag {
    font-size: 10px;
    padding: 1px 6px;
    border-radius: 3px;
    background: #2e3038;
    color: #cbd5e1;
}

.sr-tag.is-current {
    background: #154063;
    color: #7dd3fc;
}

.sr-tag.is-act {
    background: #1f2e3b;
    color: #7dd3fc;
}

.sr-tag.is-sim {
    background: #332a17;
    color: #fcd34d;
}

.sr-tag.is-pass {
    background: #172e21;
    color: #86efac;
}

.sr-tag.is-fail {
    background: #331c1e;
    color: #fca5a5;
}

.sr-meta {
    font-size: 11.5px;
    color: #b8b8b8;
    display: flex;
    align-items: center;
    gap: 5px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.sr-meta i {
    font-style: normal;
    color: #555;
}

.sr-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-top: 2px;
}

.sr-time {
    font-size: 11px;
    color: #7c7c7c;
}

.sr-actions {
    display: flex;
    gap: 6px;
}

.sr-btn {
    border: none;
    border-radius: 4px;
    font-size: 11.5px;
    padding: 3px 9px;
    cursor: pointer;
}

.sr-btn.is-load {
    background: #1f9dff;
    color: #ffffff;
}

.sr-btn.is-load:hover:not(:disabled) {
    background: #3aabff;
}

.sr-btn.is-del {
    background: #2f2022;
    color: #fca5a5;
}

.sr-btn.is-del:hover:not(:disabled) {
    background: #42292b;
}

.sr-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
}

.sr-slide-enter-active,
.sr-slide-leave-active {
    transition: opacity 0.16s ease;
}

.sr-slide-enter-active .sr-panel,
.sr-slide-leave-active .sr-panel {
    transition: transform 0.18s ease;
}

.sr-slide-enter-from,
.sr-slide-leave-to {
    opacity: 0;
}

.sr-slide-enter-from .sr-panel,
.sr-slide-leave-to .sr-panel {
    transform: translateX(-100%);
}
</style>
