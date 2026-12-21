import type { Metadata } from "next";

export const metadata: Metadata = { title: "Términos de servicio · MatFx", robots: { index: true } };

const ACTUALIZADO = "20 de diciembre de 2026";

export default function Terminos() {
  return (
    <main className="mx-auto max-w-2xl px-5 py-12 text-[15px] leading-relaxed text-neutral-800">
      <h1 className="mb-1 text-2xl font-bold">Términos de servicio de MatFx Publisher</h1>
      <p className="mb-8 text-sm text-neutral-500">Última actualización: {ACTUALIZADO}</p>

      <p className="mb-4">MatFx Publisher es una herramienta privada de MatFx para publicar su propio contenido educativo en sus propias cuentas de redes sociales. Al conectar una cuenta de TikTok aceptas estos términos.</p>

      <h2 className="mb-2 mt-8 text-lg font-semibold">Uso permitido</h2>
      <ul className="mb-4 list-disc pl-5">
        <li>Solo el dueño de las cuentas de MatFx puede conectar cuentas y publicar con la herramienta.</li>
        <li>El contenido publicado debe cumplir las Normas de la Comunidad y los Términos de TikTok.</li>
        <li>No se usa la herramienta para publicar contenido de otras personas ni para enviar spam.</li>
      </ul>

      <h2 className="mb-2 mt-8 text-lg font-semibold">Contenido</h2>
      <p className="mb-4">Los videos son educativos y hablan de practicar con cuentas demo. No son asesoría financiera ni prometen ganancias. Operar en los mercados tiene riesgo de perder dinero.</p>

      <h2 className="mb-2 mt-8 text-lg font-semibold">Disponibilidad</h2>
      <p className="mb-4">La herramienta se ofrece tal como está y puede cambiar o dejar de funcionar sin aviso. Puedes quitarle el acceso a tu cuenta en cualquier momento desde la configuración de TikTok.</p>

      <h2 className="mb-2 mt-8 text-lg font-semibold">Privacidad</h2>
      <p className="mb-4">El uso de datos se explica en la <a className="underline" href="/legal/privacidad">política de privacidad</a>.</p>

      <h2 className="mb-2 mt-8 text-lg font-semibold">Contacto</h2>
      <p className="mb-4">Escribe por mensaje directo a @matfx.trading en Instagram.</p>
    </main>
  );
}
