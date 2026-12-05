import type { Brand, Brief } from "./types.js";

/**
 * Devuelve la marca con el cierre (CTA) que le toca a este video.
 * Comunidad: seguir la serie, sin link de afiliado (no hace falta el aviso de afiliado).
 * Broker: el CTA de la cuenta demo, con su aviso de afiliado.
 */
export function withCta(brand: Brand, brief?: Brief | null): Brand {
  if (!brand.ctas || !brief?.ctaKind) return brand;
  if (brief.ctaKind === "broker") return { ...brand, cta: brand.ctas.broker };
  return { ...brand, cta: brand.ctas.community, copy: { ...brand.copy, affiliateDisclosure: "" } };
}
