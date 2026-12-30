import { useEffect, useState } from "react";
import { api } from "../api/client";

export interface SupportAttachmentMeta {
  id: number;
  filename: string;
  mimeType: string;
  mediaType: "image" | "video";
  width?: number | null;
  height?: number | null;
  durationSec?: number | null;
  byteSize?: number;
  url: string;
}

export function SupportMediaAttachment({
  attachment,
  visitorToken,
}: {
  attachment: SupportAttachmentMeta;
  visitorToken?: string;
}) {
  const [blobUrl, setBlobUrl] = useState<string>("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl = "";
    const endpoint = `/support/attachments/${attachment.id}${
      visitorToken ? `?visitorToken=${encodeURIComponent(visitorToken)}` : ""
    }`;
    api
      .getBlob(endpoint)
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setBlobUrl(objectUrl);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attachment.id, visitorToken]);

  if (failed) {
    return (
      <div className="support-media-fallback">
        Attachment unavailable ({attachment.filename})
      </div>
    );
  }
  if (!blobUrl) {
    return (
      <div className="support-media-fallback">
        Loading {attachment.mediaType}…
      </div>
    );
  }
  if (attachment.mediaType === "video") {
    return (
      <div className="support-media-wrap">
        <video controls playsInline preload="metadata" src={blobUrl} className="support-media-video" />
        <div className="support-media-meta">
          {attachment.filename}
          {attachment.width && attachment.height ? ` · ${attachment.width}x${attachment.height}` : ""}
          {attachment.durationSec ? ` · ${Math.round(attachment.durationSec)}s` : ""}
        </div>
      </div>
    );
  }
  return (
    <div className="support-media-wrap">
      <a href={blobUrl} target="_blank" rel="noreferrer">
        <img src={blobUrl} alt={attachment.filename} className="support-media-img" />
      </a>
      <div className="support-media-meta">
        {attachment.filename}
        {attachment.width && attachment.height ? ` · ${attachment.width}x${attachment.height}px` : ""}
      </div>
    </div>
  );
}
