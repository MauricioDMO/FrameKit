import { defineTemplate, field } from '@mauriciodmo/framekit'

// Benchmark fixture: maximum-size square poster (8192 x 8192, 67 MP).
export default defineTemplate({
  meta: {
    title: 'Bench: póster máximo',
    description: 'Póster cuadrado del tamaño máximo de viewport.',
    marketingDescription: 'Medición de rendimiento.',
    tags: ['bench']
  },
  width: 8192,
  height: 8192,
  renderMode: 'static',
  fields: {
    title: field.text({ label: 'Título' })
  },
  content: {
    es: { title: 'Festival de verano' }
  },
  variants: { default: 'es', labels: { es: 'Español' } },
  render ({ data, width, height }) {
    return (
      <article className="relative flex items-center justify-center overflow-hidden text-white" style={{ width, height, background: 'conic-gradient(from 45deg, #0f3d2e, #b9f8d2, #f5c26b, #e35d6a, #0f3d2e)' }}>
        {Array.from({ length: 40 }, (_, index) => (
          <div key={index} className="absolute rounded-full border-[40px] border-white/20" style={{ width: 400 + index * 190, height: 400 + index * 190 }} />
        ))}
        <h1 className="relative text-[900px] leading-none font-black" style={{ textShadow: '0 60px 160px rgba(0,0,0,0.6)' }}>{data.title}</h1>
      </article>
    )
  }
})
