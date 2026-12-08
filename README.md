<div align="center">

# Enterprise AI Low-Code & Workflow Admin (Frontend)

**基于 Vue 3 + Vite + Element Plus + Pinia + LogicFlow 构建的企业级 AI 低代码台账、动态表单与智能审批工作台前端**

[![Vue](https://img.shields.io/badge/Vue-3.5-4FC08D?logo=vuedotjs&logoColor=white)](https://vuejs.org/)
[![Vite](https://img.shields.io/badge/Vite-8.x-646CFF?logo=vite&logoColor=white)](https://vitejs.dev/)
[![Element Plus](https://img.shields.io/badge/Element%20Plus-2.7-409EFF?logo=element&logoColor=white)](https://element-plus.org/)
[![Pinia](https://img.shields.io/badge/Pinia-4.x-FFD859)](https://pinia.vuejs.org/)
[![LogicFlow](https://img.shields.io/badge/LogicFlow-2.1-1677FF)](https://site.logic-flow.cn/)

配套后端仓库：**[my-nest (NestJS + TypeORM + Redis + LangGraph)](https://github.com/xinghaodong/my-nest)**

</div>

---

## 📖 项目简介 (Overview)

本项目是企业级 AI 低代码与智能审批平台的前端工程，围绕 **“自然语言生成业务模块 → 可视化编排审批流 → 全链路实时审批与审计”** 构建，包含从零代码搭建到运行态业务闭环的完整可视化交互界面。

---

## ✨ 核心功能特性

### 1. 首页实时业务驾驶舱 (`src/pages/index.vue`)
- **个人实时待办与统计概览**：待我审批（含 AI HITL 待特批角标）、我发起进行中、未读站内信、我已办结数量统计，联动 SSE 实现零刷新实时更新。
- **原位快速审批**：首页最新待办列表可直接唤起 `ApprovalDrawer` 完成同意、驳回与 AI 异常特批放行。
- **动态权限台账入口**：依据当前登录用户的 RBAC 菜单权限，自动聚合渲染已授权的低代码业务台账与常用工作区入口。

### 2. AI 一句话生成 CRUD 工厂与运行态台账 (`src/pages/lowcodeCrud/`)
- **AI CRUD 模块工厂 (`AiCrudFactory.vue`)**：通过 SSE 流式接收后端生成的字段 IR，支持实时沙盒预览、多轮增量微调（如增减字段、分组卡片/标签页布局切换）、动态字典与正则校验绑定、一键发布为独立系统菜单。
- **统一元数据编译器 (`crudCompiler.js`)**：同一套 `FieldMetadata IR` 同时编译出 `ProTable` 表格/搜索栏配置与 `DynamicForm` 表单配置。
- **运行态台账页面 (`CrudRuntimePage.vue`)**：零硬编码渲染业务台账，支持权限内增删改、批量操作、保存并发起关联审批以及在行内直接查看审批进度。

### 3. 可视化动态表单设计器 (`src/pages/formDesign/`)
- 支持拖拽式表单建模（Grid 栅格、Tabs 标签页、Card 卡片、子表单、计算公式字段、富文本等）、暗黑/浅色主题适配、与低代码台账一键互通转换及发布菜单。

### 4. LogicFlow 智能审批工作流 (`src/pages/workflowDesigner/` & `src/pages/workbench/`)
- **流程设计器 + AI Copilot (`WorkflowAiCopilot.vue`)**：支持通过自然语言 SSE 流式在画布上逐节点/逐连线动态绘制审批流，支持多轮增量修改与 DAG 自动拓扑整理布局。
- **全能节点配置**：条件排他分支表达式、动态审批人规则（指定人员 / 角色 / 部门负责人 / 表单字段）、会签/或签模式、LangGraph AI Agent 智能审查节点（HITL 特批门禁）。
- **审批工作台**：涵盖「我的待办 (`myAgent.vue`)」、「我发起的 (`initiatedByMe.vue`，支持**撤回**与**催办**)」、「我已办的 (`approvedByMe.vue`)」以及全局流程图回溯抽屉 (`ApprovalDrawer.vue`)。

### 5. 通知中心与企业系统治理 (`src/layout/` & `src/pages/systemSetting/`)
- **SSE 实时通知铃铛 (`NotificationBell.vue`)**：顶部实时接收新待办、特批提醒、审批结果、撤回与催办消息并支持点击直达对应详情抽屉；工作台列表自动联动刷新。
- **系统设置全套件**：用户管理、角色与数据权限范围（`dataScope`）配置、菜单资源树管理、组织架构（左树右人+部门负责人配置）、数据字典管理，以及管理员专属的**操作审计日志 (`auditLog.vue`)**。

### 6. 二次封装基础组件与扩展场景
- **通用高级组件 (`src/components/`)**：`ProTable`（自适应搜索、列设置、密度切换、分页）、`ProDialog`、`SearchForm`。
- **扩展业务实验模块**：流式 Markdown AI 聊天助手 (`src/pages/ai/`)、Cesium 三维实景建模与航线仿真 (`src/pages/cesium/`) 等。

---

## 📁 目录结构

```text
src/
├── api/                 # 按模块封装的 HTTP / SSE 接口层 (workflow, lowcodeCrud, auditLog, ...)
├── components/          # ProTable、ProDialog、SearchForm 等企业级基础组件
├── composables/         # 通用组合式 Hooks (如 useTheme 等)
├── layout/              # 后台主框架（侧边菜单、多页签、Header SSE 消息铃铛、Main 容器）
├── pages/
│   ├── index.vue        # 首页实时业务驾驶舱
│   ├── workbench/       # 审批工作台（待办 / 我发起 / 我已办 / ApprovalDrawer）
│   ├── lowcodeCrud/     # AI CRUD 工厂、运行态台账页与单一 IR 编译器
│   ├── formDesign/      # 拖拽式动态表单设计器与表单模型列表
│   ├── workflowDesigner/# LogicFlow 流程设计器与 AI Copilot 流式画布生成
│   ├── systemSetting/   # 用户 / 角色数据范围 / 菜单资源 / 组织 / 字典 / 操作审计日志
│   ├── ai/              # AI 多轮对话与流式 Markdown 渲染
│   └── cesium/          # Cesium 实景三维与飞行demo
├── router/              # Vue Router 动态菜单路由与权限守卫
├── stores/              # Pinia 状态管理 (user / menu / notification)
└── utils/               # Axios 拦截器、SSE 流解析、动态选项归一化工具
```

---

## 🚀 快速开始

### 环境要求
- Node.js >= 18
- 已启动配套后端服务：**[my-nest](https://github.com/xinghaodong/my-nest)**（默认 `http://localhost:3001/api`）

### 1. 安装依赖

```bash
npm install
```

### 2. 配置后端代理 / 接口地址

检查并按需调整 `.env.development`（如 `VITE_PROXY_DOMAIN` / 接口代理目标与后端服务端口保持一致）。

### 3. 启动与构建

```bash
# 本地开发启动（默认端口 9001）
npm run dev

# 生产环境构建
npm run build

# 本地预览构建产物
npm run preview
```

---

## 🔗 相关链接

- 后端服务仓库：[https://github.com/xinghaodong/my-nest](https://github.com/xinghaodong/my-nest)
- License：MIT / 仅供学习与架构交流参考
