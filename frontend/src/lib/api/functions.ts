import type { FunctionRegion } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";

/** The database's region (ap-southeast-2 in production); unset locally. */
const REGION = import.meta.env.VITE_SUPABASE_FUNCTIONS_REGION?.trim() as FunctionRegion | undefined;

/**
 * Calls an Edge Function beside the database. By default a function runs near the visitor, and each of its own database
 * and storage requests then crosses the world (an analysis makes 40 to 120 of them); the visitor's call crosses it once.
 */
export const invokeFunction = (name: string, body: Record<string, unknown>) =>
  supabase.functions.invoke(name, REGION ? { body, region: REGION } : { body });
