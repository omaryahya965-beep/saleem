import { lazyRouteComponent } from "@tanstack/react-router";

// Which frame a page uses, and the signed-in frame's code. The frame carries the sidebar, the workspace switcher and the
// menus; public pages and /login never need it, so it is its own chunk: router.tsx fetches it together with a page's
// own code (no extra round trip), and the page appears when both are there.
//
// The router's lazy component, not React's: when a deployment replaced the file it reloads the page once, and a retry
// after a lost connection asks again (React keeps the failure forever).
export const AppFrame = lazyRouteComponent(() => import("./AppFrame"), "AppFrame");
/** Starts or joins the download; never rejects (the frame itself reports a failure). */
export const loadAppFrame = async () => void (await AppFrame.preload?.());

const AUTH_PAGES = ["/login", "/signup", "/forgot-password", "/reset-password"];
const under = (pathname: string, page: string) =>
  pathname === page || pathname.startsWith(`${page}/`);

/**
 * D206: the public landing and sample have their own marketing chrome (for visitors and signed-in users alike).
 * D223: a visitor opening the rulebook from the landing page keeps that same chrome (signed-in users see it in
 * the app shell, with their navigation).
 * D238: the audience pages and pricing are marketing pages too; sign-in, sign-up and password pages use the same
 * public chrome so a visitor never jumps between two looks before entering the product.
 */
export function hasPublicFrame(pathname: string, signedIn: boolean): boolean {
  return (
    ["/", "/pricing", "/individuals", "/business"].includes(pathname) ||
    under(pathname, "/sample") ||
    (!signedIn && (under(pathname, "/rules") || AUTH_PAGES.includes(pathname)))
  );
}
