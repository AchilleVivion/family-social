import { describe, expect, it } from "vitest";
import { memberSpacePolicy } from "./policy";

describe("memberSpacePolicy", () => {
  it("lets members read and write the modality Space", () => {
    expect(memberSpacePolicy()).toMatchObject({
      $type: "org.atgrp.policy",
      publicRead: false,
      grants: expect.arrayContaining([
        expect.objectContaining({ role: "member", read: true, write: true }),
      ]),
    });
  });
});
