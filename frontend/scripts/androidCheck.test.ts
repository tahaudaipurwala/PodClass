import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs module without types
import { ALLOWED_PERMISSIONS, checkManifest, scanTree } from "../../mobile/scripts/checkAndroid.mjs";

const GOOD = `<manifest><application android:allowBackup="false"></application>
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.RECORD_AUDIO" /></manifest>`;

describe("Android manifest check", () => {
  it("accepts the shipped permissions", () => {
    expect(checkManifest(GOOD)).toEqual([]);
    expect([...ALLOWED_PERMISSIONS].sort()).toEqual([
      "android.permission.INTERNET",
      "android.permission.MODIFY_AUDIO_SETTINGS",
      "android.permission.RECORD_AUDIO",
    ]);
  });
  it("flags extra permissions, backups, debuggable and cleartext", () => {
    const bad = GOOD.replace("</manifest>", '<uses-permission android:name="android.permission.READ_CONTACTS" /></manifest>')
      .replace('allowBackup="false"', 'allowBackup="true" android:debuggable="true" android:usesCleartextTraffic="true" android:networkSecurityConfig="@xml/x"');
    const problems = checkManifest(bad).join("\n");
    expect(problems).toMatch(/READ_CONTACTS/);
    expect(problems).toMatch(/allowBackup/);
    expect(problems).toMatch(/debuggable/);
    expect(problems).toMatch(/cleartext/i);
    expect(problems).toMatch(/network security config/);
  });
});

describe("Android file scan", () => {
  it("finds a key in packed web files and in a binary dex, and a source map", () => {
    const dir = mkdtempSync(join(tmpdir(), "and-"));
    mkdirSync(join(dir, "assets"));
    writeFileSync(join(dir, "assets", "app.js"), 'const k="AIza' + "A".repeat(35) + '";');
    writeFileSync(join(dir, "classes.dex"), Buffer.from("xx GEMINI_API_KEY yy", "latin1"));
    writeFileSync(join(dir, "assets", "app.js.map"), "{}");
    expect(scanTree(dir).findings.length).toBe(2); // the dex is skipped without `binary`
    expect(scanTree(dir, { binary: true }).findings.length).toBe(3);
  });
  it("passes a clean tree", () => {
    const dir = mkdtempSync(join(tmpdir(), "and-"));
    writeFileSync(join(dir, "index.html"), "<html>PodClass</html>");
    expect(scanTree(dir).findings).toEqual([]);
  });
});

// @ts-expect-error plain .mjs module without types
import { checkInfoPlist } from "../../mobile/scripts/checkIos.mjs";

const PLIST = `<dict>
<key>NSMicrophoneUsageDescription</key><string>Only for spoken questions.</string>
<key>UIBackgroundModes</key><array><string>audio</string></array></dict>`;

describe("iOS Info.plist check", () => {
  it("accepts the shipped plist", () => {
    expect(checkInfoPlist(PLIST)).toEqual([]);
  });
  it("flags a missing microphone text, other prompts, relaxed https and other background modes", () => {
    expect(checkInfoPlist(PLIST.replace("Only for spoken questions.", " ")).join()).toMatch(/NSMicrophoneUsageDescription/);
    expect(checkInfoPlist(PLIST.replace("</dict>", "<key>NSCameraUsageDescription</key><string>x</string></dict>")).join()).toMatch(/NSCameraUsageDescription/);
    expect(checkInfoPlist(PLIST.replace("</dict>", "<key>NSAppTransportSecurity</key><dict/></dict>")).join()).toMatch(/https only/);
    expect(checkInfoPlist(PLIST.replace("<string>audio</string>", "<string>audio</string><string>location</string>")).join()).toMatch(/UIBackgroundModes/);
    expect(checkInfoPlist(PLIST.replace("<key>UIBackgroundModes</key><array><string>audio</string></array>", "")).join()).toMatch(/UIBackgroundModes/);
  });
});
