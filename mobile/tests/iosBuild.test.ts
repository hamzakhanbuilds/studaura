import { existsSync, readFileSync } from "fs";
import { resolve } from "path";
import { describe, expect, it } from "vitest";

const appJson = JSON.parse(readFileSync(resolve(__dirname, "../app.json"), "utf8"));
const workflowPath = resolve(__dirname, "../../.github/workflows/ios-ipa.yml");

describe("unsigned iPhone build", () => {
  it("app.json names an iOS bundle id, which expo prebuild needs to run unattended", () => {
    expect(appJson.expo.ios.bundleIdentifier).toMatch(/^[a-z0-9]+(\.[a-z0-9]+)+$/i);
  });

  it("app.json keeps the camera permission text", () => {
    expect(appJson.expo.ios.infoPlist.NSCameraUsageDescription).toBeTruthy();
  });

  it("the IPA workflow builds without code signing and uploads the file", () => {
    expect(existsSync(workflowPath)).toBe(true);
    const yml = readFileSync(workflowPath, "utf8");
    expect(yml).toMatch(/runs-on:\s*macos-/);
    expect(yml).toContain("expo prebuild --platform ios");
    expect(yml).toContain("CODE_SIGNING_ALLOWED=NO");
    expect(yml).toContain("Payload");
    expect(yml).toContain("actions/upload-artifact");
  });
});
