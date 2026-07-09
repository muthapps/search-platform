import fs from "fs";
import path from "path";
import { Client } from "@elastic/elasticsearch";

const CONFIG_PATH = path.join(process.cwd(), ".platform-connection.json");

export interface ConnectionConfig {
  type: "basic" | "apikey" | "cloud";
  url?: string;
  username?: string;
  password?: string;
  apiKey?: string;
  cloudId?: string;
  savedAt?: string;
}

export function loadConnectionConfig(): ConnectionConfig | null {
  // Env vars take lowest priority — config file overrides them
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      return JSON.parse(fs.readFileSync(CONFIG_PATH, "utf-8")) as ConnectionConfig;
    }
  } catch { /* ignore */ }

  // Fall back to env vars
  if (process.env.ELASTICSEARCH_URL) {
    return {
      type: "basic",
      url: process.env.ELASTICSEARCH_URL,
      username: process.env.ELASTICSEARCH_USERNAME,
      password: process.env.ELASTICSEARCH_PASSWORD,
    };
  }
  return null;
}

export function saveConnectionConfig(config: ConnectionConfig): void {
  config.savedAt = new Date().toISOString();
  // Never write plaintext password to git — .gitignore covers this file
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2), "utf-8");
}

export function clearConnectionConfig(): void {
  if (fs.existsSync(CONFIG_PATH)) fs.unlinkSync(CONFIG_PATH);
}

export function buildClient(config: ConnectionConfig): Client {
  if (config.type === "cloud" && config.cloudId) {
    return new Client({
      cloud: { id: config.cloudId },
      auth: config.apiKey
        ? { apiKey: config.apiKey }
        : { username: config.username!, password: config.password! },
      tls: { rejectUnauthorized: false },
    });
  }
  if (config.type === "apikey") {
    return new Client({
      node: config.url!,
      auth: { apiKey: config.apiKey! },
      tls: { rejectUnauthorized: false },
    });
  }
  return new Client({
    node: config.url || "http://localhost:9200",
    auth:
      config.username
        ? { username: config.username, password: config.password || "" }
        : undefined,
    tls: { rejectUnauthorized: false },
  });
}
