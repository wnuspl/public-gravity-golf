import {
    Behavior,
    type BehaviorContext,
    Blueprint, Camera,
    Component, DOMInput, DummyClock, type InstanceContext, PixiApplication, PixiAssetManager,
    Registry, Scene,
    SceneManager,
    Transform,
    Vector2
} from "@wnuspl/trellis";
import {CircleCollider, OnclickEvent, PhysicsBody, PhysicsProcess, SpriteRenderer} from "@wnuspl/trellis/stl";
import {GLOBAL_INSTANCE_CONFIG} from "./game";
import {FrameEventStore, FrameRequestStore} from "@wnuspl/trellis";
import {Planet, PlanetState} from "./planet";
import {Ball, BallState} from "./ball";
import {LevelControllerState} from "./level-controller";

export class BallLauncherState extends Component {
    clickOrigin: null | Vector2 = null;
    currentVelocity: null | Vector2 = null;
    projectedPoints: null | Vector2[] = null;
}

export const BallLauncher = new Blueprint(
    (gameObject) => {
        gameObject.transform.scale = new Vector2(1, 1);
        return gameObject
            .add(new CircleCollider(256))
            .add(new BallLauncherState())
            .attach(class extends Behavior<Transform | BallLauncherState> {
                update(ctx: BehaviorContext) {
                    const realBall = ctx.scene.getParent(this.gameObject)!;
                    this.gameObject.transform.rotation = -realBall.transform.rotation;
                    const state = this.gameObject.get(BallLauncherState);
                    if (ctx.scene.queryComponent(LevelControllerState).length == 0) return;
                    const controller = ctx.scene.queryComponent(LevelControllerState)[0].component;
                    if (!controller) return;
                    if (controller.state !== "moving" && OnclickEvent.wasClicked(this.gameObject, ctx, "left")) {
                        state.clickOrigin = ctx.camera.toWorldPosition(ctx.input.mouseScreenPosition());
                    }

                    if (state.clickOrigin) {
                        const delta = ctx.camera.toWorldPosition(ctx.input.mouseScreenPosition()).minus(state.clickOrigin);
                        state.currentVelocity = delta.scaled(-0.02);
                        GLOBAL_INSTANCE_CONFIG && (GLOBAL_INSTANCE_CONFIG.timeScale = 0.25);

                        // Calculate arc
                        const sandboxRegistry = new Registry();
                        const sandboxSceneManager = new SceneManager(new Scene(sandboxRegistry));
                        const sandboxScene = sandboxSceneManager.current;
                        // Init before building, so its change readers see the sandbox objects' positions.
                        const physicsProcess = new PhysicsProcess({
                            systems: {
                                assetManager: new PixiAssetManager(),
                                display: new PixiApplication(),
                                frameClock: new DummyClock()
                            },
                            registry: sandboxRegistry,
                            sceneManager: sandboxSceneManager
                        });
                        physicsProcess.init();
                        const sandboxCtx: InstanceContext = {
                            dt: 1,
                            rawDt: 1,
                            scene: sandboxScene,
                            input: new DOMInput(),
                            events: new FrameEventStore(),
                            requests: new FrameRequestStore(),
                            camera: new Camera()
                        }
                        const ball = sandboxScene.build(Ball);
                        ball.transform.position = realBall.transform.position.clone();
                        ball.get(PhysicsBody)!.velocity = state.currentVelocity.scaled(2);

                        const ballBehavior = ball.behaviors.next().value!;
                        ballBehavior._initOnce(sandboxCtx);


                        const planetBehaviors: Behavior[] = [];
                        for (const planet of ctx.scene.query([PlanetState])) {
                            const sandboxPlanet = sandboxScene.build(Planet);
                            sandboxPlanet.transform.position = planet.transform.position.clone();
                            sandboxPlanet.transform.scale = planet.transform.scale.clone();
                            sandboxPlanet.get(PlanetState)!.color = planet.get(PlanetState).color;
                            const planetBehavior = sandboxPlanet.behaviors.next().value!;
                            planetBehavior._initOnce(sandboxCtx);
                            planetBehaviors.push(planetBehavior);
                        }

                        const frames = 90;
                        state.projectedPoints = [];
                        for (let i=0; i<frames; i++) {
                            sandboxCtx.events = new FrameEventStore();
                            physicsProcess.update(sandboxCtx);
                            ballBehavior.update(sandboxCtx);
                            planetBehaviors.forEach((behavior) => behavior.update(sandboxCtx));
                            state.projectedPoints.push(ball.transform.position.clone());
                        }


                    } else {
                        GLOBAL_INSTANCE_CONFIG && (GLOBAL_INSTANCE_CONFIG.timeScale = 1);
                    }

                    if (ctx.input.isMouseUp("left")) {
                        if (state.clickOrigin) {
                            realBall.get(BallState)!.launch(state.currentVelocity!);
                        }
                        state.clickOrigin = null;
                        state.currentVelocity = null;
                        state.projectedPoints = null;
                    }
                }
            });
    },
    () => [
        AimDotsManager
    ]
);

const N_DOTS = 10;

export const AimDotsManager = new Blueprint(
    (gameObject) => {
        gameObject
            .attach(class extends Behavior<Transform> {
                update(ctx: BehaviorContext) {
                    const ballLauncher = ctx.scene.getParent(this.gameObject)!;
                    const projectedPoints = ballLauncher.get(BallLauncherState)!.projectedPoints;
                    this.gameObject.get(Transform).scale = new Vector2(0,0);
                    if (projectedPoints) {
                        this.gameObject.get(Transform).scale = new Vector2(1,1);
                        const step = Math.floor(projectedPoints.length / (N_DOTS+1));
                        let i = 1;
                        for (const dot of ctx.scene.getChildren(this.gameObject)) {
                            const parentPos = this.gameObject.worldTransform.worldPosition;
                            dot.transform.position = projectedPoints[i*step].minus(parentPos);
                            dot.transform.scale = new Vector2(4 - 0.01*i, 4 - 0.01*i);
                            i++;
                        }
                    }
                }
            })
    },
    () => Array(N_DOTS).fill(AimDot)
)

export const AimDot = new Blueprint(
    (gameObject) => {
        gameObject
            .add(new SpriteRenderer({
                textureAlias: "aim-dots.png",
                scale: new Vector2(0.5, 0.5),
            }))
    }
);
