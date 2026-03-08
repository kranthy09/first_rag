"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const nav = [
  { href: "/documents", label: "Documents" },
  { href: "/chat", label: "Chat" },
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="w-48 shrink-0 bg-gray-50 border-r border-gray-200 min-h-screen flex flex-col">
      <div className="px-4 py-4 border-b border-gray-200">
        <span className="font-mono font-bold text-gray-900 text-sm">RAG Portal</span>
      </div>
      <nav className="flex flex-col gap-0.5 p-2 mt-1">
        {nav.map(({ href, label }) => {
          const active = pathname === href || pathname.startsWith(href + "/");
          return (
            <Link
              key={href}
              href={href}
              className={[
                "px-3 py-2 rounded text-sm font-mono",
                active
                  ? "bg-gray-900 text-white"
                  : "text-gray-600 hover:bg-gray-100 hover:text-gray-900",
              ].join(" ")}
            >
              {label}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
