import {
    Behavior,
    type BehaviorContext,
    Blueprint, Broadcast,
    Component, CreateRequest, DestroyRequest,
    GameObject, SceneTransferRequest,
    Vector2
} from "@wnuspl/trellis";
import {BallState, BallTag} from "./ball";
import {CameraOperator, PhysicsBody, TextRendererComponent, UIParentBehavior} from "@wnuspl/trellis/stl"
import {FlagState} from "./planet";
import {Pingable} from "./util";
import {BallLauncher, BallLauncherState} from "./ball-launcher";
import {DragCamera, FollowCamera} from "./camera";



export class LevelBroadcast extends Broadcast {
    constructor(
        readonly type: "launch" | "atRest" | "ob" | "finish"
    ) { super(); }
}


export class LevelControllerState extends Component {
    state: "rest" | "moving" | "start" = "start";
    number: number = 0;
    completed: boolean = false;
    lastLie: Vector2 = new Vector2(0,0);
    inBoundsRange: Vector2 = new Vector2(1000,600);
    nextHole: string | null = null;
    timeSinceLastShot: number = 0;
    justReset: boolean = false;
}

export const LevelController = new Blueprint(
    (gameObject) => {
        return gameObject
            .add(new LevelControllerState())
            .add(new TextRendererComponent({
                content: "",
            }))
            .attach(class extends Behavior<LevelControllerState | TextRendererComponent> {
                ball: GameObject<BallTag> | undefined;
                flag: GameObject | undefined;
                launcher: GameObject<BallLauncherState> | undefined;
                pingDelay: number | null = 60;
                switchDelay: number = 60;
                followCamera: Blueprint = FollowCamera;
                dragCamera: Blueprint = DragCamera;
                currentCamera!: GameObject;
                wantedCamera?: Blueprint;
                timeSinceLastDrag: number = 0;
                findTargets(ctx: BehaviorContext) {
                    !this.ball && (this.ball = ctx.scene.query([BallTag])[0]);
                    !this.flag && (this.flag = ctx.scene.query([FlagState])[0]);
                    !this.launcher && (this.launcher = ctx.scene.query([BallLauncherState])[0]);
                }
                init(ctx: BehaviorContext) {
                    this.gameObject.transform.position = ctx.camera.toWorldPosition(new Vector2(0, 300));
                    this.findTargets(ctx);
                    this.gameObject.get(LevelControllerState).lastLie = this.ball!.transform.position.clone();
                    // this.gameObject.get(TextRendererComponent).content = `Hole ${this.gameObject.get(LevelControllerState).number}`;
                    new CreateRequest(this.followCamera, undefined, (gameObject) => {
                        this.currentCamera = gameObject;
                    }).post(ctx);
                }
                update(ctx: BehaviorContext) {
                    this.findTargets(ctx);
                    if (!this.ball || !this.flag || !this.launcher) return;

                    if (this.pingDelay) this.pingDelay -= ctx.dt;
                    if (this.pingDelay != null && this.pingDelay <= 0) {
                        this.ball.get(Pingable)!.ping();
                        this.flag.get(Pingable)!.ping();
                        this.pingDelay = null;
                    }

                    const state = this.gameObject.get(LevelControllerState);


                    let targetCamera = this.wantedCamera;
                    if (ctx.input.isMouseHeld("left")) {
                        this.timeSinceLastDrag = 0;
                        targetCamera = this.launcher.get(BallLauncherState).clickOrigin
                            ? this.followCamera
                            : this.dragCamera;
                    }

                    this.timeSinceLastDrag += ctx.dt;

                    if (this.timeSinceLastDrag > 90) {
                        targetCamera = this.followCamera;
                    }


                    if (this.wantedCamera !== targetCamera) {
                        this.wantedCamera = targetCamera;
                        new DestroyRequest(this.currentCamera).post(ctx);
                        const oldPos = this.currentCamera.get(CameraOperator)!.position.clone();
                        new CreateRequest(targetCamera!, undefined, (go) => {
                            this.currentCamera = go;
                            this.currentCamera.get(CameraOperator)!.position = oldPos;
                        }).post(ctx);
                    }

                    for (const broadcast of ctx.events.get(LevelBroadcast)) {
                        switch (broadcast.type) {
                            case "finish": {
                                state.completed = true;
                                // new DestroyRequest(this.ball as GameObject<any>).post(ctx);
                                break;
                            }
                            case "launch": {
                                state.justReset = false;
                                break;
                            }
                            case "ob": {
                            }
                        }
                        // new DestroyRequest(this.ball).post(ctx);
                    }

                    if (state.completed) {
                        this.switchDelay -= ctx.dt;
                        if (this.switchDelay < 0) {
                            new SceneTransferRequest(state.nextHole ?? "scenes/main1").post(ctx);
                        }
                        return;
                    }

                    if (this.ball.get(BallState)!.atRest) {
                        state.lastLie = this.ball.transform.position.clone();
                        state.timeSinceLastShot = 0;
                        if (state.state !== "start") state.state = "rest";
                    } else {
                        state.timeSinceLastShot += ctx.dt;
                        state.state = "moving";
                    }

                    if (
                        Math.abs(this.ball.transform.position.x) > state.inBoundsRange.x
                        || Math.abs(this.ball.transform.position.y) > state.inBoundsRange.y) {
                        // out of bounds
                        this.ball.transform.position = state.lastLie.clone();
                        state.justReset = true;
                        state.state = "rest";
                        this.ball.get(BallState)!.atRest = true;
                        this.ball.get(BallState)!.restingTime = 0;
                        this.ball.get(Pingable)!.ping();
                        this.ball.expect(PhysicsBody).get(PhysicsBody).velocity = new Vector2(0,0);
                        new LevelBroadcast("ob").post(ctx);
                    }
                }
            });
    }
)