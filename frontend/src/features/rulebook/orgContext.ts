// Organisation context of the Rules page (active organisation only): its sector, the authorities the server recommends
// for that sector (same function the advertisement form uses), and what the member may open. Read-only.
import { useQuery } from "@tanstack/react-query";
import { canSeePage } from "@/components/layout/navModel";
import { useAuth } from "@/lib/api/auth";
import { useOrgSettings } from "@/lib/api/promotions";
import { useIsAdmin } from "@/lib/api/roles";
import { can } from "@/lib/permissions";
import {
  fetchSectorAuthorities,
  sectorAuthoritiesKey,
  SECTOR_AUTHORITIES_STALE,
} from "@/lib/api/rules";
import { useOrgPicker } from "@/features/libraries/orgPicker";

function useSectorAuthorities(sector: string | null) {
  return useQuery({
    queryKey: sectorAuthoritiesKey(sector),
    enabled: Boolean(sector),
    staleTime: SECTOR_AUTHORITIES_STALE,
    queryFn: () => fetchSectorAuthorities(sector!),
  });
}

const NONE: string[] = [];

export function useOrgRulebookContext(active: boolean) {
  const { user } = useAuth();
  const picker = useOrgPicker();
  const platformAdmin = useIsAdmin(user?.id).data === true;
  const orgId = active ? picker.orgId || null : null;
  const settings = useOrgSettings(orgId);
  const sector = active ? (settings.data?.sector ?? null) : null;
  const sectorAuthorities = useSectorAuthorities(sector);
  const features = (settings.data?.features ?? {}) as Record<string, unknown>;
  const flags = Object.fromEntries(Object.entries(features).map(([k, v]) => [k, v === true]));
  const access = { role: picker.role, flags, platformAdmin };
  return {
    orgId,
    org: (picker.orgs.data ?? []).find((o) => o.id === picker.orgId) ?? null,
    sector,
    sectorPending: active && settings.isPending,
    sectorAuthorities: sectorAuthorities.data ?? NONE,
    companyRulesOn: flags["internal_rules"] === true,
    seeCompanyRules: active && canSeePage("companyRules", access),
    canEnableCompanyRules:
      active &&
      !flags["internal_rules"] &&
      can(picker.role, "manage_settings") &&
      canSeePage("features", access),
    canCheck: active && canSeePage("new", access),
    canEditSector: active && can(picker.role, "manage_settings"),
  };
}

export type OrgRulebookContext = ReturnType<typeof useOrgRulebookContext>;
