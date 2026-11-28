import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";

// The manual QA walk-throughs in this folder, against the same local servers as the e2e suite.
export default defineConfig({ ...base, testDir: ".", testMatch: /.*\.spec\.ts/ });
