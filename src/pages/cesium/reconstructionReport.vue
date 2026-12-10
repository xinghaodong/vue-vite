<template>
    <div class="report-page-root">
        <!-- 顶部工具栏（打印时自动隐藏） -->
        <header class="report-toolbar no-print">
            <div class="toolbar-left">
                <el-button :icon="ArrowLeft" size="small" @click="handleClosePage">返回</el-button>
                <div class="toolbar-title-wrap">
                    <span class="toolbar-badge">航拍质检报告</span>
                    <span class="toolbar-task-name">{{ taskInfo.name || '实景三维建模任务' }}</span>
                </div>
            </div>
            <div class="toolbar-actions">
                <el-checkbox v-model="showTechnicalDetails" size="small" class="tech-toggle-check">
                    附带专业测绘附表
                </el-checkbox>
                <el-button size="small" :icon="Refresh" :loading="loading" @click="fetchReportData">
                    刷新数据
                </el-button>
                <el-button
                    type="primary"
                    size="small"
                    :icon="Printer"
                    :disabled="!reportData"
                    @click="handlePrintPdf"
                >
                    打印 / 导出中文 PDF
                </el-button>
            </div>
        </header>

        <!-- 主体 A4 纸张区 -->
        <main v-loading="loading" class="report-canvas">
            <div v-if="errorMsg" class="report-empty-card">
                <el-empty :description="errorMsg">
                    <el-button type="primary" @click="fetchReportData">重新加载</el-button>
                </el-empty>
            </div>

            <article v-else-if="reportData" class="report-paper">
                <!-- 报告封面抬头 -->
                <section class="paper-header">
                    <div>
                        <div class="report-kicker">无人机航拍建模成果检查与验收报告</div>
                        <h1 class="report-main-title">实景三维重建质量检查报告</h1>
                        <div class="report-sub-meta">
                            <span>任务名称：<strong>{{ taskInfo.name || '--' }}</strong></span>
                            <span v-if="taskInfo.flightId">关联架次：<strong>{{ taskInfo.flightId }}</strong></span>
                            <span v-if="projSummary">坐标基准：<strong>{{ projSummary }}</strong></span>
                            <span>报告日期：<strong>{{ formatDateStr(processingStats.date) }}</strong></span>
                        </div>
                    </div>
                    <div class="quality-grade-box" :class="`grade-${qualityAssessment.level}`">
                        <div class="grade-caption">综合质检结论</div>
                        <div class="grade-value">{{ qualityAssessment.label }}</div>
                        <div class="grade-desc">{{ qualityAssessment.shortTip }}</div>
                    </div>
                </section>

                <div v-if="!statsInfo" class="missing-stats-banner">
                    <el-alert
                        type="warning"
                        show-icon
                        :closable="false"
                        title="当前任务暂未生成完整质检统计数据，以下展示已解析到的基础信息与交付成果。"
                    />
                </div>

                <!-- 一、一句话白话总结与核心指标 -->
                <section class="report-section avoid-break">
                    <h2 class="section-title">一、质检结论与核心指标总览</h2>

                    <div v-if="statsInfo" class="plain-summary-box">
                        <div class="plain-summary-head">质检结论摘要（通俗解读）</div>
                        <p class="plain-summary-text">{{ plainConclusionText }}</p>
                    </div>

                    <div v-if="statsInfo" class="kpi-grid">
                        <div class="kpi-card">
                            <div class="kpi-label">建模覆盖面积</div>
                            <div class="kpi-val">{{ formatArea(processingStats.area) }}</div>
                            <div class="kpi-sub">{{ areaFootballMetaphor }}</div>
                        </div>
                        <div class="kpi-card">
                            <div class="kpi-label">照片拼接成功率</div>
                            <div class="kpi-val">{{ shotRatioText }}</div>
                            <div class="kpi-sub">共 {{ reconStats.initial_shots_count ?? 0 }} 张，成功拼合 {{ reconStats.reconstructed_shots_count ?? 0 }} 张</div>
                        </div>
                        <div class="kpi-card">
                            <div class="kpi-label">画面清晰度（每像素）</div>
                            <div class="kpi-val">{{ formatNumber(odmProcessingStats.average_gsd, 2, ' 厘米') }}</div>
                            <div class="kpi-sub">{{ gsdPlainTip }}</div>
                        </div>
                        <div class="kpi-card">
                            <div class="kpi-label">定位准确度（无控制点）</div>
                            <div class="kpi-val">{{ formatNumber(gpsErrors.ce90, 2, ' 米') }}</div>
                            <div class="kpi-sub">{{ gpsPlainTip }}</div>
                        </div>
                        <div class="kpi-card">
                            <div class="kpi-label">模型拼接贴合度</div>
                            <div class="kpi-val">{{ formatNumber(reconStats.reprojection_error_pixels, 2, ' 像素') }}</div>
                            <div class="kpi-sub">{{ reprojectionPlainTip }}</div>
                        </div>
                        <div class="kpi-card">
                            <div class="kpi-label">建模总耗时 / 点云数</div>
                            <div class="kpi-val">{{ formatDuration(odmProcessingStats.total_time || taskInfo.processingTime) }}</div>
                            <div class="kpi-sub">{{ pointCountValue ? `产出约 ${formatInt(pointCountValue)} 个三维点` : '仅统计稀疏特征点' }}</div>
                        </div>
                    </div>
                </section>

                <!-- 二、测区经纬度范围与已交付成果清单 -->
                <section class="report-section avoid-break">
                    <h2 class="section-title">二、测区位置范围与交付成果清单</h2>

                    <div class="two-col-tables">
                        <table class="report-table">
                            <thead>
                                <tr>
                                    <th colspan="2">测区地理位置与海拔跨度</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr>
                                    <td class="label-cell">经度范围 (东西)</td>
                                    <td>{{ geoBboxText.lonRange }}</td>
                                </tr>
                                <tr>
                                    <td class="label-cell">纬度范围 (南北)</td>
                                    <td>{{ geoBboxText.latRange }}</td>
                                </tr>
                                <tr>
                                    <td class="label-cell">模型海拔范围</td>
                                    <td>{{ geoBboxText.elevRange }}</td>
                                </tr>
                                <tr>
                                    <td class="label-cell">外业航拍时段</td>
                                    <td>{{ formatDateStr(processingStats.start_date) }} ~ {{ formatDateStr(processingStats.end_date) }}</td>
                                </tr>
                                <tr>
                                    <td class="label-cell">定位方式</td>
                                    <td>{{ geoReferenceLabel }}</td>
                                </tr>
                            </tbody>
                        </table>

                        <table class="report-table">
                            <thead>
                                <tr>
                                    <th>可交付成果类型</th>
                                    <th style="width: 96px; text-align: center;">产出状态</th>
                                    <th>主要用途</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr v-for="item in deliverableItems" :key="item.label">
                                    <td class="label-cell">{{ item.label }}</td>
                                    <td style="text-align: center;">
                                        <span class="status-pill" :class="item.ready ? 'is-ready' : 'is-none'">
                                            {{ item.ready ? '已就绪' : '未生成' }}
                                        </span>
                                    </td>
                                    <td class="note-cell">{{ item.usage }}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </section>

                <!-- 三、航拍路线图与直观成果预览 -->
                <section class="report-section avoid-break">
                    <h2 class="section-title">三、航拍路线图与成果图预览</h2>
                    <div class="visual-grid">
                        <!-- 矢量航拍机位分布图 -->
                        <div class="visual-card">
                            <div class="visual-card-header">
                                <span>航拍飞行路线与拍照点位图</span>
                                <el-radio-group
                                    v-if="chartUrls.topview && shotPlotData.points.length > 0"
                                    v-model="topviewMode"
                                    size="small"
                                    class="no-print"
                                >
                                    <el-radio-button value="vector">航迹矢量图</el-radio-button>
                                    <el-radio-button value="image">点云底图</el-radio-button>
                                </el-radio-group>
                            </div>

                            <div v-if="topviewMode === 'vector' && shotPlotData.points.length > 0" class="svg-plot-wrap">
                                <svg viewBox="0 0 460 320" class="shot-svg">
                                    <rect x="0" y="0" width="460" height="320" fill="#0f172a" rx="6" />
                                    <g stroke="rgba(148, 163, 184, 0.14)" stroke-width="1">
                                        <line v-for="gx in [90, 180, 270, 360]" :key="'gx'+gx" :x1="gx" y1="24" :x2="gx" y2="292" />
                                        <line v-for="gy in [75, 145, 215, 285]" :key="'gy'+gy" :x1="24" :y1="gy" x2="436" :y2="gy" />
                                    </g>
                                    <polygon
                                        v-if="shotPlotData.boundaryPath"
                                        :points="shotPlotData.boundaryPath"
                                        fill="rgba(16, 185, 129, 0.14)"
                                        stroke="#10b981"
                                        stroke-width="1.5"
                                        stroke-dasharray="4 3"
                                    />
                                    <polyline
                                        :points="shotPlotData.trackPolyline"
                                        fill="none"
                                        stroke="#38bdf8"
                                        stroke-width="2"
                                        stroke-linejoin="round"
                                    />
                                    <g v-for="pt in shotPlotData.points" :key="pt.filename">
                                        <circle
                                            :cx="pt.sx"
                                            :cy="pt.sy"
                                            r="4.5"
                                            fill="#f43f5e"
                                            stroke="#ffffff"
                                            stroke-width="1.2"
                                        >
                                            <title>{{ `${pt.filename}\n拍摄时间: ${pt.timeText}\n经纬度: ${pt.lon.toFixed(6)}, ${pt.lat.toFixed(6)}\n高度: ${pt.alt.toFixed(2)}米` }}</title>
                                        </circle>
                                        <text
                                            :x="pt.sx + 6"
                                            :y="pt.sy - 5"
                                            fill="#cbd5e1"
                                            font-size="9"
                                        >
                                            {{ pt.seq }}
                                        </text>
                                    </g>
                                    <g transform="translate(24, 298)">
                                        <line x1="0" y1="0" :x2="shotPlotData.scaleBarPx" y2="0" stroke="#e2e8f0" stroke-width="2" />
                                        <line x1="0" y1="-4" x2="0" y2="3" stroke="#e2e8f0" stroke-width="1.5" />
                                        <line :x1="shotPlotData.scaleBarPx" y1="-4" :x2="shotPlotData.scaleBarPx" y2="3" stroke="#e2e8f0" stroke-width="1.5" />
                                        <text :x="shotPlotData.scaleBarPx + 6" y="3" fill="#e2e8f0" font-size="10">
                                            {{ shotPlotData.scaleBarLabel }}
                                        </text>
                                    </g>
                                    <text x="436" y="20" text-anchor="end" fill="#94a3b8" font-size="10">
                                        正北 ↑ · 测区跨度约 {{ shotPlotData.spanText }}
                                    </text>
                                </svg>
                                <div class="visual-caption">
                                    蓝线按时间串出飞行顺序，红点为每次拍照点位（共 {{ shotPlotData.points.length }} 张），绿虚线为有效建模边界。
                                </div>
                            </div>
                            <div v-else-if="chartUrls.topview" class="img-preview-box">
                                <el-image :src="chartUrls.topview" :preview-src-list="[chartUrls.topview]" fit="contain" class="report-img" />
                                <div class="visual-caption">无人机航拍轨迹与地面控制点俯视图</div>
                            </div>
                            <div v-else class="visual-empty">暂无航拍机位轨迹数据</div>
                        </div>

                        <!-- 正射影像预览 -->
                        <div class="visual-card">
                            <div class="visual-card-header">
                                <span>高清二维正射俯视拼图</span>
                                <el-tag v-if="assetsInfo.orthophotoPng" size="small" type="success" effect="plain">已生成</el-tag>
                            </div>
                            <div v-if="assetsInfo.orthophotoPng" class="img-preview-box">
                                <el-image
                                    :src="assetsInfo.orthophotoPng"
                                    :preview-src-list="[assetsInfo.orthophotoPng]"
                                    fit="contain"
                                    class="report-img"
                                />
                                <div class="visual-caption">垂直俯视消除透视畸变后的高清全景底图（点击可放大）</div>
                            </div>
                            <div v-else class="visual-empty">
                                本次建模未勾选导出二维正射预览图
                            </div>
                        </div>
                    </div>

                    <!-- 重叠度与高程渲染图（带海拔色带极值） -->
                    <div v-if="chartUrls.overlap || chartUrls.dsm || chartUrls.dtm" class="visual-grid extra-visual-grid">
                        <div v-if="chartUrls.overlap" class="visual-card">
                            <div class="visual-card-header">
                                <span>照片拍摄重叠度检查图</span>
                            </div>
                            <div class="img-preview-box">
                                <el-image :src="chartUrls.overlap" :preview-src-list="[chartUrls.overlap]" fit="contain" class="report-img" />
                                <img v-if="chartUrls.overlapLegend" :src="chartUrls.overlapLegend" class="legend-strip-img" alt="重叠度图例" />
                                <div class="visual-caption">绿色区域被 4～5 张以上照片共同拍到，模型最稳；红色仅边缘 2 张覆盖</div>
                            </div>
                        </div>

                        <div v-if="chartUrls.dsm || chartUrls.dtm" class="visual-card">
                            <div class="visual-card-header">
                                <span>地形高程渲染图（高矮起伏热力图）</span>
                            </div>
                            <div class="dem-pair-box">
                                <div v-if="chartUrls.dsm" class="dem-pair-item">
                                    <el-image :src="chartUrls.dsm" :preview-src-list="[chartUrls.dsm]" fit="contain" class="report-img-sm" />
                                    <div v-if="statsInfo?.dsm_statistics" class="dem-range-text">
                                        表面海拔：{{ formatNumber(statsInfo.dsm_statistics.min, 1) }}m ~ {{ formatNumber(statsInfo.dsm_statistics.max, 1) }}m
                                    </div>
                                    <div class="visual-caption">含房屋、树木顶部高度</div>
                                </div>
                                <div v-if="chartUrls.dtm" class="dem-pair-item">
                                    <el-image :src="chartUrls.dtm" :preview-src-list="[chartUrls.dtm]" fit="contain" class="report-img-sm" />
                                    <div v-if="statsInfo?.dtm_statistics" class="dem-range-text">
                                        地面海拔：{{ formatNumber(statsInfo.dtm_statistics.min, 1) }}m ~ {{ formatNumber(statsInfo.dtm_statistics.max, 1) }}m
                                    </div>
                                    <div class="visual-caption">滤除房屋树木后的纯地面</div>
                                </div>
                            </div>
                            <div v-if="chartUrls.dsmGradient" class="dem-gradient-wrap">
                                <img :src="chartUrls.dsmGradient" class="legend-strip-img" alt="高程色带" />
                                <span class="visual-caption">颜色由蓝到红代表海拔由低到高</span>
                            </div>
                        </div>
                    </div>
                </section>

                <!-- 四、航拍照片采集与定位明细表 -->
                <section v-if="photoDetailRows.length > 0" class="report-section">
                    <h2 class="section-title">四、航拍照片采集与定位对齐明细（共 {{ photoDetailRows.length }} 张）</h2>
                    <div class="photo-table-scroll">
                        <table class="report-table compact-table photo-detail-table">
                            <thead>
                                <tr>
                                    <th style="width: 44px; text-align: center;">序号</th>
                                    <th>照片文件名</th>
                                    <th>拍摄时间</th>
                                    <th>原始定位 (经度, 纬度)</th>
                                    <th style="width: 78px;">航高</th>
                                    <th style="width: 112px;">分辨率 / 感光度</th>
                                    <th style="width: 82px; text-align: center;">拼图状态</th>
                                    <th style="width: 90px; text-align: right;">定位纠偏</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr v-for="photo in photoDetailRows" :key="photo.filename">
                                    <td style="text-align: center;">{{ photo.seq }}</td>
                                    <td class="mono-cell">{{ photo.filename }}</td>
                                    <td>{{ photo.timeText }}</td>
                                    <td class="mono-cell">{{ photo.coordText }}</td>
                                    <td>{{ photo.altText }}</td>
                                    <td>{{ photo.cameraMetaText }}</td>
                                    <td style="text-align: center;">
                                        <span class="status-pill" :class="photo.aligned ? 'is-ready' : 'is-warn'">
                                            {{ photo.aligned ? '已对齐' : '未入网' }}
                                        </span>
                                    </td>
                                    <td style="text-align: right;">{{ photo.shiftText }}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </section>

                <!-- 五、专业测绘技术附表（默认折叠/可开关，打印按需包含） -->
                <template v-if="showTechnicalDetails && statsInfo">
                    <section class="report-section avoid-break">
                        <h2 class="section-title">五、专业测绘精度与空三技术附表</h2>

                        <div class="two-col-tables">
                            <table class="report-table">
                                <thead>
                                    <tr>
                                        <th>卫星定位 (GPS) 残差</th>
                                        <th>均值 (米)</th>
                                        <th>标准差 (米)</th>
                                        <th>均方根误差 (米)</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr>
                                        <td class="label-cell">X 方向 (东西)</td>
                                        <td>{{ formatNumber(gpsErrors.mean?.x, 3) }}</td>
                                        <td>{{ formatNumber(gpsErrors.std?.x, 3) }}</td>
                                        <td>{{ formatNumber(gpsErrors.error?.x, 3) }}</td>
                                    </tr>
                                    <tr>
                                        <td class="label-cell">Y 方向 (南北)</td>
                                        <td>{{ formatNumber(gpsErrors.mean?.y, 3) }}</td>
                                        <td>{{ formatNumber(gpsErrors.std?.y, 3) }}</td>
                                        <td>{{ formatNumber(gpsErrors.error?.y, 3) }}</td>
                                    </tr>
                                    <tr>
                                        <td class="label-cell">Z 方向 (高程)</td>
                                        <td>{{ formatNumber(gpsErrors.mean?.z, 3) }}</td>
                                        <td>{{ formatNumber(gpsErrors.std?.z, 3) }}</td>
                                        <td>{{ formatNumber(gpsErrors.error?.z, 3) }}</td>
                                    </tr>
                                    <tr class="summary-row">
                                        <td class="label-cell">综合误差</td>
                                        <td colspan="2">平面 90% 置信 {{ formatNumber(gpsErrors.ce90, 3, ' 米') }} / 高程 {{ formatNumber(gpsErrors.le90, 3, ' 米') }}</td>
                                        <td><strong>{{ formatNumber(gpsErrors.average_error, 3) }}</strong></td>
                                    </tr>
                                </tbody>
                            </table>

                            <table class="report-table">
                                <thead>
                                    <tr>
                                        <th>三维内部平差残差</th>
                                        <th>均值 (米)</th>
                                        <th>标准差 (米)</th>
                                        <th>均方根误差 (米)</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr>
                                        <td class="label-cell">X 方向 (东西)</td>
                                        <td>{{ formatNumber(threeDErrors.mean?.x, 3) }}</td>
                                        <td>{{ formatNumber(threeDErrors.std?.x, 3) }}</td>
                                        <td>{{ formatNumber(threeDErrors.error?.x, 3) }}</td>
                                    </tr>
                                    <tr>
                                        <td class="label-cell">Y 方向 (南北)</td>
                                        <td>{{ formatNumber(threeDErrors.mean?.y, 3) }}</td>
                                        <td>{{ formatNumber(threeDErrors.std?.y, 3) }}</td>
                                        <td>{{ formatNumber(threeDErrors.error?.y, 3) }}</td>
                                    </tr>
                                    <tr>
                                        <td class="label-cell">Z 方向 (高程)</td>
                                        <td>{{ formatNumber(threeDErrors.mean?.z, 3) }}</td>
                                        <td>{{ formatNumber(threeDErrors.std?.z, 3) }}</td>
                                        <td>{{ formatNumber(threeDErrors.error?.z, 3) }}</td>
                                    </tr>
                                    <tr class="summary-row">
                                        <td class="label-cell">综合误差</td>
                                        <td colspan="2">相对水平 {{ formatNumber(threeDErrors.ce90, 3, ' 米') }} / 垂直 {{ formatNumber(threeDErrors.le90, 3, ' 米') }}</td>
                                        <td><strong>{{ formatNumber(threeDErrors.average_error, 3) }}</strong></td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>

                        <!-- 特征点提取与入网统计全表（Min/Max/Mean/Median） -->
                        <table class="report-table mt-12">
                            <thead>
                                <tr>
                                    <th>单张照片特征点统计</th>
                                    <th>最小值</th>
                                    <th>最大值</th>
                                    <th>平均值</th>
                                    <th>中位数</th>
                                    <th>通俗解释</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr>
                                    <td class="label-cell">每图识别特征点数</td>
                                    <td>{{ formatInt(detectedFeatures.min) }}</td>
                                    <td>{{ formatInt(detectedFeatures.max) }}</td>
                                    <td>{{ formatInt(detectedFeatures.mean) }}</td>
                                    <td>{{ formatInt(detectedFeatures.median) }}</td>
                                    <td class="note-cell">从照片里找到的角点/纹理特征数量</td>
                                </tr>
                                <tr>
                                    <td class="label-cell">成功入网特征点数</td>
                                    <td>{{ formatInt(reconstructedFeatures.min) }}</td>
                                    <td>{{ formatInt(reconstructedFeatures.max) }}</td>
                                    <td>{{ formatInt(reconstructedFeatures.mean) }}</td>
                                    <td>{{ formatInt(reconstructedFeatures.median) }}</td>
                                    <td class="note-cell">在多张图间匹配成功、用于算三维的点</td>
                                </tr>
                            </tbody>
                        </table>

                        <!-- 空三各阶段耗时分布 -->
                        <div v-if="sfmStageBars.length > 0" class="stage-timing-box">
                            <div class="sub-block-title">空三阶段耗时占比（空三共 {{ formatNumber(stepsTimes['Total Time'], 2, ' 秒') }}）</div>
                            <div class="stage-bar-track">
                                <div
                                    v-for="bar in sfmStageBars"
                                    :key="bar.key"
                                    class="stage-bar-segment"
                                    :style="{ width: `${bar.percent}%`, backgroundColor: bar.color }"
                                    :title="`${bar.label}: ${bar.seconds.toFixed(2)}秒 (${bar.percent.toFixed(1)}%)`"
                                />
                            </div>
                            <div class="stage-legend-list">
                                <span v-for="bar in sfmStageBars" :key="bar.key" class="stage-legend-item">
                                    <i class="legend-dot" :style="{ backgroundColor: bar.color }" />
                                    {{ bar.label }}：{{ bar.seconds.toFixed(2) }} 秒（{{ bar.percent.toFixed(1) }}%）
                                </span>
                            </div>
                        </div>

                        <!-- 残差与轨迹分布图 -->
                        <div class="histogram-grid mt-12">
                            <div class="hist-card">
                                <div class="hist-title">像素重投影残差分布（越靠左越精准）</div>
                                <svg v-if="pixelHistBars.length > 0" viewBox="0 0 360 155" class="hist-svg">
                                    <line x1="34" y1="126" x2="348" y2="126" stroke="#cbd5e1" stroke-width="1" />
                                    <line x1="34" y1="14" x2="34" y2="126" stroke="#cbd5e1" stroke-width="1" />
                                    <text x="30" y="20" text-anchor="end" fill="#64748b" font-size="9">{{ pixelHistMax }}</text>
                                    <text x="30" y="126" text-anchor="end" fill="#64748b" font-size="9">0</text>
                                    <rect
                                        v-for="(bar, idx) in pixelHistBars"
                                        :key="'px'+idx"
                                        :x="bar.x"
                                        :y="bar.y"
                                        :width="bar.w"
                                        :height="bar.h"
                                        :fill="bar.color"
                                        rx="1"
                                    >
                                        <title>{{ `区间 ${bar.rangeLabel} 像素: ${bar.count} 次观测` }}</title>
                                    </rect>
                                    <text x="34" y="142" fill="#64748b" font-size="9">{{ pixelHistRange.min }}</text>
                                    <text x="190" y="142" text-anchor="middle" fill="#64748b" font-size="9">重投影误差 (像素)</text>
                                    <text x="348" y="142" text-anchor="end" fill="#64748b" font-size="9">{{ pixelHistRange.max }}</text>
                                </svg>
                                <div v-else class="visual-empty">无残差分布数据</div>
                            </div>

                            <div class="hist-card">
                                <div class="hist-title">同一点被多张照片拍到的次数分布</div>
                                <svg v-if="trackLengthBars.length > 0" viewBox="0 0 360 155" class="hist-svg">
                                    <line x1="38" y1="126" x2="348" y2="126" stroke="#cbd5e1" stroke-width="1" />
                                    <line x1="38" y1="14" x2="38" y2="126" stroke="#cbd5e1" stroke-width="1" />
                                    <text x="34" y="20" text-anchor="end" fill="#64748b" font-size="9">{{ trackLengthMax }}</text>
                                    <text x="34" y="126" text-anchor="end" fill="#64748b" font-size="9">0</text>
                                    <g v-for="bar in trackLengthBars" :key="'tl'+bar.len">
                                        <rect
                                            :x="bar.x"
                                            :y="bar.y"
                                            :width="bar.w"
                                            :height="bar.h"
                                            fill="#3b82f6"
                                            rx="2"
                                        >
                                            <title>{{ `被 ${bar.len} 张照片共同观测: ${bar.count} 个特征点` }}</title>
                                        </rect>
                                        <text :x="bar.cx" :y="bar.y - 4" text-anchor="middle" fill="#334155" font-size="9">
                                            {{ bar.count }}
                                        </text>
                                        <text :x="bar.cx" y="140" text-anchor="middle" fill="#64748b" font-size="9">
                                            {{ bar.len }}张
                                        </text>
                                    </g>
                                </svg>
                                <div v-else class="visual-empty">无轨迹长度数据</div>
                            </div>
                        </div>

                        <!-- 相机镜头自检校正对照 -->
                        <div v-if="cameraModelRows.length > 0" class="camera-block mt-12">
                            <div class="camera-name-title">
                                相机镜头自动去畸变校正对比（软件自动修正广角镜头边缘拉伸）：<code>{{ cameraModelRows[0].name }}</code>
                            </div>
                            <table class="report-table">
                                <thead>
                                    <tr>
                                        <th>阶段</th>
                                        <th>焦距比</th>
                                        <th>中心偏移 X</th>
                                        <th>中心偏移 Y</th>
                                        <th>径向畸变 k1</th>
                                        <th>径向畸变 k2</th>
                                        <th>径向畸变 k3</th>
                                        <th>切向畸变 p1</th>
                                        <th>切向畸变 p2</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr>
                                        <td class="label-cell">初始出厂参数</td>
                                        <td>{{ formatNumber(cameraModelRows[0].initial?.focal, 4) }}</td>
                                        <td>{{ formatNumber(cameraModelRows[0].initial?.cx, 5) }}</td>
                                        <td>{{ formatNumber(cameraModelRows[0].initial?.cy, 5) }}</td>
                                        <td>{{ formatNumber(cameraModelRows[0].initial?.k1, 5) }}</td>
                                        <td>{{ formatNumber(cameraModelRows[0].initial?.k2, 5) }}</td>
                                        <td>{{ formatNumber(cameraModelRows[0].initial?.k3, 5) }}</td>
                                        <td>{{ formatNumber(cameraModelRows[0].initial?.p1, 5) }}</td>
                                        <td>{{ formatNumber(cameraModelRows[0].initial?.p2, 5) }}</td>
                                    </tr>
                                    <tr class="summary-row">
                                        <td class="label-cell">平差修正后</td>
                                        <td>{{ formatNumber(cameraModelRows[0].optimized?.focal, 4) }}</td>
                                        <td>{{ formatNumber(cameraModelRows[0].optimized?.cx, 5) }}</td>
                                        <td>{{ formatNumber(cameraModelRows[0].optimized?.cy, 5) }}</td>
                                        <td>{{ formatNumber(cameraModelRows[0].optimized?.k1, 5) }}</td>
                                        <td>{{ formatNumber(cameraModelRows[0].optimized?.k2, 5) }}</td>
                                        <td>{{ formatNumber(cameraModelRows[0].optimized?.k3, 5) }}</td>
                                        <td>{{ formatNumber(cameraModelRows[0].optimized?.p1, 5) }}</td>
                                        <td>{{ formatNumber(cameraModelRows[0].optimized?.p2, 5) }}</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>

                        <!-- 引擎归档诊断图 -->
                        <div v-if="hasExtraDiagnosisCharts" class="diagnosis-gallery">
                            <div v-if="chartUrls.matchgraph" class="diag-item">
                                <div class="diag-label">照片互拍连接拓扑图</div>
                                <el-image :src="chartUrls.matchgraph" :preview-src-list="[chartUrls.matchgraph]" fit="contain" class="diag-img" />
                            </div>
                            <div v-if="chartUrls.heatmaps?.length" class="diag-item">
                                <div class="diag-label">画面特征点分布热力图</div>
                                <el-image :src="chartUrls.heatmaps[0]" :preview-src-list="chartUrls.heatmaps" fit="contain" class="diag-img" />
                            </div>
                            <div v-if="chartUrls.residuals?.length" class="diag-item">
                                <div class="diag-label">镜头残差方向网格图</div>
                                <el-image :src="chartUrls.residuals[0]" :preview-src-list="chartUrls.residuals" fit="contain" class="diag-img" />
                            </div>
                        </div>

                        <!-- 引擎参数快照 -->
                        <div v-if="taskOptionPairs.length > 0" class="mt-12">
                            <div class="sub-block-title">本次建模引擎参数配置</div>
                            <div class="options-tag-grid">
                                <div v-for="opt in taskOptionPairs" :key="opt.key" class="opt-pill">
                                    <span class="opt-k">{{ opt.key }}</span>
                                    <span class="opt-v">{{ opt.value }}</span>
                                </div>
                            </div>
                        </div>
                    </section>
                </template>

                <!-- 六、验收签字栏 -->
                <section class="report-section avoid-break signoff-section">
                    <h2 class="section-title">质量验收确认</h2>
                    <table class="report-table">
                        <tbody>
                            <tr>
                                <td class="label-cell">验收意见</td>
                                <td colspan="3" class="signoff-checks">
                                    <span>□ 成果完整、精度达标，同意归档验收</span>
                                    <span>□ 局部需复核或建议补拍重飞</span>
                                </td>
                            </tr>
                            <tr>
                                <td class="label-cell">作业员 / 上传人</td>
                                <td style="height: 36px;"></td>
                                <td class="label-cell">质量复核人</td>
                                <td></td>
                            </tr>
                            <tr>
                                <td class="label-cell">审核备注</td>
                                <td></td>
                                <td class="label-cell">验收日期</td>
                                <td>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;年&nbsp;&nbsp;&nbsp;&nbsp;月&nbsp;&nbsp;&nbsp;&nbsp;日</td>
                            </tr>
                        </tbody>
                    </table>
                </section>

                <!-- 报告页脚 -->
                <footer class="paper-footer">
                    <span>无人机实景三维自动化建模平台 · 中文质检报告</span>
                    <span>任务编号：{{ taskInfo.id }}</span>
                </footer>
            </article>
        </main>
    </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ArrowLeft, Refresh, Printer } from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus';
import { getReconstructionReport, getReconstructionEngineOptions } from '@/api/reconstruction';

const route = useRoute();
const router = useRouter();

const loading = ref(false);
const errorMsg = ref('');
const reportData = ref(null);
const topviewMode = ref('vector');
const showTechnicalDetails = ref(true);
const optionLabelMap = ref({});

const taskInfo = computed(() => reportData.value?.task || {});
const projSummary = computed(() => reportData.value?.projSummary || '');
const statsInfo = computed(() => reportData.value?.stats || null);
const assetsInfo = computed(() => reportData.value?.assets || {});
const chartUrls = computed(() => assetsInfo.value?.charts || {});

const processingStats = computed(() => statsInfo.value?.processing_statistics || {});
const stepsTimes = computed(() => processingStats.value?.steps_times || {});
const odmProcessingStats = computed(() => statsInfo.value?.odm_processing_statistics || {});
const featuresStats = computed(() => statsInfo.value?.features_statistics || {});
const detectedFeatures = computed(() => featuresStats.value?.detected_features || {});
const reconstructedFeatures = computed(() => featuresStats.value?.reconstructed_features || {});
const reconStats = computed(() => statsInfo.value?.reconstruction_statistics || {});
const gpsErrors = computed(() => statsInfo.value?.gps_errors || {});
const threeDErrors = computed(() => statsInfo.value?.['3d_errors'] || {});
const pointCloudStats = computed(() => statsInfo.value?.point_cloud_statistics || {});

const pointCountValue = computed(() => {
    const statList = pointCloudStats.value?.stats?.statistic;
    if (Array.isArray(statList) && statList[0]?.count !== undefined) {
        return statList[0].count;
    }
    return reconStats.value?.reconstructed_points_count ?? null;
});

const shotRatioText = computed(() => {
    const total = reconStats.value?.initial_shots_count;
    const ok = reconStats.value?.reconstructed_shots_count;
    if (!total) return '--';
    return `${((ok / total) * 100).toFixed(1)}%`;
});

const areaFootballMetaphor = computed(() => {
    const area = Number(processingStats.value?.area || 0);
    if (!area) return '按航拍覆盖范围计算';
    const fields = area / 7140;
    if (fields >= 0.3) return `约相当于 ${fields.toFixed(1)} 个标准足球场`;
    return `约 ${(area / 1e6).toFixed(5)} 平方公里`;
});

const gsdPlainTip = computed(() => {
    const gsd = Number(odmProcessingStats.value?.average_gsd || 0);
    if (!gsd) return '数值越小，地面细节越清楚';
    if (gsd <= 2.5) return '超清级别，标线/井盖/裂纹清晰可见';
    if (gsd <= 5) return '高清级别，建筑轮廓与地物明确';
    return '常规普查精度，适合大范围宏观查看';
});

const gpsPlainTip = computed(() => {
    const ce90 = Number(gpsErrors.value?.ce90 || 0);
    if (!ce90) return '未使用地面控制点时的卫星误差';
    if (ce90 <= 0.2) return '厘米级定位（疑似带 RTK 高精定位）';
    if (ce90 <= 2.0) return '普通民用无人机正常卫星精度水平';
    return '卫星信号波动较大，局部可能略微漂移';
});

const reprojectionPlainTip = computed(() => {
    const px = Number(reconStats.value?.reprojection_error_pixels || 0);
    if (!px) return '照片之间拼接点重合的误差程度';
    if (px <= 1.8) return '接缝贴合极紧，三维边缘基本不发虚';
    if (px <= 3.0) return '拼接良好，整体建模形态正常';
    return '偏差偏大，部分边缘可能出现轻微重影';
});

const geoReferenceLabel = computed(() => {
    const hasGcp = reconStats.value?.has_gcp;
    const hasGps = reconStats.value?.has_gps;
    if (hasGcp && hasGps) return '地面控制点 + 无人机卫星定位联合校准';
    if (hasGcp) return '地面控制点 (GCP) 校准';
    if (hasGps) return '无人机自带卫星定位 (GPS) 自动校准';
    return '无地理定位（仅相对坐标）';
});

const qualityAssessment = computed(() => {
    if (!statsInfo.value) {
        return { level: 'warn', label: '待核查', shortTip: '缺少统计文件' };
    }
    const totalShots = reconStats.value?.initial_shots_count || 0;
    const okShots = reconStats.value?.reconstructed_shots_count || 0;
    const alignRate = totalShots > 0 ? okShots / totalShots : 0;
    const pxErr = reconStats.value?.reprojection_error_pixels ?? 99;

    if (alignRate >= 0.95 && pxErr <= 2.0) {
        return { level: 'excellent', label: '优秀', shortTip: `全部拼合 (${(alignRate * 100).toFixed(0)}%) · 误差小` };
    }
    if (alignRate >= 0.8 && pxErr <= 3.5) {
        return { level: 'good', label: '合格', shortTip: `对齐率 ${(alignRate * 100).toFixed(0)}% · 可正常使用` };
    }
    return { level: 'warn', label: '需复核', shortTip: `仅对齐 ${(alignRate * 100).toFixed(0)}%，建议检查重叠` };
});

const plainConclusionText = computed(() => {
    if (!statsInfo.value) return '';
    const total = reconStats.value?.initial_shots_count ?? 0;
    const ok = reconStats.value?.reconstructed_shots_count ?? 0;
    const areaText = formatArea(processingStats.value?.area);
    const gsd = Number(odmProcessingStats.value?.average_gsd || 0);
    const ce90 = Number(gpsErrors.value?.ce90 || 0);
    const px = Number(reconStats.value?.reprojection_error_pixels || 0);

    const alignPart =
        ok === total && total > 0
            ? `本次共采集 ${total} 张航拍照片，100% 全部成功拼接入网，没有漏拍或断层。`
            : `本次共采集 ${total} 张照片，成功拼接 ${ok} 张（${shotRatioText.value}）${ok < total ? '，未入网照片建议核查是否过于模糊或偏离航线' : ''}。`;

    const clarityPart = gsd
        ? `建模覆盖面积约 ${areaText}，地面清晰度达到每像素 ${gsd.toFixed(2)} 厘米。`
        : `建模覆盖面积约 ${areaText}。`;

    const accuracyPart = ce90
        ? `绝对地理位置（90% 点位）偏差在 ${ce90.toFixed(2)} 米以内，内部拼接贴合平均偏差 ${px.toFixed(2)} 像素，`
        : `模型内部拼接贴合平均偏差 ${px.toFixed(2)} 像素，`;

    const verdict =
        qualityAssessment.value.level === 'excellent'
            ? '整体成果质量优良，可直接用于三维场景漫游、空间量算及项目验收归档。'
            : qualityAssessment.value.level === 'good'
              ? '整体成果质量合格，可满足日常巡检查看与常规测绘展示需求。'
              : '建议检查外业航片重叠度或飞行高度是否均匀，必要时可补拍重跑。';

    return `${alignPart}${clarityPart}${accuracyPart}${verdict}`;
});

const geoBboxText = computed(() => {
    const bbox = pointCloudStats.value?.stats?.bbox?.EPSG4326?.bbox || pointCloudStats.value?.stats?.bbox?.['EPSG:4326']?.bbox;
    if (!bbox) {
        return {
            lonRange: '--',
            latRange: '--',
            elevRange: '--',
        };
    }
    const minZ = Number(bbox.minz);
    const maxZ = Number(bbox.maxz);
    const diff = Number.isFinite(minZ) && Number.isFinite(maxZ) ? `（高差 ${(maxZ - minZ).toFixed(1)} 米）` : '';
    return {
        lonRange: `${Number(bbox.minx).toFixed(6)}° ~ ${Number(bbox.maxx).toFixed(6)}°`,
        latRange: `${Number(bbox.miny).toFixed(6)}° ~ ${Number(bbox.maxy).toFixed(6)}°`,
        elevRange: `${minZ.toFixed(1)} 米 ~ ${maxZ.toFixed(1)} 米 ${diff}`,
    };
});

const deliverableItems = computed(() => {
    const a = assetsInfo.value || {};
    return [
        { label: '实景三维倾斜模型 (3D Tiles)', ready: Boolean(a.hasModelTiles), usage: 'Cesium 网页端流畅三维漫游、空间量测' },
        { label: '三维点云模型 (3D Tiles)', ready: Boolean(a.hasPointcloudTiles), usage: '查看三维密点结构与高程起伏' },
        { label: '单体带纹理模型 (GLB)', ready: Boolean(a.hasGlb), usage: '导入第三方三维软件或大屏单体展示' },
        { label: '高清二维正射大图 (PNG / TIF)', ready: Boolean(a.orthophotoPng || a.orthophotoTif), usage: '无变形高清航拍俯视全景底图' },
        { label: '数字表面模型 (DSM)', ready: Boolean(a.hasDsm), usage: '测算屋顶、树木、堆体等地表物体高度' },
        { label: '数字地形模型 (DTM)', ready: Boolean(a.hasDtm), usage: '分析纯裸地高程变化与土方估算' },
    ];
});

const sfmStageBars = computed(() => {
    const st = stepsTimes.value;
    const total = Number(st['Total Time'] || 0);
    if (!total) return [];
    const defs = [
        { key: 'Feature Extraction', label: '特征提取', color: '#3b82f6' },
        { key: 'Features Matching', label: '特征匹配', color: '#10b981' },
        { key: 'Tracks Merging', label: '轨迹合并', color: '#f59e0b' },
        { key: 'Reconstruction', label: '空三解算', color: '#8b5cf6' },
    ];
    return defs
        .map((d) => {
            const sec = Number(st[d.key] || 0);
            return {
                ...d,
                seconds: sec,
                percent: Math.max(0, (sec / total) * 100),
            };
        })
        .filter((d) => d.seconds > 0);
});

const haversineMeters = (lon1, lat1, lon2, lat2) => {
    if (![lon1, lat1, lon2, lat2].every((v) => Number.isFinite(v))) return null;
    const R = 6371000;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

const formatUtcMs = (ms) => {
    if (!ms) return '--';
    const d = new Date(Number(ms));
    if (Number.isNaN(d.getTime())) return '--';
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
};

/** 结合 images.json 与 shots.geojson 生成每张航片实用明细 */
const photoDetailRows = computed(() => {
    const imgs = Array.isArray(reportData.value?.images) ? reportData.value.images : [];
    const shotFeatures = Array.isArray(reportData.value?.shots?.features) ? reportData.value.shots.features : [];
    const shotMap = new Map();
    shotFeatures.forEach((f) => {
        const fname = f?.properties?.filename;
        if (fname) shotMap.set(fname, f);
    });

    const sourceList =
        imgs.length > 0
            ? [...imgs].sort((a, b) => (Number(a.utc_time || 0) - Number(b.utc_time || 0)) || String(a.filename).localeCompare(String(b.filename)))
            : shotFeatures.map((f) => ({
                  filename: f?.properties?.filename,
                  longitude: f?.geometry?.coordinates?.[0],
                  latitude: f?.geometry?.coordinates?.[1],
                  altitude: f?.geometry?.coordinates?.[2],
                  utc_time: f?.properties?.capture_time ? f.properties.capture_time * 1000 : null,
                  width: f?.properties?.width,
                  height: f?.properties?.height,
              }));

    return sourceList.map((img, idx) => {
        const fname = img.filename || `照片_${idx + 1}`;
        const shot = shotMap.get(fname);
        const sCoords = shot?.geometry?.coordinates;
        const lon = Number(img.longitude ?? sCoords?.[0]);
        const lat = Number(img.latitude ?? sCoords?.[1]);
        const alt = Number(img.altitude ?? sCoords?.[2]);
        const shift = shot && sCoords && Number.isFinite(img.longitude) && Number.isFinite(img.latitude)
            ? haversineMeters(Number(img.longitude), Number(img.latitude), Number(sCoords[0]), Number(sCoords[1]))
            : null;

        return {
            seq: idx + 1,
            filename: fname,
            timeText: formatUtcMs(img.utc_time),
            coordText: Number.isFinite(lon) && Number.isFinite(lat) ? `${lon.toFixed(6)}, ${lat.toFixed(6)}` : '--',
            altText: Number.isFinite(alt) ? `${alt.toFixed(1)} 米` : '--',
            cameraMetaText:
                img.width && img.height
                    ? `${img.width}×${img.height}${img.iso_speed ? ` · ISO${img.iso_speed}` : ''}`
                    : '--',
            aligned: Boolean(shot),
            shiftText: shift !== null ? `${shift.toFixed(2)} 米` : '--',
        };
    });
});

/** 将 shots.geojson 与 bounds.geojson 投影到局部平面坐标用于 SVG 绘制 */
const shotPlotData = computed(() => {
    const features = reportData.value?.shots?.features;
    if (!Array.isArray(features) || features.length === 0) {
        return { points: [], trackPolyline: '', boundaryPath: '', scaleBarPx: 60, scaleBarLabel: '', spanText: '' };
    }

    const sorted = [...features]
        .map((f, idx) => {
            const coords = f?.geometry?.coordinates || [];
            const props = f?.properties || {};
            return {
                idx,
                filename: props.filename || `照片_${idx + 1}`,
                captureTime: Number(props.capture_time || 0),
                lon: Number(coords[0]),
                lat: Number(coords[1]),
                alt: Number(coords[2] || 0),
            };
        })
        .filter((p) => Number.isFinite(p.lon) && Number.isFinite(p.lat));

    if (sorted.length === 0) {
        return { points: [], trackPolyline: '', boundaryPath: '', scaleBarPx: 60, scaleBarLabel: '', spanText: '' };
    }

    sorted.sort((a, b) => (a.captureTime && b.captureTime ? a.captureTime - b.captureTime : a.filename.localeCompare(b.filename)));

    const meanLat = sorted.reduce((s, p) => s + p.lat, 0) / sorted.length;
    const meanLon = sorted.reduce((s, p) => s + p.lon, 0) / sorted.length;
    const mPerDegLat = 111320;
    const mPerDegLon = 111320 * Math.cos((meanLat * Math.PI) / 180);

    const metricPts = sorted.map((p, i) => ({
        ...p,
        seq: i + 1,
        mx: (p.lon - meanLon) * mPerDegLon,
        my: (p.lat - meanLat) * mPerDegLat,
        timeText: p.captureTime ? new Date(p.captureTime * 1000).toLocaleString() : '--',
    }));

    const xs = metricPts.map((p) => p.mx);
    const ys = metricPts.map((p) => p.my);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const spanX = Math.max(maxX - minX, 1);
    const spanY = Math.max(maxY - minY, 1);

    const padX = 46;
    const padY = 40;
    const drawW = 460 - padX * 2;
    const drawH = 320 - padY * 2;
    const scale = Math.min(drawW / spanX, drawH / spanY);
    const offsetX = padX + (drawW - spanX * scale) / 2;
    const offsetY = padY + (drawH - spanY * scale) / 2;

    const toSvg = (mx, my) => ({
        sx: offsetX + (mx - minX) * scale,
        sy: offsetY + (maxY - my) * scale,
    });

    const points = metricPts.map((p) => ({
        ...p,
        ...toSvg(p.mx, p.my),
    }));

    const trackPolyline = points.map((p) => `${p.sx.toFixed(1)},${p.sy.toFixed(1)}`).join(' ');

    let boundaryPath = '';
    const boundRing = reportData.value?.bounds?.features?.[0]?.geometry?.coordinates?.[0];
    const firstTrans = sorted[0] && features.find((f) => f?.properties?.filename === sorted[0].filename)?.properties?.translation;
    if (Array.isArray(boundRing) && boundRing.length > 2 && Array.isArray(firstTrans) && firstTrans.length >= 2) {
        const refShot = metricPts[0];
        const utmOffsetX = firstTrans[0] - refShot.mx;
        const utmOffsetY = firstTrans[1] - refShot.my;
        boundaryPath = boundRing
            .map((c) => {
                const { sx, sy } = toSvg(Number(c[0]) - utmOffsetX, Number(c[1]) - utmOffsetY);
                return `${sx.toFixed(1)},${sy.toFixed(1)}`;
            })
            .join(' ');
    }

    const niceMeters = [5, 10, 20, 30, 50, 100, 200, 500, 1000];
    const targetMeters = niceMeters.find((m) => m * scale >= 45) || Math.max(10, Math.round(spanX * 0.25));
    const scaleBarPx = Math.min(120, Math.max(30, targetMeters * scale));

    return {
        points,
        trackPolyline,
        boundaryPath,
        scaleBarPx,
        scaleBarLabel: `${targetMeters} 米`,
        spanText: `${Math.round(spanX)}米 × ${Math.round(spanY)}米`,
    };
});

/** 像素重投影残差直方图 */
const pixelHistInfo = computed(() => {
    const raw = reconStats.value?.reprojection_histogram_pixels;
    if (!Array.isArray(raw) || raw.length < 2 || !Array.isArray(raw[0]) || raw[0].length === 0) {
        return { bars: [], maxCount: 0, minVal: '0', maxVal: '0' };
    }
    const counts = raw[0].map((v) => Number(v || 0));
    const edges = raw[1].map((v) => Number(v || 0));
    const maxCount = Math.max(...counts, 1);
    const n = counts.length;
    const plotW = 308;
    const plotH = 108;
    const stepW = plotW / n;

    const bars = counts.map((count, i) => {
        const h = (count / maxCount) * plotH;
        const ratio = i / Math.max(n - 1, 1);
        const color = ratio < 0.35 ? '#10b981' : ratio < 0.7 ? '#f59e0b' : '#ef4444';
        const leftEdge = edges[i] !== undefined ? edges[i].toFixed(2) : String(i);
        const rightEdge = edges[i + 1] !== undefined ? edges[i + 1].toFixed(2) : leftEdge;
        return {
            x: 38 + i * stepW,
            y: 126 - h,
            w: Math.max(2, stepW - 1.5),
            h,
            count: Math.round(count),
            color,
            rangeLabel: `${leftEdge}~${rightEdge}`,
        };
    });

    return {
        bars,
        maxCount: Math.round(maxCount),
        minVal: (edges[0] ?? 0).toFixed(2),
        maxVal: (edges[edges.length - 1] ?? 0).toFixed(2),
    };
});

const pixelHistBars = computed(() => pixelHistInfo.value.bars);
const pixelHistMax = computed(() => pixelHistInfo.value.maxCount);
const pixelHistRange = computed(() => ({
    min: pixelHistInfo.value.minVal,
    max: pixelHistInfo.value.maxVal,
}));

/** 特征轨迹长度直方图 */
const trackLengthInfo = computed(() => {
    const hist = reconStats.value?.histogram_track_length;
    if (!hist || typeof hist !== 'object') {
        return { bars: [], maxCount: 0 };
    }
    const entries = Object.entries(hist)
        .map(([len, count]) => ({ len: Number(len), count: Number(count || 0) }))
        .sort((a, b) => a.len - b.len);
    if (entries.length === 0) return { bars: [], maxCount: 0 };

    const maxCount = Math.max(...entries.map((e) => e.count), 1);
    const plotW = 300;
    const plotH = 100;
    const slotW = plotW / entries.length;
    const barW = Math.min(34, Math.max(12, slotW * 0.58));

    const bars = entries.map((e, i) => {
        const h = (e.count / maxCount) * plotH;
        const cx = 44 + i * slotW + slotW / 2;
        return {
            ...e,
            x: cx - barW / 2,
            y: 126 - h,
            w: barW,
            h,
            cx,
        };
    });

    return { bars, maxCount };
});

const trackLengthBars = computed(() => trackLengthInfo.value.bars);
const trackLengthMax = computed(() => trackLengthInfo.value.maxCount);

const hasExtraDiagnosisCharts = computed(() => {
    return Boolean(
        chartUrls.value.matchgraph ||
            (chartUrls.value.heatmaps && chartUrls.value.heatmaps.length > 0) ||
            (chartUrls.value.residuals && chartUrls.value.residuals.length > 0)
    );
});

const cameraModelRows = computed(() => {
    const errs = statsInfo.value?.camera_errors || {};
    return Object.entries(errs).map(([name, val]) => ({
        name,
        initial: val?.initial_values || {},
        optimized: val?.optimized_values || {},
    }));
});

const taskOptionPairs = computed(() => {
    const opts = taskInfo.value?.options || {};
    const odmOpts = opts.odmOptions || {};
    const merged = {
        quality: opts.quality || 'low',
        withDem: Boolean(opts.withDem),
        ...odmOpts,
    };
    const extraLabelMap = {
        quality: '基础建模精度档位',
        withDem: '生成数字高程 (DSM/DTM)',
    };
    return Object.entries(merged).map(([key, value]) => ({
        key: optionLabelMap.value[key] || extraLabelMap[key] || key,
        value: typeof value === 'boolean' ? (value ? '开启' : '关闭') : String(value),
    }));
});

const formatNumber = (val, digits = 2, suffix = '') => {
    if (val === undefined || val === null || Number.isNaN(Number(val))) return '--';
    return `${Number(val).toFixed(digits)}${suffix}`;
};

const formatInt = (val) => {
    if (val === undefined || val === null || Number.isNaN(Number(val))) return '--';
    return Math.round(Number(val)).toLocaleString('zh-CN');
};

const formatArea = (sqm) => {
    if (sqm === undefined || sqm === null || Number.isNaN(Number(sqm))) return '--';
    const num = Number(sqm);
    if (num >= 10000) return `${(num / 10000).toFixed(2)} 公顷`;
    return `${Math.round(num).toLocaleString('zh-CN')} 平方米`;
};

const formatDateStr = (raw) => {
    if (!raw) return '--';
    return String(raw).replace(' at ', ' ');
};

const formatDuration = (sec, fallback) => {
    if (sec === undefined || sec === null) return fallback || '--';
    const total = Math.round(Number(sec));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h > 0) return `${h}小时 ${m}分 ${s}秒`;
    if (m > 0) return `${m}分 ${s}秒`;
    return `${s}秒`;
};

const resolveStaticUrl = (url) => {
    if (!url) return '';
    return url.startsWith('http') ? url : `http://127.0.0.1:3001${url}`;
};

const fetchReportData = async () => {
    const id = route.query.id;
    if (!id) {
        errorMsg.value = '缺少任务编号参数，无法加载质检报告';
        return;
    }
    loading.value = true;
    errorMsg.value = '';
    try {
        const [res, optRes] = await Promise.all([
            getReconstructionReport(id),
            getReconstructionEngineOptions(false).catch(() => null),
        ]);
        const optData = optRes?.data || optRes;
        if (Array.isArray(optData?.options)) {
            const map = {};
            optData.options.forEach((o) => {
                map[o.name] = o.label;
            });
            optionLabelMap.value = map;
        }
        const data = res?.data || res;
        if (data?.assets) {
            if (data.assets.orthophotoPng) data.assets.orthophotoPng = resolveStaticUrl(data.assets.orthophotoPng);
            if (data.assets.charts) {
                Object.keys(data.assets.charts).forEach((k) => {
                    const v = data.assets.charts[k];
                    if (Array.isArray(v)) {
                        data.assets.charts[k] = v.map(resolveStaticUrl);
                    } else if (typeof v === 'string') {
                        data.assets.charts[k] = resolveStaticUrl(v);
                    }
                });
            }
        }
        reportData.value = data;
    } catch (err) {
        errorMsg.value = err?.message || '加载质检报告失败';
        ElMessage.error(errorMsg.value);
    } finally {
        loading.value = false;
    }
};

const handlePrintPdf = () => {
    window.print();
};

const handleClosePage = () => {
    if (window.history.length > 1) {
        router.back();
    } else {
        window.close();
    }
};

onMounted(() => {
    fetchReportData();
});
</script>

<style scoped>
.report-page-root {
    height: 100%;
    overflow-y: auto;
    overflow-x: hidden;
    background-color: var(--el-bg-color-page);
    color: var(--el-text-color-primary);
}

.report-toolbar {
    position: sticky;
    top: 0;
    z-index: 30;
    height: 54px;
    padding: 0 24px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    background-color: var(--el-bg-color);
    border-bottom: 1px solid var(--el-border-color-lighter);
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
}

.toolbar-left {
    display: flex;
    align-items: center;
    gap: 12px;
}

.toolbar-title-wrap {
    display: flex;
    align-items: center;
    gap: 8px;
}

.toolbar-badge {
    padding: 2px 8px;
    border-radius: 4px;
    font-size: 12px;
    font-weight: 600;
    color: var(--el-color-primary);
    background-color: var(--el-color-primary-light-9);
}

.toolbar-task-name {
    font-size: 14px;
    font-weight: 600;
}

.toolbar-actions {
    display: flex;
    align-items: center;
    gap: 10px;
}

.tech-toggle-check {
    margin-right: 4px;
}

.report-canvas {
    padding: 24px 16px 48px;
    display: flex;
    justify-content: center;
}

.report-empty-card {
    width: 100%;
    max-width: 960px;
    background-color: var(--el-bg-color);
    border-radius: 10px;
    padding: 48px 24px;
}

.report-paper {
    width: 100%;
    max-width: 980px;
    background-color: var(--el-bg-color);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 10px;
    padding: 36px 40px;
    box-shadow: 0 8px 28px rgba(0, 0, 0, 0.06);
    box-sizing: border-box;
}

.paper-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 20px;
    padding-bottom: 20px;
    border-bottom: 2px solid var(--el-color-primary);
    margin-bottom: 22px;
}

.report-kicker {
    font-size: 12px;
    letter-spacing: 0.5px;
    color: var(--el-color-primary);
    font-weight: 600;
}

.report-main-title {
    margin: 6px 0 10px;
    font-size: 24px;
    font-weight: 700;
    color: var(--el-text-color-primary);
}

.report-sub-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 14px;
    font-size: 12px;
    color: var(--el-text-color-regular);
}

.quality-grade-box {
    min-width: 168px;
    padding: 10px 14px;
    border-radius: 8px;
    text-align: center;
    border: 1px solid var(--el-border-color);
}

.grade-excellent {
    background-color: var(--el-color-success-light-9);
    border-color: var(--el-color-success-light-5);
    color: var(--el-color-success);
}

.grade-good {
    background-color: var(--el-color-primary-light-9);
    border-color: var(--el-color-primary-light-5);
    color: var(--el-color-primary);
}

.grade-warn {
    background-color: var(--el-color-warning-light-9);
    border-color: var(--el-color-warning-light-5);
    color: var(--el-color-warning);
}

.grade-caption {
    font-size: 11px;
    opacity: 0.85;
}

.grade-value {
    font-size: 22px;
    font-weight: 700;
    margin: 2px 0;
}

.grade-desc {
    font-size: 11px;
    color: var(--el-text-color-secondary);
}

.missing-stats-banner {
    margin-bottom: 18px;
}

.report-section {
    margin-bottom: 26px;
}

.section-title {
    font-size: 16px;
    font-weight: 700;
    margin: 0 0 12px;
    padding-left: 10px;
    border-left: 4px solid var(--el-color-primary);
    color: var(--el-text-color-primary);
}

.plain-summary-box {
    padding: 12px 16px;
    margin-bottom: 14px;
    border-radius: 8px;
    background-color: var(--el-color-primary-light-9);
    border: 1px solid var(--el-color-primary-light-7);
}

.plain-summary-head {
    font-size: 12px;
    font-weight: 700;
    color: var(--el-color-primary);
    margin-bottom: 4px;
}

.plain-summary-text {
    margin: 0;
    font-size: 13px;
    line-height: 1.65;
    color: var(--el-text-color-primary);
}

.kpi-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
}

.kpi-card {
    padding: 12px 14px;
    border-radius: 8px;
    background-color: var(--el-fill-color-light);
    border: 1px solid var(--el-border-color-lighter);
}

.kpi-label {
    font-size: 12px;
    color: var(--el-text-color-secondary);
}

.kpi-val {
    font-size: 20px;
    font-weight: 700;
    margin: 4px 0 2px;
    color: var(--el-text-color-primary);
}

.kpi-sub {
    font-size: 11px;
    color: var(--el-text-color-secondary);
}

.two-col-tables {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
}

.report-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12px;
}

.compact-table th,
.compact-table td {
    padding: 5px 8px;
}

.report-table th,
.report-table td {
    border: 1px solid var(--el-border-color-lighter);
    padding: 7px 10px;
    text-align: left;
}

.report-table th {
    background-color: var(--el-fill-color-light);
    font-weight: 600;
    color: var(--el-text-color-primary);
}

.label-cell {
    width: 138px;
    color: var(--el-text-color-secondary);
    background-color: var(--el-fill-color-lighter);
}

.mono-cell {
    font-family: Consolas, Monaco, monospace;
    font-size: 11.5px;
}

.note-cell {
    color: var(--el-text-color-secondary);
}

.summary-row {
    background-color: var(--el-fill-color-lighter);
}

.status-pill {
    display: inline-block;
    padding: 1px 8px;
    border-radius: 10px;
    font-size: 11px;
    font-weight: 500;
}

.status-pill.is-ready {
    color: var(--el-color-success);
    background-color: var(--el-color-success-light-9);
}

.status-pill.is-none {
    color: var(--el-text-color-secondary);
    background-color: var(--el-fill-color);
}

.status-pill.is-warn {
    color: var(--el-color-warning);
    background-color: var(--el-color-warning-light-9);
}

.mt-12 {
    margin-top: 12px;
}

.stage-timing-box {
    margin-top: 14px;
    padding: 12px 14px;
    border-radius: 8px;
    border: 1px solid var(--el-border-color-lighter);
    background-color: var(--el-fill-color-lighter);
}

.sub-block-title {
    font-size: 12px;
    font-weight: 600;
    margin-bottom: 8px;
}

.stage-bar-track {
    height: 10px;
    border-radius: 5px;
    overflow: hidden;
    display: flex;
    background-color: var(--el-fill-color);
}

.stage-bar-segment {
    height: 100%;
}

.stage-legend-list {
    margin-top: 8px;
    display: flex;
    flex-wrap: wrap;
    gap: 14px;
    font-size: 12px;
    color: var(--el-text-color-regular);
}

.stage-legend-item {
    display: inline-flex;
    align-items: center;
    gap: 5px;
}

.legend-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    display: inline-block;
}

.visual-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
}

.extra-visual-grid {
    margin-top: 14px;
}

.visual-card {
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 8px;
    padding: 12px;
    background-color: var(--el-bg-color);
}

.visual-card-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 13px;
    font-weight: 600;
    margin-bottom: 10px;
}

.svg-plot-wrap,
.img-preview-box {
    display: flex;
    flex-direction: column;
    align-items: center;
}

.shot-svg {
    width: 100%;
    height: auto;
    display: block;
}

.report-img {
    width: 100%;
    height: 260px;
    border-radius: 6px;
    background-color: var(--el-fill-color-lighter);
}

.report-img-sm {
    width: 100%;
    height: 180px;
    border-radius: 6px;
    background-color: var(--el-fill-color-lighter);
}

.dem-pair-box {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
}

.dem-range-text {
    margin-top: 4px;
    font-size: 11px;
    font-weight: 600;
    text-align: center;
    color: var(--el-text-color-primary);
}

.dem-gradient-wrap {
    margin-top: 6px;
    display: flex;
    flex-direction: column;
    align-items: center;
}

.legend-strip-img {
    margin-top: 6px;
    max-width: 240px;
    height: auto;
}

.visual-caption {
    margin-top: 4px;
    font-size: 11px;
    color: var(--el-text-color-secondary);
    text-align: center;
}

.visual-empty {
    height: 180px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 12px;
    color: var(--el-text-color-placeholder);
    background-color: var(--el-fill-color-lighter);
    border-radius: 6px;
    padding: 0 12px;
    text-align: center;
}

.histogram-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
}

.hist-card {
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 8px;
    padding: 12px;
}

.hist-title {
    font-size: 12px;
    font-weight: 600;
    margin-bottom: 6px;
}

.hist-svg {
    width: 100%;
    height: auto;
    display: block;
}

.diagnosis-gallery {
    margin-top: 14px;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
}

.diag-item {
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 8px;
    padding: 10px;
}

.diag-label {
    font-size: 12px;
    font-weight: 600;
    margin-bottom: 6px;
}

.diag-img {
    width: 100%;
    height: 170px;
    background-color: var(--el-fill-color-lighter);
    border-radius: 4px;
}

.camera-block {
    margin-bottom: 12px;
}

.camera-name-title {
    font-size: 12px;
    margin-bottom: 6px;
    color: var(--el-text-color-regular);
}

.options-tag-grid {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
}

.opt-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 10px;
    border-radius: 4px;
    border: 1px solid var(--el-border-color-lighter);
    background-color: var(--el-fill-color-lighter);
    font-size: 12px;
}

.opt-k {
    color: var(--el-text-color-secondary);
}

.opt-v {
    font-weight: 600;
}

.signoff-checks {
    display: flex;
    flex-wrap: wrap;
    gap: 24px;
    color: var(--el-text-color-primary);
}

.photo-table-scroll {
    max-height: 360px;
    overflow-y: auto;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 6px;
}

.photo-detail-table thead th {
    position: sticky;
    top: 0;
    z-index: 2;
    background-color: var(--el-fill-color-light);
    box-shadow: 0 1px 0 var(--el-border-color-lighter);
}

.paper-footer {
    margin-top: 24px;
    padding-top: 12px;
    border-top: 1px solid var(--el-border-color-lighter);
    display: flex;
    justify-content: space-between;
    font-size: 11px;
    color: var(--el-text-color-secondary);
}

@media (max-width: 820px) {
    .kpi-grid,
    .two-col-tables,
    .visual-grid,
    .histogram-grid,
    .diagnosis-gallery {
        grid-template-columns: 1fr;
    }
    .paper-header {
        flex-direction: column;
    }
    .report-paper {
        padding: 20px;
    }
}

/* 打印 / 导出 PDF A4 专属排版规则 */
@media print {
    @page {
        size: A4 portrait;
        margin: 12mm;
    }
    .no-print {
        display: none !important;
    }
    .report-page-root {
        height: auto !important;
        overflow: visible !important;
    }
    .photo-table-scroll {
        max-height: none !important;
        overflow: visible !important;
        border: none !important;
    }
    .photo-detail-table thead th {
        position: static !important;
    }
    .report-page-root,
    .report-canvas,
    .report-paper {
        background: #ffffff !important;
        color: #111827 !important;
        padding: 0 !important;
        margin: 0 !important;
        border: none !important;
        box-shadow: none !important;
        max-width: 100% !important;
    }
    .avoid-break {
        break-inside: avoid;
        page-break-inside: avoid;
    }
}
</style>
