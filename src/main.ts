import "./styles.css";
import { notify, start } from "./ui/app.js";
import { registerServiceWorker } from "./pwa/register";

start().then(() => {
  if (import.meta.env.PROD) registerServiceWorker(notify);
});
