"use client";

import { ResourceTable } from "@/components/resources/ResourceTable";

export default function Page() {
    return <ResourceTable kind="volumeattachments" clusterScoped noun="Volume attachment" showReady={false} detailLabel="Volume → node · attacher" blurb="No VolumeAttachments." />;
}
