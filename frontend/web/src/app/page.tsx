"use client";

import { useEffect, useState } from "react";
import { FleetOverview } from "@/components/dashboard/FleetOverview";
import { getPlatformMode } from "@/lib/platform-mode";

export default function Dashboard() {
    const [mode, setMode] = useState<"demo" | "live">("live");

    useEffect(() => {
        setMode(getPlatformMode());
    }, []);

    return <FleetOverview mode={mode} />;
}
