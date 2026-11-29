// Page meta for the signed-in shell (D249 contract): the browser tab title comes from the active nav entry; a detail
// page may name itself (e.g. the ad's title) with usePageTitle. The shell provides the setter.
import { createContext, useContext, useEffect } from "react";

export const PageTitleContext = createContext<(title: string | null) => void>(() => {});

/** Names the current page in the browser tab («<title> · سَليم») while it is mounted. */
export function usePageTitle(title: string | null | undefined) {
  const set = useContext(PageTitleContext);
  useEffect(() => {
    set(title?.trim() ? title.trim() : null);
    return () => set(null);
  }, [title, set]);
}
