import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { CLOSED_MESSAGE, SIGNUP_NOT_READY, readAuthSettings, signUpGate } from "./auth/signup-gate.ts";
import { ENV_VARS, checkEnv } from "./env-check.ts";
import { contentSecurityPolicy, securityHeaders } from "./security-headers.ts";
import { readSiteUrl } from "./site-url.ts";

// Fake keys, built in pieces so secret scanners do not mistake them for real ones.
const PUBLISHABLE = ["sb", "publishable", "fakeTestKey0001"].join("_");
const SECRET = ["sb", "secret", "fakeTestKey0002"].join("_");
const jwt = (role: string) => `eyJhbGciOiJIUzI1NiJ9.${btoa(JSON.stringify({ role })).replace(/=+$/, "")}.fakesignature`;

const good = {
  NEXT_PUBLIC_SUPABASE_URL: "https://abcdefgh.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: PUBLISHABLE,
  SUPABASE_SECRET_KEY: SECRET,
  SITE_URL: "https://pangat-test.vercel.app",
};
const LAPTOP = false;
const VERCEL = true;

/** No message may contain any value we passed in. */
function assertNoValues(messages: string[], env: Record<string, string | undefined>) {
  for (const message of messages) {
    for (const [name, value] of Object.entries(env)) {
      if (value && value.length > 6) assert.ok(!message.includes(value), `${name}'s value was printed: ${message}`);
    }
  }
}

describe("SITE_URL when building", () => {
  for (const [where, onVercel] of [
    ["on Vercel", VERCEL],
    ["on the laptop", LAPTOP],
  ] as const) {
    it(`missing ${where}: a warning, and the build goes on`, () => {
      const env = { ...good, SITE_URL: undefined };
      const check = checkEnv(env, onVercel);
      assert.deepEqual(check.errors, []);
      assert.equal(check.warnings.length, 1);
      assert.match(check.warnings[0], /SITE_URL is not set/);
      assert.equal(readSiteUrl(undefined, onVercel).state, "missing");
      // Blank counts as missing.
      assert.deepEqual(checkEnv({ ...good, SITE_URL: "   " }, onVercel).errors, []);
    });

    it(`a correct https address ${where}, with or without a slash at the end`, () => {
      for (const value of ["https://pangat-test.vercel.app", "https://pangat-test.vercel.app/", "https://pangat-test.vercel.app//", "  https://pangat-test.vercel.app/  "]) {
        const check = checkEnv({ ...good, SITE_URL: value }, onVercel);
        assert.deepEqual(check, { errors: [], warnings: [] }, value);
        const site = readSiteUrl(value, onVercel);
        assert.ok(site.state === "ok" && site.base === "https://pangat-test.vercel.app", value);
      }
    });

    it(`a wrong address ${where}: the build stops, and the value is never printed`, () => {
      for (const value of [
        "pangat-test.vercel.app",
        "ftp://pangat-test.vercel.app",
        "https://pangat-test.vercel.app/menu",
        "https://pangat-test.vercel.app/?x=1",
        "https://pangat-test.vercel.app/#top",
        "https://user:pass@pangat-test.vercel.app",
        "just some words",
      ]) {
        const env = { ...good, SITE_URL: value };
        const check = checkEnv(env, onVercel);
        assert.equal(check.errors.length, 1, value);
        assert.match(check.errors[0], /^SITE_URL /);
        assertNoValues(check.errors, env);
      }
    });
  }

  it("on Vercel, http and computer addresses are wrong", () => {
    for (const value of ["http://pangat-test.vercel.app", "http://localhost:3000", "https://localhost:3000", "http://192.168.1.20:3000"]) {
      const env = { ...good, SITE_URL: value };
      const check = checkEnv(env, VERCEL);
      assert.equal(check.errors.length, 1, value);
      assertNoValues(check.errors, env);
    }
  });

  it("on the laptop, http://localhost:3000 is fine, with a warning only", () => {
    const check = checkEnv({ ...good, SITE_URL: "http://localhost:3000" }, LAPTOP);
    assert.deepEqual(check.errors, []);
    assert.equal(check.warnings.length, 1);
    assert.doesNotMatch(check.warnings[0], /localhost:3000/);
  });

  it("tells you where to fix it", () => {
    assert.match(checkEnv({ ...good, SITE_URL: "nope" }, VERCEL).errors[0], /Vercel → Settings → Environment Variables, then deploy again/);
    assert.match(checkEnv({ ...good, SITE_URL: "nope" }, LAPTOP).errors[0], /\.env\.local/);
  });
});

describe("other variables when building", () => {
  it("all present and right: nothing to say", () => {
    assert.deepEqual(checkEnv(good, VERCEL), { errors: [], warnings: [] });
  });

  it("every other missing variable stops the build", () => {
    for (const name of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY"]) {
      for (const onVercel of [VERCEL, LAPTOP]) {
        const check = checkEnv({ ...good, [name]: "" }, onVercel);
        assert.ok(check.errors.some((e) => e.startsWith(`${name} is missing`)), name);
      }
    }
  });

  it("stops a secret key in the publishable key's place, without printing it", () => {
    for (const leaked of [SECRET, jwt("service_role")]) {
      const env = { ...good, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: leaked };
      const check = checkEnv(env, VERCEL);
      assert.ok(check.errors.some((e) => e.includes("holds a SECRET key")));
      assertNoValues(check.errors, env);
    }
  });

  it("stops the publishable key in the secret key's place", () => {
    for (const wrong of [PUBLISHABLE, jwt("anon")]) {
      const check = checkEnv({ ...good, SUPABASE_SECRET_KEY: wrong }, VERCEL);
      assert.ok(check.errors.some((e) => e.startsWith("SUPABASE_SECRET_KEY holds the publishable key")));
    }
  });

  it("accepts old-style Supabase keys", () => {
    assert.deepEqual(checkEnv({ ...good, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: jwt("anon"), SUPABASE_SECRET_KEY: jwt("service_role") }, VERCEL).errors, []);
  });

  it("stops keys that do not look like Supabase keys", () => {
    const check = checkEnv({ ...good, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "hello", SUPABASE_SECRET_KEY: "world-123456" }, VERCEL);
    assert.equal(check.errors.length, 2);
  });

  it("stops a Supabase address that is not https", () => {
    assert.equal(checkEnv({ ...good, NEXT_PUBLIC_SUPABASE_URL: "abcdefgh.supabase.co" }, VERCEL).errors.length, 1);
    assert.equal(checkEnv({ ...good, NEXT_PUBLIC_SUPABASE_URL: "http://abcdefgh.supabase.co" }, VERCEL).errors.length, 1);
    // A Supabase running on the laptop itself is fine there.
    assert.deepEqual(checkEnv({ ...good, NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321" }, LAPTOP).errors, []);
  });

  it("stops anything secret with a NEXT_PUBLIC_ name", () => {
    const env = { ...good, NEXT_PUBLIC_RAZORPAY_KEY_SECRET: "abcdef123456", NEXT_PUBLIC_OTHER: SECRET, NEXT_PUBLIC_RAZORPAY_KEY_ID: "rzp_test_123" };
    const check = checkEnv(env, VERCEL);
    assert.equal(check.errors.length, 2);
    assert.ok(check.errors.some((e) => e.startsWith("NEXT_PUBLIC_RAZORPAY_KEY_SECRET")));
    assert.ok(check.errors.some((e) => e.startsWith("NEXT_PUBLIC_OTHER")));
    assertNoValues(check.errors, env);
  });

  it("marks only the secret key as secret", () => {
    assert.deepEqual(
      ENV_VARS.filter((v) => v.secret).map((v) => v.name),
      ["SUPABASE_SECRET_KEY"],
    );
  });
});

describe("sign-up and emails", () => {
  const open = { signupOpen: true, confirmEmail: false };
  const openWithEmail = { signupOpen: true, confirmEmail: true };
  const closed = { signupOpen: false, confirmEmail: true };

  it("reads Supabase's sign-up settings", () => {
    assert.deepEqual(readAuthSettings({ disable_signup: false, mailer_autoconfirm: true, external: { email: true } }), open);
    assert.deepEqual(readAuthSettings({ disable_signup: true, mailer_autoconfirm: false, external: { email: true } }), closed);
    // Email sign-in turned off also means no new accounts.
    assert.equal(readAuthSettings({ disable_signup: false, external: { email: false } })?.signupOpen, false);
    assert.equal(readAuthSettings({}), null);
    assert.equal(readAuthSettings("nope"), null);
  });

  it("sign-ups turned off in Supabase: the closed message", () => {
    assert.deepEqual(signUpGate(closed, true), { open: false, message: CLOSED_MESSAGE });
    assert.equal(CLOSED_MESSAGE, "New accounts are closed right now. Please contact us.");
  });

  it("no SITE_URL: no sign-up that would send an email with a wrong link", () => {
    assert.deepEqual(signUpGate(openWithEmail, false), { open: false, message: SIGNUP_NOT_READY });
    assert.deepEqual(signUpGate(null, false), { open: false, message: SIGNUP_NOT_READY });
    // "Confirm email" off: no email is sent, so sign-up may go ahead.
    assert.deepEqual(signUpGate(open, false), { open: true });
  });

  it("with SITE_URL and sign-ups open: the form", () => {
    assert.deepEqual(signUpGate(openWithEmail, true), { open: true });
    // Could not ask Supabase: show the form; the action still maps a refusal.
    assert.deepEqual(signUpGate(null, true), { open: true });
  });
});

describe("security headers", () => {
  const base = { supabaseUrl: "https://abcdefgh.supabase.co" };

  it("the live site never gets development allowances", () => {
    const live = contentSecurityPolicy({ ...base, dev: false, https: true });
    assert.doesNotMatch(live, /unsafe-eval/);
    assert.doesNotMatch(live, /connect-src[^;]* ws:(?!\/)/);
    assert.match(live, /upgrade-insecure-requests/);
  });

  it("development gets eval and the reload connection", () => {
    const dev = contentSecurityPolicy({ ...base, dev: true, https: false });
    assert.match(dev, /script-src[^;]*'unsafe-eval'/);
    assert.match(dev, /connect-src[^;]* ws:/);
    assert.doesNotMatch(dev, /upgrade-insecure-requests/);
  });

  it("allows what photos, live updates and printing need", () => {
    const live = contentSecurityPolicy({ ...base, dev: false, https: true });
    assert.match(live, /img-src 'self' data: blob: https:\/\/abcdefgh\.supabase\.co/);
    assert.match(live, /connect-src 'self' https:\/\/abcdefgh\.supabase\.co wss:\/\/abcdefgh\.supabase\.co/);
    assert.match(live, /worker-src 'self' blob:/);
    assert.match(live, /style-src 'self' 'unsafe-inline'/);
    assert.match(live, /frame-ancestors 'none'/);
  });

  it("HSTS without preload, and no page listed by search engines", () => {
    const headers = Object.fromEntries(securityHeaders({ ...base, dev: false, https: true }).map((h) => [h.key, h.value]));
    assert.equal(headers["Strict-Transport-Security"], "max-age=63072000");
    assert.doesNotMatch(headers["Strict-Transport-Security"], /preload/);
    assert.equal(headers["X-Robots-Tag"], "noindex, nofollow");
    assert.match(headers["Permissions-Policy"], /screen-wake-lock=\(self\)/);
  });
});
