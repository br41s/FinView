"use client";

import { useState } from "react";

import { FileUpload } from "@/components/FileUpload";
import { IBKRConnection } from "@/components/IBKRConnection";
import { ImportedFilesList } from "@/components/ImportedFilesList";

/** Broker connection, file upload and the list of what was imported. */
export function ImportView({ onChanged }: Readonly<{ onChanged: () => void }>) {
  const [refreshKey, setRefreshKey] = useState(0);
  const changed = () => {
    onChanged();
    setRefreshKey((k) => k + 1);
  };
  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <IBKRConnection onSynced={changed} />
      <FileUpload onImported={changed} />
      <ImportedFilesList refreshKey={refreshKey} onDeleted={changed} />
    </div>
  );
}
