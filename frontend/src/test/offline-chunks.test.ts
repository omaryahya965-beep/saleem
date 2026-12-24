import { afterEach, expect, it, vi } from "vitest";
import { keepAppWhenOffline } from "@/lib/offlineChunks";

const failed = (message: string) =>
  window.dispatchEvent(
    Object.assign(new Event("vite:preloadError"), { payload: new Error(message) }),
  );
afterEach(() => vi.restoreAllMocks());

it("stops the router's one reload only while the browser is offline", () => {
  keepAppWhenOffline();
  const online = vi.spyOn(navigator, "onLine", "get");
  const mark = () => sessionStorage.getItem("tanstack_router_reload:gone a.js");
  online.mockReturnValue(true);
  failed("gone a.js"); // a new deployment: the router must be free to reload
  expect(mark()).toBeNull();
  online.mockReturnValue(false);
  failed("gone a.js");
  expect(mark()).toBeTruthy();
  window.dispatchEvent(new Event("online"));
  expect(mark()).toBeNull();
});

it("a page loaded online drops the offline mark of the page before it, never the router's own", () => {
  sessionStorage.setItem("tanstack_router_reload:gone b.js", "offline");
  sessionStorage.setItem("tanstack_router_reload:gone c.js", "1"); // removing it would reload the page for ever
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  keepAppWhenOffline();
  expect(sessionStorage.getItem("tanstack_router_reload:gone b.js")).toBeNull();
  expect(sessionStorage.getItem("tanstack_router_reload:gone c.js")).toBe("1");
});
