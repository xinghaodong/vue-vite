import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';
import path from 'path';

export default defineConfig(({ mode, command }) => {
    const { VITE_PORT, VITE_BASE_URL, VITE_PROXY_DOMAIN_REAL } = loadEnv(mode, process.cwd());
    const alias = {
        '@': path.resolve(import.meta.dirname, './src'),
    };

    const cesiumStaticCachePlugin = {
        name: 'cesium-static-cache',
        configureServer(server) {
            server.middlewares.use((req, res, next) => {
                if (req.url && req.url.startsWith('/Cesium/')) {
                    res.setHeader('Cache-Control', 'public, max-age=86400');
                }
                next();
            });
        },
    };

    const commonConfig = {
        base: VITE_BASE_URL,
        plugins: [vue(), cesiumStaticCachePlugin],
        resolve: {
            alias,
            extensions: ['.mjs', '.js', '.ts', '.jsx', '.tsx', '.json', '.vue'],
        },
        assetsInclude: ['**/*.gltf', '**/*.glb', '**/*.riv'],
        optimizeDeps: {
            include: ['@rive-app/canvas'],
        },
    };

    const devServerConfig = {
        server: {
            host: '0.0.0.0',
            port: 9001,
        },
    };

    // 业务构建配置
    const appBuildConfig = {
        build: {
            outDir: 'dist', // 业务输出到 dist
            emptyOutDir: true, // 清理 dist 目录
            copyPublicDir: true, // 业务需要 public 目录
            chunkSizeWarningLimit: 2500, // 将警告阈值从 500 kB 调高至 2500 kB
        },
    };

    // 组件库构建配置
    const libConfig = (entry, name, fileNamePrefix) => ({
        build: {
            lib: {
                entry,
                name,
                fileName: format => `${fileNamePrefix}.${format === 'es' ? 'es' : 'umd'}.js`, // 调整为 es.js
                formats: ['es', 'umd'], // 明确生成 ESM 和 UMD
            },
            rollupOptions: {
                external: ['vue', 'element-plus', 'cesium'], // 排除外部依赖
                output: {
                    globals: {
                        vue: 'Vue',
                        'element-plus': 'ElementPlus',
                        cesium: 'Cesium',
                    },
                },
            },
            outDir: `dist-lib/${fileNamePrefix}`, // 组件输出到 dist-lib
            emptyOutDir: true, // 清理组件输出目录
            copyPublicDir: false, // 禁用 public 目录复制
        },
    });

    if (command === 'build' && mode.startsWith('lib-')) {
        const component = mode.split('lib-')[1];
        let entry, name, fileNamePrefix;
        switch (component) {
            case 'input':
                entry = 'src/my-input-entry.js';
                name = 'MyInputNumber';
                fileNamePrefix = 'my-input-number';
                break;
            case 'button':
                entry = 'src/my-button-entry.js';
                name = 'MyCustomButton';
                fileNamePrefix = 'my-custom-button';
                break;
            default:
                throw new Error(`Unknown component mode: ${mode}. Use 'lib-input' or 'lib-button'.`);
        }
        return {
            ...commonConfig,
            ...libConfig(entry, name, fileNamePrefix),
        };
    }

    return {
        ...commonConfig,
        ...devServerConfig,
        ...appBuildConfig, // 业务构建使用默认配置
        server: {
            host: '0.0.0.0',
            port: Number(VITE_PORT) || 9001,
            proxy: {
                '/api': {
                    target: `${VITE_PROXY_DOMAIN_REAL}`,
                    changeOrigin: true,
                    rewrite: path => path.replace(/^\/api/, ''),
                },
                // 新增：GeoServer WMS 代理
                '/geoserver': {
                    target: 'http://47.104.178.54:8060',
                    changeOrigin: true,
                    // 不 rewrite，保持 /geoserver 前缀
                },
            },
        },
    };
});
