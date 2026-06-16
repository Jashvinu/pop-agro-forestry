import ee from "npm:@google/earthengine@1.6.13";

let initialized = false;

function serviceAccount() {
  const raw = Deno.env.get("GOOGLE_CREDENTIALS_JSON");
  if (raw) {
    try {
      return JSON.parse(raw);
    } catch {
      console.warn("[earth-engine] GOOGLE_CREDENTIALS_JSON is not valid JSON");
    }
  }

  const privateKey = (Deno.env.get("GOOGLE_PRIVATE_KEY") || "").replace(/\\n/g, "\n");
  const clientEmail = Deno.env.get("GOOGLE_CLIENT_EMAIL") || "";
  const projectId = Deno.env.get("GOOGLE_PROJECT_ID") || "";
  if (!privateKey || !clientEmail || !projectId) {
    throw new Error("Missing Earth Engine service account secrets");
  }

  return {
    type: "service_account",
    project_id: projectId,
    private_key_id: Deno.env.get("GOOGLE_PRIVATE_KEY_ID") || "",
    private_key: privateKey,
    client_email: clientEmail,
    client_id: Deno.env.get("GOOGLE_CLIENT_ID") || "",
    auth_uri: "https://accounts.google.com/o/oauth2/auth",
    token_uri: "https://oauth2.googleapis.com/token",
    auth_provider_x509_cert_url: "https://www.googleapis.com/oauth2/v1/certs",
    client_x509_cert_url: `https://www.googleapis.com/robot/v1/metadata/x509/${encodeURIComponent(clientEmail)}`,
    universe_domain: "googleapis.com",
  };
}

export function initializeEarthEngine(): Promise<void> {
  if (initialized) return Promise.resolve();
  return new Promise((resolve, reject) => {
    ee.data.authenticateViaPrivateKey(
      serviceAccount(),
      () => {
        ee.initialize(
          null,
          null,
          () => {
            initialized = true;
            resolve();
          },
          (error: string) => reject(new Error(error)),
        );
      },
      (error: string) => reject(new Error(error)),
    );
  });
}

export function evaluate<T = any>(obj: any): Promise<T> {
  return new Promise((resolve, reject) => {
    obj.evaluate((result: T, error: unknown) => {
      if (error) reject(new Error(String(error)));
      else resolve(result);
    });
  });
}

export function getThumbURL(image: any, params: Record<string, unknown>): Promise<string> {
  return new Promise((resolve, reject) => {
    image.getThumbURL(params, (url: string, error: unknown) => {
      if (error) reject(new Error(String(error)));
      else resolve(url);
    });
  });
}

export function isInitialized() {
  return initialized;
}

export { ee };

