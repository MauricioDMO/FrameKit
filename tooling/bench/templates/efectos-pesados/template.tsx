import { defineTemplate, field } from '@mauriciodmo/framekit'

// Benchmark fixture: Full HD with expensive CSS effects and a large raster input.
export default defineTemplate({
  meta: {
    title: 'Bench: efectos pesados',
    description: 'Pieza Full HD con filtros, blend modes y sombras.',
    marketingDescription: 'Medición de rendimiento.',
    tags: ['bench']
  },
  width: 1920,
  height: 1080,
  renderMode: 'static',
  fields: {
    title: field.text({ label: 'Título' }),
    backgroundImage: field.image({ label: 'Imagen', scope: 'common' })
  },
  content: {
    es: { title: 'Efectos visuales intensos' }
  },
  variants: { default: 'es', labels: { es: 'Español' } },
  render ({ data, width, height }) {
    return (
      <article className="relative overflow-hidden bg-black text-white" style={{ width, height }}>
        {data.backgroundImage && <img alt="" src={data.backgroundImage} className="absolute inset-0 size-full object-cover" style={{ filter: 'blur(12px) saturate(1.6) contrast(1.2)' }} />}
        {Array.from({ length: 400 }, (_, index) => (
          <div
            key={index}
            className="absolute rounded-[24px] mix-blend-screen"
            style={{
              width: 80 + (index % 9) * 20,
              height: 80 + (index % 5) * 20,
              left: (index * 211) % width,
              top: (index * 149) % height,
              background: `hsl(${(index * 29) % 360} 90% 60% / 0.35)`,
              boxShadow: '0 0 60px rgba(255,255,255,0.35), inset 0 0 30px rgba(0,0,0,0.4)',
              transform: `rotate(${index * 7}deg)`,
              filter: index % 3 === 0 ? 'blur(4px)' : undefined
            }}
          />
        ))}
        <div className="absolute inset-x-[160px] top-[340px] rounded-[48px] border border-white/30 bg-white/10 p-20 backdrop-blur-xl">
          <h1 className="text-[120px] leading-none font-black">{data.title}</h1>
        </div>
      </article>
    )
  }
})
