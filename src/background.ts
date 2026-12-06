import {Behavior, type BehaviorContext, Blueprint, GameObject, Vector2} from "@wnuspl/trellis";
import {SpriteRenderer} from "@wnuspl/trellis/stl";

class FixedParallax extends Behavior {
    rootPos!: Vector2;
    parallaxStrength!: number;
    constructor(gameObject: GameObject, config: { parallaxStrength: number }) {
        super(gameObject);
        this.parallaxStrength = config.parallaxStrength;
    }
    init(ctx: BehaviorContext) {
        this.gameObject.transform.position.add(new Vector2(
            (Math.random() -0.5) * 200,
            (Math.random() -0.5) * 200
        ));
        this.rootPos = this.gameObject.transform.position.clone();
    }

    update(ctx: BehaviorContext) {
        const parallax = ctx.camera.position.scaled(this.parallaxStrength);
        this.gameObject.transform.position = this.rootPos.plus(parallax);
    }
}


export const StarfieldForeground = new Blueprint(
    (gameObject) => {
        gameObject
            .add(new SpriteRenderer({
                textureAlias: "stars_mid_1920x1080.png",
                z: -100,
                scale: new Vector2(1.5, 1.5),
            }))
            .attach(FixedParallax, { parallaxStrength: 0.6 })
    },
)

export const StarfieldMidground = new Blueprint(
    (gameObject) => {
        gameObject
            .add(new SpriteRenderer({
                textureAlias: "stars_mid_1920x1080.png",
                z: -100,
                scale: new Vector2(1.7, 1.7),
                opacity: 0.7
            }))
            .attach(FixedParallax, { parallaxStrength: 0.7 })
    },
)

export const StarfieldBackground = new Blueprint(
    (gameObject) => {
        gameObject
            .add(new SpriteRenderer({
                textureAlias: "stars_mid_1920x1080.png",
                z: -100,
                scale: new Vector2(2, 2),
                opacity: 0.4
            }))
            .attach(FixedParallax, { parallaxStrength: 0.8 })
    }
)


export const Starfield = new Blueprint(
    () => {},
    () => [StarfieldBackground, StarfieldMidground, StarfieldForeground]
)