import {
    Behavior,
    type BehaviorContext,
    Blueprint,
    Component,
    DestroyRequest,
    GameObject, SceneTransferRequest,
    Vector2
} from "@wnuspl/trellis";
import {BallState} from "./blueprints";
import {PhysicsBody} from "@wnuspl/trellis/stl"
import {HoleComplete} from "./planet";

export class LevelControllerState extends Component {
    shots: number = 0;
    completed: boolean = false;
    lastLie: Vector2 = new Vector2(0,0);
    inBoundsRange: Vector2 = new Vector2(0,0);
    nextHole: string | null = null;
}

export const LevelController = new Blueprint(
    (gameObject) => {
        gameObject
            .add(new LevelControllerState())
            .attach(class extends Behavior<LevelControllerState> {
                ball: GameObject | undefined;
                init(ctx: BehaviorContext) {
                    this.ball = ctx.scene.query([BallState])[0];
                    this.gameObject.get(LevelControllerState).lastLie = this.ball.transform.position.clone();
                }
                update(ctx: BehaviorContext) {
                    if (!this.ball) return;

                    const state = this.gameObject.get(LevelControllerState);

                    for (const broadcast of ctx.events.get(HoleComplete)) {
                        console.log(broadcast);
                        state.completed = true;
                        // new DestroyRequest(this.ball).post(ctx);
                        new SceneTransferRequest(state.nextHole ?? "scenes/main1").post(ctx);
                    }



                    if (state.completed) return;

                    if (this.ball.expect(PhysicsBody).get(PhysicsBody).velocity.magnitude() < 0.01) {
                        state.lastLie = this.ball.transform.position.clone();
                    }

                    if (
                        Math.abs(this.ball.transform.position.x) > state.inBoundsRange.x
                        || Math.abs(this.ball.transform.position.y) > state.inBoundsRange.y) {
                        // out of bounds
                        this.ball.transform.position = state.lastLie.clone();
                        this.ball.expect(PhysicsBody).get(PhysicsBody).velocity = new Vector2(0,0);
                    }

                }
            })
        gameObject.get(LevelControllerState)!.inBoundsRange = new Vector2(1000,600);
    }
)