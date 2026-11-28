import {
    Behavior,
    Blueprint,
    Vector2,
    type BehaviorContext,
    Transform,
    Component,
    CreateRequest,
    DestroyRequest, PixiAssetManager, PixiApplication, Registry, Scene, type InstanceContext, FrameEventStore,
    FrameRequestStore, MutableFrameChanges, SceneManager, DOMInput, Camera, GameObject
} from "@wnuspl/trellis";
import {
    CircleCollider,
    Collider,
    CollisionEvent,
    PhysicsBody,
    SpriteRenderer,
    SpriteAnimation, OnclickEvent, BoxCollider, PhysicsProcess, CameraOperator,
} from "@wnuspl/trellis/stl";
import {Asteroid, Planet, PlanetState} from "./planet";
import {GLOBAL_INSTANCE_CONFIG} from "./game";


export const Ball = new Blueprint(
    (gameObject) => {
        gameObject
            .add(new SpriteRenderer({
                textureAlias: "ball_white_8.png",
                scale: new Vector2(3, 3)
            }))
            .add(new Collider(new CircleCollider(12)))
            .add(new Asteroid())
            .add(new PhysicsBody({
                gravityScale: 0,
                mass: 1,
                restitution: 0.5
            }))
            .add(new BallState())
            .attach(BallController)
    },
    () => [
        BallLauncher
    ]
)

export class BallState extends Component {
    queuedLaunch: Vector2 | null = null;
    lastTrail: Vector2 = new Vector2(0,0);
    landedOn: GameObject | null = null;
    landedAngle: number | null = null;
    landedDistance: number | null = null;
    restingTime: number = 0;
    launch(velocity: Vector2) {
        this.queuedLaunch = velocity;
    }
}

const BALL_RADIUS = 12;     // matches the ball's CircleCollider
const LAND_SPEED = 0.15;     // max sideways speed relative to the planet's surface
const LAND_TIME = 3;        // how long (in dt units) it must stay slow on the surface
const SURFACE_FRICTION = 0.95; // share of sliding speed kept per dt unit while touching a planet (lower = grippier)

class BallController extends Behavior<Transform | PhysicsBody | BallState> {
    update(ctx: BehaviorContext) {
        const ballState = this.gameObject.get(BallState);
        const physicsBody = this.gameObject.get(PhysicsBody);
        if (ballState.queuedLaunch) {
            physicsBody.velocity = ballState.queuedLaunch.scaled(2);
            ballState.queuedLaunch = null;
            ballState.landedOn = null;
            ballState.restingTime = 0;
        }

        const speed = physicsBody.velocity.magnitude();

        if (!ballState.landedOn) {
            this.gameObject.transform.rotation += speed * ctx.dt * 0.04;

            let restingOn: GameObject | null = null;
            for (const planet of ctx.scene.query([PlanetState])) {
                const planetState = planet.get(PlanetState);
                const delta = this.gameObject.transform.position.minus(planet.transform.position);
                const r = delta.magnitude();
                const { worldScale } = planet.transform;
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


class BallLauncherState extends Component {
    clickOrigin: null | Vector2 = null;
    currentVelocity: null | Vector2 = null;
    projectedPoints: null | Vector2[] = null;
}

export const BallLauncher = new Blueprint(
    (gameObject) => {
        gameObject.transform.scale = new Vector2(1, 1);
        gameObject
            .add(new Collider(new CircleCollider(256)))
            .add(new BallLauncherState())
            .attach(class extends Behavior<Transform | BallLauncherState> {
                update(ctx: BehaviorContext) {
                    const realBall = ctx.scene.getParent(this.gameObject)!;
                    this.gameObject.transform.rotation = -realBall.transform.rotation;
                    const state = this.gameObject.get(BallLauncherState);
                    if (OnclickEvent.wasClicked(this.gameObject, ctx, "left")) {
                        state.clickOrigin = ctx.camera.toWorldPosition(ctx.input.mouseScreenPosition());
                    }

                    if (state.clickOrigin) {
                        const delta = ctx.camera.toWorldPosition(ctx.input.mouseScreenPosition()).minus(state.clickOrigin);
                        state.currentVelocity = delta.scaled(-0.02);
                        GLOBAL_INSTANCE_CONFIG && (GLOBAL_INSTANCE_CONFIG.timeScale = 0.25);

                        // Calculate arc
                        const sandboxRegistry = new Registry();
                        const sandboxSceneManager = new SceneManager();
                        const sandboxScene = new Scene(sandboxRegistry);
                        sandboxSceneManager.registerScene("main", sandboxScene);
                        sandboxSceneManager.setScene("main");
                        sandboxScene.init();
                        const sandboxCtx: InstanceContext = {
                            dt: 1,
                            rawDt: 1,
                            scene: sandboxScene,
                            input: new DOMInput(),
                            events: new FrameEventStore(),
                            requests: new FrameRequestStore(),
                            changes: new MutableFrameChanges(),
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



                        const physicsProcess = new PhysicsProcess({
                            systems: {
                                assetManager: new PixiAssetManager(),
                                sceneManager: sandboxSceneManager,
                                application: new PixiApplication()
                            },
                            registry: sandboxRegistry
                        });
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
)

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
                           const parentPos = this.gameObject.transform.worldPosition;
                           dot.transform.position = projectedPoints[i*step].minus(parentPos);
                           dot.transform.scale = new Vector2(4 - 0.1*i, 4 - 0.1*i);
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


export const Wall = new Blueprint(
    (gameObject) => {
        gameObject
            .add(new SpriteRenderer({
                textureAlias: "wall_bumper_72x8.png"
            }))
            .add(new Collider(new BoxCollider(new Vector2(72,8))))
            .add(new PhysicsBody({
                gravityScale: 0,
                static: true
            }))
    }
)

