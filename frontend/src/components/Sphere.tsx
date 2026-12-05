import { useId } from 'react'
import type { SphereStateName } from '../lib/types'

interface Props {
  state: SphereStateName
  size?: number
  /** Versão leve, sem filtro de fumaça (ícones e menu). */
  mini?: boolean
  float?: boolean
}

const LABEL: Record<SphereStateName, string> = {
  normal: 'Esfera clara: nada pendente por perto',
  attention: 'Esfera rosada: há itens se aproximando',
  critical: 'Esfera vermelha: existem itens atrasados',
}

/**
 * A esfera de vidro do Lembrol. A fumaça é gerada por ruído fractal e sua cor reflete
 * o estado real dos dados: normal (clara), atenção (rosada) e crítico (vermelho intenso).
 */
export default function Sphere({ state, size = 260, mini = false, float = false }: Props) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const id = (name: string) => `${name}-${uid}`

  return (
    <div
      className={`sphere ${float ? 'sphere-float' : ''}`}
      data-state={state}
      style={{ ['--size' as string]: `${size}px` }}
      role="img"
      aria-label={LABEL[state]}
    >
      {!mini && <div className="sphere-aura" />}
      <div className="sphere-body">
        <svg className="sphere-smoke" viewBox="0 0 200 200" aria-hidden="true">
          <defs>
            <clipPath id={id('clip')}>
              <circle cx="100" cy="100" r="99" />
            </clipPath>
            {/* A fumaça é mais densa no fundo e no centro, e some perto do vidro. */}
            <radialGradient id={id('fade')} cx="50%" cy="60%" r="52%">
              <stop offset="0%" stopColor="#fff" />
              <stop offset="55%" stopColor="#fff" stopOpacity="0.85" />
              <stop offset="100%" stopColor="#fff" stopOpacity="0" />
            </radialGradient>
            <mask id={id('mask')}>
              <rect width="200" height="200" fill={`url(#${id('fade')})`} />
            </mask>
            <filter id={id('soft')} x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="9" />
            </filter>
            <radialGradient id={id('core')} cx="50%" cy="50%" r="50%">
              <stop offset="0%" style={{ stopColor: 'var(--smoke-a)' }} />
              <stop offset="100%" style={{ stopColor: 'var(--smoke-a)', stopOpacity: 0 }} />
            </radialGradient>
            {!mini &&
              (['a', 'b'] as const).map((layer, i) => (
                <filter key={layer} id={id(`smoke-${layer}`)} x="0" y="0" width="100%" height="100%">
                  <feTurbulence
                    type="fractalNoise"
                    baseFrequency={i === 0 ? '0.012 0.02' : '0.02 0.014'}
                    numOctaves="4"
                    seed={i === 0 ? 11 : 4}
                    result="noise"
                  />
                  {/* Converte o ruído em transparência com contraste: surgem os fios de fumaça. */}
                  <feColorMatrix
                    in="noise"
                    type="matrix"
                    values={i === 0 ? '0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  3.2 0 0 0 -1.15' : '0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 3.4 0 0 -1.35'}
                    result="alpha"
                  />
                  <feFlood style={{ floodColor: i === 0 ? 'var(--smoke-a)' : 'var(--smoke-c)' }} result="color" />
                  <feComposite in="color" in2="alpha" operator="in" result="smoke" />
                  <feGaussianBlur in="smoke" stdDeviation="0.9" />
                </filter>
              ))}
          </defs>
          <g clipPath={`url(#${id('clip')})`}>
            <g filter={`url(#${id('soft')})`}>
              <ellipse cx="100" cy="128" rx="78" ry="46" fill={`url(#${id('core')})`} opacity="0.55" />
              <ellipse cx="100" cy="150" rx="70" ry="34" style={{ fill: 'var(--smoke-b)' }} opacity="0.5" />
            </g>
            {mini ? (
              <g className="swirl">
                <ellipse cx="80" cy="100" rx="44" ry="24" style={{ fill: 'var(--smoke-a)' }} opacity="0.8" />
                <ellipse cx="124" cy="122" rx="40" ry="20" style={{ fill: 'var(--smoke-c)' }} opacity="0.8" />
              </g>
            ) : (
              <g mask={`url(#${id('mask')})`}>
                <g className="swirl">
                  <rect x="-50" y="-50" width="300" height="300" filter={`url(#${id('smoke-a')})`} />
                </g>
                <g className="swirl swirl-2">
                  <rect x="-50" y="-50" width="300" height="300" filter={`url(#${id('smoke-b')})`} />
                </g>
              </g>
            )}
          </g>
        </svg>
        <div className="sphere-highlight" />
        <div className="sphere-highlight-2" />
      </div>
      {!mini && <div className="sphere-shadow" />}
    </div>
  )
}
