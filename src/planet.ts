import {
    Behavior,
    type BehaviorContext,
    Blueprint, Broadcast,
    Component,
    CreateRequest,
    DestroyRequest, type Scene, SceneTransferRequest, Tag,
    Transform,
    Vector2
} from "@wnuspl/trellis";
import {
    BoxCollider,
    CircleCollider,
    Collider,
    CollisionEvent,
    GraphicsRenderer,
    PhysicsBody,
    SpriteRenderer
} from "@wnuspl/trellis/stl";
import {BallState, BallTag} from "./ball";
import {InversePingableBehavior, Pingable, PingableBehavior} from "./util";
import {LevelBroadcast} from "./level-controller";


export class Asteroid extends Tag<PhysicsBody> {}

export const Planet = new Blueprint(
        (gameObject) => {
            gameObject
                .add(new SpriteRenderer({
                    textureAlias: "planet_coral_32.png",
                    z: 2
                }))
                .add(new CircleCollider(0))
                .add(new PhysicsBody({
                    gravityScale: 0,
                    static: true,
                }))
                .add(new PlanetState({
                    flagAngle: null,
                    color: "coral",
                    rotationSpeed: 0.004
                }))
                .attach(PlanetBehavior)
        },
    () => [
        new Blueprint((gameObject) =>
            gameObject
                .add(new SpriteRenderer({
                    textureAlias: "haze_coral_80.png",
                    z:-10,
                    opacity: 0.2
                }))
                .attach(class extends Behavior<SpriteRenderer> {
                    time: number = Math.random()*10000;
                    update(ctx: BehaviorContext) {
                        this.time += ctx.dt;
                        const range = 0.1
                        const min = 0.8
                        this.gameObject.get(SpriteRenderer).opacity = min + range+(range*Math.sin(this.time/60));
                        this.gameObject.transform.rotation = -2*ctx.scene.getParent(this.gameObject)!.worldTransform.worldRotation
                    }
                })
        )
    ]
    );


export const Flag = new Blueprint(
    (gameObject) => {
        gameObject
            .add(new SpriteRenderer({
                textureAlias: "flag_8x13.png",
                scale: new Vector2(3, 3)
            }))
            .add(new FlagState())
            .add(new Pingable({
                color: "#ddaa00",
                radius: 50,
                duration: 40,
                initial: 0.3,
                width: 4
            }))
            .attach(PingableBehavior)
    },
    () => [new Blueprint(
        (gameObject) => {
            gameObject.transform.position.y = -8*3;
            gameObject
                // .add(new SpriteRenderer({
                //     textureAlias: "pixel.png",
                //     scale: new Vector2(12, 36)
                // }))
                .add(new BoxCollider(new Vector2(12, 36)))
                .attach(class extends Behavior<Transform | BoxCollider> {
                    update(ctx: BehaviorContext) {
                        CollisionEvent.each(this.gameObject, ctx, (other) => {
                            if (other.get(BallTag)) {
                                const normal = this.gameObject.transform.position.normalized();
                                const perp = new Vector2(-normal.y, normal.x);
                                const incomingVelocity = other.expect(PhysicsBody).get(PhysicsBody).velocity;
                                const sidewaysSpeed = Math.abs(perp.dot(incomingVelocity));
                                if (sidewaysSpeed < 3) {
                                    new LevelBroadcast("finish").post(ctx);
                                    other.get(BallState)!.sink(this.gameObject);
                                    other.get(PhysicsBody)!.restitution = 0;
                                }
                            }
                        })
                    }
            })
        }
    )]
)

export class FlagState extends Component {}

/** Collider radius of every planet, before its transform scale. */
const PLANET_RADIUS = 16;

/**
 * Builds the flag on each planet that has a flagAngle. Call it right after the
 * scene file is loaded, so the flag exists before any behavior's init() runs.
 */
export function buildFlags(scene: Scene) {
    for (const planet of scene.query([PlanetState])) {
        const flagAngle = planet.get(PlanetState).flagAngle;
        if (flagAngle == null) continue;
        const flag = scene.build(Flag, planet);
        const invScale = 1/planet.transform.scale.x; // assumes circle
        flag.transform.scale = new Vector2(invScale, invScale);
        flag.transform.position.x = (PLANET_RADIUS+12*invScale) * Math.cos(flagAngle);
        flag.transform.position.y = (PLANET_RADIUS+12*invScale) * Math.sin(flagAngle);
        flag.transform.rotation = Math.PI / 2 - flagAngle;
    }
}


class PlanetBehavior extends Behavior<Transform | PhysicsBody | PlanetState | SpriteRenderer | CircleCollider> {
    static G = 1;
    static SOFTEN = 25;
    /** World units per art pixel; the ball and flag are 1px art drawn at 3x. */
    static PIXEL_SIZE = 3;
    /** The planet_<color>_<size>.png sizes in assets/. */
    static SOURCE_SIZES = [16, 24, 32, 48];
    init(ctx: BehaviorContext) {
        const state = this.gameObject.get(PlanetState);
        state.radius = PLANET_RADIUS;
        state.cutoff = state.radius * 4;



        const colorTemplate = {
            coral: "planet_coral_X.png",
            purple: "planet_purple_X.png",
            teal: "planet_teal_X.png",
            ice: "planet_ice_X.png",
        }[state.color];

        // Pick the planet art whose pixels come out closest to PIXEL_SIZE world
        // units once the planet is scaled, so every planet's pixels match the
        // ball and flag. The sprite is always drawn at the collider's diameter.
        const transformScale = Math.max(this.gameObject.transform.scale.x, this.gameObject.transform.scale.y);
        const diameter = state.radius * 2;
        const idealSize = diameter * transformScale / PlanetBehavior.PIXEL_SIZE;
        const sourceSize = PlanetBehavior.SOURCE_SIZES.reduce((best, size) =>
            Math.abs(Math.log(size / idealSize)) < Math.abs(Math.log(best / idealSize)) ? size : best);
        const spriteRendererScale = diameter / sourceSize;

        this.gameObject.get(SpriteRenderer).textureAlias = colorTemplate.replace("X", sourceSize.toString());
        this.gameObject.get(SpriteRenderer).scale = new Vector2(spriteRendererScale, spriteRendererScale);


        this.gameObject.get(CircleCollider).radius = state.radius;
        const density = {
            coral: 0.4,
            teal: 0.7,
            ice: 0.2,
            purple: 1.2
        }[state.color];

        // const color = "#ffffff";
        const color = {
            coral: "#ffdecd",
            teal: "#d6fff0",
            ice: "#ffffff",
            purple: "#e8e0ff",
        }[state.color];

        ctx.scene.getChildren(this.gameObject).forEach(child => {
            if (child.get(FlagState)) return;
            child.get(SpriteRenderer)!.textureAlias = {
                coral: "haze_flat_3step_dither_coral_128.png",
                teal: "haze_flat_3step_dither_teal_128.png",
                purple: "haze_flat_3step_dither_purple_128.png",
                ice: "haze_purple_128.png",
            }[state.color]
        });

        new CreateRequest(PlanetRing(1/(density), color), this.gameObject).post(ctx);

        this.gameObject.get(PhysicsBody).mass = density* state.radius * state.radius;
    }
    update(ctx: BehaviorContext) {
        this.gameObject.transform.rotation += ctx.dt * this.gameObject.get(PlanetState).rotationSpeed;

        // g = (G × M) / r²
        for (const asteroid of ctx.scene.query([Asteroid])) {
            const asteroidPhysicsBody = asteroid.get(PhysicsBody);
            const delta = this.gameObject.transform.position.minus(asteroid.transform.position);
            const r = delta.magnitude();
            const { worldScale } = this.gameObject.worldTransform;
            const maxWorldScale = Math.max(worldScale.x, worldScale.y);
            const cutoff = this.gameObject.get(PlanetState).cutoff * maxWorldScale;
            if(r > cutoff) continue;

            const m = this.gameObject.get(PhysicsBody).mass * maxWorldScale * maxWorldScale;
            const strength = (PlanetBehavior.G * m) / (r * r + PlanetBehavior.SOFTEN);

            const acceleration = delta.scaled(strength / r * ctx.dt);

            asteroidPhysicsBody.velocity.add(acceleration);
            // Surface friction for the ball lives in BallController.
        }
    }
}

export class PlanetState extends Component {
    flagAngle: number | null;
    color: "coral" | "purple" | "teal" | "ice";
    rotationSpeed: number = 0;
    radius: number = 0;
    cutoff: number = 0;
    constructor(args: { flagAngle: number | null, color: "coral" | "purple" | "teal" | "ice", rotationSpeed: number }) {
        super();
        this.flagAngle = args.flagAngle;
        this.color = args.color;
        this.rotationSpeed = args.rotationSpeed;
    }
}


const RING_DURATION = 180;
const RING_INTERVAL =0;
export const PlanetRing = (speed:number, color:string) => new Blueprint(
    (gameObject) => {
        gameObject
            .add(new SpriteRenderer({
                textureAlias: "dotted_ring_256_2px.png",
                z: 100,
                opacity: 0.3
            }))
            .add(new Pingable({
                color,
                radius: 64,
                duration: RING_DURATION*speed,
                initial: 0.0,
                width: 1.5
            }))
            .attach(InversePingableBehavior)
            .attach(class extends Behavior<Pingable | SpriteRenderer> {
                time:number = Math.random()*(RING_DURATION+RING_INTERVAL)*speed;
                init(ctx: BehaviorContext) {
                    const scale = ctx.scene.getParent(this.gameObject)!.worldTransform.worldScale.x;
                    this.gameObject.get(Pingable).pixelSize = 4/scale;
                    this.gameObject.get(SpriteRenderer).scale = new Vector2(0.5, 0.5);
                }
                update(ctx: BehaviorContext) {
                    if (this.time > (RING_DURATION+RING_INTERVAL)*speed) {
                        this.time = 0;
                        this.gameObject.get(Pingable).ping();
                    } else {
                        this.time += ctx.dt;
                    }
                }
            })
    }
)