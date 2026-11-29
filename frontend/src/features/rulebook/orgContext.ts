// Organisation context of the Rules page (active organisation only): its sector, the authorities the server recommends
// for that sector (same function the advertisement form uses), and what the member may open. Read-only.
import { useQuery } from "@tanstack/react-query";
import { canSeePage } from "@/components/layout/navModel";
import { useAuth } from "@/lib/api/auth";
import { useOrgSettings } from "@/lib/api/promotions";
import { useIsAdmin } from "@/lib/api/roles";
import { can } from "@/lib/permissions";
import { supabase } from "@/lib/supabase";
import { useOrgPicker } from "@/features/libraries/orgPicker";

const rpc = supabase.rpc.bind(supabase) as unknown as (
  fn: string,
  args?: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: { message: string } | null }>;

function useSectorAuthorities(sector: string | null) {
  return useQuery({
    queryKey: ["rb-sector-authorities", sector],
    enabled: Boolean(sector),
    staleTime: 30 * 60_000,
    queryFn: async () => {
      const { data, error } = await rpc("recommend_authorities", {
        _sector: sector,
        _category: null,
        _communication_type: null,
        _channels: null,
        _is_paid: false,
        _ai_used: false,
      });
      if (error) throw error;
      return (data as string[] | null) ?? [];
    },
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
