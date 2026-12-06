import { useState, type FormEvent } from 'react'
import Sphere from '../components/Sphere'
import { Button, Field } from '../components/ui'
import { post } from '../lib/api'
import { useApp } from '../lib/store'

export default function Login() {
  const { login } = useApp()
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (mode === 'register' && password.length < 8) {
      setError('A senha precisa ter pelo menos 8 caracteres.')
      return
    }
    setBusy(true)
    try {
      const body =
        mode === 'login'
          ? { email, password }
          : { name, email, password, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }
      const { access_token } = await post<{ access_token: string }>(`/auth/${mode}`, body)
      await login(access_token)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid min-h-screen grid-cols-1 lg:grid-cols-2">
      <section className="relative hidden flex-col items-center justify-center overflow-hidden lg:flex">
        <Sphere state="attention" size={320} float />
        <blockquote className="mt-16 max-w-sm text-center">
          <p className="heading text-3xl italic">“Para que você nunca esqueça o que realmente importa.”</p>
          <p className="mt-4 text-xs tracking-[0.25em] text-gold-400/80 uppercase">Lembrol</p>
        </blockquote>
      </section>
      <section className="flex items-center justify-center px-6 py-12">
        <div className="glass w-full max-w-md p-8">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <Sphere state="attention" size={44} mini />
            <span className="heading text-3xl">Lembrol</span>
          </div>
          <h1 className="heading text-4xl">{mode === 'login' ? 'Bem-vindo de volta' : 'Crie sua esfera'}</h1>
          <p className="mt-2 text-sm text-mist-400">
            {mode === 'login'
              ? 'Entre para ver o que a sua esfera tem a dizer.'
              : 'Seu assistente pessoal para não esquecer mais nada.'}
          </p>
          <form onSubmit={submit} className="mt-8 space-y-4">
            {mode === 'register' && (
              <Field label="Nome">
                <input className="field" value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" />
              </Field>
            )}
            <Field label="E-mail">
              <input type="email" className="field" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
            </Field>
            <Field label="Senha" hint={mode === 'register' ? 'Mínimo de 8 caracteres.' : undefined}>
              <input
                type="password"
                className="field"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              />
            </Field>
            {error && (
              <p role="alert" className="rounded-lg border border-ruby-500/30 bg-ruby-600/15 px-3 py-2 text-sm text-rose-200">
                {error}
              </p>
            )}
            <Button type="submit" loading={busy} className="w-full">
              {mode === 'login' ? 'Entrar' : 'Criar conta'}
            </Button>
          </form>
          <p className="mt-6 text-center text-sm text-mist-400">
            {mode === 'login' ? 'Ainda não tem conta?' : 'Já tem conta?'}{' '}
            <button
              className="font-medium text-gold-300 hover:text-gold-400"
              onClick={() => {
                setMode(mode === 'login' ? 'register' : 'login')
                setError(null)
              }}
            >
              {mode === 'login' ? 'Criar conta' : 'Entrar'}
            </button>
          </p>
        </div>
      </section>
    </div>
  )
}
