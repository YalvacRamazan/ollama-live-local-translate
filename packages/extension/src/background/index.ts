import { getBrowser } from "../shared/browser-api.js";
import { registerBackgroundListeners } from "./runtime.js";

registerBackgroundListeners(getBrowser());
