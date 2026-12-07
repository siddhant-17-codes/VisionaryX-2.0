import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { Toaster } from "react-hot-toast";
// Fonts ship with the site (latin subsets only): no request to Google, no swap flash.
import "@fontsource/familjen-grotesk/latin-600.css";
import "@fontsource/familjen-grotesk/latin-700.css";
import "@fontsource/onest/latin-400.css";
import "@fontsource/onest/latin-500.css";
import "@fontsource/onest/latin-600.css";
import "@fontsource/newsreader/latin-400.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/jetbrains-mono/latin-500.css";
import App from "./App";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
      <Toaster
        position="bottom-right"
        toastOptions={{
          duration: 5000,
          style: {
            background: "#161B21",
            color: "#DDE3E9",
            border: "1px solid #2F3743",
            borderRadius: "10px",
            fontFamily: "Onest, system-ui, sans-serif",
            fontSize: "14px",
            lineHeight: "1.5",
            maxWidth: "420px",
          },
          success: { iconTheme: { primary: "#5FC28A", secondary: "#0F1216" } },
          error: { iconTheme: { primary: "#F06A5F", secondary: "#0F1216" } },
        }}
      />
    </BrowserRouter>
  </React.StrictMode>
);
