import Link from "next/link";
import { brand } from "@/design/tokens";

export function Brand({ showTagline = true }: { showTagline?: boolean }) {
  return (
    <Link href="/" className="brand">
      <span className="brand__mark" aria-hidden="true">j.</span>
      <span>
        <span className="brand__name">{brand.name}</span>
        {showTagline && <span className="brand__tagline">{brand.tagline}</span>}
      </span>
    </Link>
  );
}
