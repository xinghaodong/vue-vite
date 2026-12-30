import * as Cesium from 'cesium';
import { aslToHae } from './useGeoLayers';

const FLOW_CYCLE_PX = 54;
const FLOW_MIN_SPACING = 24.0;

const FLOW_ARROW_SHADER = `
uniform vec4 lineColor;
uniform vec4 arrowColor;
uniform float repeat;
uniform float time;
uniform float flowSpeed;
uniform float edgeSoftness;

czm_material czm_getMaterial(czm_materialInput materialInput) {
    czm_material material = czm_getDefaultMaterial(materialInput);
    vec2 st = materialInput.st;
    float phase = fract(st.s * repeat - time * flowSpeed);
    float px = phase - 0.5;
    float py = abs(st.t - 0.5) * 2.0;
    float arrowWidth = 0.12;
    float arrowThickness = 0.032;
    float vLine = abs(px + py * arrowWidth);
    float arrowMask = 1.0 - smoothstep(arrowThickness, arrowThickness + edgeSoftness, vLine);
    float arrowRegion = step(-arrowWidth * 1.1, px) * step(px, arrowThickness);
    arrowMask *= arrowRegion;
    vec3 color = mix(lineColor.rgb, arrowColor.rgb, arrowMask);
    float alpha = max(lineColor.a, arrowColor.a * arrowMask);
    material.diffuse = color;
    material.alpha = alpha;
    return material;
}
`;

function ensureFlowArrowMaterial() {
    if (Cesium.Material._materialCache.getMaterial('AiFlowArrowMaterial')) return;
    Cesium.Material._materialCache.addMaterial('AiFlowArrowMaterial', {
        fabric: {
            type: 'AiFlowArrowMaterial',
            uniforms: {
                lineColor: new Cesium.Color(0.133, 0.773, 0.369, 0.95),
                arrowColor: new Cesium.Color(1.0, 1.0, 1.0, 0.95),
                repeat: 6.0,
                time: 0.0,
                flowSpeed: 0.85,
                edgeSoftness: 0.02,
            },
            source: FLOW_ARROW_SHADER,
        },
        translucent: true,
    });
}

class FlowArrowMaterialProperty {
    constructor({ color, arrowColor, viewer, distance, refPosition, flowSpeed = 0.85 }) {
        this._definitionChanged = new Cesium.Event();
        this.color = color || Cesium.Color.fromCssColorString('#22c55e').withAlpha(0.95);
        this.arrowColor = arrowColor || Cesium.Color.WHITE.withAlpha(0.95);
        this.viewer = viewer;
        this.distance = Math.max(10, distance || 100);
        this.refPosition = refPosition;
        this.flowSpeed = flowSpeed;
        this._lastRepeat = 0;
        this._startTime = performance.now();
    }

    get isConstant() {
        return false;
    }

    get definitionChanged() {
        return this._definitionChanged;
    }

    getType() {
        return 'AiFlowArrowMaterial';
    }

    getValue(_, result) {
        if (!Cesium.defined(result)) result = {};
        result.lineColor = this.color;
        result.arrowColor = this.arrowColor;
        result.flowSpeed = this.flowSpeed;
        result.time = (performance.now() - this._startTime) / 1000;
        result.edgeSoftness = 0.02;

        let targetRepeat = Math.max(1, this.distance / 80);
        if (this.viewer && !this.viewer.isDestroyed?.() && this.refPosition) {
            const camDist = Cesium.Cartesian3.distance(this.viewer.camera.positionWC, this.refPosition);
            const canvasH = this.viewer.canvas?.clientHeight || 800;
            const fov = this.viewer.camera.frustum?.fov || Cesium.Math.toRadians(60);
            const metersPerPx = (2 * camDist * Math.tan(fov / 2)) / canvasH;
            const spacing = Math.max(FLOW_MIN_SPACING, metersPerPx * FLOW_CYCLE_PX);
            targetRepeat = Math.max(1, this.distance / spacing);
        }

        if (!this._lastRepeat || Math.abs(targetRepeat - this._lastRepeat) / this._lastRepeat > 0.12) {
            this._lastRepeat = targetRepeat;
        }
        result.repeat = this._lastRepeat;
        return result;
    }

    equals(other) {
        return (
            other instanceof FlowArrowMaterialProperty &&
            Cesium.Color.equals(this.color, other.color) &&
            this.distance === other.distance
        );
    }
}

const badgeCache = new Map();

function makeBadgeCanvas(text, bgColor, borderColor = '#ffffff', size = 28, shape = 'circle') {
    const key = `${text}|${bgColor}|${borderColor}|${size}|${shape}`;
    if (badgeCache.has(key)) return badgeCache.get(key);

    const dpr = 2;
    const canvas = document.createElement('canvas');
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    const cx = size / 2;
    const cy = size / 2;
    const r = size / 2 - 2;

    ctx.beginPath();
    if (shape === 'square') {
        const x = 2;
        const y = 2;
        const w = size - 4;
        const h = size - 4;
        const rad = 5;
        ctx.moveTo(x + rad, y);
        ctx.arcTo(x + w, y, x + w, y + h, rad);
        ctx.arcTo(x + w, y + h, x, y + h, rad);
        ctx.arcTo(x, y + h, x, y, rad);
        ctx.arcTo(x, y, x + w, y, rad);
        ctx.closePath();
    } else {
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
    }

    ctx.fillStyle = bgColor;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = borderColor;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${text.length > 1 ? 11 : 13}px "Inter", "Microsoft YaHei", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, cx, cy + 0.5);

    badgeCache.set(key, canvas);
    return canvas;
}

const approxDistanceM = (a, b) => {
    const dLat = (b.lat - a.lat) * 111320;
    const dLon = (b.lon - a.lon) * 111320 * Math.cos(((a.lat + b.lat) * Math.PI) / 360);
    return Math.hypot(dLon, dLat);
};

const shortLabelName = (raw, maxLen = 10) => {
    const cleaned = String(raw || '').replace(/【模拟起降点】/g, '').trim();
    if (!cleaned) return '';
    return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen)}…` : cleaned;
};

/**
 * 航线与任务标记渲染 Hook（大疆司空 2 工业平面风格）
 * - 机巢 (H)：绿色圆角方块标记
 * - 巡检目标点 (1/2/3...)：琥珀色编号圆形标记
 * - 非闭环终点 (E)：红色圆角方块标记
 * - 合规航段：司空 2 亮绿流动方向箭头；违规航段：警示红
 * - 闭环模式：仅绘制去程作业线（不画最后返回机巢的折线/箭头及重复终点标签，飞控 goHome 自动返航）
 */
export function useRouteRenderer(viewerRef) {
    let routeDs = null;
    let markerDs = null;

    const ensureSource = kind => {
        const viewer = viewerRef.value;
        if (!viewer || viewer.isDestroyed?.()) return null;
        if (kind === 'route') {
            if (!routeDs) {
                routeDs = new Cesium.CustomDataSource('ai_route_line');
                viewer.dataSources.add(routeDs);
            }
            return routeDs;
        }
        if (!markerDs) {
            markerDs = new Cesium.CustomDataSource('ai_route_markers');
            viewer.dataSources.add(markerDs);
        }
        return markerDs;
    };

    const getDisplayWaypoints = (waypoints = [], returnToHome = true) => {
        if (!Array.isArray(waypoints) || waypoints.length === 0) {
            return { isClosedLoop: Boolean(returnToHome), displayWaypoints: [] };
        }
        const endsAtDock =
            waypoints.length >= 3 &&
            approxDistanceM(waypoints[0], waypoints[waypoints.length - 1]) < 5;
        const isClosedLoop = waypoints.length >= 3 && (Boolean(returnToHome) || endsAtDock);
        // 闭环模式隐藏最后返回机巢的航段及重复终点标记，避免往返线重叠（返航段已由后端计入里程与避障校验）
        const displayWaypoints = isClosedLoop ? waypoints.slice(0, -1) : waypoints;
        return { isClosedLoop, displayWaypoints };
    };

    const requestRender = () => {
        const viewer = viewerRef.value;
        if (viewer && !viewer.isDestroyed?.()) {
            viewer.scene.requestRender?.();
        }
    };

    const renderMarkers = ({ dockPt = null, targetPts = [], endPt = null, returnToHome = true, waypoints = [] } = {}) => {
        const ds = ensureSource('marker');
        if (!ds) return;
        ds.entities.removeAll();

        const hasRoute = Array.isArray(waypoints) && waypoints.length >= 2;
        const { displayWaypoints } = getDisplayWaypoints(waypoints, returnToHome);
        const nearAnyWaypoint = pt => hasRoute && displayWaypoints.some(w => approxDistanceM(pt, w) < 20);

        // 已有航线且起飞航点与机巢重合时，隐藏重复的 marker_dock（高空 route_wp_0 已有 H 起飞标牌）
        const hideDockMarker =
            hasRoute &&
            dockPt &&
            Number.isFinite(dockPt.lon) &&
            Number.isFinite(dockPt.lat) &&
            displayWaypoints.length > 0 &&
            approxDistanceM(dockPt, displayWaypoints[0]) < 20;

        if (!hideDockMarker && dockPt && Number.isFinite(dockPt.lon) && Number.isFinite(dockPt.lat)) {
            ds.entities.add({
                id: 'marker_dock',
                position: Cesium.Cartesian3.fromDegrees(dockPt.lon, dockPt.lat, aslToHae(788, dockPt.lon, dockPt.lat)),
                billboard: {
                    image: makeBadgeCanvas('H', '#16a34a', '#e8eaed', 30, 'square'),
                    width: 28,
                    height: 28,
                    disableDepthTestDistance: Number.POSITIVE_INFINITY,
                },
                label: {
                    text: dockPt.name ? `机巢 · ${dockPt.name}` : '机巢 (起降点)',
                    font: '600 12px "Microsoft YaHei", sans-serif',
                    fillColor: Cesium.Color.fromCssColorString('#e8eaed'),
                    showBackground: true,
                    backgroundColor: Cesium.Color.fromCssColorString('#18191c').withAlpha(0.86),
                    backgroundPadding: new Cesium.Cartesian2(6, 3),
                    pixelOffset: new Cesium.Cartesian2(0, nearAnyWaypoint(dockPt) ? 24 : -26),
                    disableDepthTestDistance: Number.POSITIVE_INFINITY,
                },
            });
        }

        if (Array.isArray(targetPts)) {
            targetPts.forEach((pt, idx) => {
                if (!pt || !Number.isFinite(pt.lon) || !Number.isFinite(pt.lat)) return;
                // 若空中航点已覆盖此巡检点，隐藏重复的地面巡检点标记（标牌已合并进空中航点徽章）
                const coveredByRoute =
                    hasRoute && displayWaypoints.some((w, i) => i > 0 && approxDistanceM(pt, w) < 20);
                if (coveredByRoute) return;

                const labelText = pt.name ? `巡检${idx + 1} · ${pt.name}` : `巡检点 ${idx + 1}`;
                ds.entities.add({
                    id: `marker_target_${idx}`,
                    position: Cesium.Cartesian3.fromDegrees(pt.lon, pt.lat, aslToHae(788, pt.lon, pt.lat)),
                    billboard: {
                        image: makeBadgeCanvas(String(idx + 1), '#d97706', '#e8eaed', 26, 'circle'),
                        width: 24,
                        height: 24,
                        disableDepthTestDistance: Number.POSITIVE_INFINITY,
                    },
                    label: {
                        text: labelText,
                        font: '600 11px "Microsoft YaHei", sans-serif',
                        fillColor: Cesium.Color.fromCssColorString('#fde68a'),
                        showBackground: true,
                        backgroundColor: Cesium.Color.fromCssColorString('#18191c').withAlpha(0.84),
                        backgroundPadding: new Cesium.Cartesian2(5, 2),
                        pixelOffset: new Cesium.Cartesian2(0, -23),
                        disableDepthTestDistance: Number.POSITIVE_INFINITY,
                    },
                });
            });
        }

        if (!returnToHome && endPt && Number.isFinite(endPt.lon) && Number.isFinite(endPt.lat)) {
            const hideEndMarker =
                hasRoute &&
                displayWaypoints.length > 0 &&
                approxDistanceM(endPt, displayWaypoints[displayWaypoints.length - 1]) < 20;
            if (!hideEndMarker) {
                ds.entities.add({
                    id: 'marker_end',
                    position: Cesium.Cartesian3.fromDegrees(endPt.lon, endPt.lat, aslToHae(788, endPt.lon, endPt.lat)),
                    billboard: {
                        image: makeBadgeCanvas('E', '#dc2626', '#e8eaed', 28, 'square'),
                        width: 26,
                        height: 26,
                        disableDepthTestDistance: Number.POSITIVE_INFINITY,
                    },
                    label: {
                        text: endPt.name ? `终点 · ${endPt.name}` : '终点 E',
                        font: '600 12px "Microsoft YaHei", sans-serif',
                        fillColor: Cesium.Color.fromCssColorString('#fca5a5'),
                        showBackground: true,
                        backgroundColor: Cesium.Color.fromCssColorString('#18191c').withAlpha(0.86),
                        backgroundPadding: new Cesium.Cartesian2(6, 3),
                        pixelOffset: new Cesium.Cartesian2(0, nearAnyWaypoint(endPt) ? 22 : -25),
                        disableDepthTestDistance: Number.POSITIVE_INFINITY,
                    },
                });
            }
        }
        requestRender();
    };

    const renderRoute = (waypoints = [], badSegmentIndices = [], options = {}) => {
        ensureFlowArrowMaterial();
        const ds = ensureSource('route');
        const viewer = viewerRef.value;
        if (!ds || !viewer) return;
        ds.entities.removeAll();

        if (!Array.isArray(waypoints) || waypoints.length === 0) return;

        const { returnToHome = true, targetPts = [], dockPt = null, endPt = null } = options;
        const { isClosedLoop, displayWaypoints } = getDisplayWaypoints(waypoints, returnToHome);
        const usedTargetSet = new Set();

        const badSet = new Set(badSegmentIndices || []);
        const warnSet = new Set(options.warnSegmentIndices || []);
        const positions3D = displayWaypoints.map(w =>
            Cesium.Cartesian3.fromDegrees(w.lon, w.lat, aslToHae(w.aslHeight, w.lon, w.lat)),
        );

        for (let i = 0; i < displayWaypoints.length - 1; i++) {
            const pA = positions3D[i];
            const pB = positions3D[i + 1];
            const isBad = badSet.has(i);
            const isWarn = !isBad && warnSet.has(i);
            const segDist = Cesium.Cartesian3.distance(pA, pB);
            const mid = Cesium.Cartesian3.midpoint(pA, pB, new Cesium.Cartesian3());

            const segColor = isBad ? '#ef4444' : isWarn ? '#f59e0b' : '#22c55e';
            const segWidth = isBad ? 7 : isWarn ? 6 : 5.5;
            const segSpeed = isBad ? 1.8 : isWarn ? 1.0 : 0.85;

            ds.entities.add({
                id: `route_seg_${i}`,
                polyline: {
                    positions: [pA, pB],
                    width: segWidth,
                    material: new FlowArrowMaterialProperty({
                        viewer,
                        distance: segDist,
                        refPosition: mid,
                        color: Cesium.Color.fromCssColorString(segColor).withAlpha(0.95),
                        arrowColor: Cesium.Color.WHITE,
                        flowSpeed: segSpeed,
                    }),
                },
            });
        }

        displayWaypoints.forEach((wp, idx) => {
            const isStart = idx === 0;
            const isOpenEnd = !isClosedLoop && idx === displayWaypoints.length - 1;
            const topPos = positions3D[idx];
            const groundPos = Cesium.Cartesian3.fromDegrees(wp.lon, wp.lat, aslToHae(wp.groundAsl ?? 770, wp.lon, wp.lat));

            // 匹配巡检点（闭环与点对点模式均可合并；每个 targetPts 仅合并一次，避免重复标注）
            let matchedTargetIdx = -1;
            if (!isStart && !isOpenEnd && Array.isArray(targetPts) && targetPts.length > 0) {
                matchedTargetIdx = targetPts.findIndex(
                    (t, tIdx) =>
                        !usedTargetSet.has(tIdx) &&
                        t &&
                        Number.isFinite(t.lon) &&
                        Number.isFinite(t.lat) &&
                        approxDistanceM(wp, t) < 20,
                );
                if (matchedTargetIdx >= 0) usedTargetSet.add(matchedTargetIdx);
            }

            ds.entities.add({
                id: `route_drop_${idx}`,
                polyline: {
                    positions: [groundPos, topPos],
                    width: 1,
                    material: new Cesium.PolylineDashMaterialProperty({
                        color: Cesium.Color.fromCssColorString('#9aa0a6').withAlpha(0.5),
                        dashLength: 6,
                    }),
                },
            });

            const isMatchedTarget = matchedTargetIdx >= 0;
            const badgeColor = isStart
                ? '#16a34a'
                : isOpenEnd
                  ? '#dc2626'
                  : isMatchedTarget
                    ? '#d97706'
                    : '#1677ff';
            const badgeText = isStart ? 'H' : isOpenEnd ? 'E' : String(wp.seq ?? idx + 1);
            const canvasSize = isStart || isOpenEnd || isMatchedTarget ? 26 : 22;
            const displaySize = isStart || isOpenEnd || isMatchedTarget ? 24 : 20;
            const badgeShape = isStart || isOpenEnd ? 'square' : 'circle';
            const alt = Math.round(wp.altitude);
            const dockShort = shortLabelName(dockPt?.name, 10);
            const targetShort = isMatchedTarget ? shortLabelName(targetPts[matchedTargetIdx]?.name, 10) : '';
            const endShort = shortLabelName(endPt?.name, 10);

            const labelText = isStart
                ? dockShort
                    ? `起飞 ${alt}m\n${dockShort}`
                    : `起飞 ${alt}m`
                : isOpenEnd
                  ? endShort
                      ? `终点 ${alt}m\n${endShort}`
                      : `终点 ${alt}m`
                  : isMatchedTarget
                    ? targetShort
                        ? `巡${matchedTargetIdx + 1} · ${alt}m\n${targetShort}`
                        : `巡${matchedTargetIdx + 1} · ${alt}m`
                    : `${wp.seq ?? idx + 1} · ${alt}m`;

            const isTwoLine = labelText.includes('\n');

            ds.entities.add({
                id: `route_wp_${idx}`,
                position: topPos,
                billboard: {
                    image: makeBadgeCanvas(badgeText, badgeColor, '#e8eaed', canvasSize, badgeShape),
                    width: displaySize,
                    height: displaySize,
                    disableDepthTestDistance: Number.POSITIVE_INFINITY,
                },
                label: {
                    text: labelText,
                    font: '600 11px "Microsoft YaHei", sans-serif',
                    fillColor: Cesium.Color.fromCssColorString('#e8eaed'),
                    showBackground: true,
                    backgroundColor: Cesium.Color.fromCssColorString('#18191c').withAlpha(0.84),
                    backgroundPadding: isTwoLine ? new Cesium.Cartesian2(6, 3) : new Cesium.Cartesian2(4, 2),
                    pixelOffset: new Cesium.Cartesian2(0, isTwoLine ? -25 : -19),
                    disableDepthTestDistance: Number.POSITIVE_INFINITY,
                },
                properties: {
                    kind: 'route_waypoint',
                    waypointIndex: idx,
                },
            });
        });
        requestRender();
    };

    const flyToRoute = (waypoints = []) => {
        const viewer = viewerRef.value;
        if (!viewer || viewer.isDestroyed?.() || waypoints.length === 0) return;
        const pts = waypoints.map(w => Cesium.Cartesian3.fromDegrees(w.lon, w.lat, aslToHae(w.aslHeight, w.lon, w.lat)));
        const sphere = Cesium.BoundingSphere.fromPoints(pts);
        viewer.camera.flyToBoundingSphere(sphere, {
            offset: new Cesium.HeadingPitchRange(0, Cesium.Math.toRadians(-90), Math.max(1200, sphere.radius * 2.6)),
            duration: 0.9,
        });
    };

    const clearRoute = () => {
        if (routeDs) routeDs.entities.removeAll();
        requestRender();
    };

    const destroyRoute = () => {
        const viewer = viewerRef.value;
        if (viewer && !viewer.isDestroyed?.()) {
            if (routeDs) viewer.dataSources.remove(routeDs, true);
            if (markerDs) viewer.dataSources.remove(markerDs, true);
        }
        routeDs = null;
        markerDs = null;
        requestRender();
    };

    return {
        renderMarkers,
        renderRoute,
        flyToRoute,
        clearRoute,
        destroyRoute,
    };
}
