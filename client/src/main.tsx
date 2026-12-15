import { createRoot, hydrateRoot } from "react-dom/client";
import App from "./App";
import { pageForPath } from "./content/site";
import "./index.css";
import { initializeConsent, subscribeConsent } from "./lib/consent";
import { loadAnalytics } from "./lib/load-analytics";

// Read preferences before hydration; no vendor is initialized without consent.
initializeConsent();
subscribeConsent(loadAnalytics);
loadAnalytics();

const root = document.getElementById("root")!;
// GitHub Pages serves the shared English 404 document for unknown Arabic URLs.
// Render that error in Arabic without attempting to hydrate a different language.
const page = pageForPath(window.location.pathname);
const localeMismatch = document.documentElement.lang !== (page.language ?? "en");
if (root.hasChildNodes() && !localeMismatch) hydrateRoot(root, <App />);
else createRoot(root).render(<App />);
