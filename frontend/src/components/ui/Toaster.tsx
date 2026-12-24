import { Toaster as SonnerToaster } from "sonner";
import { useI18n } from "@/i18n";

/**
 * Toaster — mount once at the root. Use `toast.success/error/message` from "@/components/ui". Loaded after the first
 * screen (routes/__root.tsx): messages only answer something the user did, and dialogs and hints stay out of it.
 */
export function Toaster() {
  const { dir } = useI18n();
  return (
    <SonnerToaster
      dir={dir}
      position={dir === "rtl" ? "bottom-left" : "bottom-right"}
      offset={{ bottom: 88 }}
      mobileOffset={{ bottom: 88 }}
      toastOptions={{
        classNames: {
          toast:
            "!rounded-md !border !border-border !bg-surface !text-fg !shadow-overlay !font-sans !text-sm",
          description: "!text-fg-muted",
          success: "[&_[data-icon]]:!text-green",
          error: "[&_[data-icon]]:!text-red",
        },
      }}
    />
  );
}
