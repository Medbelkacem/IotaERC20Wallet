import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "@/App";
import { ToastProvider } from "@/components/ToastProvider";
import "@/index.css";

/**
 * Application entry point.
 *
 * IPO
 *   INPUT    the `#root` element declared in index.html.
 *   PROCESS  mount the React tree inside the toast provider.
 *   OUTPUT   the running application.
 *
 * `StrictMode` is deliberate. In development it double-invokes effects, which
 * surfaces missing cleanup — precisely the class of bug that leaves duplicate
 * `Transfer` event listeners attached and makes every balance refresh fire
 * twice. Better to expose that in development than to ship it.
 */
const container = document.getElementById("root");

if (container === null) {
  // Unrecoverable: index.html is malformed. Failing loudly beats a blank page.
  throw new Error('Root element "#root" not found in index.html.');
}

createRoot(container).render(
  <StrictMode>
    <ToastProvider>
      <App />
    </ToastProvider>
  </StrictMode>,
);
