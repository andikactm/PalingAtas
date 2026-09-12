import "server-only";
import sharp from "sharp";
import { CONFIG } from "./config";
import { service } from "./supabase";
export async function uploadLogo(file: File, userId: string) {
  if (
    file.size > CONFIG.MAX_LOGO_BYTES ||
    !["image/png", "image/jpeg", "image/webp"].includes(file.type)
  )
    throw new Error("Logo harus PNG, JPEG, atau WebP, maksimal 2 MB.");
  const image = sharp(Buffer.from(await file.arrayBuffer()), {
    limitInputPixels: 16_000_000,
  });
  const info = await image.metadata();
  if (
    !["png", "jpeg", "webp"].includes(info.format || "") ||
    !info.width ||
    !info.height ||
    info.width < 32 ||
    info.height < 32
  )
    throw new Error("Dimensi atau format logo tidak valid.");
  const output = await image
    .rotate()
    .resize(256, 256, {
      fit: "contain",
      background: { r: 255, g: 255, b: 255, alpha: 0 },
    })
    .webp({ quality: 85 })
    .toBuffer();
  const path = `${userId}/${crypto.randomUUID()}.webp`;
  const { error } = await service()
    .storage.from("brand-logos")
    .upload(path, output, {
      contentType: "image/webp",
      cacheControl: "31536000",
      upsert: false,
    });
  if (error) throw new Error("Upload logo belum berhasil. Silakan coba lagi.");
  return path;
}
