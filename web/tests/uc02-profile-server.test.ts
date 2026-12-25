import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import { reencodeAvatar } from "@/lib/profile/image";
import { profileSchema } from "@/lib/profile/schema";

// UC02 (#20, #21): o que o servidor aceita.

vi.mock("server-only", () => ({}));

const picture = () => sharp({ create: { width: 900, height: 600, channels: 3, background: "#336699" } });

describe("UC02: foto enviada", () => {
  it("é gravada de novo em WebP quadrado, sem EXIF nem localização", async () => {
    const original = await picture()
      .withExif({ IFD0: { Copyright: "teste" }, IFD3: { GPSLatitudeRef: "S" } })
      .jpeg()
      .toBuffer();
    expect((await sharp(original).metadata()).exif).toBeDefined();

    const output = await reencodeAvatar(original);
    const meta = await sharp(output as Buffer).metadata();
    expect(meta).toMatchObject({ format: "webp", width: 512, height: 512 });
    expect(meta.exif).toBeUndefined();
    expect((output as Buffer).length).toBeLessThan(500 * 1024);
  });

  it("recusa o que não é imagem aceita, mesmo com nome de imagem", async () => {
    expect(await reencodeAvatar(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg' width='1' height='1'/>"))).toBeNull();
    expect(await reencodeAvatar(Buffer.from("isto não é uma foto"))).toBeNull();
    expect(await reencodeAvatar(await picture().gif().toBuffer())).toBeNull();
  });
});

describe("UC02: nome e fuso", () => {
  it("aceita nome e fuso válidos e apara espaços", () => {
    expect(profileSchema.parse({ display_name: "  Ana  ", timezone: "America/Manaus" })).toEqual({
      display_name: "Ana",
      timezone: "America/Manaus",
    });
  });

  it.each([
    ["", "America/Sao_Paulo"],
    ["   ", "America/Sao_Paulo"],
    ["a".repeat(61), "America/Sao_Paulo"],
    ["Ana\nBia", "America/Sao_Paulo"],
    ["Ana", "Marte/Olimpo"],
    ["Ana", ""],
  ])("recusa %j com fuso %j", (display_name, timezone) => {
    expect(profileSchema.safeParse({ display_name, timezone }).success).toBe(false);
  });
});
