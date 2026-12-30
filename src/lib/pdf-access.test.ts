import { afterEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "../middleware";
import { createGoogleSessionCookie } from "./google-auth";

const originalEnv = { ...process.env };

function configureGoogleAuth() {
  process.env.GOOGLE_CLIENT_ID = "test-google-client-id";
  process.env.GOOGLE_CLIENT_SECRET = "test-google-client-secret";
  process.env.AUTH_SECRET = "test-auth-secret-value";
  process.env.ALLOWED_GOOGLE_EMAILS = "allowed.one@example.test";
}

afterEach(() => {
  process.env = { ...originalEnv };
});

describe("stored quote PDF access", () => {
  it("refuses a stored PDF when nobody is signed in", async () => {
    configureGoogleAuth();
    const request = new NextRequest("http://localhost:3000/api/quote-pdfs/1");
    const response = await middleware(request);
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Sign in with Google first." });
  });

  it("lets a signed-in allowed account through to the PDF route", async () => {
    configureGoogleAuth();
    const cookie = await createGoogleSessionCookie("allowed.one@example.test");
    const request = new NextRequest("http://localhost:3000/api/quote-pdfs/1", {
      headers: { cookie: `mentalload_google=${cookie}` },
    });
    const response = await middleware(request);
    expect(response.status).toBe(200);
  });
});
