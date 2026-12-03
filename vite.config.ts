import { resolve } from "node:path"
import tailwindcss from "@tailwindcss/vite"

import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    // Split the dependencies that never change with app code into their own
    // chunks, so a deploy only invalidates the app chunk rather than the
    // whole ~750 kB bundle. Zod is separated because it is the single
    // heaviest dependency; it stays eagerly loaded because document
    // validation sits on the path of every repository read and write.
    rolldownOptions: {
      output: {
        advancedChunks: {
          groups: [
            {
              name: "react",
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
            },
            { name: "zod", test: /node_modules[\\/]zod[\\/]/ },
            { name: "dexie", test: /node_modules[\\/]dexie[\\/]/ },
            { name: "ui", test: /node_modules[\\/](@base-ui|sonner)[\\/]/ },
          ],
        },
      },
    },
  },
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "./src"),
    },
  },
})
