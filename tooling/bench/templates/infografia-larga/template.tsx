import { defineTemplate, field } from '@mauriciodmo/framekit'

// Benchmark fixture: long vertical infographic with many DOM nodes, captured in tiles.
export default defineTemplate({
  meta: {
    title: 'Bench: infografía larga',
    description: 'Infografía vertical muy alta con muchas secciones.',
    marketingDescription: 'Medición de rendimiento.',
    tags: ['bench']
  },
  width: 1080,
  height: 16000,
  renderMode: 'static',
  fields: {
    title: field.text({ label: 'Título' }),
    accentColor: field.color({ label: 'Acento', defaultValue: '#c8f7d9' })
  },
  content: {
    es: { title: 'Todo lo que necesitas saber' }
  },
  variants: { default: 'es', labels: { es: 'Español' } },
  render ({ data, width, height }) {
    const accent = data.accentColor || '#c8f7d9'
    return (
      <article className="flex flex-col gap-8 bg-[#0b1110] p-16 text-white" style={{ width, height }}>
        <h1 className="text-[96px] leading-none font-black">{data.title}</h1>
        {Array.from({ length: 120 }, (_, index) => (
          <section key={index} className="grid grid-cols-[120px_1fr] gap-6 rounded-[24px] border border-white/10 bg-white/5 p-6 shadow-[0_20px_60px_rgba(0,0,0,0.4)]">
            <div className="flex size-[120px] items-center justify-center rounded-full text-[48px] font-black text-black" style={{ background: `conic-gradient(${accent} ${(index * 37) % 100}%, #1f2b27 0)` }}>{index + 1}</div>
            <div className="flex flex-col gap-2">
              <h2 className="text-[34px] font-bold">Punto clave número {index + 1}</h2>
              <p className="text-[22px] text-white/70">Lorem ipsum dolor sit amet, consectetur adipiscing elit. Integer posuere erat a ante venenatis dapibus posuere velit aliquet.</p>
              <div className="h-3 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full" style={{ width: `${(index * 53) % 100}%`, backgroundColor: accent }} /></div>
            </div>
          </section>
        ))}
      </article>
    )
  }
})
