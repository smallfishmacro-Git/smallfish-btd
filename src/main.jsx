import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import BreadthThrust from "./BreadthThrust.jsx";

// ?view=thrust opens the BREADTH THRUST page; anything else opens Buy The Dip.
const view = new URLSearchParams(window.location.search).get("view");
const Root = view === "thrust" ? BreadthThrust : App;

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>
);
