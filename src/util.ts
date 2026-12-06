import {Behavior, type BehaviorContext } from "@wnuspl/trellis";
import {BoxCollider, CircleShape, GraphicsRenderer, PhysicsBody, type Shape, SpriteRenderer} from "@wnuspl/trellis/stl";
import {Blueprint, Vector2} from "@wnuspl/trellis";

export class Pingable extends GraphicsRenderer {
    color: string;
    radius: number;
    duration: number;
    initial: number;
    width: number;
    time: number | null = null;
    circle: CircleShape | null = null;
    constructor({ color, radius, duration, initial, width }: { color: string; radius: number; duration: number; initial: number; width: number }) {
        super({
            pixelSize: 4
        });
        this.color = color;
        this.radius = radius;
        this.duration = duration;
        this.initial = initial;
        this.width = width;
    }
    ping(shift: number = 0) {
        this.time = shift;
        this.circle = this.add({
            type: "circle",
            radius: 0,
            stroke: {
                color: this.color,
                width: this.width
            },
        });
    }
}

export class PingableBehavior extends Behavior<Pingable> {
    update(ctx: BehaviorContext) {
        const state = this.gameObject.get(Pingable);
        if (state.time == null) return;

        const strength = state.initial + (1-state.initial)*Math.sin(3.14*state.time/(2*state.duration));
        state.circle!.radius = strength * state.radius;
        state.opacity = 1-strength;

        state.time += ctx.dt;
        if (state.time > state.duration) {
            state.time = null;
            state.circle = null;
            state.clear();
        }
    }
}

export class InversePingableBehavior extends Behavior<Pingable> {
    update(ctx: BehaviorContext) {
        const state = this.gameObject.get(Pingable);
        if (state.time == null) return;

        const easeInSine  = (u: number) => 1 - Math.cos((u * Math.PI) / 2);   // gentle pickup
        const easeInQuad  = (u: number) => u * u;                              // classic fall, a good default
        const easeInCubic = (u: number) => u * u * u;                          // lingers at the edge, then snaps in
        const easeInExpo  = (u: number) => (u === 0 ? 0 : Math.pow(2, 10 * u - 10)); // very dramatic, black-hole feel
        const k = 2.5;                                        // higher = slower at the edge, faster near the planet
        const easeGravity = (u: number) => Math.pow(u, k);

        const f = easeInExpo;

        const u = Math.min(state.time / state.duration, 1);
        const strength = 1 - (1 - state.initial) * f(u);

        state.circle!.radius = strength * state.radius;
        state.opacity = (1-strength)*0.25;

        state.time += ctx.dt;
        if (state.time > state.duration) {
            state.time = null;
            state.circle = null;
            state.clear();
        }
    }
}

export const Wall = new Blueprint(
    (gameObject) => {
        gameObject.transform.scale = new Vector2(4, 4);
        return gameObject
            .add(new SpriteRenderer({
                textureAlias: "wall_bumper_72x8.png"
            }))
            .add(new BoxCollider(new Vector2(72,8)))
            .add(new PhysicsBody({
                gravityScale: 0,
                static: true
            }));
    }
);
