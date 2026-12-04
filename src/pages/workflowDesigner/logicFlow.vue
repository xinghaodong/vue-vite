<!-- logicFlow 流程设计器 -->
<template>
    <div>
        <div class="main-container">
            <!-- 1. DndPanel 容器：插件会自动渲染拖拽面板 -->
            <div id="dnd-panel-container" class="dnd-panel"></div>

            <!-- <div class="toolbar" v-if="!workflowId"> -->

            <el-card style="max-width: 480px" class="toolbar" v-if="!workflowId && !copilotVisible">
                <el-form ref="ruleFormRef" :model="ruleForm" :rules="rules" label-width="80px" class="demo-ruleForm">
                    <el-form-item label="模板名称" prop="name">
                        <el-input v-model="ruleForm.name"></el-input>
                    </el-form-item>
                    <!-- 关联表单（可选） -->
                    <el-form-item label="关联表单" prop="formId">
                        <el-select v-model="ruleForm.formId" clearable placeholder="请选择关联表单 (可选)">
                            <el-option v-for="form in mockFormList" :key="form.id" :label="form.name" :value="form.id"> </el-option>
                        </el-select>
                        <el-button link type="primary" @click="previewForm" style="margin-left: 10px" :disabled="!ruleForm.formId"> 预览 </el-button>
                    </el-form-item>
                    <!-- 🌟 动态连线风格 (活的 edgeType) -->
                    <el-form-item label="连线风格">
                        <el-select v-model="currentEdgeType" @change="handleEdgeTypeChange" placeholder="请选择连线风格">
                            <el-option v-for="item in EDGE_TYPES" :key="item.value" :label="item.label" :value="item.value" />
                        </el-select>
                    </el-form-item>
                </el-form>
                <div class="toolbar-actions">
                    <el-button type="primary" @click="saveWorkflow">保存流程</el-button>
                    <el-button type="primary" plain @click="openCopilotPanel">✨ AI 生成流程</el-button>
                    <el-button plain @click="handleAutoLayout">整理布局</el-button>
                </div>
            </el-card>

            <!-- </div> -->

            <!-- 2. LogicFlow 画布容器 -->
            <div ref="containerRef" id="logic-flow-container" class="canvas"></div>

            <!-- 2.5 右侧无遮罩 AI 流程图流式生成 Copilot 面板 -->
            <WorkflowAiCopilot
                v-if="!workflowId"
                v-model:visible="copilotVisible"
                v-model:form-id="ruleForm.formId"
                :form-list="mockFormList"
                :form-fields="currentFormFields"
                :streaming="copilotStreaming"
                :form-fields-count="currentFormFields.length"
                :current-node-count="canvasNodeCount"
                :think-logs="copilotThinkLogs"
                :stream-code="copilotStreamCode"
                :progress="copilotProgress"
                @preview-form="previewForm"
                @clear-canvas="clearCanvasForCopilot"
                @generate="handleCopilotGenerate"
                @stop="stopCopilotStream"
            />

            <!-- 节点 / 连线配置抽屉 (ProDrawer) -->
            <ProDrawer
                v-model="drawerVisible"
                :title="drawerTitle"
                sub-title="配置工作流节点流转属性与分支条件"
                size="480px"
                :on-confirm="applyConfig"
                confirm-text="应用配置"
                cancel-text="关闭"
            >
                <div style="padding: 0 4px 10px 4px">
                    <!-- A. 连线（Edge）配置抽屉 -->
                    <el-form label-position="top" v-if="drawerType === 'edge' && currentEdge">
                        <el-alert v-if="currentEdgeConfig.isFromDiamond" title="排他条件网关分支连线" type="info" :closable="false" show-icon style="margin-bottom: 16px">
                            <template #default> 当前连线从【{{ currentEdgeConfig.sourceNodeName }}】流向【{{ currentEdgeConfig.targetNodeName }}】。 </template>
                        </el-alert>
                        <el-alert v-else title="普通流转连线" type="info" :closable="false" show-icon style="margin-bottom: 16px">
                            <template #default> 当前连线从【{{ currentEdgeConfig.sourceNodeName }}】流向【{{ currentEdgeConfig.targetNodeName }}】。 </template>
                        </el-alert>

                        <el-form-item label="连线名称 / 显示文本">
                            <el-input v-model="currentEdgeConfig.text" placeholder="如: 小额(<=5000)、通过、默认" />
                        </el-form-item>

                        <!-- 从 diamond 出来的分支连线：可配置条件表达式或设为默认分支 -->
                        <template v-if="currentEdgeConfig.isFromDiamond">
                            <el-form-item label="分支类型">
                                <el-radio-group v-model="currentEdgeConfig.isDefault">
                                    <el-radio :value="false">条件分支（按表达式判断）</el-radio>
                                    <el-radio :value="true">默认兜底分支（Else）</el-radio>
                                </el-radio-group>
                            </el-form-item>

                            <el-form-item label="条件表达式" v-if="!currentEdgeConfig.isDefault">
                                <el-input v-model="currentEdgeConfig.condition" placeholder="如: totalAmount <= 5000 或 days > 3" clearable />
                                <div class="quick-tags-box">
                                    <span class="quick-tag-label">快捷插入变量：</span>
                                    <el-tag v-for="tag in availableVariables" :key="tag.name" size="small" class="quick-tag" @click="insertVariable(currentEdgeConfig, tag.name)">
                                        {{ tag.label }} ({{ tag.name }})
                                    </el-tag>
                                </div>
                            </el-form-item>
                            <div v-else class="default-branch-tip">💡 默认兜底分支：当该网关的其他所有分支条件均不满足时，流程将自动流向此连线目标。</div>
                        </template>

                        <el-form-item label="备注">
                            <el-input type="textarea" v-model="currentEdgeConfig.remark" placeholder="请输入备注" />
                        </el-form-item>
                    </el-form>

                    <!-- B. 节点（Node）配置抽屉 -->
                    <el-form label-position="top" v-else-if="drawerType === 'node' && currentNode">
                        <el-form-item label="节点名称">
                            <el-input placeholder="请输入节点名称" v-model="currentNodeConfig.text.value" />
                        </el-form-item>

                        <!-- 1. 审批节点 (rect)：支持指定成员、部门负责人、按角色、表单字段 -->
                        <template v-if="currentNode?.type === 'rect'">
                            <ApproverRuleConfig
                                v-model="rectRuleConfig"
                                :is-hitl="false"
                                :users="options"
                                :org-tree="orgTree"
                                :roles="roleList"
                                :form-fields="currentFormFields"
                            />
                        </template>

                        <!-- 2. AI 智能体节点 (ai-agent) -->
                        <template v-if="currentNode?.type === 'ai-agent'">
                            <el-form-item label="智能体角色">
                                <el-select
                                    v-model="currentNodeConfig.properties.agentRole"
                                    @change="handleAgentRoleChange"
                                    filterable
                                    clearable
                                    placeholder="请选择或输入搜索智能体角色"
                                    style="width: 100%"
                                >
                                    <el-option-group v-for="group in agentRoleGroups" :key="group.domain" :label="group.domainName">
                                        <el-option v-for="item in group.roles" :key="item.value" :label="item.label" :value="item.value" />
                                    </el-option-group>
                                </el-select>
                            </el-form-item>
                            <!-- 🌟 显式绑定当前表单的报销金额字段（支持从表单选择或手动输入变量名） -->
                            <el-form-item label="报销金额字段" required>
                                <el-select
                                    v-model="currentNodeConfig.properties.amountField"
                                    filterable
                                    allow-create
                                    default-first-option
                                    placeholder="选择表单字段或直接输入变量名 (如 totalAmount)"
                                    clearable
                                    style="width: 100%"
                                >
                                    <el-option v-for="field in currentFormFields" :key="field.id" :label="`${field.label} (${field.id})`" :value="field.id" />
                                </el-select>
                                <span style="font-size: 12px; color: #909399; margin-top: 4px; display: inline-block; line-height: 1.4">
                                    💡 明确指定 AI 审查时提取的申报金额字段 Key（如 totalAmount、bxje）
                                </span>
                            </el-form-item>
                            <el-form-item label="合规通过分">
                                <el-input-number v-model="currentNodeConfig.properties.riskThreshold" :min="1" :max="100" />
                            </el-form-item>
                            <ApproverRuleConfig
                                v-model="hitlRuleConfig"
                                :is-hitl="true"
                                :users="options"
                                :org-tree="orgTree"
                                :roles="roleList"
                                :form-fields="currentFormFields"
                            />
                        </template>

                        <!-- 3. 🌟 条件网关 (diamond) 核心排他多分支卡片列表 -->
                        <template v-if="currentNode?.type === 'diamond'">
                            <div class="gateway-branches-section">
                                <div class="gateway-branches-header">
                                    <span class="header-title">分支路由规则（条件挂载于出边）</span>
                                    <span class="header-count">{{ diamondOutgoingEdges.length }} 条出边</span>
                                </div>

                                <div v-if="diamondOutgoingEdges.length === 0" class="empty-branches-tip">
                                    <el-empty description="当前网关暂无出边连线" :image-size="60">
                                        <template #description>
                                            <p style="font-size: 13px; color: #909399; margin: 0">
                                                请在画布上从菱形网关拖出连线，连接至下游节点（如主管审批、总监审批等），然后在此集中配置各分支的条件表达式。
                                            </p>
                                        </template>
                                    </el-empty>
                                </div>

                                <div v-else class="branch-cards-list">
                                    <el-card v-for="(edge, idx) in diamondOutgoingEdges" :key="edge.id" class="branch-card-item" shadow="hover">
                                        <template #header>
                                            <div class="branch-card-header">
                                                <el-tag size="small" :type="edge.isDefault ? 'warning' : 'primary'"> 分支 {{ idx + 1 }} </el-tag>
                                                <span class="branch-target-info">
                                                    连向: <strong>{{ edge.targetNodeName }}</strong>
                                                </span>
                                            </div>
                                        </template>

                                        <el-form label-position="left" label-width="80px" size="small">
                                            <el-form-item label="显示文本">
                                                <el-input v-model="edge.text" placeholder="如: <=5000、大额、通过" />
                                            </el-form-item>

                                            <el-form-item label="默认分支">
                                                <el-switch v-model="edge.isDefault" active-text="设为默认兜底 (Else)" @change="handleDefaultBranchChange(edge)" />
                                            </el-form-item>

                                            <el-form-item label="条件表达式" v-if="!edge.isDefault">
                                                <el-input v-model="edge.condition" placeholder="如: totalAmount <= 5000" clearable />
                                                <div class="quick-tags-box mini">
                                                    <el-tag
                                                        v-for="tag in availableVariables"
                                                        :key="tag.name"
                                                        size="small"
                                                        class="quick-tag"
                                                        @click="insertVariable(edge, tag.name)"
                                                    >
                                                        {{ tag.label }}
                                                    </el-tag>
                                                </div>
                                            </el-form-item>
                                            <div v-else class="default-branch-tip">💡 当上方其他分支均不满足时，自动流向此分支</div>
                                        </el-form>
                                    </el-card>
                                </div>
                            </div>
                        </template>

                        <el-form-item label="备注">
                            <el-input type="textarea" v-model="currentNodeConfig.properties.remark" placeholder="请输入备注" />
                        </el-form-item>

                    </el-form>
                </div>
            </ProDrawer>

            <ProDialog
                v-model="previewVisible"
                title="表单设计预览"
                sub-title="查看关联表单在运行时渲染的动态表单结构与交互样式"
                width="70%"
                :show-confirm="false"
                cancel-text="关闭预览"
            >
                <div style="height: 70vh; overflow: auto; padding: 10px; border-radius: 4px">
                    <DynamicForm :schema="formSchema" :ui-config="uiConfig" />
                </div>
            </ProDialog>
        </div>
    </div>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount, nextTick, reactive, computed, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import DynamicForm from '@/pages/formDesign/components/DynamicForm.vue';
import { isContainerWidget } from '@/pages/formDesign/widgets/index.js';
import { useLogicFlow, EDGE_TYPES } from './hooks/useLogicFlow.js';
import { useFlowStatus } from './hooks/useFlowStatus.js';
import { registerCustomNodes } from './customNodes.js';
import { useTheme } from '@/composables/useTheme';
import {
    getApprovalHistory as fetchApprovalHistory,
    addWorkflow,
    getWorkflowDetail,
    streamGenerateWorkflow,
    autoLayoutWorkflowGraph,
} from '@/api/workflow';
import { getFormDesignDetail, getAllFormDesigns } from '@/api/formDesign';
import { getAllUsers } from '@/api/user';
import { getOrganizationList } from '@/api/organization';
import { getRoleList } from '@/api/role';
import { useTabs } from '@/composables/useTabs';
import ApproverRuleConfig from './components/ApproverRuleConfig.vue';
import WorkflowAiCopilot from './components/WorkflowAiCopilot.vue';
import {
    extractApproverRule,
    validateApproverRule,
    buildPropertiesFromApproverRule,
} from './components/approverRuleHelper';
const { isDark } = useTheme();
const { closeCurrentAndGo } = useTabs();

const props = defineProps({
    workflowId: {
        type: Number || String,
    },
    appId: {
        type: Number || String,
    },
});

const formSchema = ref([]); // 从接口获取的 schema
const uiConfig = ref({}); // 从接口获取的 ui_config
const formName = ref('');

// 原有表单相关逻辑
const ruleFormRef = ref(null);
const rules = reactive({
    name: [{ required: true, message: '请输入模板名称', trigger: 'blur' }],
});
const ruleForm = ref({ name: '', formId: '', edgeType: 'bezier', status: 0, description: '' });
const options = ref([]);
const orgTree = ref([]);
const roleList = ref([]);
const rectRuleConfig = ref(extractApproverRule({}, false));
const hitlRuleConfig = ref(extractApproverRule({}, true));

const route = useRoute();
const idkey = route.query.idkey || props.workflowId;

// 🌟 引入 LogicFlow 生命周期、动态连线管理与暗黑主题 Hook
const {
    containerRef,
    lf: lfRef,
    currentEdgeType,
    setEdgeType,
    createLogicFlow,
    applyTheme,
    openEdgeAnimation,
    closeEdgeAnimation,
} = useLogicFlow({
    defaultEdgeType: 'bezier',
});

// 🌟 监听全局暗黑模式切换，动态联动 LogicFlow 画布底色、网格与所有节点着色
watch(
    isDark,
    (dark) => {
        if (lf) {
            applyTheme(dark);
            const rawData = lf.getGraphRawData ? lf.getGraphRawData() : lf.getGraphData();
            if (rawData && Array.isArray(rawData.nodes) && rawData.nodes.length > 0) {
                lf.render(rawData);
                if (props.appId && approvalHistoryData.value) {
                    injectNodeStatusIntoGraphData();
                }
            }
        }
    }
);

// 🌟 引入审批流状态与连线流光 Hook
const { injectApprovalStatus } = useFlowStatus();

// 连线风格动态切换（活的 edgeType）
const handleEdgeTypeChange = val => {
    ruleForm.value.edgeType = val;
    setEdgeType(val, true); // 切换默认类型并即时同步画布连线
};
// 表单数据
const mockFormList = ref([{ id: 'form_leave_001', name: '请假申请表单' }]);
// 🌟 当前流程关联表单所提取的可用业务字段列表
const currentFormFields = ref([]);

const extractFieldsFromSchema = schema => {
    const fields = [];
    const traverse = items => {
        if (!Array.isArray(items)) return;
        for (const item of items) {
            if (!item) continue;
            // 🌟 借助表单引擎统一物料元数据契约 (零硬编码判断容器，未来扩展 0 改动)
            const isContainer = isContainerWidget(item);
            if (!isContainer && item.id) {
                fields.push({
                    id: item.id,
                    label: item.props?.label || item.label || item.id,
                    type: item.type,
                    isOrgField: Boolean(
                        item.props?.defaultCurrentOrg || String(item.props?.apiUrl || '').includes('/orgManagement'),
                    ),
                    isUserField: Boolean(
                        item.props?.defaultCurrentUser || String(item.props?.apiUrl || '').includes('/internalusers'),
                    ),
                });
            }
            // 🌟 统一插槽协议 slots 深度穿透递归 (提取卡片内、标签页内、栅格内等任意容器内的真实业务字段)
            if (item.slots && typeof item.slots === 'object') {
                Object.values(item.slots).forEach(slotList => {
                    if (Array.isArray(slotList)) traverse(slotList);
                });
            }
            // 兼容历史旧数据结构
            if (item.props?.columns) {
                item.props.columns.forEach(col => traverse(col.list));
            }
            if (item.list) {
                traverse(item.list);
            }
        }
    };
    traverse(schema);
    return fields;
};

const loadFormFields = async formId => {
    if (!formId) {
        currentFormFields.value = [];
        return;
    }
    try {
        const res = await getFormDesignDetail({ id: formId });
        if (res.code === 200 && res.data?.schema) {
            const schema = typeof res.data.schema === 'string' ? JSON.parse(res.data.schema) : res.data.schema;
            currentFormFields.value = extractFieldsFromSchema(schema);
        }
    } catch (err) {
        console.error('加载关联表单字段异常:', err);
    }
};

// 监听关联表单变更，自动重新加载表单组件字段
watch(
    () => ruleForm.value.formId,
    newVal => {
        if (newVal) {
            loadFormFields(newVal);
        } else {
            currentFormFields.value = [];
        }
    },
    { immediate: true },
);

// 抽屉与配置状态
const drawerVisible = ref(false);
const previewVisible = ref(false);
const drawerType = ref('node'); // 'node' | 'edge'

// 节点配置相关逻辑
const currentNode = ref(null);
const currentNodeConfig = ref({});
const approvalHistoryData = ref(null);

// 🌟 连线配置与条件网关多分支配置
const currentEdge = ref(null);
const currentEdgeConfig = ref({
    text: '',
    condition: '',
    isDefault: false,
    remark: '',
    isFromDiamond: false,
    sourceNodeName: '',
    targetNodeName: '',
});
const diamondOutgoingEdges = ref([]);

// 抽屉标题动态计算
const drawerTitle = computed(() => {
    if (drawerType.value === 'edge') {
        return currentEdgeConfig.value.isFromDiamond ? '分支连线配置（条件路由）' : '流转连线配置';
    }
    if (currentNode.value?.type === 'diamond') {
        return '排他条件网关配置（多分支路由）';
    }
    if (currentNode.value?.type === 'ai-agent') {
        return 'AI 智能体节点配置';
    }
    return '节点配置';
});

// 常用表单/流程变量快捷 Tag
// 常用表单/流程变量快捷 Tag (优先读取当前表单真实解析出的字段)
const availableVariables = computed(() => {
    if (currentFormFields.value.length > 0) {
        return currentFormFields.value.map(f => ({ label: f.label, name: f.id }));
    }
    return [
        { label: '报销/申请金额', name: 'totalAmount' },
        { label: '天数', name: 'days' },
        { label: '紧急程度', name: 'urgency' },
        { label: '部门', name: 'department' },
    ];
});

// 快捷插入变量至表达式输入框
const insertVariable = (targetObj, varName) => {
    if (!targetObj) return;
    if (targetObj.condition && targetObj.condition.trim()) {
        targetObj.condition = `${targetObj.condition.trim()} && ${varName} `;
    } else {
        targetObj.condition = `${varName} `;
    }
};

// 默认兜底分支互斥切换（一个网关只允许一条兜底分支）
const handleDefaultBranchChange = currentBranch => {
    if (currentBranch.isDefault) {
        currentBranch.condition = ''; // 设为兜底分支时清空条件
        diamondOutgoingEdges.value.forEach(e => {
            if (e.id !== currentBranch.id) {
                e.isDefault = false;
            }
        });
    }
};

// 加载指定 diamond 网关的所有出边及其下游目标节点信息
const loadDiamondOutgoingEdges = diamondNodeId => {
    if (!lf) return;
    const graphData = lf.getGraphData();
    const nodes = graphData.nodes || [];
    const edges = graphData.edges || [];
    const nodeMap = new Map(nodes.map(n => [n.id, n]));

    const outgoing = edges.filter(e => e.sourceNodeId === diamondNodeId);
    diamondOutgoingEdges.value = outgoing.map(e => {
        const targetNode = nodeMap.get(e.targetNodeId);
        const targetNodeName = targetNode?.text?.value || targetNode?.id || '未命名节点';
        const edgeText = e.text?.value || '';
        return {
            id: e.id,
            sourceNodeId: e.sourceNodeId,
            targetNodeId: e.targetNodeId,
            targetNodeName: targetNodeName,
            text: edgeText,
            condition: e.properties?.condition || '',
            isDefault: !!e.properties?.isDefault,
            branchType: e.properties?.branchType || '',
            remark: e.properties?.remark || '',
        };
    });
};

// 原有流程数据
const dataObj = ref({});

// LogicFlow 实例引用
let lf = null;
// 初始化 LogicFlow
const initLogicFlow = () => {
    // 🌟 通过 useLogicFlow 创建实例（自动绑定 ref 容器与活的 edgeType，并开启连线动画）
    const lfInstance = createLogicFlow();
    if (!lfInstance) return;
    lf = lfInstance;

    // ========== 注册所有自定义节点 (纯数据驱动，解耦闭包) ========== //
    registerCustomNodes(lfInstance);
    let nodeData = [
        {
            type: 'start-node', // 节点类型：语义化开始节点
            text: '开始', // 拖拽到画布后节点的默认文本
            label: '开始节点', // 拖拽面板中显示的节点名称
            properties: {}, // 空对象，不挂业务属性
            icon: './yq.png',
        },
        {
            type: 'rect', // 节点类型：矩形（审批节点）
            text: '审批节点', // 默认文本
            label: '审批节点', // 面板显示名称
            properties: {
                assignee: '',
                assignees: [],
                assigneeName: '',
                assigneeNames: [],
                approvalMode: 'or',
                remark: '',
            }, // 默认属性
            icon: './jx.png',
            fill: '#87CEFA',
            stroke: '#1E90FF',
        },
        {
            type: 'diamond', // 节点类型：菱形（排他条件网关）
            text: '条件网关', // 默认文本
            label: '条件网关', // 面板显示名称
            properties: { condition: '' },
            icon: './tj.png',
        },
        {
            type: 'ai-agent', // 节点类型：通用 AI 智能体审查节点
            text: 'AI智能初审',
            label: 'AI智能体',
            properties: {
                agentRole: '',
                agentRoleName: '',
                riskThreshold: 80,
                specialApproverId: '',
                remark: '',
            },
            icon: './jx.png',
            fill: '#FAF5FF',
            stroke: '#9333EA',
        },
        {
            type: 'end-node', // 节点类型：语义化结束节点
            text: '结束', // 默认文本
            label: '结束节点', // 面板显示名称
            properties: {}, // 默认属性
            icon: './yq.png',
        },
    ];

    // 4. 设置 DndPanel 拖拽项
    if (!props.workflowId) {
        lf.extension.dndPanel.setPatternItems(nodeData);
    }

    // 🌟 现代化主题适配：根据当前全局主题应用自适应 Token 样式
    applyTheme(isDark.value);

    // 🌟 节点点击事件
    lf.on('node:click', ({ data }) => {
        console.log('点击了节点:', data);
        if (props.workflowId) return;
        drawerType.value = 'node';
        currentNode.value = data;
        // 归一化审批人列表 (兼容旧版单人 assignee 与新版多人 assignees 数组)
        let initialAssignees = [];
        if (Array.isArray(data.properties?.assignees) && data.properties.assignees.length > 0) {
            initialAssignees = data.properties.assignees;
        } else if (data.properties?.assignee) {
            initialAssignees = [data.properties.assignee];
        }

        currentNodeConfig.value = {
            text: { value: data.text?.value || '' },
            properties: {
                assignee: data.properties?.assignee || (initialAssignees[0] || ''),
                assignees: initialAssignees,
                assigneeName: data.properties?.assigneeName || '',
                assigneeNames: data.properties?.assigneeNames || [],
                approvalMode: data.properties?.approvalMode || 'or',
                remark: data.properties?.remark || '',
                condition: data.properties?.condition || '',
                agentRole: data.properties?.agentRole || '',
                agentRoleName: data.properties?.agentRoleName || agentRoleMap[data.properties?.agentRole] || '',
                riskThreshold: data.properties?.riskThreshold ?? 80,
                specialApproverId: data.properties?.specialApproverId || '', // 🌟 回显人机协同特批人
                amountField: data.properties?.amountField || '',
            },
        };
        if (data.type === 'rect') {
            rectRuleConfig.value = extractApproverRule(data.properties || {}, false);
        } else if (data.type === 'ai-agent') {
            hitlRuleConfig.value = extractApproverRule(data.properties || {}, true);
        }
        // 若点击的是条件网关，加载所有出边供集中配置
        if (data.type === 'diamond') {
            loadDiamondOutgoingEdges(data.id);
        }
        drawerVisible.value = true;
    });

    // 🌟 连线点击事件（支持直接点击连线配置条件或兜底）
    lf.on('edge:click', ({ data }) => {
        console.log('点击了连线:', data);
        if (props.workflowId) return;
        drawerType.value = 'edge';
        currentEdge.value = data;

        const graphData = lf.getGraphData();
        const nodes = graphData.nodes || [];
        const nodeMap = new Map(nodes.map(n => [n.id, n]));
        const sourceNode = nodeMap.get(data.sourceNodeId);
        const targetNode = nodeMap.get(data.targetNodeId);

        const isFromDiamond = sourceNode?.type === 'diamond';
        const sourceName = sourceNode?.text?.value || sourceNode?.id;
        const targetName = targetNode?.text?.value || targetNode?.id;

        currentEdgeConfig.value = {
            text: data.text?.value || '',
            condition: data.properties?.condition || '',
            isDefault: !!data.properties?.isDefault,
            remark: data.properties?.remark || '',
            isFromDiamond,
            sourceNodeName: sourceName,
            targetNodeName: targetName,
        };
        drawerVisible.value = true;
    });

    // 原有画布渲染逻辑
    lf.render();
    lf.on('node:add', refreshCanvasNodeCount);
    lf.on('node:delete', refreshCanvasNodeCount);
    // 回显数据
    if (idkey) {
        lf.renderRawData(dataObj.value);
        if (props.appId) {
            getApprovalHistory().then(() => {
                injectNodeStatusIntoGraphData();
            });
        }
    }
    refreshCanvasNodeCount();
};

// 🌟 应用配置逻辑（适配连线及节点两种模式）
const applyConfig = () => {
    try {
        // 1. 连线（Edge）配置应用
        if (drawerType.value === 'edge') {
            if (!currentEdge.value?.id) {
                ElMessage.error('当前连线无效');
                return;
            }
            const edgeId = currentEdge.value.id;
            lf.setProperties(edgeId, {
                ...currentEdge.value.properties,
                condition: currentEdgeConfig.value.condition,
                isDefault: currentEdgeConfig.value.isDefault,
                remark: currentEdgeConfig.value.remark,
                branchType: currentEdgeConfig.value.isDefault ? 'default' : currentEdgeConfig.value.condition ? 'condition' : '',
            });
            lf.updateText(edgeId, currentEdgeConfig.value.text);
            ElMessage.success('连线配置更新成功');
            drawerVisible.value = false;
            return;
        }

        // 2. 节点（Node）配置应用
        if (!currentNode.value?.id) {
            ElMessage.error('当前节点无效');
            return false;
        }

        const dicts = {
            users: options.value,
            orgTree: orgTree.value,
            roles: roleList.value,
            formFields: currentFormFields.value,
        };
        const nodeTitle = currentNodeConfig.value.text?.value || currentNode.value?.text?.value || '当前节点';

        // 🌟 强校验：人工审批节点（支持指定成员/部门负责人/按角色/表单字段）
        if (currentNode.value.type === 'rect') {
            const errMsg = validateApproverRule(rectRuleConfig.value, nodeTitle, false, dicts);
            if (errMsg) {
                ElMessage.warning(errMsg);
                return false;
            }
            Object.assign(
                currentNodeConfig.value.properties,
                buildPropertiesFromApproverRule(rectRuleConfig.value, false, dicts),
            );
        }

        // 🌟 强校验：AI 智能审查节点（HITL 特批人同样支持指定成员/部门负责人/角色/表单字段）
        if (currentNode.value.type === 'ai-agent') {
            const errMsg = validateApproverRule(hitlRuleConfig.value, nodeTitle, true, dicts);
            if (errMsg) {
                ElMessage.warning(errMsg);
                return false;
            }
            if (!currentNodeConfig.value.properties.amountField) {
                ElMessage.warning('报销金额字段为必选项，请选择对应表单中的金额字段');
                return false;
            }
            Object.assign(
                currentNodeConfig.value.properties,
                buildPropertiesFromApproverRule(hitlRuleConfig.value, true, dicts),
            );
        }
        const nodeId = currentNode.value.id;
        lf.setProperties(nodeId, {
            ...currentNode.value.properties,
            ...currentNodeConfig.value.properties,
        });
        lf.updateText(nodeId, currentNodeConfig.value.text.value);

        // 若当前是条件网关（diamond），将出边卡片列表中的所有修改同步写入出边 properties 和文本
        if (currentNode.value.type === 'diamond' && diamondOutgoingEdges.value.length > 0) {
            diamondOutgoingEdges.value.forEach(edge => {
                lf.setProperties(edge.id, {
                    condition: edge.condition,
                    isDefault: edge.isDefault,
                    remark: edge.remark,
                    branchType: edge.isDefault ? 'default' : edge.condition ? 'condition' : '',
                });
                if (edge.text !== undefined) {
                    lf.updateText(edge.id, edge.text);
                }
            });
        }

        ElMessage.success('节点配置更新成功');
        drawerVisible.value = false;
    } catch (error) {
        console.error('更新配置失败:', error);
        ElMessage.error('更新失败: ' + (error.message || '未知错误'));
    }
};

const loadApiOptions = () => {
    let item = options.value.find(option => option.id == currentNodeConfig.value.properties.assignee);
    currentNodeConfig.value.properties.assigneeName = item ? item.name : '';
};
// 智能体字典定义（支持按领域分组，纯净无 icon 格式，支持快速拼音/关键字搜索）
const agentRoleGroups = [
    {
        domain: 'finance',
        domainName: '财务领域',
        roles: [
            { label: '财务-发票验真与查重初审专员', value: 'finance:invoice_audit' },
            { label: '财务-部门预算与额度管控专员', value: 'finance:budget_control' },
            { label: '财务-内控防舞弊与关联交易专员', value: 'finance:anti_fraud' },
            { label: '财务-合议风控并行审查专员', value: 'finance:joint_review' },
        ],
    },
    {
        domain: 'legal',
        domainName: '法务领域',
        roles: [
            { label: '法务-商务合同合规审查专员', value: 'legal:business_contract' },
            { label: '法务-劳动用工合规审查专员', value: 'legal:labor_compliance' },
        ],
    },
    {
        domain: 'hr',
        domainName: '人事领域',
        roles: [{ label: '人事-考勤假勤与工时冲突核验员', value: 'hr:leave_attendance' }],
    },
];

// 智能体名称速查字典
const agentRoleMap = {
    'finance:invoice_audit': '财务-发票验真与查重初审专员',
    'finance:budget_control': '财务-部门预算与额度管控专员',
    'finance:anti_fraud': '财务-内控防舞弊与关联交易专员',
    'finance:joint_review': '财务-合议风控并行审查专员',
    'legal:business_contract': '法务-商务合同合规审查专员',
    'legal:labor_compliance': '法务-劳动用工合规审查专员',
    'hr:leave_attendance': '人事-考勤假勤与工时冲突核验员',
};

const handleAgentRoleChange = val => {
    currentNodeConfig.value.properties.agentRoleName = agentRoleMap[val] || '';
};
// 获取审批历史 主要用于给流程设计器显示状态
const getApprovalHistory = async () => {
    try {
        let data = await fetchApprovalHistory({ id: props.appId });
        if (data.code == 200) {
            approvalHistoryData.value = data.data;
            return approvalHistoryData.value;
        }
    } catch (error) {
        console.log(error);
    }
};

// 预览表单
const previewForm = async () => {
    const formId = ruleForm.value.formId;
    if (!formId) {
        ElMessage.warning('请先选择关联表单');
        return;
    }
    previewVisible.value = true;
    // 根据formId 查询表单接口
    const data = await getFormDesignDetail({ id: formId });
    if (data.code == 200) {
        formSchema.value = JSON.parse(data.data.schema);
        uiConfig.value = data.data.ui_config;
        formName.value = data.data.name;
    }
};

// 🌟 保存工作流（增加前端完整性强校验）
const saveWorkflow = async () => {
    // 0. 表单基本信息校验（模板名称必填）
    if (ruleFormRef.value) {
        try {
            await ruleFormRef.value.validate();
        } catch (validateErr) {
            ElMessage.warning('请先完善流程基本信息');
            return;
        }
    }

    const graphData = lf.getGraphData();
    const nodes = graphData.nodes || [];
    const edges = graphData.edges || [];
    console.log('edges', edges);
    console.log('nodes', nodes);

    // 1. 基础校验：必须有开始和结束节点
    const hasStart = nodes.some(n => n.type === 'start-node');
    const hasEnd = nodes.some(n => n.type === 'end-node');
    if (!hasStart || !hasEnd) {
        ElMessage.warning('流程必须包含【开始节点】和【结束节点】');
        return;
    }

    // 2. 🌟 连线与排他条件网关强校验：普通节点最多 1 条出边，条件网关至少 2 条出边且需配置条件
    for (const node of nodes) {
        const nodeName = (typeof node.text === 'string' ? node.text : node.text?.value) || node.id || '节点';
        const outgoing = edges.filter(e => e.sourceNodeId === node.id);
        if ((node.type === 'start-node' || node.type === 'rect' || node.type === 'ai-agent') && outgoing.length > 1) {
            ElMessage.warning(`普通节点【${nodeName}】仅允许 1 条出边，多分支条件判断请改用【条件网关(diamond)】节点分流`);
            return;
        }
        if (node.type === 'diamond') {
            if (outgoing.length < 2) {
                ElMessage.warning(`条件网关【${nodeName}】必须至少连接 2 条分支连线（当前仅有 ${outgoing.length} 条）`);
                return;
            }
            const hasEdgeCond = outgoing.some(e => e.properties?.condition || e.properties?.isDefault);
            const hasNodeCond = !!node.properties?.condition;
            if (!hasEdgeCond && !hasNodeCond) {
                ElMessage.warning(`条件网关【${nodeName}】尚未配置分支条件，请点击该网关配置条件表达式或兜底分支`);
                return;
            }
        }
    }

    // 3. 🌟 节点人员必选强校验（统一校验 rect 审批节点 & ai-agent HITL 特批人，兼容动态规则）
    const dicts = {
        users: options.value,
        orgTree: orgTree.value,
        roles: roleList.value,
        formFields: currentFormFields.value,
    };
    for (const node of nodes) {
        const nodeName = (typeof node.text === 'string' ? node.text : node.text?.value) || node.id;
        if (node.type === 'rect' || node.type === 'ai-agent') {
            const isHitl = node.type === 'ai-agent';
            const rule = extractApproverRule(node.properties || {}, isHitl);
            const errMsg = validateApproverRule(rule, nodeName, isHitl, dicts);
            if (errMsg) {
                ElMessage.warning(errMsg);
                return;
            }
            if (isHitl && !node.properties?.amountField) {
                ElMessage.warning(`AI智能审查节点【${nodeName}】必须选择或输入【报销金额字段】，以明确 AI 审查核验的金额来源！`);
                return;
            }
        }
    }

    // 🌟 将当前选中的连线风格固化到 graphData 及所有 edge 的具体数据中
    graphData.edgeType = currentEdgeType.value;
    if (Array.isArray(graphData.edges)) {
        graphData.edges.forEach(edge => {
            edge.type = currentEdgeType.value;
        });
    }

    let obj = {
        ...ruleForm.value,
        formId: ruleForm.value.formId ? Number(ruleForm.value.formId) : null,
        edgeType: currentEdgeType.value,
        graphData: graphData,
    };
    let res = null;
    if (idkey) {
        obj.id = idkey;
    }
    try {
        res = await addWorkflow(obj);
        if (res && res.code == 200) {
            ElMessage.success('保存成功');
            closeCurrentAndGo({
                path: '/home/logicFlowList',
                state: { needRefresh: true },
            });
        } else {
            ElMessage.error(res?.message || '保存失败');
        }
    } catch (error) {
        console.error('保存流程异常:', error);
        ElMessage.error(error.response?.data?.message || error.message || '保存失败');
    }
};
// 获取流程设计器
const getLogicdetail = async () => {
    try {
        const res = await getWorkflowDetail({ id: idkey });
        if (res.code === 200) {
            ruleForm.value = res.data;
            // 🌟 优先从后端实体字段或 graphData.edgeType 中读取连线风格
            const savedEdgeType = res.data.edgeType || res.data.graphData?.edgeType || 'bezier';
            currentEdgeType.value = savedEdgeType;
            ruleForm.value.edgeType = savedEdgeType;
            setEdgeType(savedEdgeType);

            dataObj.value = res.data.graphData || {};

            // 🌟 核心：将所有边的具体类型同步为保存的连线风格，确保 renderRawData 100% 渲染为折线/直线/贝塞尔
            if (dataObj.value && Array.isArray(dataObj.value.edges)) {
                dataObj.value.edges = dataObj.value.edges.map(edge => ({
                    ...edge,
                    type: savedEdgeType,
                }));
            }

            if (dataObj.value && dataObj.value.nodes) {
                dataObj.value.nodes = dataObj.value.nodes.map(node => ({
                    ...node,
                    type: node.type,
                }));
            }
            initLogicFlow();
        }
    } catch (error) {
        console.log(error);
    }
};
// 将审批状态的颜色及流光动画注入到画布中
const injectNodeStatusIntoGraphData = () => {
    injectApprovalStatus(lf, approvalHistoryData.value);
};

const findAll = async () => {
    const [usersRes, orgRes, rolesRes] = await Promise.all([
        getAllUsers().catch(() => null),
        getOrganizationList().catch(() => null),
        getRoleList().catch(() => null),
    ]);
    if (usersRes?.code === 200) {
        options.value = usersRes.data || [];
    }
    if (orgRes?.code === 200) {
        orgTree.value = orgRes.data || [];
    }
    if (rolesRes?.code === 200) {
        roleList.value = rolesRes.data || [];
    }
};

// ================= ✨ AI 流程图流式生成 Copilot 与自动排版 =================
const copilotVisible = ref(false);
const copilotStreaming = ref(false);
const copilotThinkLogs = ref([]);
const copilotStreamCode = ref('');
const canvasNodeCount = ref(0);
const copilotProgress = reactive({
    drawnNodes: 0,
    totalNodes: 0,
    drawnEdges: 0,
    totalEdges: 0,
});
let copilotAbortController = null;

const refreshCanvasNodeCount = () => {
    const raw = lf?.getGraphRawData ? lf.getGraphRawData() : lf?.getGraphData?.();
    canvasNodeCount.value = Array.isArray(raw?.nodes) ? raw.nodes.length : 0;
};

const openCopilotPanel = () => {
    refreshCanvasNodeCount();
    copilotVisible.value = true;
};

const clearCanvasForCopilot = () => {
    if (!lf || copilotStreaming.value) return;
    lf.clearData();
    refreshCanvasNodeCount();
    ElMessage.success('已清空画布，可全新开始绘制');
};

const stopCopilotStream = () => {
    if (copilotAbortController) {
        copilotAbortController.abort();
        copilotAbortController = null;
    }
    copilotStreaming.value = false;
};

const handleCopilotGenerate = async (prompt) => {
    if (!lf) {
        ElMessage.warning('画布尚未初始化完成');
        return;
    }
    stopCopilotStream();
    copilotThinkLogs.value = [];
    copilotStreamCode.value = '';
    copilotProgress.drawnNodes = 0;
    copilotProgress.totalNodes = 0;
    copilotProgress.drawnEdges = 0;
    copilotProgress.totalEdges = 0;
    copilotStreaming.value = true;

    const currentRaw = lf.getGraphRawData ? lf.getGraphRawData() : lf.getGraphData();
    const hasExisting = Array.isArray(currentRaw?.nodes) && currentRaw.nodes.length > 0;
    const backupGraph = hasExisting ? JSON.parse(JSON.stringify(currentRaw)) : null;
    let streamCompletedSuccessfully = false;

    copilotAbortController = new AbortController();
    try {
        await streamGenerateWorkflow(
            {
                prompt,
                formId: ruleForm.value.formId ? Number(ruleForm.value.formId) : null,
                edgeType: currentEdgeType.value || 'bezier',
                currentGraph: hasExisting ? currentRaw : null,
                currentName: ruleForm.value.name || '',
            },
            {
                signal: copilotAbortController.signal,
                onThink: (data) => {
                    copilotThinkLogs.value.push({
                        step: data?.step || 'info',
                        message: data?.message || '',
                    });
                },
                onToken: (data) => {
                    if (data?.delta) {
                        copilotStreamCode.value += data.delta;
                    }
                },
                onReset: (meta) => {
                    copilotStreamCode.value = '';
                    if (meta?.name && !ruleForm.value.name) {
                        ruleForm.value.name = meta.name;
                    }
                    if (meta?.description && !ruleForm.value.description) {
                        ruleForm.value.description = meta.description;
                    }
                    if (meta?.edgeType) {
                        currentEdgeType.value = meta.edgeType;
                        ruleForm.value.edgeType = meta.edgeType;
                        setEdgeType(meta.edgeType);
                    }
                    copilotProgress.drawnNodes = 0;
                    copilotProgress.drawnEdges = 0;
                    copilotProgress.totalNodes = Number(meta?.nodeCount || 0);
                    copilotProgress.totalEdges = Number(meta?.edgeCount || 0);
                    lf.clearData();
                    canvasNodeCount.value = 0;
                },
                onNode: ({ node }) => {
                    if (!node || lf.getNodeModelById?.(node.id)) return;
                    lf.addNode(node);
                    copilotProgress.drawnNodes += 1;
                    canvasNodeCount.value = copilotProgress.drawnNodes;
                },
                onEdge: ({ edge }) => {
                    if (!edge || lf.getEdgeModelById?.(edge.id)) return;
                    const createdEdge = lf.addEdge(edge);
                    copilotProgress.drawnEdges += 1;
                    const edgeId = createdEdge?.id || edge.id;
                    if (edgeId && lf.openEdgeAnimation) {
                        try {
                            lf.openEdgeAnimation(edgeId);
                            setTimeout(() => {
                                try {
                                    lf?.closeEdgeAnimation?.(edgeId);
                                } catch {
                                    // ignore cleanup error
                                }
                            }, 900);
                        } catch {
                            // ignore animation error
                        }
                    }
                },
                onDone: (payload) => {
                    streamCompletedSuccessfully = true;
                    if (payload?.graphData) {
                        lf.render(payload.graphData);
                        if (!hasExisting) {
                            try {
                                lf.fitView?.(70);
                            } catch {
                                // ignore
                            }
                        }
                        refreshCanvasNodeCount();
                    }
                    copilotThinkLogs.value.push({
                        step: 'done',
                        message: `流程图《${payload?.name || ruleForm.value.name || '审批流程'}》绘制与校验完成，点击保存即可启用。`,
                    });
                    ElMessage.success('AI 流程图流式绘制完成');
                },
                onError: (err) => {
                    const msg = err?.message || 'AI 生成流程图失败';
                    copilotThinkLogs.value.push({ step: 'error', message: msg });
                    ElMessage.error(msg);
                },
            },
        );
    } catch {
        // 错误已通过 onError 提示
    } finally {
        if (!streamCompletedSuccessfully) {
            if (backupGraph) {
                lf.render(backupGraph);
                refreshCanvasNodeCount();
                copilotThinkLogs.value.push({
                    step: 'info',
                    message: '本次生成未完成，已自动恢复修改前的完整流程图。',
                });
            } else {
                lf.clearData();
                refreshCanvasNodeCount();
            }
        }
        copilotStreaming.value = false;
        copilotAbortController = null;
    }
};

const handleAutoLayout = async () => {
    if (!lf) return;
    const raw = lf.getGraphRawData ? lf.getGraphRawData() : lf.getGraphData();
    if (!Array.isArray(raw?.nodes) || raw.nodes.length === 0) {
        ElMessage.info('画布暂无节点可排版');
        return;
    }
    try {
        const res = await autoLayoutWorkflowGraph({
            graphData: raw,
            edgeType: currentEdgeType.value || 'bezier',
        });
        if (res?.code === 200 && res?.data) {
            lf.render(res.data);
            lf.fitView?.(70);
            ElMessage.success('已完成自动分层排版');
        }
    } catch (err) {
        console.error('自动排版失败:', err);
    }
};

const designNoPage = async () => {
    const res = await getAllFormDesigns({ status: '1' });
    if (res.code === 200) {
        console.log('表单列表', res.data);
        mockFormList.value = res.data;
    }
};

// 初始化
onMounted(() => {
    if (idkey) {
        getLogicdetail();
    } else {
        nextTick().then(initLogicFlow());
    }
    findAll();
    designNoPage();
});

onBeforeUnmount(() => {
    stopCopilotStream();
});
</script>

<style scoped>
/* ========================================================================
 * 🎨 LogicFlow 流程设计器：Design Tokens 规范重构
 * 彻底消除硬编码 Hex 颜色，自动响应全局暗黑/亮色主题切换
 * ======================================================================== */
.main-container {
    display: flex;
    height: calc(100vh - 116px);
    position: relative;
    background-color: var(--el-bg-color-page);
}

/* 1. 左侧 DndPanel 拖拽面板：卡片拟态自适应 */
.dnd-panel {
    display: none;
    position: absolute;
    left: 14px;
    top: 14px;
    width: 170px;
    background-color: var(--el-bg-color-overlay);
    border: 1px solid var(--el-border-color-light);
    box-shadow: var(--el-box-shadow-light);
    border-radius: 8px;
    z-index: 101;
    transition: background-color 0.3s ease, border-color 0.3s ease;
}

/* 2. 右侧工作流属性与保存卡片 */
.toolbar {
    position: absolute;
    right: 14px;
    top: 70px;
    width: 300px;
    padding: 16px 14px;
    text-align: center;
    z-index: 10;
    border-radius: 8px;
    background-color: var(--el-bg-color-overlay);
    border: 1px solid var(--el-border-color-light);
    box-shadow: var(--el-box-shadow-light);
    transition: background-color 0.3s ease, border-color 0.3s ease;
}

.toolbar-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
}

/* 3. LogicFlow 画布容器 */
.canvas {
    flex: 1;
    height: 100%;
    position: relative;
    background-color: var(--el-bg-color-page);
    transition: background-color 0.3s ease;
}

.demo-ruleForm {
    margin-top: 10px;
}

.lf-node text {
    white-space: nowrap;
}

/* 🌟 网关多分支卡片与快捷标签样式 */
.gateway-branches-section {
    background-color: var(--el-fill-color-light);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 8px;
    padding: 12px;
    margin-bottom: 16px;
    transition: background-color 0.3s ease, border-color 0.3s ease;
}

.gateway-branches-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 12px;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--el-border-color-lighter);
}

.gateway-branches-header .header-title {
    font-size: 13px;
    font-weight: 600;
    color: var(--el-text-color-primary);
}

.gateway-branches-header .header-count {
    font-size: 12px;
    color: var(--el-text-color-secondary);
    background-color: var(--el-fill-color);
    padding: 2px 8px;
    border-radius: 10px;
}

.empty-branches-tip {
    padding: 10px 0;
}

.branch-cards-list {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.branch-card-item {
    border-radius: 6px;
    border: 1px solid var(--el-border-color-lighter);
    background-color: var(--el-bg-color);
    transition: background-color 0.3s ease, border-color 0.3s ease;
}

:deep(.branch-card-item .el-card__header) {
    padding: 8px 12px;
    background-color: var(--el-fill-color-light);
    border-bottom: 1px solid var(--el-border-color-lighter);
}

:deep(.branch-card-item .el-card__body) {
    padding: 12px;
}

.branch-card-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
}

.branch-target-info {
    font-size: 12px;
    color: var(--el-text-color-regular);
}

.quick-tags-box {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-top: 6px;
}

.quick-tags-box.mini {
    gap: 4px;
    margin-top: 4px;
}

.quick-tag-label {
    font-size: 12px;
    color: var(--el-text-color-secondary);
}

.quick-tag {
    cursor: pointer;
    transition: all 0.2s;
    user-select: none;
}

.quick-tag:hover {
    transform: translateY(-1px);
    box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
}

.default-branch-tip {
    font-size: 12px;
    color: var(--app-tip-pass-text);
    background-color: var(--app-tip-pass-bg);
    border: 1px solid var(--app-tip-pass-border);
    border-radius: 4px;
    padding: 6px 10px;
    line-height: 1.5;
}
</style>

<style>
/* ========================================================================
 * 🌟 LogicFlow 原生画布与容器暗黑模式强制覆盖 (彻底干掉 .lf-graph 的默认白底 #fff)
 * ======================================================================== */
/* 1. 画布顶层图谱容器：强制自适应系统页面底色 */
#logic-flow-container .lf-graph,
.lf-graph {
    background: var(--el-bg-color-page) !important;
    background-color: var(--el-bg-color-page) !important;
    transition: background-color 0.3s ease;
}

/* 2. 背景遮罩与内联区域：强制透明，彻底露出自适应底色 */
#logic-flow-container .lf-background,
#logic-flow-container .lf-background-area,
.lf-background,
.lf-background-area {
    background: transparent !important;
    background-color: transparent !important;
}

/* 3. 网格点阵 (Grid Dots) 自适应 */
html.dark .lf-grid svg circle {
    fill: rgba(255, 255, 255, 0.15) !important;
}
html.light .lf-grid svg circle,
:root .lf-grid svg circle {
    fill: rgba(0, 0, 0, 0.1) !important;
}

/* 4. 网格交叉线 (Grid Mesh) 自适应 */
html.dark .lf-grid svg path {
    stroke: rgba(255, 255, 255, 0.08) !important;
}
html.light .lf-grid svg path,
:root .lf-grid svg path {
    stroke: rgba(0, 0, 0, 0.06) !important;
}

/* 5. 拖拽项容器与文字 */
.lf-dnd-item {
    color: var(--el-text-color-primary) !important;
}

.lf-dnd-text {
    color: var(--el-text-color-primary) !important;
}

/* 6. 控制按钮栏 (缩放、适应屏幕等) */
.lf-control {
    background-color: var(--el-bg-color-overlay) !important;
    border: 1px solid var(--el-border-color-light) !important;
    box-shadow: var(--el-box-shadow-light) !important;
    width: 277px;
}

.lf-control-item {
    background-color: transparent !important;
    color: var(--el-text-color-primary) !important;
}

.lf-control-item:hover {
    background-color: var(--el-fill-color-light) !important;
}

.lf-control-text {
    color: var(--el-text-color-primary) !important;
}

/* 7. 右键菜单 */
.lf-menu {
    background-color: var(--el-bg-color-overlay) !important;
    border: 1px solid var(--el-border-color-light) !important;
    box-shadow: var(--el-box-shadow-light) !important;
}

.lf-menu-item {
    color: var(--el-text-color-primary) !important;
}

.lf-menu-item:hover {
    background-color: var(--el-fill-color-light) !important;
}

.el-drawer__body {
    padding: 0px;
}

.el-drawer__header {
    margin-bottom: 16px;
}
.lf-dndpanel{
    border-radius: 8px;
    background-color: var(--el-bg-color-overlay);
    border: 1px solid var(--el-border-color-light);
    box-shadow: var(--el-box-shadow-light);
    transition: background-color 0.3s ease, border-color 0.3s ease;
}

/* ========================================================================
 * 🌟 SVG 原生穿透：拖拽中的连线与锚点自适应系统品牌色，彻底解决暗黑模式黑线隐形
 * ======================================================================== */
/* 8. 正在拖拽拉出的连线 (anchorLine)：精准覆盖 <g class="lf-anchor"> 内的实时连线元素 */
.lf-anchor line,
.lf-anchor path,
g.lf-anchor > line,
g.lf-anchor > path,
.lf-anchor-line,
svg line.lf-anchor-line,
svg path.lf-anchor-line {
    stroke: var(--el-color-primary, #60a5fa) !important;
    stroke-width: 2.5px !important;
    stroke-dasharray: 4, 4 !important;
}

/* 9. 节点连接锚点 (anchor)：自适应暗黑背景与系统主题色描边 */
.lf-node-anchor,
.lf-node-anchor circle,
circle.lf-node-anchor {
    stroke: var(--el-color-primary, #60a5fa) !important;
    fill: var(--el-bg-color, #141414) !important;
    transition: fill 0.2s, stroke 0.2s, r 0.2s;
}

.lf-node-anchor-hover,
.lf-node-anchor-hover circle,
.lf-node-anchor:hover circle {
    fill: var(--el-color-primary, #60a5fa) !important;
    stroke: #ffffff !important;
}

/* 10. 节点文本自适应系统主文本色 */
.lf-node-text text {
    fill: var(--el-text-color-primary) !important;
}
</style>
