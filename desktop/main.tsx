import { createRoot } from "react-dom/client";
import { GameExperience } from "@/app/GameExperience";
import "@/app/globals.css";
import { installNativeBridge } from "./nativeBridge";

const nativeBridge = installNativeBridge();

function errorText(value: unknown): string {
  if (value instanceof Error) return `${value.name}: ${value.message}`;
  if (typeof value === "string") return value;
  return "Unknown desktop renderer failure";
}

window.addEventListener("error", (event) => {
  void nativeBridge.appendDiagnosticLog(
    `[renderer-error] ${errorText(event.error ?? event.message)}`,
  );
});

window.addEventListener("unhandledrejection", (event) => {
  void nativeBridge.appendDiagnosticLog(
    `[unhandled-rejection] ${errorText(event.reason)}`,
  );
});

const root = document.getElementById("root");
if (!root) throw new Error("Desktop root element is missing");

createRoot(root).render(<GameExperience />);
