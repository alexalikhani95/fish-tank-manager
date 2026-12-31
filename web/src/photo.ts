import { queryOptions, skipToken } from "@tanstack/react-query";
import { refreshTankLogs, session, tankQuery, type Tank } from "./client";
import { ApiError } from "./session";

const maxEdge = 1600;

/** The browser cannot open the picked file as a picture. */
export class UndecodableError extends Error {}

/**
 * A Tank's current upload. It lives in the query cache, so it outlasts Tank
 * detail but goes with the Tank's other queries: on deletion and on sign-out.
 */
export type PhotoUpload = {
  /** What is happening now; set only while pending. */
  step?: string;
  /** Re-encoded and not yet saved: kept so that it can be tried again. */
  jpeg?: Blob;
  /** Uploaded; kept while its confirmation may have been recorded. */
  key?: string;
  /** How the last pick ended, besides a failure, which leaves a `jpeg`. */
  outcome?: "saved" | "unreadable";
};

export const photoUploadQuery = (tankId: string) =>
  queryOptions<PhotoUpload>({
    queryKey: ["tanks", tankId, "photo-upload"],
    queryFn: skipToken, // never fetched, so refreshing the Tank leaves it alone
    initialData: {},
    gcTime: Infinity,
  });

/** Forget the last outcome, but not a picture that can still be tried again. */
export function dismissPhotoOutcome(tankId: string) {
  session.client.setQueryData<PhotoUpload>(
    photoUploadQuery(tankId).queryKey,
    // A pending upload has no outcome, and must stay the same object.
    (upload) => (upload?.outcome ? { ...upload, outcome: undefined } : upload),
  );
}

/** Re-encode as JPEG, at most `maxEdge` on the long side (docs/design/lld.md → Photo pipeline). */
async function toJpeg(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    // An <img> has its EXIF rotation applied, in its natural size and when drawn.
    const { naturalWidth, naturalHeight } = image;
    const scale = Math.min(1, maxEdge / Math.max(naturalWidth, naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(naturalWidth * scale);
    canvas.height = Math.round(naturalHeight * scale);
    const context = canvas.getContext("2d")!;
    // JPEG has no transparency: without this it turns black.
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const jpeg = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.85),
    );
    if (!jpeg) throw new Error("Nothing was encoded");
    return jpeg;
  } catch (cause) {
    throw new UndecodableError("Undecodable picture", { cause });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Re-encode, upload straight to S3, then confirm. The current Photo stays until
 * the last step. Without a `file`, carries on with the upload that failed.
 * Does nothing while the Tank already has one pending.
 */
export async function savePhoto(tankId: string, file?: File) {
  const { client } = session;
  const { queryKey } = photoUploadQuery(tankId);
  let upload = client.getQueryData<PhotoUpload>(queryKey);
  if (!upload || upload.step) return;
  // Only this call changes a pending upload, unless sign-out or the Tank's
  // deletion removed it: then it must go no further.
  const dropped = () => client.getQueryData(queryKey) !== upload;
  const update = (change: PhotoUpload) => {
    if (dropped()) throw new DOMException("Upload dropped", "AbortError");
    upload = client.setQueryData<PhotoUpload>(queryKey, {
      ...upload,
      ...change,
    })!;
    return upload;
  };

  const path = `tanks/${tankId}/photo`;
  let result: PhotoUpload = {};
  try {
    update({ step: "Preparing your Photo…", outcome: undefined });
    // Replaces an earlier upload only once this file proves to be a picture.
    if (file) update({ jpeg: await toJpeg(file), key: undefined });
    if (!upload.key) {
      const jpeg = update({ step: "Uploading your Photo…" }).jpeg!;
      const { uploadUrl, key } = await session.request<{
        uploadUrl: string;
        key: string;
      }>(path, {
        method: "POST",
        body: JSON.stringify({ contentType: "image/jpeg", size: jpeg.size }),
      });
      // Not session.request: the URL is the permission, and S3 must get no cookie.
      const stored = await fetch(uploadUrl, {
        method: "PUT",
        credentials: "omit",
        headers: { "Content-Type": "image/jpeg" },
        body: jpeg,
      });
      if (!stored.ok) throw new Error(`Upload answered ${stored.status}`);
      update({ key });
    }
    const { key } = update({ step: "Saving your Photo…" });
    const { photoUrl } = await session.request<{ photoUrl: string }>(path, {
      method: "PUT",
      body: JSON.stringify({ key }),
    });
    // The refresh below may fail; the new Photo is shown regardless.
    client.setQueryData<Tank>(
      tankQuery(tankId).queryKey,
      (tank) => tank && { ...tank, photoUrl },
    );
    result = { outcome: "saved", jpeg: undefined, key: undefined };
  } catch (error) {
    if (error instanceof UndecodableError) result = { outcome: "unreadable" };
    // Refused, so this key is no use: the next try uploads again. After any other
    // failure it may already be the Photo, so the next try confirms the same key.
    else if (error instanceof ApiError && error.status < 500)
      result = { key: undefined };
  }
  if (dropped()) return;
  // An unreadable file sent nothing, so nothing can have changed.
  if (result.outcome !== "unreadable") await refreshTankLogs(tankId);
  if (!dropped()) update({ ...result, step: undefined });
}
