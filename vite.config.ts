import { defineConfig } from "vitest/config";

// Two pages: the planner is the front page (index.html) and the simulation is behind a button (sim.html).
export default defineConfig({
  build: {
    rollupOptions: {
      input: { main: "index.html", sim: "sim.html" },
    },
  },
  test: {
    // backend/ has its own tests on Node's runner: run them with `cd backend && npm test`
    exclude: ["backend/**", "node_modules/**", "dist/**", ".claude/**"],
  },
});
