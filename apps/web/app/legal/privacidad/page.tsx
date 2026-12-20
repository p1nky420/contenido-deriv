import type { Metadata } from "next";

export const metadata: Metadata = { title: "Política de privacidad · MatFx", robots: { index: true } };

const ACTUALIZADO = "20 de diciembre de 2026";

export default function Privacidad() {
  return (
    <main className="mx-auto max-w-2xl px-5 py-12 text-[15px] leading-relaxed text-neutral-800">
      <h1 className="mb-1 text-2xl font-bold">Política de privacidad de MatFx Publisher</h1>
      <p className="mb-8 text-sm text-neutral-500">Última actualización: {ACTUALIZADO}</p>

      <p className="mb-4">MatFx Publisher es una herramienta interna que usa MatFx (creador de contenido educativo sobre trading en Ecuador) para publicar sus propios videos en sus propias cuentas de TikTok, YouTube e Instagram. No es una app para el público: solo la usa el dueño de las cuentas.</p>

      <h2 className="mb-2 mt-8 text-lg font-semibold">Qué datos usamos</h2>
      <ul className="mb-4 list-disc pl-5">
        <li>Datos básicos del perfil de TikTok de la cuenta conectada (identificador, nombre visible y foto), para saber en qué cuenta se publica.</li>
        <li>Los tokens de acceso que TikTok entrega al conectar la cuenta, para subir los videos.</li>
        <li>Los videos, títulos y descripciones que la propia herramienta crea para publicarlos.</li>
      </ul>

      <h2 className="mb-2 mt-8 text-lg font-semibold">Para qué los usamos</h2>
      <p className="mb-4">Solo para subir y publicar los videos de MatFx en su cuenta de TikTok y comprobar que se publicaron. No vendemos ni compartimos estos datos con terceros, no los usamos para publicidad y no leemos datos de otras personas.</p>

      <h2 className="mb-2 mt-8 text-lg font-semibold">Dónde se guardan</h2>
      <p className="mb-4">Los tokens se guardan cifrados en tránsito en nuestra base de datos privada (Supabase) y solo los usa el proceso que publica los videos. Las conexiones van siempre por HTTPS.</p>

      <h2 className="mb-2 mt-8 text-lg font-semibold">Cómo borrar los datos</h2>
      <p className="mb-4">El dueño de la cuenta puede quitar el acceso en cualquier momento desde TikTok (Configuración y privacidad › Seguridad › Apps con permiso) y pedir que borremos los tokens guardados. Al quitar el acceso, la herramienta deja de publicar.</p>

      <h2 className="mb-2 mt-8 text-lg font-semibold">Contacto</h2>
      <p className="mb-4">Para cualquier pregunta sobre esta política, escribe por mensaje directo a @matfx.trading en Instagram.</p>
    </main>
  );
}
