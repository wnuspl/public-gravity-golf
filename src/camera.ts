import {Behavior, type BehaviorContext, Blueprint, GameObject, Transform, Vector2} from "@wnuspl/trellis";
import {CameraOperator, PhysicsBody} from "@wnuspl/trellis/stl";
import {LevelBroadcast, LevelControllerState} from "./level-controller";
import {GLOBAL_INSTANCE_CONFIG} from "./game";
import {BallTag} from "./ball";
import {FlagState} from "./planet";

export const FollowCamera = new Blueprint(
    (gameObject) => {
        gameObject
            .add(new CameraOperator())
            .attach(FollowCameraBehavior)
    }
)




class FollowCameraBehavior extends Behavior<CameraOperator | Transform> {
    cachedRest: Vector2 | null = null;
    // Flags are built when the scene loads (buildFlags), so the flag exists here.
    init(ctx: BehaviorContext) {
        const flag = ctx.scene.query([FlagState])[0];
        const parent = flag && ctx.scene.getParent(flag);
        if (parent) {
            // this.gameObject.get(CameraOperator).position = parent.worldTransform.worldPosition.clone();
        }
    }

    update(ctx: BehaviorContext) {
        const ball = ctx.scene.query([BallTag])[0];
        const flag = ctx.scene.query([FlagState])[0];
        const state = ctx.scene.queryComponent(LevelControllerState)[0].component;
        const camera = this.gameObject.get(CameraOperator);


        if (!ball) return;


        for (const broadcast of ctx.events.get(LevelBroadcast)) {
            switch (broadcast.type) {
                case "atRest": {
                    !this.cachedRest && (this.cachedRest = ball.transform.position.clone());
                    break;
                }
                case "launch": {
                    this.cachedRest = null;
                }
            }
        }

        const DYNAMIC_ZOOM = true;
        if (DYNAMIC_ZOOM) {
            const ZOOM_THRESHOLD = 8;   // speed where zoom-out starts
            const ZOOM_FALLOFF = 10;    // higher = zooms out more gradually with speed
            const ZOOM_RATE = 3;

            const GOAL_ZOOM_RADIUS = 120;  // start zooming in inside this distance
            const GOAL_ZOOM_INNER = 50;    // fully zoomed in at or inside this distance
            const GOAL_ZOOM_MAX = 1.3;     // zoom level when right at the goal

            const smoothstep = (edge0: number, edge1: number, x: number) => {
                const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
                return t * t * (3 - 2 * t);
            };

            let speedZoom = 1;
            let goalZoom = 1;

            if (state.state == "moving") {
                const ballSpeed = ball.get(PhysicsBody).velocity.magnitude();
                const excess = Math.max(0, ballSpeed - ZOOM_THRESHOLD);
                speedZoom = 2 / (1 + Math.exp(excess / ZOOM_FALLOFF));
            }

            // const ballPos = ball.transform.position;
            // const goalPos = flag.worldTransform.worldPosition;
            // const dist = ballPos.minus(goalPos).magnitude();
            //
            // // 0 outside the radius, 1 at the inner distance; eased so there's no hard edge
            // const closeness = smoothstep(GOAL_ZOOM_RADIUS, GOAL_ZOOM_INNER, dist);
            // goalZoom = Math.exp(Math.log(GOAL_ZOOM_MAX) * closeness); // eased in log space, 1 → GOAL_ZOOM_MAX
            //
            // closeness && GLOBAL_INSTANCE_CONFIG && (GLOBAL_INSTANCE_CONFIG.timeScale = 1/(goalZoom*1.5));

            const targetZoom = speedZoom * goalZoom;

            const t = 1 - Math.exp(-ZOOM_RATE * ctx.dt/60);
            camera.zoom = Math.exp(
                Math.log(camera.zoom) + (Math.log(targetZoom) - Math.log(camera.zoom)) * t
            );

        }

        const target = restTarget(
            this.cachedRest ?? ball.worldTransform.worldPosition,
            ctx.scene.getParent(flag)!.worldTransform.worldPosition,
            state.inBoundsRange,
            camera.zoom
        );

        const delta = target.minus(camera.position);
        const MAX_SPEED = (state.state === "start") ? 6 : (state.justReset ? 10 : 2);

        const direction = delta.normalized();
        const desiredStrength = delta.magnitude();
        const movement = direction.scaled(
            Math.min(ctx.dt * 0.1 * desiredStrength, MAX_SPEED)
        );
        // Only hold back while following the ball in flight; at rest, always settle.
        if (direction.dot(ball.get(PhysicsBody)!.velocity) >= 0) {
            camera.position.add(movement);
        }
    }
}



export const DragCamera = new Blueprint(
    (gameObject) => {
        gameObject
            .add(new CameraOperator())
            .attach(DragCameraBehavior)
    }
);

class DragCameraBehavior extends Behavior<CameraOperator> {
    mouseDownScreenPosition: Vector2 | null = null;
    rootPosition: Vector2 = new Vector2(0,0);
    // Start where the previous camera was, so swapping in doesn't snap to the origin.
    init(ctx: BehaviorContext) {
        const camera = this.gameObject.get(CameraOperator);
        camera.position = ctx.camera.position.clone();
        this.rootPosition = camera.position.clone();
    }
    update(ctx: BehaviorContext) {
        const camera = this.gameObject.get(CameraOperator);
        // This camera is usually created mid-drag, after the mouse-down frame,
        // so start the drag from wherever the mouse is now.
        if (ctx.input.isMouseDown("left") || (ctx.input.isMouseHeld("left") && !this.mouseDownScreenPosition)) {
            this.mouseDownScreenPosition = ctx.input.mouseScreenPosition();
            this.rootPosition = camera.position.clone();
        }
        if (ctx.input.isMouseUp("left")) {
            this.mouseDownScreenPosition = null;
            this.rootPosition = camera.position.clone();
        }
        if (ctx.input.isMouseHeld("left") && this.mouseDownScreenPosition) {
            const diff = ctx.input.mouseScreenPosition().minus(this.mouseDownScreenPosition!);
            camera.position = this.rootPosition.minus(diff);
        }
    }
}


/**
 * Where the camera rests: as close to the ball as possible while keeping the
 * whole view inside the level (bounds are ±inBoundsRange around the origin).
 * On an axis where the level is smaller than the view, it centers instead.
 */
function restTarget(ball: Vector2, flag: Vector2, inBoundsRange: Vector2, zoom: number) {
    const target = ball.scaled(0.5).plus(flag.scaled(0.5));
    const viewSize = GLOBAL_INSTANCE_CONFIG?.viewport.size ?? new Vector2(1200, 800);
    const halfView = viewSize.scaled(0.5 / zoom);
    return new Vector2(
        clampAxis(target.x, inBoundsRange.x, halfView.x),
        clampAxis(target.y, inBoundsRange.y, halfView.y),
    );
}

function clampAxis(value: number, range: number, halfView: number) {
    const limit = range - halfView;
    if (limit <= 0) return 0;
    return Math.min(Math.max(value, -limit), limit);
}