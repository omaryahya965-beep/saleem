import { createFileRoute } from "@tanstack/react-router";
import { BusinessPage } from "@/features/landing/AudiencePages";

// D238: public page for companies, agencies and compliance teams.
export const Route = createFileRoute("/_app/business")({
  component: BusinessPage,
});
