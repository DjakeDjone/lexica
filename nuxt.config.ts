import { buildEmbeddings } from "./scripts/build-embeddings";
import tailwindcss from "@tailwindcss/vite";

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  devtools: { enabled: true },
  preset: "vercel",

  app: {
    head: {
      htmlAttrs: {
        lang: "en",
      },
      title: "Lexica",
      titleTemplate: "%s",
      meta: [
        {
          name: "description",
          content: "Lexica is a personal knowledge base with school notes, markdown documents, and study tools.",
        },
        {
          property: "og:title",
          content: "Lexica",
        },
        {
          property: "og:description",
          content: "A personal knowledge base with school notes, markdown documents, and study tools.",
        },
        {
          property: "og:url",
          content: "https://lexica.fri3dl.dev",
        },
      ],
      link: [
        {
          rel: "canonical",
          href: "https://lexica.fri3dl.dev",
        },
      ],
    },
  },

  icon: {
    fallbackToApi: false,
    serverBundle: {
      collections: [
        "emojione-monotone",
        "hugeicons",
        "icon-park-twotone",
        "line-md",
        "mdi",
        "system-uicons",
        "vaadin",
      ],
    },
  },

  modules: [
    "@nuxt/content",
    "@formkit/auto-animate",
    "@vueuse/nuxt",
    "@nuxt/icon",
    "nuxt-component-meta",
  ],

  vite: {
    plugins: [tailwindcss()],
  },
  ssr: true,
  experimental: { payloadExtraction: "client" },
  nitro: {
    // Nitro timing emits broken relative imports in the bundled Vue entry when DEBUG is set.
    timing: false,
    vercel: { functions: { maxDuration: 60 } },
    prerender: { routes: ["/", "/_payload.json", "/api/debug"] },
    bundledStorage: ["lexica-search"],
    hooks: {
      async "prerender:generate"(route, nitro) {
        if (route.route === "/api/debug" && !route.error && route.contents) {
          await buildEmbeddings(JSON.parse(route.contents), nitro.options.rootDir);
          await nitro.storage.setItem("lexica-search:sections.json", route.contents);
          route.skip = true;
        }
      },
    },
  },
  routeRules: {
    "/": { prerender: true },
    "/api/navigation.json": { prerender: true },
  },

  llms: {
    domain: 'https://lexica.fri3dl.dev',
    title: 'Lexica',
    description: 'My personal notes/markdowns, mainly for school',
  },

  router: {
    options: {
      scrollBehaviorType: "smooth",
    },
  },

  css: ["~/assets/app.css"],

  content: {
    build: {
      markdown: {
        remarkPlugins: {
          "remark-math": require("remark-math"),
        },
        rehypePlugins: {
          "rehype-katex": require("rehype-katex"),
        },

        highlight: {
          theme: {
            // Default theme (same as single string)
            default: "github-light",
            // Theme used if `html.dark`
            dark: "one-dark-pro",
          },
          langs: [
            "javascript",
            "typescript",
            "dart",
            "json",
            "java",
            "rust",
            "bash",
            "sql",
            "python",
            "markdown",
            "xml",
            "nginx",
            "bash",
          ],
        },
        // experimental: {
        //   advanceQuery: true,
        // },
      },
    },
  },

  runtimeConfig: {
    groqApiKey: process.env.GROQ_API_KEY,
    baseUrl: process.env.BASE_URL || "http://localhost:3000",
  },

  compatibilityDate: "2024-09-23",
});
