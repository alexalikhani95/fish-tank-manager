import { session } from "./client";
import { ApiError } from "./session";

const maxEdge = 1600;

/** The browser cannot open the picked file as a picture. */
export class UndecodableError extends Error {}

/**
 * One picked file on its way to being a Tank's Photo. `savePhoto` fills in the
 * rest, so trying again carries on from the step that failed.
 */
export type PhotoUpload = {
  file: File;
  jpeg?: Blob;
  /** Uploaded; kept while its confirmation may have been recorded. */
  key?: string;
};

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

/** Re-encode, upload straight to S3, then confirm. The current Photo stays until the last step. */
export async function savePhoto(
  tankId: string,
  upload: PhotoUpload,
  onStep: (step: string) => void,
) {
  const path = `tanks/${tankId}/photo`;
  if (!upload.key) {
    onStep("Preparing your Photo…");
    upload.jpeg ??= await toJpeg(upload.file);
    onStep("Uploading your Photo…");
    const { uploadUrl, key } = await session.request<{
      uploadUrl: string;
      key: string;
    }>(path, {
      method: "POST",
      body: JSON.stringify({
        contentType: "image/jpeg",
        size: upload.jpeg.size,
      }),
    });
    // Not session.request: the URL is the permission, and S3 must get no cookie.
    const stored = await fetch(uploadUrl, {
      method: "PUT",
      credentials: "omit",
      headers: { "Content-Type": "image/jpeg" },
      body: upload.jpeg,
    });
    if (!stored.ok) throw new Error(`Upload answered ${stored.status}`);
    upload.key = key;
  }
  onStep("Saving your Photo…");
  try {
    await session.request(path, {
      method: "PUT",
      body: JSON.stringify({ key: upload.key }),
    });
  } catch (error) {
    // Refused, so this key is no use: the next try uploads again. After any other
    // failure it may already be the Photo, so the next try confirms the same key.
    if (error instanceof ApiError && error.status < 500) upload.key = undefined;
    throw error;
  }
}
