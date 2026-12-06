import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import { BrowserRouter } from "react-router-dom";
import { AppContextProvider } from "./context/Context.jsx";
import { ToastContainer } from "react-toastify";
import Navbar from "./components/Navbar.jsx";
import "./index.css"
import { installTimeZonePatch } from "./utils/tz";

installTimeZonePatch(); // dates are shown in the logged-in person's time zone

createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    <AppContextProvider>
      <ToastContainer />
      <Navbar/>
      <App />
    </AppContextProvider>
  </BrowserRouter>
);

// Make the site installable (Install icon in the browser address bar / "Add to Home screen" on phones)
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}
