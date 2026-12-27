import { authSmokePages, runGstackE2E } from "./gstack-e2e.mjs";

process.exit(await runGstackE2E({ pages: authSmokePages }));
