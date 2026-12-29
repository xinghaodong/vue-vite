import { createRouter, createWebHashHistory, createWebHistory } from 'vue-router';
import home from '@/home.vue';
import api from '../utils/request';
import NProgress from 'nprogress';
import 'nprogress/nprogress.css';
import useMenuStore from '@/stores/menu'; // 引入仓库
// 预加载所有 Vue 文件
const components = import.meta.glob('@/pages/**/*.vue');

NProgress.configure({
    easing: 'ease', // 动画方式
    speed: 500, // 递增进度条的速度
    showSpinner: false, // 是否显示加载 icon
    trickleSpeed: 200, // 自动递增间隔
    minimum: 0.3, // 初始化时的最小百分比
});

const router = createRouter({
    history: createWebHashHistory(),
    routes: [
        {
            path: '/',
            redirect: '/home',
        },
        {
            path: '/home',
            name: 'home',
            component: home,
            redirect: '/index',
            meta: { title: '首页' },
            children: [
                {
                    path: '/index',
                    component: () => import('@/pages/index.vue'),
                },
                {
                    path: '/reconstruction',
                    name: 'reconstruction',
                    component: () => import('@/pages/cesium/reconstructionList.vue'),
                    meta: { title: '实景三维建模' },
                },
                {
                    path: '/dialogDemo',
                    name: 'dialogDemo',
                    component: () => import('@/pages/componentLibrary/dialogDemo.vue'),
                    meta: { title: 'ProDialog & ProDrawer 交互演示' },
                },
                {
                    path: '/lowcode-factory',
                    alias: '/home/lowcode-factory',
                    name: 'lowcodeFactory',
                    component: () => import('@/pages/lowcodeCrud/AiCrudFactory.vue'),
                    meta: { title: 'AI 一句话生成 CRUD' },
                },
                {
                    path: '/lowcode-runtime/:code?',
                    name: 'lowcodeRuntime',
                    component: () => import('@/pages/lowcodeCrud/CrudRuntimePage.vue'),
                    meta: { title: '低代码 CRUD 运行页' },
                },
                {
                    path: '/home/lowcode-runtime/:code?',
                    name: 'homeLowcodeRuntime',
                    component: () => import('@/pages/lowcodeCrud/CrudRuntimePage.vue'),
                    meta: { title: '低代码 CRUD 运行页' },
                },
            ],
        },
        {
            name: '404',
            path: '/404',
            component: () => import('@/pages/404.vue'),
        },
        {
            name: 'login',
            path: '/login',
            component: () => import('@/pages/login.vue'),
        },
        // ai聊天界面
        {
            name: 'ai',
            path: '/ai',
            component: () => import('@/pages/ai/index.vue'),
        },
        // cesium
        // {
        //     name: 'cesium',
        //     path: '/cesium',
        //     component: () => import('@/pages/cesium/cesium.vue'),
        // },
        {
            name: 'newcesium',
            path: '/newcesium',
            component: () => import('@/pages/cesium/newcesium.vue'),
        },
        {
            name: 'realtimeFlyDemo',
            path: '/realtime-fly-demo',
            component: () => import('@/pages/cesium/realtimeFlyDemo.vue'),
            meta: { title: '边飞边建实时三维建模仿真' },
        },
        {
            name: 'reconstructionReport',
            path: '/reconstruction-report',
            component: () => import('@/pages/cesium/reconstructionReport.vue'),
            meta: { title: '实景三维中文质检报告' },
        },
        {
            name: 'aiRoutePlan',
            path: '/ai-route-plan',
            component: () => import('@/pages/cesium/aiRoutePlan/index.vue'),
            meta: { title: 'AI 航线规划工作台' },
        },
        // 官方规范 Catch-all 404 路由：匹配所有未命中路径，彻底消除首屏[VUE_ROUTER_R0004]警告
        // {
        //     path: '/:pathMatch(.*)*',
        //     name: 'NotFound',
        //     component: () => import('@/pages/404.vue'),
        // },
    ],
});

// 转换路由的函数
function transformRoute(route) {
    // 对于menutype为2的路由，我们直接使用`/${route.url}`作为path；
    // 否则，我们仅使用`${route.url}`来避免嵌套。
    const pathPrefix = route.isscreen == 2 ? '/' : '';

    const transformed = {
        path: `${pathPrefix}${route.url}`, // 确保路径是相对于根路径的
        name: route.code,
        meta: {
            icon: route.icon,
            keepalive: String(route.keepalive) === '1',
            title: route.name,
            breadcrumbs: route.breadcrumbs || [],
            menutype: route.menutype,
        },
        url: `${route.url}`,
        keepalive: String(route.keepalive) === '1',
        menutype: route.menutype,
        sorts: route.sorts,
        isscreen: route.isscreen,
        // 移除了children递归调用，因为我们现在生成的是平级路由
    };
    if (route.component) {
        const componentPath = `/src/pages/${route.component}.vue`; // 动态导入组件路径
        if (components[componentPath]) {
            // 使用动态导入的结果作为组件定义
            transformed.component = components[componentPath];
        } else {
            return null; // 跳过无效路由
        }
    }

    return transformed;
}
let backendRoutes = [];
// 异步加载路由并添加到路由器
const setupDynamicRoutes = async () => {
    try {
        const res = await api.menus();
        if (!res || res.code === 401 || !Array.isArray(res.data)) {
            throw new Error(res?.message || '菜单获取失败或登录状态已失效');
        }
        backendRoutes = res.data;
        let menu = JSON.parse(JSON.stringify(backendRoutes));
        let menus = JSON.parse(JSON.stringify(backendRoutes));
        const useMenuStores = useMenuStore();
        // 递归过滤掉 menutype == 2 的数据
        menu = generateUrls(menu);
        menu = filterMenuTree(menu);
        useMenuStores.getAllMenu(menu);
        menus = generateUrls(menus);
        useMenuStores.getAllMenuWithBtn(menus);
        // useMenuStores.getAllMenuWithBtn(backendRoutes);
        // 把树形数组转为评价结构
        backendRoutes = flattenTree(backendRoutes);
        // 转换路由
        const transformedRoutes = backendRoutes.map(route => transformRoute(route)).filter(Boolean); // 过滤掉无效路由
        // 添加动态路由到 `/home`
        transformedRoutes.forEach(route => {
            // 1的话不是全屏嵌套在home下 2的话全屏
            if (route.isscreen === '1') {
                router.addRoute('home', route);
            } else {
                router.addRoute(route);
            }
        });
        return res;
    } catch (error) {
        console.error('动态路由加载异常:', error);
        throw error; // 抛出异常，让 router.beforeEach 的 catch 块统一捕获并安全跳转到 /login
    }
};

// 路由守卫（升级为 Vue Router 5 现代规范：使用 return 代替废弃的 next() 回调）
let dynamicRoutesLoaded = false; // 防止重复加载动态路由
router.beforeEach(async (to, from) => {
    NProgress.start(); // 开启进度条
    const useMenuStores = useMenuStore();
    const funcAll = () => {
        dynamicRoutesLoaded = false;
        useMenuStores.changeRemoveAll();
        useMenuStores.clearAll();
        sessionStorage.clear(); // 清除所有 sessionStorage 数据
        // localStorage.clear();
    };

    // 如果是无需登录的白名单路由，直接放行
    if (
        to.path === '/ai' ||
        to.path === '/cesium' ||
        to.path === '/cesium2d' ||
        to.path === '/newcesium' ||
        to.path === '/reconstruction-report' ||
        to.path === '/aaa'
    ) {
        return;
    }
    if (to.path === '/login') {
        funcAll();
        return; // 登录页直接放行
    }
    // 如果没有 refreshToken 则跳转回登录页
    if (!sessionStorage.getItem('refreshToken')) {
        funcAll();
        return '/login';
    }

    if (!dynamicRoutesLoaded) {
        try {
            await setupDynamicRoutes();

            dynamicRoutesLoaded = true; // 标记动态路由已加载
            return { ...to, replace: true }; // 重新导航到当前路径，确保新添加的路由生效
        } catch (err) {
            funcAll();
            return '/login'; // 跳转到登录页
        }
    } else {
        // 增加判断：对按钮路由也要更新tab菜单
        let obj = findNodeById(backendRoutes, to.name);
        if (obj && obj.menutype == 2) {
            obj.url = to.fullPath;
            useMenuStores.changeMenu(obj);
            useMenuStores.changeTabsValue(obj.url);
        }
        return; // 正常放行
    }
});
function filterMenuTree(menuTree) {
    return menuTree
        .filter(menu => menu.menutype !== '2') // 过滤掉 menutype 为 "2" 的节点
        .map(menu => {
            if (menu.children && menu.children.length > 0) {
                // 递归处理子菜单
                menu.children = filterMenuTree(menu.children);
            }
            return menu;
        });
}
// 递归处理树形数据，拼接 url
function generateUrls(tree) {
    return tree.map(item => {
        if (item.url && item.isscreen === '1') {
            item.url = `/home/${item.url}`; // 如果url存在，则拼接'/home'
        } else {
            item.url = `/${item.url}`;
        }

        // 如果有子节点，则递归处理子节点
        if (item.children && item.children.length > 0) {
            item.children = generateUrls(item.children);
        }

        return item;
    });
}
function flattenTree(tree) {
    let result = [];
    function traverse(node, breadcrumbs = []) {
        // 仅目录 (0) 与 菜单 (1) 计入面包屑链路，按钮 (2) 排除
        let currentBreadcrumbs = breadcrumbs;
        if (node.menutype !== 2 && node.name) {
            const nodePath =
                node.component || node.menutype === 1
                    ? node.isscreen === '2'
                        ? `/${node.url}`
                        : `/home/${node.url}`
                    : '';

            currentBreadcrumbs = [
                ...breadcrumbs,
                {
                    title: node.name,
                    icon: node.icon,
                    path: nodePath,
                    code: node.code,
                },
            ];
        }

        // 挂载预计算好的完整祖先链路
        node.breadcrumbs = currentBreadcrumbs;

        // 将当前节点添加到结果数组中
        result.push(node);

        // 如果当前节点有子节点，递归遍历子节点并将链路向下累加
        if (node.children && node.children.length > 0) {
            node.children.forEach(child => {
                traverse(child, currentBreadcrumbs);
            });
        }
    }
    // 遍历树形结构中的每个节点
    tree.forEach(node => {
        traverse(node, []);
    });
    return result;
}
const findNodeById = (tree, url) => {
    for (const node of tree) {
        if (node.code === url) {
            return node;
        }
        if (node.children) {
            // 如果节点有子节点，继续递归查找
            const foundNode = findNodeById(node.children, url);
            if (foundNode) {
                return foundNode;
            }
        }
    }
    return null; // 没有找到对应ID的节点
};

router.afterEach(() => {
    NProgress.done(); // 进度条结束
});

export default router;
