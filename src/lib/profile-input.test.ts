import test from "node:test";
import assert from "node:assert/strict";
import { profileInputSchema } from "@/lib/profile-input";

test("accepts partially completed profiles with null optional fields", () => {
  const result = profileInputSchema.parse({
    slug: null,
    displayName: null,
    bio: null,
    xHandle: null,
    discordUsername: null,
    avatarUrl: null
  });
  assert.deepEqual(result, {
    slug: "",
    displayName: "",
    bio: "",
    xHandle: "",
    discordUsername: "",
    avatarUrl: ""
  });
});

test("ignores legacy website fields", () => {
  const result = profileInputSchema.parse({
    slug: "holder-one",
    displayName: "Holder One",
    bio: "",
    xHandle: "",
    discordUsername: "",
    avatarUrl: "/api/image-proxy?url=owned-nft",
    links: [{ label: null, url: "example.com/profile" }]
  });
  assert.equal("links" in result, false);
});
