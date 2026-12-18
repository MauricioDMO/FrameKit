import { defineTemplate, field } from '@mauriciodmo/framekit'

// Benchmark fixture: print banner (2 m x 0.6 m at 100 dpi), captured in tiles.
export default defineTemplate({
  meta: {
    title: 'Bench: banner impreso',
    description: 'Banner horizontal de gran formato para medir capturas por tiles.',
    marketingDescription: 'Medición de rendimiento.',
    tags: ['bench']
  },
  width: 7874,
  height: 2362,
  renderMode: 'static',
  fields: {
    title: field.text({ label: 'Título' }),
    subtitle: field.text({ label: 'Subtítulo' }),
    backgroundImage: field.image({ label: 'Imagen', scope: 'common' }),
    accentColor: field.color({ label: 'Acento', defaultValue: '#b9f8d2' })
  },
  content: {
    es: { title: 'Gran apertura este fin de semana', subtitle: 'Descuentos de hasta 50% en toda la tienda' }
  },
  variants: { default: 'es', labels: { es: 'Español' } },
  render ({ data, width, height }) {
    const accent = data.accentColor || '#b9f8d2'
    return (
      <article className="relative flex overflow-hidden bg-[#071a15] text-white" style={{ width, height }}>
        {data.backgroundImage && <img alt="" src={data.backgroundImage} className="absolute inset-0 size-full object-cover opacity-60" />}
        <div className="absolute inset-0" style={{ background: `radial-gradient(circle at 20% 40%, ${accent}55, transparent 40%), linear-gradient(90deg, #071a15ee 0%, transparent 70%)` }} />
        {Array.from({ length: 60 }, (_, index) => (
          <div
            key={index}
            className="absolute rounded-full border-[24px] opacity-30"
            style={{ borderColor: accent, width: 300 + (index % 7) * 90, height: 300 + (index % 7) * 90, left: (index * 131) % width, top: (index * 97) % height, boxShadow: '0 40px 120px rgba(0,0,0,0.5)' }}
          />
        ))}
        <div className="relative z-10 flex flex-col justify-center gap-16 px-[320px]">
          <h1 className="max-w-[5200px] text-[420px] leading-[0.9] font-black tracking-tight" style={{ textShadow: '0 30px 80px rgba(0,0,0,0.6)' }}>{data.title}</h1>
          <p className="text-[180px] font-bold" style={{ color: accent }}>{data.subtitle}</p>
        </div>
      </article>
    )
  }
})
