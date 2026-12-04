import { defineStore } from 'pinia';

const menuStore = defineStore('menu', {
    // defineStore('menu',{})  menu就是这个仓库的名称name
    state: () => ({
        activeTabArray: [
            {
                name: '首页',
                url: '/index',
            },
        ],
        editableTabsValue: '/index',
        // 不含按钮菜单
        allArray: [],
        // 含按钮菜单
        allMenuArray: [],
        // 按钮权限
        btnPermsArry: [],
        // 🌟 路由缓存池 (存放开启 keepalive 的组件/路由 name)
        cachedViews: [],
    }),
    // 修改
    actions: {
        // 获取按钮权限
        getPerms(val) {
            this.btnPermsArry = val;
            return val;
        },
        // 获取不含按钮菜单
        getAllMenu(val) {
            this.allArray = val;
            return val;
        },
        // 获取含按钮菜单
        getAllMenuWithBtn(val) {
            this.allMenuArray = val;
            // return val;
        },
        /**
         * 添加一个新的菜单项到活跃菜单数组中。
         * 如果新菜单项的URL已经存在于活跃菜单数组中，则不执行任何操作。
         * 这个函数用于管理用户界面中的活跃菜单，确保用户可以切换和追踪不同的菜单项。
         * @param {Object} obj 要添加到活跃菜单数组的菜单项对象。
         * 对象应包含一个URL属性，用于唯一标识菜单项。
         */
        changeMenu(obj) {
            if (!obj || !obj.url) return;
            const existing = this.activeTabArray.find(item => item.url == obj.url);
            if (existing) {
                if (!existing.icon && obj.icon) existing.icon = obj.icon;
                if (!existing.name && obj.name) existing.name = obj.name;
                if (!existing.code && obj.code) existing.code = obj.code;
                return;
            }
            // 如果新菜单项不存在于活跃菜单数组中，则将其添加到数组中
            this.activeTabArray.push(obj);
        },
        // 当前选中的tab页签
        changeTabsValue(key) {
            this.editableTabsValue = key;
        },
        /**
         * 根据url移除激活标签页中的某个标签页
         * @param {string} key 要移除的标签页的url
         * 此函数首先查找当前激活标签数组中是否存在url与传入key相同的标签页。
         * 如果找到，它将从数组中移除该标签页。如果被移除的标签页是当前编辑的标签页，
         * 则将当前编辑标签页的url更新为新的活跃标签页的url，或如果不存在下一个标签页，
         * 则更新为前一个标签页的url。
         */
        // 🌟 添加缓存路由
        addCachedView(route) {
            if (!route || !route.name) return;
            const isKeepAlive = route.meta?.keepalive ?? (String(route.keepalive) === '1');
            if (isKeepAlive && !this.cachedViews.includes(route.name)) {
                this.cachedViews.push(route.name);
            }
        },
        // 🌟 移除单个缓存
        removeCachedView(name) {
            const index = this.cachedViews.indexOf(name);
            if (index > -1) {
                this.cachedViews.splice(index, 1);
            }
        },
        // 🌟 多标签批量关闭时，自动同步清理缓存池
        syncCachedViewsWithTabs() {
            const activeCodes = this.activeTabArray.map(item => item.code).filter(Boolean);
            this.cachedViews = this.cachedViews.filter(code => activeCodes.includes(code));
        },
        changeRemoveTab(key) {
            let index = this.activeTabArray.findIndex(item => item.url === key);
            if (index > -1) {
                const removedItem = this.activeTabArray[index];
                if (removedItem?.code) {
                    this.removeCachedView(removedItem.code);
                }
                this.activeTabArray.splice(index, 1);
                if (this.editableTabsValue == key) {
                    this.editableTabsValue = this.activeTabArray[index] ? this.activeTabArray[index].url : this.activeTabArray[index - 1].url;
                }
            }
        },
        // 关闭右侧tabs标签页
        changeRemoveRightAll(key) {
            let index = this.activeTabArray.findIndex(item => item.url === key);
            if (index > -1) {
                this.activeTabArray.splice(index + 1, this.activeTabArray.length - index - 1);
                // 🌟 核心修复：若当前选中的标签位于被关闭的右侧区间，立即将激活标签重置为目标 key
                if (!this.activeTabArray.some(item => item.url === this.editableTabsValue)) {
                    this.editableTabsValue = key;
                }
                this.syncCachedViewsWithTabs();
            }
        },
        // 关闭其他tabs标签页
        changeRemoveOtherAll(key) {
            let index = this.activeTabArray.findIndex(item => item.url === key);
            if (index == 0) {
                this.activeTabArray = [this.activeTabArray[0]];
            } else {
                this.activeTabArray = [this.activeTabArray[0], this.activeTabArray[index]];
            }
            this.editableTabsValue = key;
            this.syncCachedViewsWithTabs();
        },
        // 关闭左侧tabs标签页
        changeRemoveLeftAll(key) {
            let index = this.activeTabArray.findIndex(item => item.url === key);
            this.activeTabArray.splice(1, index - 1);
            if (!this.activeTabArray.some(item => item.url === this.editableTabsValue)) {
                this.editableTabsValue = key;
            }
            this.syncCachedViewsWithTabs();
        },
        // 关闭全部tabs标签页除了首页
        changeRemoveAll() {
            this.activeTabArray = [this.activeTabArray[0]];
            this.editableTabsValue = this.activeTabArray[0].url;
            this.syncCachedViewsWithTabs();
        },
        clearAll() {
            this.allArray = [];
            this.btnPermsArry = [];
            this.cachedViews = [];
        },
    },
    persist: {
        key: 'piniaMenuStore', //存储名称
        storage: sessionStorage, // 存储方式
        paths: ['activeTabArray', 'editableTabsValue', 'allArray', 'btnPermsArry'], //指定 state 中哪些数据需要被持久化。[] 表示不持久化任何状态，undefined 或 null 表示持久化整个 state
    },
});

/**
 * 计算路由在多标签与 KeepAlive 中的唯一键：
 * - 普通菜单页（menutype != 2 且未声明 meta.multiTab）按 route.path 合并，避免 ?query 参数导致重复开标签与组件销毁；
 * - 按钮详情页（menutype == 2）或显式声明 multiTab 的路由按 route.fullPath 区分多实例。
 */
export function getRouteTabKey(route) {
    if (!route) return '';
    if (route.meta?.multiTab || String(route.meta?.menutype ?? '') === '2') {
        return route.fullPath || route.path || '';
    }
    return route.path || '';
}

export default menuStore;
