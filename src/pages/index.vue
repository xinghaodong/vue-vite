<!-- 首页 / 工作台 -->
<template>
    <div class="workbench-page">
        <div class="workbench-hero">
            <div>
                <span class="workbench-tag">Low-Code & AI Studio</span>
                <h2 class="workbench-title">智能业务工作台</h2>
                <p class="workbench-desc">
                    快速启动 AI 一句话生成零代码 CRUD 模块，或进入表单建模与组件规范演示。
                </p>
            </div>
            <el-button type="primary" size="large" :icon="MagicStick" @click="go('/home/lowcode-factory')">
                进入 AI CRUD 工厂
            </el-button>
        </div>

        <div class="workbench-cards">
            <div class="quick-card quick-card--primary" @click="go('/home/lowcode-factory')">
                <div class="quick-card__icon">
                    <el-icon :size="24"><MagicStick /></el-icon>
                </div>
                <div class="quick-card__body">
                    <div class="quick-card__title">AI 一句话生成 CRUD</div>
                    <div class="quick-card__desc">
                        SSE 流式推演单一字段 IR，实时预览并一键发布 SearchForm + ProTable + DynamicForm。
                    </div>
                </div>
            </div>

            <div class="quick-card" @click="go('/dialogDemo')">
                <div class="quick-card__icon">
                    <el-icon :size="24"><Tickets /></el-icon>
                </div>
                <div class="quick-card__body">
                    <div class="quick-card__title">ProDialog & ProDrawer 规范</div>
                    <div class="quick-card__desc">
                        查看局部防连击弹窗、自适应微滚动抽屉与标准交互演示。
                    </div>
                </div>
            </div>

            <div class="quick-card" @click="go('/reconstruction')">
                <div class="quick-card__icon">
                    <el-icon :size="24"><Monitor /></el-icon>
                </div>
                <div class="quick-card__body">
                    <div class="quick-card__title">实景三维建模</div>
                    <div class="quick-card__desc">
                        进入 Cesium 实景三维任务管理与航线仿真模块。
                    </div>
                </div>
            </div>
        </div>
    </div>
</template>

<script setup>
import { useRouter } from 'vue-router';
import { MagicStick, Tickets, Monitor } from '@element-plus/icons-vue';

const router = useRouter();
const go = path => router.push(path);
</script>

<style scoped>
.workbench-page {
    padding: 8px;
    display: flex;
    flex-direction: column;
    gap: 16px;
}

.workbench-hero {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 24px 28px;
    border-radius: 12px;
    background: var(--el-bg-color-overlay);
    border: 1px solid var(--el-border-color-lighter);
}

.workbench-tag {
    display: inline-block;
    padding: 2px 10px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 600;
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
    margin-bottom: 8px;
}

.workbench-title {
    margin: 0;
    font-size: 20px;
    font-weight: 600;
    color: var(--el-text-color-primary);
}

.workbench-desc {
    margin: 6px 0 0;
    font-size: 13px;
    color: var(--el-text-color-secondary);
}

.workbench-cards {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
    gap: 14px;
}

.quick-card {
    display: flex;
    align-items: flex-start;
    gap: 14px;
    padding: 20px;
    border-radius: 12px;
    background: var(--el-bg-color-overlay);
    border: 1px solid var(--el-border-color-lighter);
    cursor: pointer;
    transition: all 0.2s ease;
}

.quick-card:hover {
    border-color: var(--el-color-primary-light-5);
    transform: translateY(-2px);
}

.quick-card--primary {
    border-color: var(--el-color-primary-light-7);
}

.quick-card__icon {
    flex-shrink: 0;
    width: 44px;
    height: 44px;
    border-radius: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
}

.quick-card__title {
    font-size: 15px;
    font-weight: 600;
    color: var(--el-text-color-primary);
}

.quick-card__desc {
    margin-top: 6px;
    font-size: 13px;
    line-height: 1.5;
    color: var(--el-text-color-secondary);
}
</style>
