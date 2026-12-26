import { expect, it } from "vitest";
import { signUrl } from "./r2-sign";

it("signs like Amazon's published example", () => {
  const url = signUrl({
    method: "GET", host: "examplebucket.s3.amazonaws.com", path: "/test.txt", seconds: 86400, region: "us-east-1",
    accessKeyId: "AKIAIOSFODNN7EXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", now: new Date("2013-05-24T00:00:00Z"),
  });
  expect(url).toContain("X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404");
});
