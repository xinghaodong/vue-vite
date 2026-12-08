<!-- 
  ========================================================================
  文件名称: Logo.vue
  所属模块: 侧边栏系统 (src/layout/components/Sidebar)
  功能说明:
    侧边栏顶部品牌 Logo 栏：
    1. 自适应折叠模式：展开时展示 Logo + 系统标题，折叠时仅展示 Logo；
    2. 支持暗黑模式自适应与无缝平滑过渡。
  ========================================================================
-->
<template>
    <div class="sidebar-logo-container" :class="{ 'is-collapse': isCollapse }">
        <transition name="sidebar-logo-fade">
            <router-link v-if="isCollapse" key="collapse" class="sidebar-logo-link" to="/index">
                <div class="logo-icon-box">
                    <svg class="sidebar-logo-svg" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                        <defs>
                            <linearGradient id="brandGradCollapsed" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
                                <stop offset="0%" stop-color="var(--el-color-primary)" />
                                <stop offset="100%" stop-color="var(--el-color-primary-light-3)" />
                            </linearGradient>
                        </defs>
                        <rect x="2" y="2" width="28" height="28" rx="8" fill="url(#brandGradCollapsed)" />
                        <path d="M16 8L23 12.2V19.8L16 24L9 19.8V12.2L16 8Z" stroke="#FFFFFF" stroke-width="1.8" stroke-linejoin="round" />
                        <path d="M16 14.5L21 11.6M16 14.5L11 11.6M16 14.5V21" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
                    </svg>
                </div>
            </router-link>
            <router-link v-else key="expand" class="sidebar-logo-link" to="/index">
                <div class="logo-icon-box">
                    <svg class="sidebar-logo-svg" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                        <defs>
                            <linearGradient id="brandGradExpand" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
                                <stop offset="0%" stop-color="var(--el-color-primary)" />
                                <stop offset="100%" stop-color="var(--el-color-primary-light-3)" />
                            </linearGradient>
                        </defs>
                        <rect x="2" y="2" width="28" height="28" rx="8" fill="url(#brandGradExpand)" />
                        <path d="M16 8L23 12.2V19.8L16 24L9 19.8V12.2L16 8Z" stroke="#FFFFFF" stroke-width="1.8" stroke-linejoin="round" />
                        <path d="M16 14.5L21 11.6M16 14.5L11 11.6M16 14.5V21" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
                    </svg>
                </div>
                <h1 class="sidebar-title">管理系统</h1>
            </router-link>
        </transition>
    </div>
</template>

<script setup>

defineProps({
    isCollapse: {
        type: Boolean,
        default: false,
    },
});
</script>

<style scoped>
.sidebar-logo-container {
    position: relative;
    width: 100%;
    height: 50px;
    line-height: 50px;
    background: var(--el-bg-color);
    border-bottom: 1px solid var(--el-border-color-lighter);
    text-align: center;
    overflow: hidden;
    transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
    box-sizing: border-box;
}

.sidebar-logo-link {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 100%;
    width: 100%;
    text-decoration: none;
    gap: 10px;
    padding: 0 16px;
    box-sizing: border-box;
}

.sidebar-logo-container.is-collapse .sidebar-logo-link {
    padding: 0;
    gap: 0;
}

.logo-icon-box {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    border-radius: 8px;
    background: transparent;
    flex-shrink: 0;
}

.sidebar-logo-svg,
.sidebar-logo-img {
    width: 28px;
    height: 28px;
    vertical-align: middle;
    transition: transform 0.25s cubic-bezier(0.4, 0, 0.2, 1), filter 0.25s ease;
    filter: drop-shadow(0 2px 6px rgba(0, 0, 0, 0.14));
}

.sidebar-logo-container:hover .sidebar-logo-svg,
.sidebar-logo-container:hover .sidebar-logo-img {
    transform: scale(1.06);
}

.sidebar-title {
    display: inline-block;
    margin: 0;
    color: var(--el-text-color-primary);
    font-weight: 600;
    font-size: 16px;
    line-height: 50px;
    letter-spacing: 0.5px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.sidebar-logo-fade-enter-active {
    transition: opacity 0.3s;
}

.sidebar-logo-fade-enter-from,
.sidebar-logo-fade-leave-to {
    opacity: 0;
}
</style>
