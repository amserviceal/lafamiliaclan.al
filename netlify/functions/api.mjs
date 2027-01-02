import { getStore } from "@netlify/blobs";
import { createHmac, timingSafeEqual, randomUUID } from "node:crypto";

const STORE = "la-familia-data";
const KEY = "players.json";

function response(statusCode, data) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store"
    },
    body: JSON.stringify(data)
  };
}

function getSecret() {
  return process.env.ADMIN_PASSWORD || "";
}

function sign(value) {
  return createHmac("sha256", getSecret())
    .update(value)
    .digest("hex");
}

function createToken() {
  const payload = `${Date.now() + 43200000}.${randomUUID()}`;
  return Buffer.from(payload).toString("base64url") + "." + sign(payload);
}

function authorized(event) {
  const auth = event.headers?.authorization || "";
  if (!auth.startsWith("Bearer ")) return false;

  const token = auth.slice(7);
  const parts = token.split(".");
  if (parts.length !== 2) return false;

  let payload;
  try {
    payload = Buffer.from(parts[0], "base64url").toString();
  } catch {
    return false;
  }

  const expected = Buffer.from(sign(payload));
  const received = Buffer.from(parts[1]);

  if (
    expected.length !== received.length ||
    !timingSafeEqual(expected, received)
  ) return false;

  return Number(payload.split(".")[0]) > Date.now();
}

function getPath(event) {
  return new URL(
    event.rawUrl || event.path,
    "https://example.com"
  ).pathname.replace(/^\/\.netlify\/functions\/api/, "");
}

export default async function handler(event) {
  const path = getPath(event);
  const method = event.httpMethod;

  if (method === "OPTIONS") return response(204, {});

  if (!getSecret()) {
    return response(503, {
      error: "ADMIN_PASSWORD nuk është konfiguruar në Netlify."
    });
  }

  if (path === "/login" && method === "POST") {
    let body;

    try {
      body = JSON.parse(event.body || "{}");
    } catch {
      return response(400, { error: "Invalid request." });
    }

    const a = Buffer.from(String(body.password || ""));
    const b = Buffer.from(getSecret());

    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return response(401, { error: "Fjalëkalim i gabuar." });
    }

    return response(200, { token: createToken() });
  }

  if (!authorized(event)) {
    return response(401, { error: "Nuk je i autorizuar." });
  }

  try {
    const store = getStore(STORE);
    const players = await store.get(KEY, { type: "json" }) || [];

    if (path === "/players" && method === "GET") {
      return response(200, { players });
    }

    if (path === "/players" && method === "POST") {
      const body = JSON.parse(event.body || "{}");

      const name = String(body.name || "").trim();
      const role = String(body.role || "").trim();
      const photo = String(body.photo || "");

      if (!name) {
        return response(400, { error: "Shkruaj emrin." });
      }

      if (
        photo &&
        (!/^data:image\/(jpeg|png|webp);base64,/.test(photo) ||
        photo.length > 5600000)
      ) {
        return response(400, { error: "Foto e pavlefshme." });
      }

      players.push({
        id: randomUUID(),
        name,
        role,
        photo,
        createdAt: new Date().toISOString()
      });

      await store.setJSON(KEY, players);

      return response(201, { ok: true });
    }

    const match = path.match(/^\/players\/([^/]+)$/);

    if (match && method === "DELETE") {
      const id = decodeURIComponent(match[1]);
      const updated = players.filter(p => p.id !== id);

      if (updated.length === players.length) {
        return response(404, { error: "Lojtari nuk u gjet." });
      }

      await store.setJSON(KEY, updated);

      return response(200, { ok: true });
    }

    return response(404, { error: "Endpoint nuk u gjet." });

  } catch (error) {
    console.error(error);
    return response(500, {
      error: "Gabim në server."
    });
  }
}
