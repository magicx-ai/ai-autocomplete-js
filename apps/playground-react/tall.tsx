/*
 * Dev-only scroll-bleed test page (not shipped): the widget on a page that
 * scrolls, like a storefront. Open /tall.html, reach a long options list, and
 * wheel or swipe past its end — the "page scrollY" readout moving means the
 * list's scroll bled into the page.
 */
import { AIAutocomplete } from "@magicx-eng/ai-autocomplete-react";
import { StrictMode, useEffect, useState } from "react";
import ReactDOM from "react-dom";
import { installMockBackend } from "./mockBackend";

installMockBackend();

function Filler({ label, blocks }: { label: string; blocks: number }) {
  return (
    <>
      {Array.from({ length: blocks }, (_, i) => (
        <p
          // biome-ignore lint/suspicious/noArrayIndexKey: static filler
          key={i}
          style={{
            padding: "40px 24px",
            borderBottom: "1px solid #ddd",
            background: i % 2 ? "#f4f4f2" : "#ecece8",
          }}
        >
          {label} content block {i + 1}
        </p>
      ))}
    </>
  );
}

function ScrollReadout() {
  const [y, setY] = useState(0);
  const [moved, setMoved] = useState(false);
  useEffect(() => {
    const onScroll = () => setY(Math.round(window.scrollY));
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  // Flash when the page scrolls while the pointer is over the dropdown.
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      const overDropdown = (e.target as Element | null)?.closest?.("[data-aia-dropdown]");
      if (!overDropdown) return;
      const before = window.scrollY;
      requestAnimationFrame(() => {
        if (window.scrollY !== before) setMoved(true);
      });
    };
    window.addEventListener("wheel", onWheel, { passive: true });
    return () => window.removeEventListener("wheel", onWheel);
  }, []);
  return (
    <div
      style={{
        position: "fixed",
        right: 16,
        bottom: 16,
        zIndex: 10,
        padding: "10px 14px",
        borderRadius: 8,
        font: "13px/1.4 ui-monospace, monospace",
        background: moved ? "#b3261e" : "#1e1e1e",
        color: "#fff",
      }}
    >
      page scrollY: {y}px
      <br />
      {moved ? "⚠ page scrolled while over the dropdown" : "no bleed seen yet"}
      {moved && (
        <button type="button" onClick={() => setMoved(false)} style={{ marginLeft: 8 }}>
          reset
        </button>
      )}
    </div>
  );
}

function TallPage() {
  return (
    <>
      <ScrollReadout />
      <Filler label="Above" blocks={4} />
      <div style={{ maxWidth: 640, margin: "0 auto", padding: "32px 16px 480px" }}>
        <p style={{ marginBottom: 12, fontSize: 14 }}>
          Pick two options to reach the 18-option “industry” list, then scroll past its end.
        </p>
        <AIAutocomplete
          autoFocus={false}
          onSubmit={() => {}}
          apiConfig={{ endpoint: "/api/suggest", apiKey: "pk_test_playground" }}
        />
      </div>
      <Filler label="Below" blocks={40} />
    </>
  );
}

ReactDOM.render(
  <StrictMode>
    <TallPage />
  </StrictMode>,
  document.getElementById("root"),
);
