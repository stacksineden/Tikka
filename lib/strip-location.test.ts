import { describe, expect, it } from "vitest";
import { stripLocation } from "./strip-location";

const enc = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const text = async (b: Blob) => Array.from(new Uint8Array(await b.arrayBuffer()), (x) => String.fromCharCode(x)).join("");
const box = (name: string, body: string) => {
  const n = 8 + body.length;
  return String.fromCharCode((n >> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255) + name + body;
};

/** A little-endian EXIF block: camera make, and a GPS block with a latitude. */
function exif(): string {
  const b = new Uint8Array(100);
  const v = new DataView(b.buffer);
  b.set(enc("II"));
  v.setUint16(2, 42, true);
  v.setUint32(4, 8, true);
  v.setUint16(8, 2, true);
  v.setUint16(10, 0x010f, true); v.setUint16(12, 2, true); v.setUint32(14, 4, true); b.set(enc("Cam\0"), 18);
  v.setUint16(22, 0x8825, true); v.setUint16(24, 4, true); v.setUint32(26, 1, true); v.setUint32(30, 40, true);
  v.setUint16(40, 1, true);
  v.setUint16(42, 2, true); v.setUint16(44, 5, true); v.setUint32(46, 3, true); v.setUint32(50, 60, true);
  b.set(enc("LATITUDELATITUDELATITUDE"), 60);
  return String.fromCharCode(...b);
}

describe("photos", () => {
  it("blanks a JPEG's GPS and keeps the camera and the picture", async () => {
    const body = "Exif\0\0" + exif();
    const xmp = 'http://ns.adobe.com/xap/1.0/\0<x exif:GPSLatitude="6,31.4N" tiff:Model="R5"/>';
    const seg = (s: string) => "\xff\xe1" + String.fromCharCode((s.length + 2) >> 8, (s.length + 2) & 255) + s;
    const file = new Blob([enc("\xff\xd8" + seg(body) + seg(xmp) + "\xff\xda\0\x08LATITUDE picture")], { type: "image/jpeg" });
    const out = await stripLocation(file, "photo");
    const s = await text(out);
    expect(out.size).toBe(file.size);
    expect(out.type).toBe("image/jpeg");
    expect(s.match(/LATITUDE/g)).toHaveLength(1); // only the picture's own bytes
    expect(s).not.toContain("6,31.4N");
    expect(s).toContain("Cam\0");
    expect(s).toContain('tiff:Model="R5"');
  });
  it("finds it in a HEIC", async () => {
    const file = new Blob([enc(box("ftyp", "heic") + "xxxxExif\0\0" + exif() + "tiles")]);
    const s = await text(await stripLocation(file, "photo"));
    expect(s).not.toContain("LATITUDE");
    expect(s).toContain("tiles");
  });
  it("leaves a photo without a location exactly as it is", async () => {
    const file = new Blob([enc("\xff\xd8\xff\xda\0\x08abc")]);
    expect(await stripLocation(file, "photo")).toBe(file);
  });
});

describe("videos", () => {
  it("blanks an iPhone's location after the video data", async () => {
    const mdat = "+06.5244+003.3792/ is video data here";
    const file = new Blob([enc(box("ftyp", "qt  ") + box("mdat", mdat) + box("moov", "com.apple.quicktime.location.ISO6709 com.apple.quicktime.model +06.5244+003.3792+012.000/ iPhone"))]);
    const out = await stripLocation(file, "video");
    const s = await text(out);
    expect(out.size).toBe(file.size);
    expect(s).toContain(mdat);
    expect(s).not.toContain("location.ISO6709");
    expect(s).not.toContain("+06.5244+003.3792+012.000/");
    expect(s).toContain("com.apple.quicktime.model");
  });
  it("blanks an Android phone's location", async () => {
    const file = new Blob([enc(box("ftyp", "mp42") + box("moov", box("udta", box("\xa9xyz", "\0\x12\x15\xc7+06.5244+003.3792/")) + "rest"))]);
    const s = await text(await stripLocation(file, "video"));
    expect(s).not.toContain("6.5244");
    expect(s).toContain("free");
    expect(s).toContain("rest");
  });
  it("leaves something that isn't a video alone", async () => {
    const file = new Blob([enc("hello there, not a video")]);
    expect(await stripLocation(file, "video")).toBe(file);
  });
});
