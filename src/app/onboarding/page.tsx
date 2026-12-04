import type { Metadata } from "next";
import { OnboardingFlow } from "./OnboardingFlow";

export const metadata: Metadata = { title: "Boas-vindas" };

export default function OnboardingPage() {
  return <OnboardingFlow />;
}
