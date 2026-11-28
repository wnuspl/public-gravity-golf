import {
    Behavior,
    type BehaviorContext,
    Blueprint, Broadcast,
    Component,
    CreateRequest,
    DestroyRequest, SceneTransferRequest,
    Transform,
    Vector2
} from "@wnuspl/trellis";
import {BoxCollider, CircleCollider, Collider, CollisionEvent, PhysicsBody, SpriteRenderer} from "@wnuspl/trellis/stl";
import {BallState} from "./blueprints";


export class Asteroid extends Component {}

export const Planet = new Blueprint(
        (gameObject) => {
            gameObject
                .add(new SpriteRenderer({
                    textureAlias: "planet_coral_32.png",
                    z: 2
                }))
                .add(new Collider(new CircleCollider(0)))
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
        () => [PlanetRing]
    );

export class HoleComplete extends Broadcast {}


export const Flag = new Blueprint(
    (gameObject) => {
        gameObject
            .add(new SpriteRenderer({
                textureAlias: "flag_8x13.png",
                scale: new Vector2(3, 3)
            }))
            .add(new FlagState())
    },
    () => [new Blueprint(
        (gameObject) => {
            gameObject.transform.position.y = -4*3;
            gameObject
                .add(new Collider(new BoxCollider(new Vector2(16, 6))))
                .attach(class extends Behavior<Transform | Collider> {
                    update(ctx: BehaviorContext) {
                        CollisionEvent.each(this.gameObject, ctx, (other) => {
                            if (other.get(BallState)) {
                                const normal = this.gameObject.transform.position.normalized();
                                const perp = new Vector2(-normal.y, normal.x);
                                const incomingVelocity = other.expect(PhysicsBody).get(PhysicsBody).velocity;
                                const sidewaysSpeed = Math.abs(perp.dot(incomingVelocity));
                                if (sidewaysSpeed < 3) {
                                    new HoleComplete().post(ctx);
                                }
                            }
                        })
                    }
            })
        }
    )]
)

class FlagState extends Component {}


class PlanetBehavior extends Behavior<Transform | PhysicsBody | PlanetState | SpriteRenderer | Collider> {
    static G = 1;
    static SOFTEN = 25;
    /** World units per art pixel; the ball and flag are 1px art drawn at 3x. */
    static PIXEL_SIZE = 3;
    /** The planet_<color>_<size>.png sizes in assets/. */
    static SOURCE_SIZES = [16, 24, 32, 48];
    init(ctx: BehaviorContext) {
        const state = this.gameObject.get(PlanetState);
        state.radius = 16;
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


        this.gameObject.get(Collider).shape = new CircleCollider(state.radius);
        this.gameObject.get(PhysicsBody).mass = {
            coral: 0.4,
            teal: 0.7,
            ice: 0.2,
            purple: 1.2
        }[state.color] * state.radius * state.radius;

        if (state.flagAngle != null) {
            new CreateRequest(Flag, this.gameObject, (gameObject) => {
                const invScale = 1/this.gameObject.transform.scale.x; // assumes circle
                gameObject.transform.scale = new Vector2(invScale, invScale);
                gameObject.transform.position.x = (state.radius+12*invScale) * Math.cos(state.flagAngle!)
                gameObject.transform.position.y = (state.radius+12*invScale) * Math.sin(state.flagAngle!)
                gameObject.transform.rotation = Math.PI / 2 - state.flagAngle!;
            }).post(ctx);
        }
    }
    update(ctx: BehaviorContext) {
        this.gameObject.transform.rotation += ctx.dt * this.gameObject.get(PlanetState).rotationSpeed;

        // g = (G × M) / r²
        for (const asteroid of ctx.scene.query([Asteroid, PhysicsBody])) {
            const asteroidPhysicsBody = asteroid.get(PhysicsBody);
            const delta = this.gameObject.transform.position.minus(asteroid.transform.position);
            const r = delta.magnitude();
            const { worldScale } = this.gameObject.transform;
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


export const PlanetRing = new Blueprint(
    (gameObject) => {
        gameObject
            .add(new SpriteRenderer({
                textureAlias: "ring_128.png",
                z: 100
            }))
            .attach(class extends Behavior<Transform | SpriteRenderer> {
                update(ctx: BehaviorContext) {
                    const parent = ctx.scene.getParent(this.gameObject)!;
                    const radius = parent.get(PlanetState)!.cutoff;
                    this.gameObject.get(SpriteRenderer).scale = new Vector2(radius/(64), radius/(64));
                }
            })
    }
)

export const Moon = new Blueprint(
    (gameObject) => {
        gameObject.transform.scale = new Vector2(2,2);
        gameObject
            // .add(new SpriteRenderer({
            //     textureAlias: "moon_32.png"
            // }))
            .add(new PhysicsBody({
                gravityScale: 0,
                mass: 10000,
                velocity: new Vector2(-5,0)
            }))
            .add(new Collider(new CircleCollider(16)))
            .add(new Asteroid())
    }
)