import type { CapacitorConfig } from "@capacitor/cli";

const hostedUrl = process.env.CAPACITOR_SERVER_URL?.trim();

const config: CapacitorConfig = {
  appId: "com.tayebiahmed.binancesmartscanner",
  appName: "Binance Smart Scanner AI",
  webDir: "dist",
  android: {
    backgroundColor: "#060A13"
  },
  server: hostedUrl
    ? {
        url: hostedUrl,
        cleartext: false
      }
    : undefined
};

export default config;
