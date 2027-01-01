<template>
    <aside class="fh-left-rail">
        <header class="rail-header">
            <span class="header-title">航线规划</span>
            <div class="header-right">
                <button type="button" class="saved-btn" @click="$emit('open-saved')">
                    已保存
                </button>
                <span class="drone-badge">M4TD</span>
            </div>
        </header>

        <!-- 司空 2 顶部 3 格概览条（图标上 + 数值下，无斜杠 0） -->
        <div class="overview-strip">
            <div class="ov-cell" title="航线长度">
                <svg viewBox="0 0 24 24" class="ov-icon" aria-hidden="true">
                    <circle cx="5" cy="17.5" r="2.1" stroke="currentColor" stroke-width="1.6" fill="none" />
                    <circle cx="19" cy="6.5" r="2.1" stroke="currentColor" stroke-width="1.6" fill="none" />
                    <path
                        d="M7.1 17.5H10a2.5 2.5 0 0 0 2.5-2.5v-6A2.5 2.5 0 0 1 15 6.5h1.9"
                        stroke="currentColor"
                        stroke-width="1.6"
                        stroke-linecap="round"
                        fill="none"
                    />
                </svg>
                <span class="ov-val">{{ overviewDistance }}</span>
            </div>
            <i class="ov-sep"></i>
            <div class="ov-cell" title="预计耗时">
                <svg viewBox="0 0 24 24" class="ov-icon" aria-hidden="true">
                    <circle cx="12" cy="12" r="8.2" stroke="currentColor" stroke-width="1.6" fill="none" />
                    <path d="M12 7.5V12l3.1 2.1" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" fill="none" />
                </svg>
                <span class="ov-val">{{ overviewDuration }}</span>
            </div>
            <i class="ov-sep"></i>
            <div class="ov-cell" title="航点数">
                <svg viewBox="0 0 24 24" class="ov-icon" aria-hidden="true">
                    <path d="M12 3.2c-3.5 0-6.3 2.6-6.3 5.9 0 4.5 6.3 11.4 6.3 11.4s6.3-6.9 6.3-11.4c0-3.3-2.8-5.9-6.3-5.9z" stroke="currentColor" stroke-width="1.6" fill="none" />
                    <circle cx="12" cy="9.2" r="2.1" stroke="currentColor" stroke-width="1.5" fill="none" />
                </svg>
                <span class="ov-val">{{ overviewWaypoints }}</span>
            </div>
        </div>

        <div class="rail-body">
            <!-- 卡片 1：机巢与模式 -->
            <section class="fh-card">
                <div class="card-head">
                    <span class="card-title">机巢与模式</span>
                    <button
                        type="button"
                        class="link-action"
                        :class="{ 'is-picking-dock': pickMode === 'dock' }"
                        @click="$emit('toggle-pick', 'dock')"
                    >
                        {{ pickMode === 'dock' ? '取消点选' : '地图选点' }}
                    </button>
                </div>
                <el-select
                    :model-value="selectedDockId"
                    filterable
                    clearable
                    fit-input-width
                    popper-class="ai-route-select-popper"
                    size="small"
                    placeholder="选择机巢或起降点"
                    class="w-full"
                    @change="$emit('select-dock', $event)"
                >
                    <el-option
                        v-for="p in sortedPlaces"
                        :key="p.id"
                        :label="`${p.type === 'takeoff' ? '[机巢] ' : ''}${cleanName(p.name)}`"
                        :value="p.id"
                    />
                </el-select>
                <div v-if="dockPt" class="coord-line">
                    <span v-if="!selectedDockId && dockPt.name" class="coord-name">{{ cleanName(dockPt.name) }} · </span>{{ dockPt.lon.toFixed(6) }}, {{ dockPt.lat.toFixed(6) }}
                </div>

                <div class="loop-row">
                    <div class="loop-text">
                        <span class="loop-label">闭环返航回机巢</span>
                        <span class="loop-desc">{{ returnToHome ? '起飞 → 巡检点 → 自动返航' : '点对点飞向指定终点' }}</span>
                    </div>
                    <el-switch
                        :model-value="returnToHome"
                        size="small"
                        @change="val => $emit('toggle-return-home', Boolean(val))"
                    />
                </div>
            </section>

            <!-- 卡片 2：巡检目标点（常驻显示） -->
            <section class="fh-card">
                <div class="card-head">
                    <span class="card-title">
                        巡检目标点
                        <span v-if="!returnToHome" class="opt-tag">可选</span>
                        <span class="count-badge">{{ targetPts.length }}</span>
                    </span>
                    <div class="head-links">
                        <button
                            v-if="targetPts.length > 0"
                            type="button"
                            class="link-action is-subtle"
                            @click="$emit('clear-targets')"
                        >
                            清空
                        </button>
                        <button
                            type="button"
                            class="link-action"
                            :class="{ 'is-picking-target': pickMode === 'target' }"
                            @click="$emit('toggle-pick', 'target')"
                        >
                            {{ pickMode === 'target' ? '完成点选' : '+ 地图点选' }}
                        </button>
                    </div>
                </div>

                <el-select
                    v-model="quickAddPlaceId"
                    filterable
                    clearable
                    fit-input-width
                    popper-class="ai-route-select-popper"
                    size="small"
                    placeholder="从地点库快捷添加巡检点..."
                    class="w-full quick-add"
                    @change="handleQuickAdd"
                >
                    <el-option
                        v-for="p in sortedPlaces"
                        :key="p.id"
                        :label="`${p.type === 'takeoff' ? '[起降] ' : ''}${cleanName(p.name)}`"
                        :value="p.id"
                    />
                </el-select>

                <div v-if="targetPts.length" class="target-list">
                    <div v-for="(pt, idx) in targetPts" :key="`${pt.id || 'm'}-${idx}`" class="target-item">
                        <span class="target-idx">{{ idx + 1 }}</span>
                        <div class="target-meta">
                            <div class="target-name">{{ pt.name || `地图点 ${idx + 1}` }}</div>
                            <div class="target-coord">{{ pt.lon.toFixed(5) }}, {{ pt.lat.toFixed(5) }}</div>
                        </div>
                        <div class="target-ops">
                            <button type="button" class="op-btn" title="上移" :disabled="idx === 0" @click="$emit('move-target', idx, -1)">↑</button>
                            <button type="button" class="op-btn" title="下移" :disabled="idx === targetPts.length - 1" @click="$emit('move-target', idx, 1)">↓</button>
                            <button type="button" class="op-btn op-del" title="删除" @click="$emit('remove-target', idx)">×</button>
                        </div>
                    </div>
                </div>
                <div v-else class="empty-tip">
                    {{
                        returnToHome
                            ? '点击「+ 地图点选」加点，或从地点库添加（至少 1 个）'
                            : '可选：添加途中巡检点，不填则直飞终点 E'
                    }}
                </div>
            </section>

            <!-- 卡片 3：终点 E（点对点模式） -->
            <section v-if="!returnToHome" class="fh-card">
                <div class="card-head">
                    <span class="card-title">终点 E</span>
                    <button
                        type="button"
                        class="link-action"
                        :class="{ 'is-picking-end': pickMode === 'to' }"
                        @click="$emit('toggle-pick', 'to')"
                    >
                        {{ pickMode === 'to' ? '取消点选' : '地图选点' }}
                    </button>
                </div>
                <el-select
                    :model-value="selectedEndId"
                    filterable
                    clearable
                    fit-input-width
                    popper-class="ai-route-select-popper"
                    size="small"
                    placeholder="选择目的地或地标"
                    class="w-full"
                    @change="$emit('select-end', $event)"
                >
                    <el-option
                        v-for="p in sortedPlaces"
                        :key="p.id"
                        :label="`${p.type === 'takeoff' ? '[机巢] ' : ''}${cleanName(p.name)}`"
                        :value="p.id"
                    />
                </el-select>
                <div v-if="endPt" class="coord-line">
                    <span v-if="!selectedEndId && endPt.name" class="coord-name">{{ cleanName(endPt.name) }} · </span>{{ endPt.lon.toFixed(6) }}, {{ endPt.lat.toFixed(6) }}
                </div>
            </section>

            <!-- 卡片 4：飞行参数（司空 2 大数字步进器） -->
            <section class="fh-card">
                <div class="card-head">
                    <span class="card-title">飞行参数</span>
                </div>

                <div class="stepper-block">
                    <div class="stepper-label">巡航高度</div>
                    <div class="fh-stepper">
                        <div class="step-pair">
                            <button type="button" class="step-sq" @click="nudge('cruiseHeight', -10, 30, maxCruiseHeight)">-10</button>
                            <button type="button" class="step-sq" @click="nudge('cruiseHeight', -1, 30, maxCruiseHeight)">-1</button>
                        </div>
                        <div class="step-readout">
                            <input
                                v-model.number="localForm.cruiseHeight"
                                type="number"
                                class="big-num"
                                :min="30"
                                :max="maxCruiseHeight"
                                step="1"
                            />
                            <span class="big-unit">m</span>
                        </div>
                        <div class="step-pair">
                            <button type="button" class="step-sq" @click="nudge('cruiseHeight', 1, 30, maxCruiseHeight)">+1</button>
                            <button type="button" class="step-sq" @click="nudge('cruiseHeight', 10, 30, maxCruiseHeight)">+10</button>
                        </div>
                    </div>
                </div>

                <div class="stepper-block">
                    <div class="stepper-label">巡航速度</div>
                    <div class="fh-stepper">
                        <div class="step-pair">
                            <button type="button" class="step-sq" @click="nudge('speed', -5, 2, 21)">-5</button>
                            <button type="button" class="step-sq" @click="nudge('speed', -1, 2, 21)">-1</button>
                        </div>
                        <div class="step-readout">
                            <input
                                v-model.number="localForm.speed"
                                type="number"
                                class="big-num"
                                min="2"
                                max="21"
                                step="1"
                            />
                            <span class="big-unit">m/s</span>
                        </div>
                        <div class="step-pair">
                            <button type="button" class="step-sq" @click="nudge('speed', 1, 2, 21)">+1</button>
                            <button type="button" class="step-sq" @click="nudge('speed', 5, 2, 21)">+5</button>
                        </div>
                    </div>
                </div>
            </section>

            <!-- 卡片 5：高级设置（独立圆角卡片，默认收起） -->
            <section class="fh-card adv-card">
                <button type="button" class="adv-toggle" @click="advancedOpen = !advancedOpen">
                    <span class="adv-spacer"></span>
                    <span class="adv-title">高级设置</span>
                    <svg
                        viewBox="0 0 16 16"
                        class="adv-chevron"
                        :class="{ open: advancedOpen }"
                        aria-hidden="true"
                    >
                        <path d="M4 6l4 4 4-4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" fill="none" />
                    </svg>
                </button>

                <div v-if="advancedOpen" class="adv-body">
                    <div class="adv-row">
                        <span class="stepper-label">高度模式</span>
                        <div class="mode-switch">
                            <button
                                type="button"
                                class="mode-btn"
                                :class="{ active: localForm.heightMode === 'RELATIVE' }"
                                @click="setHeightMode('RELATIVE')"
                            >
                                相对起飞
                            </button>
                            <button
                                type="button"
                                class="mode-btn"
                                :class="{ active: localForm.heightMode === 'ASL' }"
                                @click="setHeightMode('ASL')"
                            >
                                正高 ASL
                            </button>
                        </div>
                    </div>

                    <div class="stepper-block">
                        <div class="stepper-label">安全余量</div>
                        <div class="fh-stepper">
                            <div class="step-pair">
                                <button type="button" class="step-sq" @click="nudge('safetyMargin', -10, 10, 120)">-10</button>
                                <button type="button" class="step-sq" @click="nudge('safetyMargin', -5, 10, 120)">-5</button>
                            </div>
                            <div class="step-readout">
                                <input
                                    v-model.number="localForm.safetyMargin"
                                    type="number"
                                    class="big-num"
                                    min="10"
                                    max="120"
                                    step="1"
                                />
                                <span class="big-unit">m</span>
                            </div>
                            <div class="step-pair">
                                <button type="button" class="step-sq" @click="nudge('safetyMargin', 5, 10, 120)">+5</button>
                                <button type="button" class="step-sq" @click="nudge('safetyMargin', 10, 10, 120)">+10</button>
                            </div>
                        </div>
                    </div>

                    <div class="adv-field">
                        <span class="stepper-label">沿途经道路（贴路飞行）</span>
                        <el-select
                            v-model="localForm.viaRoads"
                            multiple
                            filterable
                            remote
                            clearable
                            collapse-tags
                            collapse-tags-tooltip
                            fit-input-width
                            popper-class="ai-route-select-popper"
                            size="small"
                            :remote-method="q => $emit('search-roads', q)"
                            placeholder="默认不选，可选填路名贴路飞行"
                            class="w-full"
                        >
                            <el-option
                                v-for="r in roadOptions"
                                :key="r.name"
                                :label="`${r.name} (${r.segments}段)`"
                                :value="r.name"
                            />
                        </el-select>
                    </div>

                    <div class="loop-toggle-row">
                        <div class="loop-text">
                            <span class="loop-label">避开警示区</span>
                            <span class="loop-desc">{{ localForm.avoidWarningZones ? '硬性绕开黄色警示空域' : '仅标黄告警，不强制绕行' }}</span>
                        </div>
                        <el-switch v-model="localForm.avoidWarningZones" size="small" />
                    </div>
                </div>
            </section>
        </div>

        <!-- 吸底操作栏 -->
        <footer class="rail-footer">
            <div class="action-row">
                <button
                    type="button"
                    class="btn-primary flex-1"
                    :disabled="!canPlan || planning"
                    @click="$emit('plan')"
                >
                    {{ planning ? '正在规划...' : '生成合规航线' }}
                </button>
                <button type="button" class="btn-secondary" @click="$emit('clear')">清空</button>
            </div>
        </footer>
    </aside>
</template>

<script setup>
import { ref, computed } from 'vue';

const props = defineProps({
    form: { type: Object, required: true },
    places: { type: Array, default: () => [] },
    roadOptions: { type: Array, default: () => [] },
    selectedDockId: { type: String, default: '' },
    selectedEndId: { type: String, default: '' },
    dockPt: { type: Object, default: null },
    endPt: { type: Object, default: null },
    targetPts: { type: Array, default: () => [] },
    returnToHome: { type: Boolean, default: false },
    pickMode: { type: String, default: '' },
    planning: { type: Boolean, default: false },
    layersLoading: { type: Boolean, default: false },
    hasSimulated: { type: Boolean, default: false },
    stats: { type: Object, required: true },
    visibility: { type: Object, required: true },
    validationReport: { type: Object, default: null },
});

const emit = defineEmits([
    'toggle-pick',
    'select-dock',
    'select-end',
    'add-target-place',
    'move-target',
    'remove-target',
    'clear-targets',
    'toggle-return-home',
    'search-roads',
    'plan',
    'clear',
    'toggle-layer',
    'reload-layers',
    'open-saved',
]);

const localForm = computed(() => props.form);
const quickAddPlaceId = ref('');
const advancedOpen = ref(true);

const cleanName = name => String(name || '').replace(/【模拟起降点】/g, '').trim();

const sortedPlaces = computed(() => {
    const list = props.places.slice();
    list.sort((a, b) => (a.type === 'takeoff' ? 0 : 1) - (b.type === 'takeoff' ? 0 : 1));
    return list;
});

const overviewDistance = computed(() => {
    const dist = Number(props.validationReport?.totalDistanceM || 0);
    if (dist <= 0) return '0 m';
    return dist >= 1000 ? `${(dist / 1000).toFixed(2)} km` : `${Math.round(dist)} m`;
});

const overviewDuration = computed(() => {
    const s = Math.max(0, Math.round(props.validationReport?.estimatedTimeSec || 0));
    if (s <= 0) return '0 s';
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m > 0 ? `${m}分${r}秒` : `${r} s`;
});

const overviewWaypoints = computed(() => props.validationReport?.waypointCount ?? 0);

const maxCruiseHeight = computed(() => (localForm.value.heightMode === 'ASL' ? 3000 : 500));

const canPlan = computed(() => {
    if (!props.dockPt) return false;
    if (props.returnToHome) return props.targetPts.length > 0;
    return Boolean(props.endPt);
});

const setHeightMode = mode => {
    localForm.value.heightMode = mode;
    if (mode === 'RELATIVE' && localForm.value.cruiseHeight > 500) {
        localForm.value.cruiseHeight = 120;
    } else if (mode === 'ASL' && localForm.value.cruiseHeight < 600) {
        localForm.value.cruiseHeight = 900;
    }
};

const nudge = (field, delta, min, max) => {
    const current = Number(localForm.value[field]) || 0;
    localForm.value[field] = Math.min(max, Math.max(min, current + delta));
};

const handleQuickAdd = placeId => {
    if (!placeId) return;
    emit('add-target-place', placeId);
    quickAddPlaceId.value = '';
};
</script>

<style scoped>
.fh-left-rail {
    position: absolute;
    top: 0;
    left: 0;
    bottom: 0;
    height: 100vh;
    max-height: 100vh;
    width: 310px;
    z-index: 20;
    display: flex;
    flex-direction: column;
    color: #efefef;
    background: #141414;
    border-right: 1px solid #262626;
    overflow: hidden;
    font-size: 13.5px;
}

.rail-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 46px;
    padding: 0 14px;
    background: #141414;
    border-bottom: 1px solid #242424;
    flex-shrink: 0;
}

.header-title {
    font-size: 15px;
    font-weight: 600;
    color: #efefef;
    letter-spacing: 0.2px;
}

.header-right {
    display: flex;
    align-items: center;
    gap: 6px;
}

.saved-btn {
    border: 1px solid #353842;
    background: #222222;
    color: #cbd5e1;
    font-size: 11px;
    padding: 2px 7px;
    border-radius: 4px;
    cursor: pointer;
    line-height: 1.4;
}

.saved-btn:hover {
    background: #2f323b;
    color: #ffffff;
    border-color: #4b5060;
}

.drone-badge {
    padding: 1px 6px;
    border-radius: 4px;
    font-size: 11px;
    font-weight: 600;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    color: #b8b8b8;
    background: #222222;
}

/* 顶部紧凑 3 格概览条 */
.overview-strip {
    display: grid;
    grid-template-columns: 1fr 1px 1fr 1px 1fr;
    align-items: center;
    padding: 12px 6px;
    background: #1a1a1a;
    border-top: 1px solid #262626;
    border-bottom: 1px solid #262626;
    flex-shrink: 0;
}

.ov-cell {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 2px 0;
    cursor: default;
}

.ov-icon {
    width: 20px;
    height: 20px;
    color: #e8e8e8;
    flex-shrink: 0;
}

.ov-val {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif;
    font-variant-numeric: tabular-nums;
    font-size: 14px;
    font-weight: 500;
    color: #efefef;
    line-height: 1.2;
    white-space: nowrap;
}

.ov-sep {
    display: block;
    width: 1px;
    height: 32px;
    background: #303030;
}

/* 卡片滚动区 */
.rail-body {
    flex: 1;
    overflow-y: auto;
    padding: 10px 4px 10px 4px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    scrollbar-width: thin;
    scrollbar-color: #3a3a3a transparent;
}

.rail-body::-webkit-scrollbar {
    width: 4px !important;
}

.rail-body::-webkit-scrollbar-track {
    background: transparent !important;
}

.rail-body::-webkit-scrollbar-thumb {
    background: #3a3a3a !important;
    border-radius: 2px !important;
}

/* 司空 2 无边框圆角卡片 */
.fh-card {
    padding: 12px;
    border-radius: 8px;
    background: #222222;
    border: none;
}

.card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 9px;
}

.card-title {
    font-size: 13.5px;
    font-weight: 600;
    color: #efefef;
    display: inline-flex;
    align-items: center;
    gap: 5px;
}

.opt-tag {
    font-size: 11px;
    font-weight: 400;
    padding: 0 5px;
    border-radius: 3px;
    background: #303030;
    color: #9e9e9e;
}

.count-badge {
    font-size: 11.5px;
    font-weight: 500;
    color: #22a6ff;
    font-variant-numeric: tabular-nums;
}

.head-links {
    display: inline-flex;
    align-items: center;
    gap: 8px;
}

/* 天蓝色无边框文字链接 */
.link-action {
    border: none;
    background: transparent;
    color: #1f9dff;
    font-size: 12.5px;
    font-weight: 500;
    padding: 1px 2px;
    border-radius: 4px;
    cursor: pointer;
    line-height: 1.4;
}

.link-action:hover {
    color: #3dadff;
}

.link-action.is-subtle {
    color: #9e9e9e;
}

.link-action.is-subtle:hover {
    color: #efefef;
}

.link-action.is-picking-dock {
    background: #16a34a;
    color: #ffffff;
    padding: 1px 7px;
}

.link-action.is-picking-target {
    background: #d97706;
    color: #ffffff;
    padding: 1px 7px;
}

.link-action.is-picking-end {
    background: #dc2626;
    color: #ffffff;
    padding: 1px 7px;
}

.coord-line {
    margin-top: 6px;
    font-size: 12px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    color: #8c8c8c;
}

.coord-name {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif;
    color: #cfcfcf;
}

.loop-row {
    margin-top: 12px;
    padding-top: 11px;
    border-top: 1px solid #2e2e2e;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
}

.loop-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
}

.loop-label {
    font-size: 13.5px;
    color: #efefef;
    font-weight: 500;
}

.loop-desc {
    font-size: 12px;
    color: #7c7c7c;
}

.quick-add {
    margin-bottom: 8px;
}

.target-list {
    display: flex;
    flex-direction: column;
    gap: 5px;
    max-height: 176px;
    overflow-y: auto;
    scrollbar-width: thin;
    scrollbar-color: #3a3a3a transparent;
}

.target-list::-webkit-scrollbar {
    width: 4px !important;
}

.target-list::-webkit-scrollbar-track {
    background: transparent !important;
}

.target-list::-webkit-scrollbar-thumb {
    background: #3a3a3a !important;
    border-radius: 2px !important;
}

.target-item {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px;
    border-radius: 6px;
    background: #2a2a2a;
}

.target-idx {
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: #d97706;
    color: #ffffff;
    font-size: 11.5px;
    font-weight: 700;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
}

.target-meta {
    flex: 1;
    min-width: 0;
}

.target-name {
    font-size: 13px;
    color: #efefef;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.target-coord {
    font-size: 11.5px;
    color: #8c8c8c;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.target-ops {
    display: flex;
    align-items: center;
    gap: 2px;
    flex-shrink: 0;
}

.op-btn {
    width: 22px;
    height: 22px;
    border: none;
    background: transparent;
    color: #8c8c8c;
    border-radius: 4px;
    font-size: 12px;
    cursor: pointer;
    padding: 0;
}

.op-btn:hover:not(:disabled) {
    color: #efefef;
    background: #3a3a3a;
}

.op-btn.op-del:hover:not(:disabled) {
    color: #fca5a5;
    background: #3d2424;
}

.op-btn:disabled {
    opacity: 0.3;
    cursor: not-allowed;
}

.empty-tip {
    padding: 8px 4px 2px;
    font-size: 12px;
    line-height: 1.5;
    color: #7c7c7c;
    text-align: center;
}

/* 司空 2 大数字步进器 */
.stepper-block {
    margin-bottom: 12px;
}

.stepper-block:last-child {
    margin-bottom: 0;
}

.stepper-label {
    font-size: 13.5px;
    color: #d4d4d4;
    margin-bottom: 7px;
}

.fh-stepper {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
}

.step-pair {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
}

.step-sq {
    min-width: 32px;
    height: 30px;
    padding: 0 5px;
    border: none;
    border-radius: 4px;
    background: #3a3a3a;
    color: #efefef;
    font-size: 12.5px;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    transition: background-color 0.15s ease;
}

.step-sq:hover {
    background: #4a4a4a;
}

.step-readout {
    flex: 1;
    min-width: 0;
    display: inline-flex;
    align-items: baseline;
    justify-content: center;
    gap: 3px;
}

.big-num {
    width: 52px;
    border: none;
    outline: none;
    background: transparent;
    color: #22a6ff;
    font-size: 22px;
    font-weight: 700;
    text-align: right;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif;
    font-variant-numeric: tabular-nums;
    appearance: textfield;
    padding: 0;
}

.big-num::-webkit-inner-spin-button,
.big-num::-webkit-outer-spin-button {
    -webkit-appearance: none;
    margin: 0;
}

.big-unit {
    font-size: 13px;
    color: #efefef;
    font-weight: 500;
}

/* 高级设置折叠卡片 */
.adv-card {
    padding: 10px 12px;
}

.adv-toggle {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    border: none;
    background: transparent;
    color: #d4d4d4;
    font-size: 13.5px;
    font-weight: 500;
    padding: 2px 0;
    cursor: pointer;
}

.adv-toggle:hover {
    color: #efefef;
}

.adv-spacer {
    width: 14px;
}

.adv-title {
    flex: 1;
    text-align: center;
}

.adv-chevron {
    width: 14px;
    height: 14px;
    transition: transform 0.15s ease;
}

.adv-chevron.open {
    transform: rotate(180deg);
}

.adv-body {
    margin-top: 12px;
    padding-top: 11px;
    border-top: 1px solid #2e2e2e;
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.adv-body .stepper-block {
    margin-bottom: 0;
}

.adv-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
}

.adv-row .stepper-label {
    margin-bottom: 0;
}

.adv-field {
    display: flex;
    flex-direction: column;
}

.mode-switch {
    display: inline-flex;
    padding: 2px;
    border-radius: 5px;
    background: #2e2e2e;
    gap: 2px;
}

.mode-btn {
    border: none;
    border-radius: 4px;
    background: transparent;
    color: #b8b8b8;
    font-size: 12.5px;
    padding: 4px 10px;
    cursor: pointer;
}

.mode-btn.active {
    background: #1f9dff;
    color: #ffffff;
    font-weight: 500;
}

/* 吸底操作栏 */
.rail-footer {
    padding: 10px 12px 12px;
    background: #141414;
    border-top: 1px solid #262626;
    flex-shrink: 0;
}

.action-row {
    display: flex;
    gap: 8px;
}

.flex-1 {
    flex: 1;
}

.w-full {
    width: 100%;
}

.btn-primary {
    height: 38px;
    border: none;
    border-radius: 6px;
    background: #1f9dff;
    color: #ffffff;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    transition: background-color 0.15s ease;
}

.btn-primary:hover:not(:disabled) {
    background: #3dadff;
}

.btn-primary:disabled {
    background: #2a2a2a;
    color: #6b6b6b;
    cursor: not-allowed;
}

.btn-secondary {
    height: 38px;
    padding: 0 16px;
    border: none;
    border-radius: 6px;
    background: #2e2e2e;
    color: #efefef;
    font-size: 14px;
    cursor: pointer;
}

.btn-secondary:hover {
    background: #3a3a3a;
}

/* 统一 Element Plus 下拉框与开关配色（无刺眼边框） */
.fh-left-rail :deep(.el-select__wrapper) {
    background-color: #303030;
    box-shadow: none;
    border-radius: 5px;
    font-size: 13px;
}

.fh-left-rail :deep(.el-select__wrapper.is-focused) {
    box-shadow: 0 0 0 1px #1f9dff inset;
}

.fh-left-rail :deep(.el-select__selected-item),
.fh-left-rail :deep(.el-select__input) {
    color: #efefef;
    font-size: 13px;
}

.fh-left-rail :deep(.el-select__placeholder) {
    color: #7c7c7c;
    font-size: 13px;
}

.fh-left-rail :deep(.el-switch__core) {
    border-color: #4a4a4a;
    background-color: #4a4a4a;
}

.fh-left-rail :deep(.el-switch.is-checked .el-switch__core) {
    border-color: #1f9dff;
    background-color: #1f9dff;
}
</style>

<style>
/* 下拉面板挂载在 body 下，全局统一为与左侧栏一致的黑色主题 */
.ai-route-select-popper.el-popper {
    background: #1c1e23 !important;
    border: 1px solid #333842 !important;
    border-radius: 6px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5) !important;
}

.ai-route-select-popper.el-popper .el-popper__arrow::before {
    background: #1c1e23 !important;
    border-color: #333842 !important;
}

.ai-route-select-popper .el-select-dropdown__list {
    padding: 4px 0;
}

.ai-route-select-popper .el-select-dropdown__item {
    height: 30px;
    line-height: 30px;
    font-size: 12.5px;
    color: #d1d5db;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.ai-route-select-popper .el-select-dropdown__item.is-hovering {
    background: #2a2c32;
    color: #ffffff;
}

.ai-route-select-popper .el-select-dropdown__item.is-selected {
    color: #1f9dff;
    font-weight: 600;
}

.ai-route-select-popper .el-select-dropdown__empty {
    color: #9aa0a6;
    font-size: 12.5px;
}

.ai-route-select-popper .el-scrollbar__bar .el-scrollbar__thumb {
    background: #4a4a4a;
}
</style>
