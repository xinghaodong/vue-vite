import { ref, onUnmounted } from 'vue';
import * as Cesium from 'cesium';
import { aslToHae } from './useGeoLayers';

/**
 * 航点拾取与拖拽交互 Hook
 * - 支持 pickMode: 'dock' | 'target' | 'to'
 * - DrillPick 穿透拾取合规航点实体
 * - dragThreshold = 3px 防误触
 * - 拖拽期间锁定相机控制器，射线与航点所在等高切平面求交
 * - 松手触发 onWaypointDragEnd -> 后端重新校验
 */
export function useRouteInteraction(viewerRef, options = {}) {
    const {
        pickMode,
        waypointsRef,
        onMapPick,
        onWaypointDragging,
        onWaypointDragEnd,
    } = options;

    const isDragging = ref(false);
    let handler = null;
    let draggingIdx = -1;
    let dragPlane = null;
    let leftDownPos = null;
    let pickDownPos = null;
    let startedDrag = false;

    const setCameraEnabled = enabled => {
        const ctrl = viewerRef.value?.scene?.screenSpaceCameraController;
        if (!ctrl) return;
        ctrl.enableRotate = enabled;
        ctrl.enableTranslate = enabled;
        ctrl.enableZoom = enabled;
        ctrl.enableTilt = enabled;
        ctrl.enableLook = enabled;
    };

    const setCursor = cursor => {
        const canvas = viewerRef.value?.scene?.canvas;
        if (canvas) canvas.style.cursor = cursor;
    };

    const pickLonLat = screenPos => {
        const viewer = viewerRef.value;
        if (!viewer) return null;
        let cartesian = viewer.scene.pickPosition(screenPos);
        if (!Cesium.defined(cartesian)) {
            cartesian = viewer.camera.pickEllipsoid(screenPos, viewer.scene.globe.ellipsoid);
        }
        if (!Cesium.defined(cartesian)) return null;
        const carto = Cesium.Cartographic.fromCartesian(cartesian);
        return {
            lon: Number(Cesium.Math.toDegrees(carto.longitude).toFixed(6)),
            lat: Number(Cesium.Math.toDegrees(carto.latitude).toFixed(6)),
        };
    };

    const pickWaypointIndex = screenPos => {
        const viewer = viewerRef.value;
        if (!viewer) return -1;
        const picks = viewer.scene.drillPick(screenPos, 8);
        for (const p of picks) {
            const props = p?.id?.properties;
            const kind = props?.kind?.getValue?.();
            if (kind === 'route_waypoint') {
                const idx = props.waypointIndex?.getValue?.();
                if (Number.isInteger(idx)) return idx;
            }
        }
        return -1;
    };

    const bindInteractions = () => {
        const viewer = viewerRef.value;
        if (!viewer || viewer.isDestroyed?.()) return;
        if (handler) handler.destroy();

        handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
        if (pickMode?.value) setCursor('crosshair');

        handler.setInputAction(movement => {
            if (pickMode?.value) {
                pickDownPos = Cesium.Cartesian2.clone(movement.position);
                return;
            }
            pickDownPos = null;

            const idx = pickWaypointIndex(movement.position);
            if (idx >= 0 && waypointsRef.value?.[idx]) {
                draggingIdx = idx;
                leftDownPos = Cesium.Cartesian2.clone(movement.position);
                startedDrag = false;
                const wp = waypointsRef.value[idx];
                const wpPos = Cesium.Cartesian3.fromDegrees(wp.lon, wp.lat, aslToHae(wp.aslHeight, wp.lon, wp.lat));
                const normal = Cesium.Ellipsoid.WGS84.geodeticSurfaceNormal(wpPos, new Cesium.Cartesian3());
                dragPlane = Cesium.Plane.fromPointNormal(wpPos, normal);
                setCameraEnabled(false);
                setCursor('grabbing');
            }
        }, Cesium.ScreenSpaceEventType.LEFT_DOWN);

        // 地图点选仅响应明确单击（LEFT_CLICK + <6px 移动阈值），防止拖动地图误加巡检点
        handler.setInputAction(movement => {
            if (!pickMode?.value) {
                pickDownPos = null;
                return;
            }
            const moved = pickDownPos
                ? Cesium.Cartesian2.distance(pickDownPos, movement.position)
                : 0;
            pickDownPos = null;
            if (moved >= 6) return;
            const pt = pickLonLat(movement.position);
            if (pt) onMapPick?.(pt, pickMode.value);
        }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

        handler.setInputAction(movement => {
            if (draggingIdx < 0 || !dragPlane || !leftDownPos) {
                if (pickMode?.value) {
                    setCursor('crosshair');
                } else {
                    const hoverIdx = pickWaypointIndex(movement.endPosition);
                    setCursor(hoverIdx >= 0 ? 'grab' : 'default');
                }
                return;
            }
            const moveDist = Cesium.Cartesian2.distance(leftDownPos, movement.endPosition);
            if (!startedDrag && moveDist < 3) return;
            startedDrag = true;
            isDragging.value = true;

            const ray = viewer.camera.getPickRay(movement.endPosition);
            if (!ray) return;
            const hit = Cesium.IntersectionTests.rayPlane(ray, dragPlane);
            if (!hit) return;

            const carto = Cesium.Cartographic.fromCartesian(hit);
            const lon = Number(Cesium.Math.toDegrees(carto.longitude).toFixed(7));
            const lat = Number(Cesium.Math.toDegrees(carto.latitude).toFixed(7));
            onWaypointDragging?.(draggingIdx, lon, lat);
        }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);

        const finishDrag = () => {
            if (draggingIdx < 0) return;
            const idx = draggingIdx;
            const didMove = startedDrag;
            draggingIdx = -1;
            dragPlane = null;
            leftDownPos = null;
            startedDrag = false;
            isDragging.value = false;
            setCameraEnabled(true);
            setCursor('default');
            if (didMove) {
                onWaypointDragEnd?.(idx);
            }
        };

        handler.setInputAction(finishDrag, Cesium.ScreenSpaceEventType.LEFT_UP);
    };

    const destroyInteractions = () => {
        if (handler) {
            handler.destroy();
            handler = null;
        }
        setCameraEnabled(true);
        setCursor('default');
    };

    onUnmounted(destroyInteractions);

    return {
        isDragging,
        bindInteractions,
        destroyInteractions,
    };
}
