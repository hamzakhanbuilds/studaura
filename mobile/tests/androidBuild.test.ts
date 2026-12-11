import { existsSync, readFileSync } from "fs";
import { resolve } from "path";
import { describe, expect, it } from "vitest";

const workflowPath = resolve(__dirname, "../../.github/workflows/android-apk.yml");
const appJson = JSON.parse(readFileSync(resolve(__dirname, "../app.json"), "utf8"));

describe("Android build", () => {
  it("has an Android package name", () => {
    expect(appJson.expo.android.package).toBe("com.hamzakhanbuilds.studaura");
  });
  it("the APK workflow builds a release APK and uploads it", () => {
    expect(existsSync(workflowPath)).toBe(true);
    const yml = readFileSync(workflowPath, "utf8");
    expect(yml).toMatch(/workflow_dispatch/);
    expect(yml).toMatch(/expo prebuild --platform android/);
    expect(yml).toMatch(/assembleRelease/);
    expect(yml).toMatch(/upload-artifact/);
    expect(yml).toMatch(/StudAura\.apk/);
  });
});
