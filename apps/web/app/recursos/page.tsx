import type { Metadata } from "next";

export const metadata: Metadata = { title: "Recursos de los videos · MatFx", description: "Cuenta demo gratis, por dónde empezar y la serie Experimentos en V75.", robots: { index: true } };

// Copia de brands/matfx.json (serie y avisos): el dashboard se despliega solo con su carpeta
const b = {
  cta: { link: "/demo", linkLabel: "Abre tu cuenta demo gratis" },
  series: { name: "Experimentos en V75", episodes: ["¿Qué pasa si solo operas 1 vela al día?", "¿Qué pasa si arriesgas solo el 1%?", "¿Qué pasa si operas sin stop?", "¿Qué pasa si cambias de 1 minuto a 15 minutos?", "¿Qué pasa si operas cansado a las 2 de la mañana?", "¿Qué pasa si doblas el lote después de perder?", "¿Qué pasa si esperas a que cierre la vela?", "¿Qué pasa si buscas ganar el doble de lo que arriesgas?", "¿Qué pasa si sigues una regla 30 operaciones seguidas?", "¿Qué pasa si comparas V75 con V75 (1s)?", "¿Qué pasa si pones el stop donde todos lo ponen?", "¿Qué pasa si practicas 10 minutos al día en demo?"].map((title) => ({ title })) },
  copy: { riskWarning: "Contenido educativo, no es asesoría financiera. El trading con derivados implica alto riesgo de pérdida.", affiliateDisclosure: "MatFx · in partnership with Deriv." },
};

/** Página pública de la bio (como "Recursos de los reels aquí" de kemet.capital): a dónde mandan todos los videos. */
export default function Recursos() {
  return (
    <main className="min-h-screen bg-[#050505] px-5 py-12 text-white">
      <div className="mx-auto max-w-md">
        <p className="text-center font-mono text-xs tracking-[0.5em] text-white/40">M A T F X</p>
        <h1 className="mt-6 text-center text-3xl font-extrabold leading-tight">Recursos de los videos</h1>
        <p className="mt-3 text-center text-white/60">Practica todo lo de los videos sin arriesgar tu dinero.</p>

        <a href={b.cta.link} className="mt-8 block rounded-xl border-2 border-[#00E676] px-5 py-4 text-center font-mono text-lg font-bold tracking-wide hover:bg-[#00E676] hover:text-black">
          {b.cta.linkLabel.toUpperCase()}
        </a>

        <h2 className="mt-10 font-mono text-xs tracking-[0.3em] text-white/50">EMPIEZA AQUÍ</h2>
        <ol className="mt-3 space-y-3">
          {["Abre la cuenta demo gratis con el botón de arriba: te da dinero virtual para practicar.", "Busca Volatility 75 en la plataforma y pon el gráfico de 15 minutos.", "Mira un episodio de la serie y prueba esa regla en la demo antes de cualquier otra cosa."].map((t, k) => (
            <li key={k} className="flex gap-3 rounded-lg border border-white/15 p-3 text-[15px] text-white/85">
              <span className="font-mono text-[#00E676]">{String(k + 1).padStart(2, "0")}</span>{t}
            </li>
          ))}
        </ol>

        {b.series ? (
          <>
            <h2 className="mt-10 font-mono text-xs tracking-[0.3em] text-white/50">LA SERIE · {b.series.name.toUpperCase()}</h2>
            <ul className="mt-3 space-y-2">
              {b.series.episodes.map((e, k) => (
                <li key={k} className="text-[15px] text-white/80"><span className="mr-2 font-mono text-white/40">{String(k + 1).padStart(2, "0")}</span>{e.title}</li>
              ))}
            </ul>
          </>
        ) : null}

        <p className="mt-12 text-center text-xs leading-relaxed text-white/45">{b.copy.riskWarning} {b.copy.affiliateDisclosure}</p>
      </div>
    </main>
  );
}
