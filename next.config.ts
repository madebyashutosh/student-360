import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone", // minimal server bundle for the Docker image; `next dev` is unaffected
  reactCompiler: true,
  async redirects() {
    return [
      { source: "/sign-in", destination: "/login", permanent: true },
      // Pages folded into the Timetable and the Overview.
      { source: "/academic-operations/schedule", destination: "/academic-operations/timetable", permanent: true },
      { source: "/academic-operations/extra-classes", destination: "/academic-operations/timetable", permanent: true },
      { source: "/academic-operations/my-lectures", destination: "/academic-operations/timetable", permanent: true },
      { source: "/academic-operations/alerts", destination: "/academic-operations", permanent: true },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
