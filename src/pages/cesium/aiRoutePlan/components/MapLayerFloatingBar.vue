<template>
    <div ref="rootRef" class="floating-layer-bar">
        <!-- 按钮 1：路网快捷开关 -->
        <div class="bar-item">
            <button
                type="button"
                class="sq-btn"
                :class="{ active: visibility.roads, muted: !visibility.roads }"
                :title="visibility.roads ? '隐藏 OSM 路网' : '显示 OSM 路网'"
                @click="$emit('toggle-layer', 'roads', !visibility.roads)"
            >
                <svg viewBox="0 0 24 24" class="btn-icon" aria-hidden="true">
                    <path
                        d="M7 20L10 4M17 20L14 4M12 7v2M12 12v2M12 17v2"
                        stroke="currentColor"
                        stroke-width="1.8"
                        stroke-linecap="round"
                        fill="none"
                    />
                    <path
                        v-if="!visibility.roads"
                        d="M4 20L20 4"
                        stroke="#9aa0a6"
                        stroke-width="1.8"
                        stroke-linecap="round"
                    />
                </svg>
            </button>
            <span class="bar-label" :class="{ off: !visibility.roads }" @click="$emit('toggle-layer', 'roads', !visibility.roads)">
                路网
            </span>
        </div>

        <!-- 按钮 2：更多图层浮层 -->
        <div class="bar-item more-anchor">
            <button
                type="button"
                class="sq-btn"
                :class="{ active: popoverOpen }"
                title="更多图层开关"
                @click="popoverOpen = !popoverOpen"
            >
                <svg viewBox="0 0 24 24" class="btn-icon" aria-hidden="true">
                    <circle cx="6" cy="12" r="1.8" fill="currentColor" />
                    <circle cx="12" cy="12" r="1.8" fill="currentColor" />
                    <circle cx="18" cy="12" r="1.8" fill="currentColor" />
                </svg>
            </button>
            <span class="bar-label" @click="popoverOpen = !popoverOpen">更多</span>

            <div v-if="popoverOpen" class="layer-popover">
                <div class="pop-header">
                    <span>空间图层</span>
                    <button
                        type="button"
                        class="pop-refresh"
                        :disabled="layersLoading"
                        @click="$emit('reload-layers')"
                    >
                        {{ layersLoading ? '刷新中' : '刷新' }}
                    </button>
                </div>
                <div class="pop-list">
                    <div v-for="item in layerItems" :key="item.key" class="pop-row">
                        <span class="pop-name">
                            <i class="swatch" :style="{ background: item.color }"></i>
                            {{ item.label }}
                            <em>{{ stats[item.key] ?? 0 }}</em>
                        </span>
                        <el-switch
                            :model-value="visibility[item.key]"
                            size="small"
                            @change="v => $emit('toggle-layer', item.key, Boolean(v))"
                        />
                    </div>
                </div>
                <div v-if="srAvailable" class="pop-sr-box">
                    <div class="pop-row">
                        <span class="pop-name">
                            <i class="swatch" style="background: #22d3ee"></i>
                            超分测试(19-20)
                        </span>
                        <el-switch
                            :model-value="srEnabled"
                            size="small"
                            @change="v => $emit('toggle-sr', Boolean(v))"
                        />
                    </div>
                    <div v-if="srZones.length" class="pop-sr-zones">
                        <button
                            v-for="z in srZones"
                            :key="z.id"
                            type="button"
                            class="pop-btn pop-sr-fly"
                            @click="$emit('fly-sr', z)"
                        >
                            定位{{ z.name }}
                        </button>
                    </div>
                </div>
                <div class="pop-actions">
                    <button type="button" class="pop-btn" @click="setAll(true)">全部显示</button>
                    <button type="button" class="pop-btn" @click="setAll(false)">仅看航线</button>
                </div>
            </div>
        </div>
    </div>
</template>

<script setup>
import { ref, onMounted, onUnmounted } from 'vue';

defineProps({
    visibility: { type: Object, required: true },
    stats: { type: Object, required: true },
    layersLoading: { type: Boolean, default: false },
    srAvailable: { type: Boolean, default: false },
    srEnabled: { type: Boolean, default: false },
    srZones: { type: Array, default: () => [] },
});

const emit = defineEmits(['toggle-layer', 'reload-layers', 'toggle-sr', 'fly-sr']);

const popoverOpen = ref(false);
const rootRef = ref(null);

const layerItems = [
    { key: 'no_fly_zones', label: '禁飞/限高区', color: '#e8110d' },
    { key: 'obstacles', label: '障碍物', color: '#e89a3c' },
    { key: 'roads', label: 'OSM 路网', color: '#6FA8DC' },
    { key: 'places', label: '机巢起降点', color: '#16a34a' },
];

const setAll = visible => {
    layerItems.forEach(item => emit('toggle-layer', item.key, visible));
};

const handleOutsidePointerDown = evt => {
    if (!popoverOpen.value) return;
    if (rootRef.value && !rootRef.value.contains(evt.target)) {
        popoverOpen.value = false;
    }
};

onMounted(() => {
    document.addEventListener('pointerdown', handleOutsidePointerDown);
});

onUnmounted(() => {
    document.removeEventListener('pointerdown', handleOutsidePointerDown);
});
</script>

<style scoped>
.floating-layer-bar {
    position: absolute;
    top: 12px;
    left: calc(var(--left-rail-w, 310px) + 12px);
    z-index: 18;
    display: flex;
    flex-direction: column;
    gap: 8px;
    user-select: none;
}

.bar-item {
    position: relative;
    display: flex;
    align-items: center;
    gap: 6px;
}

.sq-btn {
    width: 36px;
    height: 36px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 6px;
    background: rgba(22, 22, 22, 0.92);
    border: 1px solid #333333;
    backdrop-filter: blur(6px);
    color: #b8b8b8;
    cursor: pointer;
    padding: 0;
    transition: border-color 0.15s ease, color 0.15s ease, background-color 0.15s ease;
}

.sq-btn:hover {
    border-color: #1f9dff;
    color: #efefef;
}

.sq-btn.active {
    border-color: #1f9dff;
    color: #1f9dff;
    background: rgba(22, 34, 46, 0.94);
}

.sq-btn.muted {
    color: #6b6b6b;
}

.btn-icon {
    width: 18px;
    height: 18px;
}

.bar-label {
    font-size: 12px;
    font-weight: 500;
    color: #f1f3f5;
    text-shadow: 0 1px 3px rgba(0, 0, 0, 0.92);
    cursor: pointer;
    white-space: nowrap;
}

.bar-label.off {
    color: #b8bec6;
}

.layer-popover {
    position: absolute;
    top: 0;
    left: 44px;
    width: 214px;
    padding: 11px;
    border-radius: 8px;
    background: rgba(22, 22, 22, 0.96);
    border: 1px solid #333333;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
    color: #efefef;
    z-index: 25;
}

.pop-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 12px;
    font-weight: 600;
    color: #efefef;
    padding-bottom: 7px;
    margin-bottom: 7px;
    border-bottom: 1px solid #2b2b2b;
}

.pop-refresh {
    border: none;
    background: transparent;
    color: #1f9dff;
    font-size: 11px;
    font-weight: 500;
    padding: 0 2px;
    cursor: pointer;
}

.pop-refresh:hover:not(:disabled) {
    color: #3dadff;
}

.pop-refresh:disabled {
    color: #6b6b6b;
    cursor: not-allowed;
}

.pop-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
}

.pop-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 11px;
    color: #d1d5db;
}

.pop-name {
    display: inline-flex;
    align-items: center;
    gap: 6px;
}

.pop-name em {
    font-style: normal;
    color: #9aa0a6;
    font-variant-numeric: tabular-nums;
}

.swatch {
    display: inline-block;
    width: 8px;
    height: 8px;
    border-radius: 2px;
    flex-shrink: 0;
}

.pop-sr-box {
    margin-top: 8px;
    padding-top: 8px;
    border-top: 1px dashed #333842;
    display: flex;
    flex-direction: column;
    gap: 6px;
}

.pop-sr-zones {
    display: flex;
    gap: 5px;
}

.pop-sr-fly {
    flex: 1;
    background: #1b2d38;
    color: #67e8f9;
}

.pop-sr-fly:hover {
    background: #233b49;
    color: #cffafe;
}

.pop-actions {
    margin-top: 9px;
    padding-top: 8px;
    border-top: 1px solid #2b2b2b;
    display: flex;
    gap: 6px;
}

.pop-btn {
    flex: 1;
    height: 26px;
    border: none;
    border-radius: 5px;
    background: #2e2e2e;
    color: #efefef;
    font-size: 11px;
    cursor: pointer;
}

.pop-btn:hover {
    background: #3a3a3a;
    color: #ffffff;
}

.layer-popover :deep(.el-switch__core) {
    border-color: #4a4a4a;
    background-color: #4a4a4a;
}

.layer-popover :deep(.el-switch.is-checked .el-switch__core) {
    border-color: #1f9dff;
    background-color: #1f9dff;
}
</style>
