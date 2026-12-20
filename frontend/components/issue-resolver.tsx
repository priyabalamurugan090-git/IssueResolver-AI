'use client'

import { useEffect, useRef, useState } from 'react'
import {
  Activity, AlertTriangle, ArrowDown, Battery, Bluetooth, Check, CheckCircle2, ChevronLeft,
  ChevronRight, CircleHelp, Clipboard, Cpu, History, Laptop, LogOut, Mic, Monitor, Search, Send,
  Settings2, ShieldCheck, Smartphone, Sparkles, Terminal, Volume2, VolumeX, Wrench, Wifi, X,
  type LucideIcon,
} from 'lucide-react'

type Service = 'Computer' | 'Mobile'
type Reply = { answer: string; steps: string[]; technician_alert: boolean }
type Conversation = { id: number; query: string; service: Service; reply?: Reply; error?: string; loading?: boolean }

const CATEGORIES: Record<Service, { title: string; subtitle: string; icon: typeof Monitor }[]> = {
  Computer: [
    { title: 'Computer Issues & Settings', subtitle: 'Performance, display, network, updates', icon: Monitor },
    { title: 'Installation & AI Dev Setups', subtitle: 'VS Code, Git, Python, Node.js', icon: Settings2 },
  ],
  Mobile: [{ title: 'Mobile Issues', subtitle: 'Connectivity, apps, battery, accounts', icon: Smartphone }],
}
const PROMPTS: Record<Service, string[]> = {
  Computer: ['My Windows PC feels unusually slow', 'Help me fix a Wi-Fi connection issue', 'Set up Python and VS Code', 'My computer keeps overheating'],
  Mobile: ['My phone battery drains too quickly', 'An app keeps crashing on my phone', 'Help me free up phone storage', 'My phone cannot connect to Wi-Fi'],
}
const HISTORY_KEY = 'issue-resolver-history'

function Mark() {
  return <div className="brand-mark" aria-hidden="true"><Sparkles size={19} strokeWidth={1.8} /></div>
}

const AMBIENT_SYMBOLS: { icon: LucideIcon; className: string }[] = [
  { icon: Settings2, className: 'symbol-settings' },
  { icon: Wifi, className: 'symbol-wifi' },
  { icon: Battery, className: 'symbol-battery' },
  { icon: Cpu, className: 'symbol-cpu' },
  { icon: ShieldCheck, className: 'symbol-shield' },
  { icon: Terminal, className: 'symbol-terminal' },
  { icon: Wrench, className: 'symbol-wrench' },
  { icon: Bluetooth, className: 'symbol-bluetooth' },
  { icon: Smartphone, className: 'symbol-phone' },
  { icon: Laptop, className: 'symbol-laptop' },
]

function AmbientSymbols() {
  return <div className="ambient-symbol-layer" aria-hidden="true">{AMBIENT_SYMBOLS.map(({ icon: Icon, className }, index) => <span className={`ambient-symbol ${className}`} key={className}><Icon size={index % 3 === 0 ? 27 : 21} strokeWidth={1.35} /></span>)}</div>
}

export function IssueResolver() {
  const [user, setUser] = useState('')
  const [nameInput, setNameInput] = useState('')
  const [emailInput, setEmailInput] = useState('')
  const [passwordInput, setPasswordInput] = useState('')
  const [service, setService] = useState<Service>('Computer')
  const [category, setCategory] = useState(CATEGORIES.Computer[0].title)
  const [history, setHistory] = useState<string[]>([])
  const [messages, setMessages] = useState<Conversation[]>([])
  const [input, setInput] = useState('')
  const [autoVoice, setAutoVoice] = useState(false)
  const [listening, setListening] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [copyNotice, setCopyNotice] = useState('')
  const endRef = useRef<HTMLDivElement>(null)
  const recognitionRef = useRef<{ start: () => void; stop: () => void; onresult: ((event: any) => void) | null; onend: (() => void) | null; onerror: (() => void) | null } | null>(null)

  useEffect(() => {
    const savedUser = window.localStorage.getItem('issue-resolver-user')
    const savedHistory = window.localStorage.getItem(HISTORY_KEY)
    if (savedUser) setUser(savedUser)
    if (savedHistory) {
      try { setHistory(JSON.parse(savedHistory)) } catch { window.localStorage.removeItem(HISTORY_KEY) }
    }
  }, [])
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [messages])
  useEffect(() => { setCategory(CATEGORIES[service][0].title) }, [service])
  useEffect(() => {
    if (!autoVoice) return
    const latest = [...messages].reverse().find((message) => message.reply)
    if (latest?.reply) speak(`${latest.reply.answer}. ${latest.reply.steps.join('. ')}`)
  // Speak only on new completed replies, not on every message-state render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.filter((message) => message.reply).length, autoVoice])

  const submitLogin = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const fullName = nameInput.trim()
    if (!fullName) return
    window.localStorage.setItem('issue-resolver-user', fullName)
    setUser(fullName)
  }

  const saveHistory = (query: string) => {
    setHistory((previous) => {
      const next = [query, ...previous.filter((item) => item.toLowerCase() !== query.toLowerCase())].slice(0, 8)
      window.localStorage.setItem(HISTORY_KEY, JSON.stringify(next))
      return next
    })
  }

  const ask = async (rawQuery: string) => {
    const query = rawQuery.trim()
    if (!query) return
    setInput('')
    saveHistory(query)
    const id = Date.now() + Math.random()
    setMessages((previous) => [...previous, { id, query, service, loading: true }])
     try {
         const apiBase = ['https://', 'issueresolver-ai', '.onrender.com'].join('').trim();
         const response = await fetch(`${apiBase}/ask`, {

      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, service, category }),
    })

      if (!response.ok) throw new Error(`The troubleshooting service returned an error (${response.status}).`)
      const data = await response.json() as Partial<Reply>
      if (typeof data.answer !== 'string' || !Array.isArray(data.steps) || data.steps.some((step) => typeof step !== 'string')) {
        throw new Error('The troubleshooting service returned an unexpected response. Please try again.')
      }
      const reply: Reply = { answer: data.answer, steps: data.steps, technician_alert: data.technician_alert === true }
      setMessages((previous) => previous.map((message) => message.id === id ? { ...message, loading: false, reply } : message))
    } catch (error) {
      const message = error instanceof TypeError
        ? 'Could not reach the local AI service. Make sure your troubleshooting backend is running at localhost:8000, then try again.'
        : error instanceof Error ? error.message : 'Something went wrong. Please try again.'
      setMessages((previous) => previous.map((item) => item.id === id ? { ...item, loading: false, error: message } : item))
    }
  }

  const categories = CATEGORIES[service]
  const currentPrompts = PROMPTS[service]
  const hasMessages = messages.length > 0

  const startListening = () => {
    const browser = window as Window & { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any }
    const SpeechRecognition = browser.SpeechRecognition || browser.webkitSpeechRecognition
    if (!SpeechRecognition) { setCopyNotice('Voice input is not supported in this browser.'); return }
    const recognition = new SpeechRecognition()
    recognition.lang = 'en-US'; recognition.interimResults = true; recognition.continuous = false
    recognition.onresult = (event: any) => setInput(Array.from(event.results).map((result: any) => result[0].transcript).join(''))
    recognition.onend = () => setListening(false)
    recognition.onerror = () => setListening(false)
    recognitionRef.current = recognition
    setListening(true); recognition.start()
  }

  if (!user) return (
    <main className="login-shell" data-service="Computer">
      <div className="ambient ambient-cyan" /><div className="ambient ambient-violet" /><AmbientSymbols />
      <div className="login-card glass-panel">
        <div className="login-brand"><Mark /><span>ISSUE RESOLVER <b>AI</b></span></div>
        <div className="login-heading"><span className="eyebrow"><span className="live-dot" /> YOUR PERSONAL SUPPORT DESK</span><h1>Make the hard stuff<br /><span>feel solvable.</span></h1><p>Real-world AI device &amp; dev troubleshooting, one clear step at a time.</p></div>
        <form className="login-form" onSubmit={submitLogin}>
          <label>Full name<input autoComplete="name" required value={nameInput} onChange={(event) => setNameInput(event.target.value)} placeholder="e.g. Alex Morgan" /></label>
          <label>Email address<input type="email" autoComplete="email" required value={emailInput} onChange={(event) => setEmailInput(event.target.value)} placeholder="you@example.com" /></label>
          <label>Password<input type="password" autoComplete="current-password" required minLength={6} value={passwordInput} onChange={(event) => setPasswordInput(event.target.value)} placeholder="At least 6 characters" /></label>
          <button className="primary-button" type="submit">Enter dashboard <ChevronRight size={17} /></button>
        </form>
        <div className="login-foot"><ShieldCheck size={14} /> Your details stay on this device</div>
      </div>
      <div className="login-note">ISSUE RESOLVER AI <span>·</span> SUPPORT THAT STARTS WITH YOU</div>
    </main>
  )

  return (
    <main className="app-shell" data-service={service}>
      <div className="ambient ambient-cyan" /><div className="ambient ambient-violet" /><AmbientSymbols />
      <header className="topbar glass-panel">
        <div className="topbar-brand"><Mark /><div><div className="brand-name">Issue Resolver <span>AI</span></div><div className="brand-caption">YOUR PERSONAL SUPPORT DESK</div></div></div>
        <div className="topbar-right"><div className="online-indicator"><span className="live-dot" /> SYSTEM READY</div><button className={`voice-toggle ${autoVoice ? 'active' : ''}`} onClick={() => setAutoVoice(!autoVoice)} aria-pressed={autoVoice} title="Toggle automatic voice replies">{autoVoice ? <Volume2 size={16} /> : <VolumeX size={16} />}<span>Auto-voice</span><span className="toggle-track"><i /></span></button><button className="signout-button" onClick={() => { window.localStorage.removeItem('issue-resolver-user'); setUser(''); setMessages([]) }}><LogOut size={16} /><span>Sign out</span></button></div>
      </header>
      <section className="welcome-row"><div><div className="eyebrow"><span className="live-dot" /> YOUR SUPPORT SESSION IS ACTIVE</div><h1>Welcome, <span>{user.split(' ')[0]}</span><span className="greeting-mark">!</span></h1><p>Let&apos;s get your tech back on track.</p></div><div className="session-chip"><Activity size={15} /><span>AI ASSISTANT</span><span className="session-chip-dot" /></div></section>
      <section className="service-section"><div className="section-label"><span>CHOOSE YOUR DEVICE</span><span className="section-line" /></div><div className="service-options">
        <button className={`service-card ${service === 'Computer' ? 'selected' : ''}`} onClick={() => setService('Computer')} aria-pressed={service === 'Computer'}><div className="service-icon"><Monitor size={22} /></div><div className="service-copy"><b>Computer Service (Windows)</b><span>Desktop &amp; laptop</span></div><span className="service-radio">{service === 'Computer' && <i />}</span></button>
        <button className={`service-card mobile-card ${service === 'Mobile' ? 'selected' : ''}`} onClick={() => setService('Mobile')} aria-pressed={service === 'Mobile'}><div className="service-icon"><Smartphone size={22} /></div><div className="service-copy"><b>Mobile Service (Android)</b><span>Phone &amp; tablet</span></div><span className="service-radio">{service === 'Mobile' && <i />}</span></button>
      </div></section>
      <div className={`workspace ${sidebarOpen ? '' : 'sidebar-collapsed'}`}>
        <aside className={`sidebar glass-panel ${sidebarOpen ? '' : 'closed'}`}>
          <div className="sidebar-heading"><div><span className="eyebrow">WORKSPACE</span><b>Issue navigator</b></div><button className="icon-button sidebar-toggle" onClick={() => setSidebarOpen(!sidebarOpen)} aria-label={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}>{sidebarOpen ? <ChevronLeft size={17} /> : <ChevronRight size={17} />}</button></div>
          {sidebarOpen && <>
            <div className="side-label">{service.toUpperCase()} CATEGORIES</div>
            <div className="category-list">{categories.map(({ title, subtitle, icon: Icon }) => <button key={title} className={`category-button ${category === title ? 'current' : ''}`} onClick={() => setCategory(title)}><span className="category-icon"><Icon size={17} /></span><span className="category-copy"><b>{title}</b><small>{subtitle}</small></span>{category === title && <ChevronRight size={14} className="category-arrow" />}</button>)}</div>
            <div className="side-divider" />
            <div className="recent-header"><span className="side-label"><History size={13} /> RECENT SEARCHES</span>{history.length > 0 && <button className="clear-history" onClick={() => { setHistory([]); window.localStorage.removeItem(HISTORY_KEY) }}>Clear</button>}</div>
            {history.length ? <div className="recent-list">{history.map((item) => <button key={item} className="recent-item" onClick={() => ask(item)}><Search size={13} /><span>{item}</span></button>)}</div> : <p className="empty-history">Your recent questions will appear here.</p>}
            <div className="sidebar-bottom"><div className="privacy-icon"><ShieldCheck size={16} /></div><div><b>Private by design</b><span>Your history stays in this browser.</span></div></div>
          </>}
        </aside>
        <section className="chat-panel glass-panel">
          <div className="chat-header"><div className="chat-header-left"><div className="assistant-avatar"><Sparkles size={17} /></div><div><b>Issue Resolver</b><span>AI-powered troubleshooting <i /></span></div></div><div className="secure-label"><ShieldCheck size={14} /> PRIVATE SESSION</div></div>
          <div className="chat-scroll">
            {!hasMessages ? <div className="empty-state"><div className="empty-orbit"><div className="assistant-avatar large"><Sparkles size={24} /></div><span /><i /></div><div className="eyebrow"><span className="live-dot" /> READY WHEN YOU ARE</div><h2>What can I help you <span>fix?</span></h2><p>Choose a starting point, or describe what&apos;s going wrong below.</p><div className="quick-prompts">{currentPrompts.map((prompt, index) => <button key={prompt} className="prompt-card" onClick={() => ask(prompt)}><span className="prompt-symbol">{index === 0 ? <Cpu size={16} /> : index === 1 ? <Wifi size={16} /> : index === 2 ? <Settings2 size={16} /> : <CircleHelp size={16} />}</span><span>{prompt}</span><ChevronRight size={15} className="prompt-arrow" /></button>)}</div></div> : <div className="conversation">{messages.map((message) => <article className="turn" key={message.id}><div className="user-query"><span className="user-avatar">{user.charAt(0).toUpperCase()}</span><div><span className="message-caption">YOUR QUESTION · {message.service.toUpperCase()}</span><p>{message.query}</p></div></div>
              {message.loading && <div className="loading-answer"><div className="assistant-avatar"><Sparkles size={17} /></div><div><b>Working through this with you</b><span><i /><i /><i /> Checking the right steps</span></div></div>}
              {message.error && <div className="backend-alert"><div className="alert-symbol"><AlertTriangle size={17} /></div><div><b>We couldn&apos;t connect just yet</b><p>{message.error}</p><button onClick={() => ask(message.query)}>Try again <ChevronRight size={14} /></button></div></div>}
              {message.reply && <div className="answer-block"><div className="answer-title"><div className="assistant-avatar"><Sparkles size={17} /></div><div><span className="message-caption">ISSUE RESOLVER AI</span><span className="answer-ready"><CheckCircle2 size={13} /> Guidance ready</span></div><button className="listen-button" onClick={() => speak(`${message.reply?.answer}. ${message.reply?.steps.join('. ')}`)}><Volume2 size={14} /> Listen</button></div><p className="answer-intro">{message.reply.answer}</p>{message.reply.technician_alert && <div className="technician-alert"><AlertTriangle size={18} /><div><b>Hardware Technician Alert</b><p>For your safety, visit a certified technician or authorized service center. Avoid opening the device yourself.</p></div></div>}<div className="step-list">{message.reply.steps.map((step, index) => <StepCard key={`${message.id}-${index}`} number={index + 1} text={step} />)}</div><div className="answer-footer"><CheckCircle2 size={14} /> Take it one step at a time. You&apos;ve got this.</div></div>}
            </article>)}</div>}
            <div ref={endRef} />
          </div>
          <form className="composer" onSubmit={(event) => { event.preventDefault(); void ask(input) }}><div className="composer-top"><span className="composer-category"><span className="live-dot" /> {category}</span><span className="composer-hint">Be as specific as you can</span></div><div className="composer-input"><button type="button" className={`mic-button ${listening ? 'listening' : ''}`} onClick={() => listening ? recognitionRef.current?.stop() : startListening()} aria-label={listening ? 'Stop voice input' : 'Start voice input'} title="Voice input"><Mic size={18} />{listening && <span className="mic-wave"><i /><i /><i /></span>}</button><input value={input} onChange={(event) => setInput(event.target.value)} placeholder={listening ? 'Listening… speak now' : `Describe your ${service === 'Computer' ? 'computer' : 'phone'} issue…`} aria-label="Describe your issue" /><button className="send-button" disabled={!input.trim()} type="submit" aria-label="Send question"><Send size={17} /></button></div><div className="composer-foot"><span><ShieldCheck size={12} /> Your conversation stays on this device</span><span>ENTER TO SEND <ArrowDown size={11} /></span></div></form>
        </section>
      </div>
      {copyNotice && <div className="toast-notice" role="status"><Check size={15} />{copyNotice}<button onClick={() => setCopyNotice('')} aria-label="Dismiss"><X size={14} /></button></div>}
    </main>
  )
}

function StepCard({ number, text }: { number: number; text: string }) {
  const [done, setDone] = useState(false)
  const [copied, setCopied] = useState(false)
  const hasCommand = /`|\b(cmd|powershell|terminal|command|run this)\b/i.test(text)
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); window.setTimeout(() => setCopied(false), 1800) } catch { setCopied(false) }
  }
  return <div className={`step-card ${done ? 'step-done' : ''}`}><div className="step-number">{done ? <Check size={15} /> : String(number).padStart(2, '0')}</div><div className="step-content"><div className="step-label">STEP {number}</div><p>{text}</p></div><div className="step-actions">{hasCommand && <button onClick={() => void copy()} aria-label="Copy step" title="Copy"><Clipboard size={14} />{copied && <span>Copied</span>}</button>}<button className={`done-button ${done ? 'checked' : ''}`} onClick={() => setDone(!done)} aria-label={done ? 'Mark step incomplete' : 'Mark step done'} title={done ? 'Mark incomplete' : 'Mark done'}>{done ? <Check size={15} /> : <CheckCircle2 size={16} />}</button></div></div>
}

function speak(text: string) {
  if (!('speechSynthesis' in window)) return
  window.speechSynthesis.cancel()
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.rate = 0.96
  window.speechSynthesis.speak(utterance)
}
