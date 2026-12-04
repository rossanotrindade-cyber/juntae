"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { KEYS, readKey } from "@/lib/storage";

/** Encaminha o primeiro acesso ao onboarding pulável. Sem cadastro para explorar. */
export function OnboardingGate() {
  const router = useRouter();
  useEffect(() => {
    if (readKey(KEYS.onboarding) === null) router.replace("/onboarding");
  }, [router]);
  return null;
}
