import { describe, expect, it } from "vitest";
import { z } from "zod";
import { isValidAuthEmail } from "../../src/client/auth-validation";

describe("lightweight authentication email validation", () => {
  it.each([
    "admin@example.com",
    "a.b+tag@example.co",
    "user_name@sub-domain.example",
    "first-last@example-domain.org",
    "a'b@example.test",
    "invalid",
    "name@localhost",
    "name@example.c",
    ".name@example.com",
    "name..part@example.com",
    "name.@example.com",
    "name@-example.com",
    "name@example.com ",
    "名称@example.com",
  ])("matches the server Zod email rule for %s", (email) => {
    expect(isValidAuthEmail(email)).toBe(z.string().email().safeParse(email).success);
  });
});
