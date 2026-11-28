import type { CapacitorConfig } from "@capacitor/cli";

// Capacitor wraps the Vite build (dist/) in a native Android/iOS app.
const config: CapacitorConfig = {
    appId: "com.wnuspl.gravitygolf",
    appName: "Gravity Golf",
    webDir: "dist",
};

export default config;
