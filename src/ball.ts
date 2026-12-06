import {
    Behavior,
    Blueprint,
    Vector2,
    type BehaviorContext,
    Transform,
    Component,
    CreateRequest,
    DestroyRequest, PixiAssetManager, PixiApplication, Registry, Scene, type InstanceContext, FrameEventStore,
    FrameRequestStore, SceneManager, DOMInput, Camera, GameObject, DummyClock, Tag
} from "@wnuspl/trellis";
import {
    CircleCollider,
    Collider,
    CollisionEvent,
    PhysicsBody,
    SpriteRenderer,
    SpriteAnimation, OnclickEvent, BoxCollider, PhysicsProcess, CameraOperator, GraphicsRenderer, TextRendererComponent,
} from "@wnuspl/trellis/stl";
import {Asteroid, Planet, PlanetState} from "./planet";
import {GLOBAL_INSTANCE_CONFIG} from "./game";
import {Pingable, PingableBehavior} from "./util";
import {AimDot, BallLauncher} from "./ball-launcher";




export const Ball = new Blueprint(
    (gameObject) => {
        return gameObject
            .add(new SpriteRenderer({
                textureAlias: "ball_white_8.png",
                scale: new Vector2(3, 3)
            }))
            .add(new CircleCollider(12))
            .add(new Asteroid())
            .add(new PhysicsBody({
                gravityScale: 0,
                mass: 1,
                restitution: 0.5
            }))
            .add(new BallState())
            .add(new BallTag())
            .add(new Pingable({
                color: "#ffffff",
                radius: 50,
                duration: 40,
                initial: 0.3,
                width: 4
            }))
            .attach(BallController)
            .attach(PingableBehavior)
    },
    () => [
        BallLauncher
    ]
)

export class BallTag extends Tag<BallState | PhysicsBody | CircleCollider> {}

export class BallState extends Component {
    queuedLaunch: Vector2 | null = null;
    lastTrail: Vector2 = new Vector2(0,0);
    landedOn: GameObject | null = null;
    landedAngle: number | null = null;
    landedDistance: number | null = null;
    restingTime: number = 0;
    atRest: boolean = true;
    inCup: boolean = false;
    cup: GameObject | null = null;
    launch(velocity: Vector2) {
        this.queuedLaunch = velocity;
    }
    sink(cup: GameObject) {
        this.inCup = true;
        this.cup = cup;
    }
}

const BALL_RADIUS = 12;     // matches the ball's CircleCollider
const LAND_SPEED = 0.15;     // max sideways speed relative to the planet's surface
const LAND_TIME = 3;        // how long (in dt units) it must stay slow on the surface
const SURFACE_FRICTION = 0.97; // share of sliding speed kept per dt unit while touching a planet (lower = grippier)

class BallController extends Behavior<BallTag> {
    update(ctx: BehaviorContext) {
        const ballState = this.gameObject.get(BallState);
        const physicsBody = this.gameObject.get(PhysicsBody);
        if (ballState.queuedLaunch) {
            physicsBody.velocity = ballState.queuedLaunch.scaled(2);
            ballState.queuedLaunch = null;
            ballState.landedOn = null;
            ballState.restingTime = 0;
            ballState.atRest = false;
        }

        if (ballState.inCup) {
            new DestroyRequest(this.gameObject).post(ctx);
            const { position, rotation } = this.gameObject.transform;
            new CreateRequest(SinkingBall(ballState.cup!), undefined, (gameObject: GameObject) => {
                gameObject.transform.position = position
                gameObject.transform.rotation = rotation;
            }).post(ctx);
        }


        const speed = physicsBody.velocity.magnitude();

        if (!ballState.landedOn) {
            this.gameObject.transform.rotation += speed * ctx.dt * 0.04;

            let restingOn: GameObject | null = null;
            for (const planet of ctx.scene.query([PlanetState])) {
                const planetState = planet.get(PlanetState);
                const delta = this.gameObject.transform.position.minus(planet.transform.position);
                const r = delta.magnitude();
                const { worldScale } = planet.worldTransform;
                const surface = planetState.radius * Math.max(worldScale.x, worldScale.y) + BALL_RADIUS;
                if (r > surface + 1) continue;

                // Same idea as the Flag: only the speed along the surface, so the
                // planet's pull (which points into the planet) doesn't count.
                const normal = delta.normalized();
                const perp = new Vector2(-normal.y, normal.x); // counter-clockwise tangent
                // Positive rotation is clockwise, so the surface moves along -perp.
                const surfaceSpeed = -planetState.rotationSpeed * r;

                // Friction: drag the ball's sideways speed toward the surface's speed,
                // so a spinning planet carries the ball along. Only the sideways part
                // of the velocity changes; the radial part is left to the physics.
                const relative = perp.dot(physicsBody.velocity) - surfaceSpeed;
                const keep = Math.pow(SURFACE_FRICTION, ctx.dt);
                physicsBody.velocity.add(perp.scaled(relative * keep - relative));

                if (Math.abs(relative * keep) < LAND_SPEED) restingOn = planet;
                break;
            }

            ballState.restingTime = restingOn ? ballState.restingTime + ctx.dt : 0;

            if (restingOn && ballState.restingTime >= LAND_TIME) {
                ballState.landedOn = restingOn;
                const delta = this.gameObject.transform.position.minus(restingOn.transform.position);
                ballState.landedAngle = Math.atan2(delta.y, delta.x) + restingOn.transform.rotation;
                ballState.landedDistance = delta.magnitude();
                ballState.atRest = true;

                physicsBody.velocity = new Vector2(0, 0);
            }
        } else {
            this.gameObject.transform.rotation += ctx.dt * ballState.landedOn.get(PlanetState)!.rotationSpeed;
            const theta = ballState.landedAngle! - ballState.landedOn.transform.rotation;
            this.gameObject.transform.position = ballState.landedOn.transform.position.plus(
                new Vector2(Math.cos(theta), Math.sin(theta)).scaled(ballState.landedDistance!)
            );
        }




        // trail
        const SPACE = speed * speed + 5;
        if (!ballState.landedOn && this.gameObject.transform.position.minus(ballState.lastTrail).magnitude() > SPACE) {
            ballState.lastTrail = this.gameObject.transform.position.clone();
            new CreateRequest(AimDot, undefined, (gameObject) => {
                gameObject.transform.position = ballState.lastTrail.clone();
                gameObject.transform.scale = new Vector2(2,2);
                gameObject
                    .expect(SpriteRenderer)
                    .attach(class extends Behavior<Transform | SpriteRenderer> {
                        lifetime: number = 120;
                        update(ctx: BehaviorContext) {
                            this.lifetime -= ctx.dt;
                            this.gameObject.get(SpriteRenderer).opacity = this.lifetime/120;
                            if (this.lifetime <= 0) {
                                new DestroyRequest(this.gameObject).post(ctx);
                            }
                        }
                    })
            }).post(ctx);
        }
    }
}




const SinkingBall = (cup: GameObject) => new Blueprint(
    (gameObject) => {
        return gameObject
            .add(new SpriteRenderer({
                    textureAlias: "ball_white_8.png",
                    scale: new Vector2(3, 3)
                }))
            .attach(class extends Behavior{
                update(ctx: BehaviorContext) {
                    const target = cup.worldTransform.worldPosition;
                    const diff = target.minus(this.gameObject.transform.position);
                    this.gameObject.transform.position.add(diff.scaled(0.1*ctx.dt));
                }
            });
    }
)
