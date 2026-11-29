import { createFileRoute } from "@tanstack/react-router";
import { IndividualsPage } from "@/features/landing/AudiencePages";

// D238: public page for individuals and content creators.
export const Route = createFileRoute("/_app/individuals")({
  component: IndividualsPage,
});
