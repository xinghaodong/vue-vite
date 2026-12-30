<template>
    <div
        class="ai-bear-avatar"
        :class="`mood-${activeMood}`"
        :style="{ width: `${size}px`, height: `${size}px` }"
        title="点我互动"
        @click="handlePoke"
    >
        <canvas ref="canvasRef" class="bear-canvas"></canvas>
    </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue';
import { Rive, Layout, Fit, Alignment, RuntimeLoader } from '@rive-app/canvas';
import bearRivUrl from '@/assets/5204-10423-bear.riv?url';

RuntimeLoader.setWasmUrl('/rive.wasm');

const props = defineProps({
    // idle | typing | thinking | success | fail | shy
    mood: { type: String, default: 'idle' },
    // 0 ~ 100，控制眼睛左右看
    look: { type: Number, default: 50 },
    // 圆形头像边长（px）
    size: { type: Number, default: 52 },
});

const canvasRef = ref(null);
const pokeMood = ref('');

let riveInstance = null;
let checkInput = null;
let lookInput = null;
let handsUpInput = null;
let successInput = null;
let failInput = null;
let scanRaf = null;
let pokeTimer = null;

const activeMood = computed(() => pokeMood.value || props.mood || 'idle');

const stopScan = () => {
    if (scanRaf !== null) {
        cancelAnimationFrame(scanRaf);
        scanRaf = null;
    }
};

const startScan = () => {
    stopScan();
    const startTs = performance.now();
    const tick = now => {
        if (!lookInput || activeMood.value !== 'thinking') {
            scanRaf = null;
            return;
        }
        // 轻柔正弦来回扫视，营造“思考/算路”氛围
        const elapsed = (now - startTs) / 1000;
        lookInput.value = 50 + Math.sin(elapsed * 2.4) * 28;
        scanRaf = requestAnimationFrame(tick);
    };
    scanRaf = requestAnimationFrame(tick);
};

const applyMood = mood => {
    if (!riveInstance) return;
    stopScan();

    if (mood === 'typing') {
        if (handsUpInput) handsUpInput.value = false;
        if (checkInput) checkInput.value = true;
        if (lookInput) lookInput.value = Math.max(0, Math.min(100, props.look));
        return;
    }

    if (mood === 'thinking') {
        if (handsUpInput) handsUpInput.value = false;
        if (checkInput) checkInput.value = true;
        startScan();
        return;
    }

    if (mood === 'shy') {
        if (checkInput) checkInput.value = false;
        if (handsUpInput) handsUpInput.value = true;
        return;
    }

    if (mood === 'success') {
        if (checkInput) checkInput.value = false;
        if (handsUpInput) handsUpInput.value = false;
        if (successInput) successInput.fire();
        return;
    }

    if (mood === 'fail') {
        if (checkInput) checkInput.value = false;
        if (handsUpInput) handsUpInput.value = false;
        if (failInput) failInput.fire();
        return;
    }

    // idle
    if (handsUpInput) handsUpInput.value = false;
    if (checkInput) checkInput.value = false;
};

const handlePoke = () => {
    if (props.mood === 'thinking') return;
    clearTimeout(pokeTimer);
    pokeMood.value = pokeMood.value === 'shy' ? 'success' : 'shy';
    pokeTimer = setTimeout(() => {
        pokeMood.value = '';
    }, 1150);
};

const initRive = () => {
    if (!canvasRef.value) return;
    riveInstance = new Rive({
        src: bearRivUrl,
        canvas: canvasRef.value,
        stateMachines: 'State Machine 1',
        autoplay: true,
        layout: new Layout({
            fit: Fit.Cover,
            alignment: Alignment.Center,
        }),
        onLoad: () => {
            if (!riveInstance) return;
            riveInstance.resizeDrawingSurfaceToCanvas();
            const inputs = riveInstance.stateMachineInputs('State Machine 1') || [];
            checkInput = inputs.find(i => i.name === 'Check') || null;
            lookInput = inputs.find(i => i.name === 'Look') || null;
            handsUpInput = inputs.find(i => i.name === 'hands_up') || null;
            successInput = inputs.find(i => i.name === 'success') || null;
            failInput = inputs.find(i => i.name === 'fail') || null;
            applyMood(activeMood.value);
        },
    });
};

watch(activeMood, mood => {
    applyMood(mood);
});

watch(
    () => props.look,
    val => {
        if (activeMood.value === 'typing' && lookInput) {
            lookInput.value = Math.max(0, Math.min(100, Number(val) || 0));
        }
    },
);

watch(
    () => props.size,
    async () => {
        await nextTick();
        riveInstance?.resizeDrawingSurfaceToCanvas?.();
    },
);

onMounted(() => {
    initRive();
});

onBeforeUnmount(() => {
    clearTimeout(pokeTimer);
    stopScan();
    if (riveInstance) {
        riveInstance.cleanup();
        riveInstance = null;
    }
    checkInput = null;
    lookInput = null;
    handsUpInput = null;
    successInput = null;
    failInput = null;
});
</script>

<style scoped>
.ai-bear-avatar {
    position: relative;
    flex-shrink: 0;
    border-radius: 50%;
    overflow: hidden;
    background: #d6e4ea;
    border: 1.5px solid rgba(255, 255, 255, 0.14);
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.32);
    cursor: pointer;
    transition: border-color 0.25s ease, box-shadow 0.25s ease, transform 0.18s ease;
    user-select: none;
}

.ai-bear-avatar:hover {
    transform: scale(1.04);
}

.ai-bear-avatar.mood-thinking {
    border-color: rgba(56, 189, 248, 0.72);
    box-shadow: 0 0 14px rgba(56, 189, 248, 0.32);
}

.ai-bear-avatar.mood-typing {
    border-color: rgba(96, 165, 250, 0.55);
}

.ai-bear-avatar.mood-success {
    border-color: rgba(34, 197, 94, 0.78);
    box-shadow: 0 0 14px rgba(34, 197, 94, 0.34);
}

.ai-bear-avatar.mood-fail {
    border-color: rgba(248, 113, 113, 0.78);
    box-shadow: 0 0 14px rgba(248, 113, 113, 0.32);
}

.ai-bear-avatar.mood-shy {
    border-color: rgba(244, 114, 182, 0.68);
}

.bear-canvas {
    display: block;
    width: 100%;
    height: 100%;
    /* 柔和放大：保留头顶一点呼吸留白，同时不让小熊显得太小 */
    transform: scale(1.3);
    transform-origin: 50% 60%;
}
</style>
