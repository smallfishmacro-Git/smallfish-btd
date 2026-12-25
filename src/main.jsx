import React from "react";
import ReactDOM from "react-dom/client";
import "./taillight/taillight.css";
import { markEmbedded } from "./taillight/embed.js";
import App from "./App.jsx";
import BreadthThrust from "./BreadthThrust.jsx";
import BuyWindow from "./BuyWindow.jsx";

// ?view=thrust opens the Breadth thrust page, ?view=window the Buy window page; anything else opens Buy the dip.
const view = new URLSearchParams(window.location.search).get("view");
const Root = view === "thrust" ? BreadthThrust : view === "window" ? BuyWindow : App;
document.title = `${view === "thrust" ? "Breadth thrust" : view === "window" ? "Buy window" : "Buy the dip"} | small fish macro`;
markEmbedded();

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>
);
