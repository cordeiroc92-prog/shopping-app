import React from "react";
import ReactDOM from "react-dom/client";
import { Analytics } from "@vercel/analytics/react";
import App, { SharedTripPage } from "./App.jsx";
import { hideToken, sharedTokenFrom } from "./engine/share.js";

// The one address besides "/" that the app answers: a trip someone shared.
const sharedToken = sharedTokenFrom(window.location.pathname);

// Vercel Web Analytics: cookieless, so it needs no consent banner and doesn't
// change what the privacy policy has to promise. It only reports from Vercel
// deployments — nothing is sent from localhost, so local dev stays clean.
// A shared trip's address is its key, so it's taken out before anything is sent.
ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    {sharedToken === null ? <App /> : <SharedTripPage token={sharedToken} />}
    <Analytics beforeSend={(event) => ({ ...event, url: hideToken(event.url) })} />
  </React.StrictMode>
);
