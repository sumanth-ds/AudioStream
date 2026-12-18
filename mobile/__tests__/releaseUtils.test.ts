import {
  compareVersions,
  isNewerVersion,
  toLatestRelease,
} from "../src/updates/releaseUtils";

describe("releaseUtils", () => {
  it("compares semantic and -build.N versions accurately", () => {
    expect(compareVersions("0.0.1-build.54", "0.0.1-build.52")).toBe(1);
    expect(isNewerVersion("v0.0.1-build.55", "0.0.1-build.54")).toBe(true);
    expect(isNewerVersion("1.0.0", "1.0.0")).toBe(false);
    expect(isNewerVersion("1.0-build.1", "1.0-build.2")).toBe(false);
  });

  it("extracts AudioStream-release.apk and ignores debug APKs", () => {
    const release = toLatestRelease({
      tag_name: "v0.0.1-build.55",
      name: "AudioStream Release v0.0.1-build.55",
      assets: [
        {
          name: "app-debug.apk",
          browser_download_url: "https://example.com/app-debug.apk",
          size: 100,
        },
        {
          name: "AudioStream-release.apk",
          browser_download_url: "https://example.com/AudioStream-release.apk",
          size: 2048,
        },
      ],
    });
    expect(release).not.toBeNull();
    expect(release?.apkName).toBe("AudioStream-release.apk");
    expect(release?.version).toBe("0.0.1-build.55");
  });
});
