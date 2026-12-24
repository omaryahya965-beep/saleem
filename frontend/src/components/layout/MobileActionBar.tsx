// The signed-in frame's sticky bar on phones: the frame provides the place, a page fills it.
import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

export const ActionBarContext = createContext<HTMLElement | null>(null);

/**
 * Renders `children` in the shell's sticky mobile action bar (above the bottom nav), via a portal.
 * Also leaves a spacer so page content isn't hidden behind the bar.
 */
export function MobileActionBar({ children }: { children: ReactNode }) {
  const slot = useContext(ActionBarContext);
  return (
    <>
      <div aria-hidden="true" className="h-20 md:hidden" />
      {slot && createPortal(children, slot)}
    </>
  );
}
