import { useQuery } from "@tanstack/react-query";

/** The organisation's settings. Loads the data layer lazily: the page frame uses it on public pages too. */
export const useOrgSettings = (orgId: string | null | undefined) =>
  useQuery({
    queryKey: ["org-settings", orgId ?? ""], // = pk.orgSettings
    queryFn: async () => (await import("./promotions")).fetchOrgSettings(orgId!),
    enabled: Boolean(orgId),
  });
