import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type Status = "ok" | "fail" | "skip";

export type CheckResult = {
  title: string;
  status: Status;
  message: string;
  code?: string; // database error code only, never a key or raw message
};

type DbError = { code?: string; message?: string } | null | undefined;

const TIMEOUT_MS = 8000;

// Turns a Supabase error into a friendly sentence. Never returns the raw text.
function explain(error: DbError | unknown): { message: string; code?: string } {
  const e = (error ?? {}) as { code?: unknown; message?: unknown };
  const code = typeof e.code === "string" && e.code ? e.code : undefined;
  const text = typeof e.message === "string" ? e.message : String(error);

  if (code === "PGRST205" || code === "42P01") {
    return {
      message:
        "The tables are missing. Run supabase/schema.sql once in Supabase: SQL Editor, paste, Run.",
      code,
    };
  }
  if (/invalid api key|no api key|unauthori[sz]ed|jwt/i.test(text)) {
    return {
      message:
        "Supabase refused the key. Copy it again from Supabase: Project Settings, API Keys.",
      code,
    };
  }
  if (/invalid supabaseurl|invalid url|must be a valid http/i.test(text)) {
    return {
      message:
        "NEXT_PUBLIC_SUPABASE_URL does not look like a web address. It should start with https://",
      code,
    };
  }
  if (/fetch failed|enotfound|econnrefused|network|abort|timeout/i.test(text)) {
    return {
      message:
        "Could not reach Supabase. Check NEXT_PUBLIC_SUPABASE_URL and your internet connection.",
      code,
    };
  }
  return { message: "Supabase sent back an error we did not expect.", code };
}

export function readEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
  const secret = process.env.SUPABASE_SECRET_KEY ?? "";
  return {
    hasUrl: url.trim() !== "",
    hasPublishable: publishable.trim() !== "",
    hasSecret: secret.trim() !== "",
    // A secret key in a NEXT_PUBLIC_ name would be sent to every browser.
    secretInPublicName: publishable.startsWith("sb_secret_"),
    publishableInSecretName: secret.startsWith("sb_publishable_"),
  };
}

export async function checkEnv(): Promise<CheckResult> {
  const env = readEnv();
  const missing = [
    !env.hasUrl && "NEXT_PUBLIC_SUPABASE_URL",
    !env.hasPublishable && "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    !env.hasSecret && "SUPABASE_SECRET_KEY",
  ].filter(Boolean);

  if (env.secretInPublicName) {
    return {
      title: "Settings in .env.local",
      status: "fail",
      message:
        "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY holds a SECRET key. Anything named NEXT_PUBLIC_ is sent to browsers. Put the publishable key there, and rotate the secret key in Supabase if this was ever deployed.",
    };
  }
  if (env.publishableInSecretName) {
    return {
      title: "Settings in .env.local",
      status: "fail",
      message:
        "SUPABASE_SECRET_KEY holds the publishable key. Put the secret key (it starts with sb_secret_) there.",
    };
  }
  if (missing.length) {
    return {
      title: "Settings in .env.local",
      status: "fail",
      message: `Not filled in yet: ${missing.join(", ")}. Then restart npm run dev.`,
    };
  }
  return {
    title: "Settings in .env.local",
    status: "ok",
    message: "All three settings are filled in.",
  };
}

// Uses the signed-in server client (publishable key + login cookie).
export async function checkPublishable(): Promise<CheckResult> {
  const title = "Publishable key and security rules";
  const env = readEnv();
  if (!env.hasUrl || !env.hasPublishable || env.secretInPublicName) {
    return { title, status: "skip", message: "Fill in the settings first." };
  }

  try {
    const supabase = await createClient();
    const { data: claims } = await supabase.auth.getClaims();
    const signedIn = Boolean(claims?.claims?.sub);

    const { error } = await supabase
      .from("restaurants")
      .select("id")
      .limit(1)
      .abortSignal(AbortSignal.timeout(TIMEOUT_MS));

    if (signedIn) {
      if (!error) {
        return {
          title,
          status: "ok",
          message:
            "Key accepted. You are signed in, and the rules show you only your own restaurants.",
        };
      }
      return { title, status: "fail", ...explain(error) };
    }

    // Not signed in = acting like a guest. Guests must be blocked (42501).
    if (error?.code === "42501") {
      return {
        title,
        status: "ok",
        message:
          "Key accepted. Visitors who are not signed in are blocked from the tables, as planned.",
      };
    }
    if (!error) {
      return {
        title,
        status: "fail",
        message:
          "Visitors who are not signed in can read the restaurants table. Run the SECURITY part of supabase/schema.sql again.",
      };
    }
    console.error("[/test] publishable check failed:", error.code);
    return { title, status: "fail", ...explain(error) };
  } catch (error) {
    console.error("[/test] publishable check threw");
    return { title, status: "fail", ...explain(error) };
  }
}

// Uses the admin client (secret key). Server only.
export async function checkSecret(): Promise<CheckResult> {
  const title = "Secret key and database tables";
  const env = readEnv();
  if (!env.hasUrl || !env.hasSecret || env.publishableInSecretName) {
    return { title, status: "skip", message: "Fill in the settings first." };
  }

  try {
    const supabase = createAdminClient();
    const { error } = await supabase
      .from("restaurants")
      .select("id")
      .limit(1)
      .abortSignal(AbortSignal.timeout(TIMEOUT_MS));

    if (!error) {
      return {
        title,
        status: "ok",
        message: "Secret key accepted and the Pangat tables are in place.",
      };
    }
    console.error("[/test] secret check failed:", error.code);
    return { title, status: "fail", ...explain(error) };
  } catch (error) {
    console.error("[/test] secret check threw");
    return { title, status: "fail", ...explain(error) };
  }
}
