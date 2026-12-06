import {Transform, type Profile, type AssetEntry, type InstanceConfig, Instance} from "@wnuspl/trellis";
import { GameProfile, ResourceLoader, SceneLoader } from "@wnuspl/trellis/stl";
import { EditorProfile } from "@wnuspl/trellis/editor";
import {buildFlags, Planet, PlanetState} from "./planet";
import {LevelController, LevelControllerState} from "./level-controller";
import {Starfield} from "./background";
import {DragCamera, FollowCamera} from "./camera";
import {Ball} from "./ball";
import {Wall} from "./util";

// Platform-independent game setup. Each template's src/index.ts supplies the
// platform pieces (file access, the asset list) and calls startGame().

export type GameOptions = {
    mount: HTMLElement;
    resourceLoader: ResourceLoader;
    assets: AssetEntry[];
    editor?: boolean;
    scenePath?: string;
};

export function createSceneLoader(resourceLoader: ResourceLoader): SceneLoader {
    const sceneLoader = new SceneLoader(resourceLoader);
    // Components a scene file may store. The keys are the names used in the file.
    sceneLoader.components({ Transform, PlanetState });
    sceneLoader.register(
        { alias: "ball", blueprint: Ball },
        { alias: "planet", blueprint: Planet },
        { alias: "wall", blueprint: Wall },
    );
    return sceneLoader;
}

export let GLOBAL_INSTANCE_CONFIG: InstanceConfig | undefined = undefined;

function loadHoles(instance: Instance, sceneLoader: SceneLoader, basePath: string, count: number) {
    for (let i=1; i<=count; i++) {
        const scene = instance.createScene(`${basePath}${i}`);
        scene.onInit(async (scene) => {
            await sceneLoader.load(scene, `${basePath}${i}.json`);
            buildFlags(scene);
            const controller = scene.build(LevelController);
            // const camera = scene.build(FollowCamera);
            // Camera is created by LevelController.
            controller.get(LevelControllerState).nextHole = (i==count) ? null : `${basePath}${i+1}`;
            controller.get(LevelControllerState).number = i;
            scene.build(Starfield)
        });
    }
    return `${basePath}${1}`;
}


export async function startGame({
    mount,
    resourceLoader,
    assets,
    editor = false,
    scenePath = "scenes/main1",
}: GameOptions): Promise<Profile> {
    const sceneLoader = createSceneLoader(resourceLoader);

    console.log(scenePath);

    const profile: Profile = editor
        ? new EditorProfile({ mount, sceneLoader, scenePath: `${scenePath}.json` })
        : new GameProfile({ mount });
    profile.instance.config.assets = assets;
    profile.instance.config.backgroundColor = "#10101a";
    GLOBAL_INSTANCE_CONFIG = profile.instance.config;
    profile.instance.config.viewport.size.x =  1200;

    if (!editor) {
        // EditorProfile loads the scene itself; the game does it here.
        let firstHole = loadHoles(profile.instance, sceneLoader, "scenes/main", 9);
        console.log("First hole " + firstHole);
        if (scenePath.length > 2) firstHole = scenePath;
        profile.instance.sceneManager.setScene(firstHole);
    }

    await profile.init();
    return profile;
}
