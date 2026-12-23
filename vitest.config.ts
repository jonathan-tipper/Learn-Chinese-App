import path from "path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    // A developer's project keys must never enable billable requests or live writes in unit tests.
    env: {
      OPENAI_API_KEY: "",
      SUPABASE_SERVICE_ROLE_KEY: "",
      LANGGRAPH_POSTGRES_URL: "",
      ALLOW_DEV_AUTH_FALLBACK: "true"
    }
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, ".")
    }
  }
});
