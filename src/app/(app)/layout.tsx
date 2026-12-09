// src/app/(app)/layout.tsx
"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { isNative } from "@/lib/platform";
import ConsentDialog from "@/components/layout/ConsentDialog";
import Sidebar from "@/components/layout/Sidebar";
import Navbar from "@/components/layout/Navbar";
import AudioPlayer from "@/components/audio/AudioPlayer";
import { useGlobalShortcuts } from "@/hooks/useGlobalShortcuts";
import { usePrayerNotifications } from "@/hooks/usePrayerNotifications";

export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Desktop: controls collapsed/expanded width
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const mushafRoute = /^\/(surah|recitation)\/\d+\/?$/.test(usePathname() ?? "");

  // Mobile: controls drawer open/closed
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  useGlobalShortcuts();
  // Prayer-time notifications + adhan: scheduled from every page, not just Home
  usePrayerNotifications();

  // Phone apps: light clock/battery on the app's navy (the config's style is
  // not applied at launch on Android, which left dark icons on navy)
  useEffect(() => {
    if (!isNative()) return;
    void import("@capacitor/status-bar")
      .then(async ({ StatusBar, Style }) => {
        await StatusBar.setStyle({ style: Style.Dark });
        await StatusBar.setBackgroundColor({ color: "#020617" }).catch(() => {}); // Android only
      })
      .catch(() => {});
  }, []);

  // Detects screen size to toggle the right state
  const handleMenuToggle = () => {
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setMobileSidebarOpen((v) => !v);
    } else {
      setSidebarCollapsed((v) => !v);
    }
  };

  return (
    <div className="flex h-screen overflow-hidden bg-surface-950">
      <Sidebar
        isOpen={mobileSidebarOpen}
        isCollapsed={sidebarCollapsed}
        onCollapse={() => setSidebarCollapsed((v) => !v)}
        onClose={() => setMobileSidebarOpen(false)}
      />

      <div className="relative flex flex-col flex-1 overflow-hidden min-w-0">
        <Navbar onMenuToggle={handleMenuToggle} />

        {/* No scrollbar beside the mushaf: one coming and going changed the
            width, and the page was sized for either width */}
        <main className={`flex-1 overflow-y-auto${mushafRoute ? " [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" : ""}`}>{children}</main>

        <AudioPlayer />
        <ConsentDialog />
      </div>
    </div>
  );
}
