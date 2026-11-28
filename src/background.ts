import {Behavior, type BehaviorContext, Blueprint, Vector2} from "@wnuspl/trellis";
import {SpriteRenderer} from "@wnuspl/trellis/stl";

export const Starfield = new Blueprint(
    (gameObject) => {
        gameObject
            .add(new SpriteRenderer({
                textureAlias: "stars_mid_1920x1080.png",
                z: -100,
                scale: new Vector2(1.25, 1.25),
            }))
            .attach(class extends Behavior {
                init(ctx: BehaviorContext) {
                    this.gameObject.transform.position.add(new Vector2(
                        (Math.random() -0.5) * 200,
                        (Math.random() -0.5) * 200
                    ));
                }

                update(ctx: BehaviorContext) {
                    this.gameObject.transform.position.x += ctx.dt * 0.02;
                    this.gameObject.transform.position.y -= ctx.dt * 0.01;
                }
            })
    }
)