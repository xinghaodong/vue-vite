import { ref, computed } from 'vue';
import { getRulePresets } from '@/api/lowcodeCrud';

/**
 * 本地基础兜底校验预设（保证首次渲染零闪烁；最终以服务端 /lowcode-crud/rule-presets 为唯一真值源自动合并更新）
 */
export const DEFAULT_RULE_PRESETS = [
    { value: 'none', label: '无限制 (任意文本)', patternSource: '', flags: '', message: '' },
    { value: 'phone', label: '手机号码 (11位大陆号码)', patternSource: '^1[3-9]\\d{9}$', flags: '', message: '必须为有效的11位手机号码' },
    { value: 'tel', label: '固定电话 (含区号)', patternSource: '^(0\\d{2,3}-?)?\\d{7,8}$', flags: '', message: '必须为有效的固定电话号码' },
    { value: 'email', label: '电子邮箱 (Email)', patternSource: '^[\\w.-]+@[\\w.-]+\\.\\w+$', flags: '', message: '必须为有效的电子邮箱地址' },
    { value: 'idCard', label: '身份证号 (18位大陆号码)', patternSource: '(^\\d{15}$)|(^\\d{18}$)|(^\\d{17}(\\d|X|x)$)', flags: '', message: '必须为有效的身份证号码' },
    { value: 'number', label: '纯数字 (仅允许 0-9)', patternSource: '^[0-9]+$', flags: '', message: '必须为纯数字' },
    { value: 'positiveInteger', label: '正整数 (大于0的整数)', patternSource: '^[1-9]\\d*$', flags: '', message: '必须为大于0的正整数' },
    { value: 'decimal2', label: '金额/小数 (最多两位小数)', patternSource: '^(0|[1-9]\\d*)(\\.\\d{1,2})?$', flags: '', message: '必须为合法数字（最多两位小数）' },
    { value: 'url', label: '网址链接 (HTTP/HTTPS)', patternSource: '^https?:\\/\\/[^\\s]+$', flags: '', message: '必须为 http:// 或 https:// 开头的有效网址' },
    { value: 'creditCode', label: '统一社会信用代码 (18位)', patternSource: '^[0-9A-HJ-NPQRTUWXY]{2}\\d{6}[0-9A-HJ-NPQRTUWXY]{10}$', flags: '', message: '必须为18位统一社会信用代码' },
];

export const rulePresetsRef = ref([...DEFAULT_RULE_PRESETS]);

let inflightPromise = null;
let loadedOnce = false;

/**
 * 懒加载服务端统一格式校验规则（会话级单例去重，避免多组件重复请求）
 */
export async function loadRulePresets(force = false) {
    if (loadedOnce && !force) return rulePresetsRef.value;
    if (inflightPromise && !force) return inflightPromise;

    inflightPromise = getRulePresets()
        .then(res => {
            const list = Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : [];
            if (list.length > 0) {
                rulePresetsRef.value = list;
                loadedOnce = true;
            }
            return rulePresetsRef.value;
        })
        .catch(() => rulePresetsRef.value)
        .finally(() => {
            inflightPromise = null;
        });

    return inflightPromise;
}

/**
 * 基于当前最新规则表动态编译正则表达式映射（供 DynamicForm 使用）
 */
export const ruleValidatorsMap = computed(() => {
    const map = {};
    for (const item of rulePresetsRef.value || []) {
        if (!item?.value || item.value === 'none' || !item.patternSource) continue;
        try {
            map[item.value] = {
                pattern: new RegExp(item.patternSource, item.flags || ''),
                message: item.message || '格式校验不通过',
            };
        } catch {
            // 忽略异常正则配置，避免阻塞整个表单渲染
        }
    }
    return map;
});
