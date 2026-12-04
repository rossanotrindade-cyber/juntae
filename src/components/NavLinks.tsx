"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MAIN_NAV, isNavActive } from "@/domain/navigation";
import { Icon } from "./Icon";

export function NavLinks() {
  const pathname = usePathname() ?? "/";
  return (
    <>
      {MAIN_NAV.map((item) => {
        const active = isNavActive(item, pathname);
        return (
          <Link key={item.href} href={item.href} className="nav-link" aria-current={active ? "page" : undefined}>
            <span className="nav-link__icon"><Icon name={item.icon} /></span>
            <span>{item.label}</span>
          </Link>
        );
      })}
    </>
  );
}
