import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Link, NavLink, Route, Routes, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpRight, BarChart3, Building2, Check, Eye,
  ChevronLeft, ChevronRight, ClipboardList, Compass, FileText,
  FolderKanban, HardHat, ImagePlus, Layers3, LayoutDashboard, LockKeyhole,
  LogOut, Mail, MapPin, Menu, MessageSquareText, Phone, Plus, Search, Send,
  Pencil, RotateCcw, Settings2, ShieldCheck, Sparkles, Users, X,
} from 'lucide-react'
import api, { getErrorMessage } from './services/api'
import ProjectTourEditor from './components/admin/ProjectTourEditor'
import UserManagement from './components/admin/UserManagement'
import ProjectGallery from './components/projects/ProjectGallery'
import BrandLoader from './components/ui/BrandLoader'
import './assets/styles/processing.css'

const RequestChart = lazy(() => import('./components/admin/RequestChart'))
const ProjectTourViewer = lazy(() => import('./components/tour/ProjectTourViewer'))
const ProjectShowcase = lazy(() => import('./components/showcase/ProjectShowcase'))

const projectStatusOptions = ['Planeamento', 'Em execução', 'Suspenso', 'Concluído', 'Cancelado']
const roleLabels = {
  admin: 'Administrador',
  'commercial-manager': 'Comercial',
  'project-manager': 'Gestão de projectos',
}

function Logo({ light = false }) {
  return <Link to="/" className={`brand ${light ? 'brand-light' : ''}`} aria-label="ARQCONS, página inicial"><img className="brand-icon" src="/ico.png" alt="" /><span className="brand-name">ARQCONS<small>D O P R O J E C T O À O B R A</small></span></Link>
}

function ProcessingOverlay({ message }) {
  return <div className="processing-overlay" role="status" aria-live="polite" aria-busy="true" aria-labelledby="processing-title" aria-describedby="processing-description">
    <div className="processing-card">
      <BrandLoader label="" compact />
      <h2 id="processing-title">A processar</h2>
      <p id="processing-description">{message}</p>
    </div>
  </div>
}

function useDialogAccessibility(open, { dialogRef, initialFocusRef, triggerRef, onClose }) {
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!open) return undefined

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const frame = window.requestAnimationFrame(() => {
      const firstFocusable = dialogRef.current?.querySelector(
        'button:not(:disabled), select:not(:disabled), input:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])',
      )
      ;(initialFocusRef?.current || firstFocusable || dialogRef.current)?.focus()
    })

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab') return
      const focusable = [...(dialogRef.current?.querySelectorAll(
        'button:not(:disabled), select:not(:disabled), input:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])',
      ) || [])].filter(element => element.getClientRects().length > 0)
      if (!focusable.length) {
        event.preventDefault()
        dialogRef.current?.focus()
        return
      }
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      window.cancelAnimationFrame(frame)
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', handleKeyDown)
      triggerRef?.current?.focus()
    }
  }, [open, dialogRef, initialFocusRef, triggerRef])
}

function getProjectPublicationMissingFields(project, hasCoverUpload = false) {
  return [
    !project.title?.trim() && 'nome do projecto',
    !project.category?.trim() && 'categoria',
    !project.location?.trim() && 'localização',
    !project.description?.trim() && 'descrição',
    !project.coverImage?.trim() && !hasCoverUpload && 'imagem de capa',
  ].filter(Boolean)
}

function getDateInputValue(value) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10)
}

function ProjectPreview({ project, assets, onClose, triggerRef }) {
  const dialogRef = useRef(null)
  const closeButtonRef = useRef(null)
  useDialogAccessibility(true, { dialogRef, initialFocusRef: closeButtonRef, triggerRef, onClose })
  const [uploadedAssets, setUploadedAssets] = useState({ cover: '', images: [] })

  useEffect(() => {
    const cover = assets.coverImage ? URL.createObjectURL(assets.coverImage) : ''
    const images = assets.images.map(file => ({ url: URL.createObjectURL(file), name: file.name }))
    setUploadedAssets({ cover, images })
    return () => {
      const urls = [cover, ...images.map(image => image.url)]
      urls.filter(Boolean).forEach(url => URL.revokeObjectURL(url))
    }
  }, [assets.coverImage, assets.images])

  const images = [
    ...(project.gallery || []),
    ...uploadedAssets.images,
  ]
  const coverImage = uploadedAssets.cover || project.coverImage || images[0]?.url
  const missingFields = getProjectPublicationMissingFields(project, Boolean(assets.coverImage))

  return <div className="project-preview-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
    <section ref={dialogRef} className="project-preview-dialog" role="dialog" aria-modal="true" aria-labelledby="project-preview-title" aria-describedby="project-preview-description">
      <header className="project-preview-header">
        <div><span className="eyebrow">PRÉ-VISUALIZAÇÃO</span><h2 id="project-preview-title">Página do projecto</h2></div>
        <button ref={closeButtonRef} className="icon-button" type="button" onClick={onClose} aria-label="Fechar pré-visualização"><X /></button>
      </header>
      <div className="project-preview-content">
        <p id="project-preview-description" className="sr-only">Pré-visualização da página pública do projecto. Prima Escape para fechar.</p>
        <article className="project-preview-page">
          <div className="project-preview-hero" style={coverImage ? { backgroundImage: `linear-gradient(90deg, rgb(13 31 50 / 82%), rgb(13 31 50 / 22%)), url("${coverImage}")` } : undefined}>
            <span>{project.category || 'Categoria do projecto'}</span>
            <h3>{project.title || 'Nome do projecto'}</h3>
            <p>{[project.location, project.year].filter(Boolean).join(' · ') || 'Localização e ano'}</p>
            <span className={`project-preview-status${project.isPublished ? ' published' : ''}`}>{project.isPublished ? 'Publicado' : 'Rascunho'}</span>
          </div>
          <div className="project-preview-details">
            <span className="eyebrow">SOBRE O PROJECTO</span>
            <p>{project.description || 'A descrição do projecto será apresentada aqui.'}</p>
            {images.length > 0 && <>
              <h4>Imagens do projecto</h4>
              <div className="project-preview-gallery">{images.map((image, index) => <img key={`${image.url}-${index}`} src={image.url} alt={image.name || `Imagem ${index + 1} do projecto`} />)}</div>
            </>}
          </div>
        </article>
        {missingFields.length > 0 && <p className="project-preview-warning" role="status">Para publicar este projecto, preencha: {missingFields.join(', ')}.</p>}
      </div>
    </section>
  </div>
}

function Header() {
  const [open, setOpen] = useState(false)
  const links = [['Sobre', '/sobre'], ['Serviços', '/servicos'], ['Projectos', '/projectos'], ['Contactos', '/contactos']]
  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [])
  return <header className="site-header"><div className="container header-inner"><Logo /><nav id="site-navigation" className={open ? 'nav-open' : ''} aria-label="Navegação principal">{links.map(([label, to]) => <NavLink key={to} to={to} onClick={() => setOpen(false)}>{label}</NavLink>)}<Link to="/admin/login" className="nav-login" onClick={() => setOpen(false)}>Área reservada <ArrowUpRight size={14} /></Link><Link to="/orcamento" className="button button-dark nav-quote" onClick={() => setOpen(false)}>Solicitar orçamento <ArrowRight size={15} /></Link></nav><button className="icon-button mobile-menu" type="button" onClick={() => setOpen(value => !value)} aria-label={open ? 'Fechar menu' : 'Abrir menu'} aria-expanded={open} aria-controls="site-navigation">{open ? <X /> : <Menu />}</button></div></header>
}

function Footer() {
  return <footer className="footer"><div className="container"><div className="footer-top"><div><Logo light /><p>Desenhamos espaços e soluções que fazem avançar pessoas, negócios e comunidades.</p></div><div><h4>Explore</h4><Link to="/sobre">Sobre nós</Link><Link to="/servicos">Serviços</Link><Link to="/projectos">Projectos</Link></div><div><h4>Contactos</h4><a href="mailto:geral@arqcons.co.mz">geral@arqcons.co.mz</a><a href="tel:+258840000000">+258 84 000 0000</a><span>Maputo, Moçambique</span></div><div className="footer-cta"><span className="eyebrow">TEM UM PROJECTO EM MENTE?</span><Link to="/orcamento">Vamos conversar <ArrowUpRight size={18} /></Link></div></div><div className="footer-bottom"><span>© {new Date().getFullYear()} ARQCONS — DO PROJECTO À OBRA. Todos os direitos reservados.</span><span>Construído com propósito.</span></div></div></footer>
}

function Home() {
  const [projects, setProjects] = useState([])
  const [services, setServices] = useState([])
  const [projectsLoading, setProjectsLoading] = useState(true)
  const [servicesLoading, setServicesLoading] = useState(true)
  const [projectsError, setProjectsError] = useState('')
  const [servicesError, setServicesError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const loadRequestRef = useRef(0)
  useEffect(() => {
    const requestId = ++loadRequestRef.current
    setProjectsLoading(true)
    setServicesLoading(true)
    setProjectsError('')
    setServicesError('')
    api.get('/projects/public')
      .then(({ data }) => {
        if (requestId !== loadRequestRef.current) return
        setProjects((data.items || []).slice(0, 3))
        setProjectsLoading(false)
      })
      .catch(() => {
        if (requestId !== loadRequestRef.current) return
        setProjectsError('Não foi possível carregar os projectos em destaque.')
        setProjectsLoading(false)
      })
    api.get('/services/public')
      .then(({ data }) => {
        if (requestId !== loadRequestRef.current) return
        setServices((data.items || []).map(item => item.name).slice(0, 6))
        setServicesLoading(false)
      })
      .catch(() => {
        if (requestId !== loadRequestRef.current) return
        setServicesError('Não foi possível carregar os serviços.')
        setServicesLoading(false)
      })
    return () => {
      if (loadRequestRef.current === requestId) loadRequestRef.current += 1
    }
  }, [reloadKey])
  if (reloadKey === 0 && (projectsLoading || servicesLoading)) {
    return <BrandLoader className="home-page-loading" label="A carregar a página..." />
  }

  return <>
    <section className="hero"><div className="hero-image" /><div className="hero-shade" /><div className="container hero-content"><span className="eyebrow eyebrow-light"><span /> ARQUITECTURA COM PROPÓSITO</span><h1>Espaços que<br />inspiram <em>o futuro.</em></h1><p>Unimos visão arquitectónica e excelência técnica para criar soluções que permanecem.</p><div className="hero-actions"><Link className="button button-gold" to="/orcamento">Fale-nos do seu projecto <ArrowRight size={16} /></Link><Link className="text-link text-link-light" to="/projectos">Explorar projectos <ArrowDown size={16} /></Link></div><div className="hero-note"><span className="hero-line" /><span>MAPUTO · MOÇAMBIQUE</span><span className="hero-index">01 — 04</span></div></div><div className="hero-stamp"><Compass size={18} /><span>IDEIAS QUE<br />GANHAM FORMA</span></div></section>
    <section className="intro-section"><div className="container intro-grid"><div><span className="eyebrow">01 / QUEM SOMOS</span><h2>O equilíbrio entre<br /><em>forma e função.</em></h2></div><div className="intro-copy"><p className="lead">Cada projecto é uma oportunidade de construir algo com significado.</p><p>Somos uma equipa multidisciplinar dedicada a transformar desafios em espaços funcionais, elegantes e sustentáveis. Acompanhamos cada etapa, da primeira ideia à entrega final.</p><Link className="text-link" to="/sobre">Conheça a nossa abordagem <ArrowRight size={16} /></Link></div><div className="intro-stats"><div><strong>12<span>+</span></strong><small>ANOS DE EXPERIÊNCIA</small></div><div><strong>86</strong><small>PROJECTOS REALIZADOS</small></div><div><strong>24</strong><small>ESPECIALISTAS</small></div></div></div></section>
    <section className="services-section"><div className="container"><div className="section-heading"><div><span className="eyebrow">02 / O QUE FAZEMOS</span><h2>Soluções pensadas<br />para <em>ir mais longe.</em></h2></div><Link className="text-link" to="/servicos">Todos os serviços <ArrowRight size={16} /></Link></div>{servicesLoading ? <BrandLoader className="page-loading-inline" label="A carregar serviços..." /> : servicesError ? <div className="notice notice-with-action error-notice" role="alert"><span>{servicesError}</span><button className="button button-quiet" type="button" onClick={() => setReloadKey(value => value + 1)}>Tentar novamente</button></div> : services.length ? <div className="service-grid">{services.map((service, i) => <Link className="service-card" to="/servicos" key={service}><span className="service-number">0{i + 1}</span><span className="service-icon">{[<Building2 />, <Layers3 />, <HardHat />, <ClipboardList />, <FolderKanban />, <Sparkles />][i % 6]}</span><h3>{service}</h3><span className="service-arrow"><ArrowUpRight size={17} /></span></Link>)}</div> : <p className="empty-list">Ainda não existem serviços publicados.</p>}</div></section>
    <section className="projects-section"><div className="container"><div className="section-heading"><div><span className="eyebrow">03 / PORTFÓLIO</span><h2>Ideias que se<br /><em>tornaram realidade.</em></h2></div><Link className="text-link" to="/projectos">Ver portfólio completo <ArrowRight size={16} /></Link></div>{projectsLoading ? <BrandLoader className="page-loading-inline" label="A carregar projectos..." /> : projectsError ? <div className="notice notice-with-action error-notice" role="alert"><span>{projectsError}</span><button className="button button-quiet" type="button" onClick={() => setReloadKey(value => value + 1)}>Tentar novamente</button></div> : projects.length ? <div className="project-grid">{projects.map((project, i) => <Link to={`/projectos/${project._id}`} className={`project-card project-${i + 1}`} key={project._id}><div className="project-image" style={{ backgroundImage: project.coverImage ? `url("${project.coverImage}")` : 'linear-gradient(135deg, #d9d4c9, #edf0ef)' }} /><div className="project-meta"><div><span>{project.category} <b>·</b> {project.year}</span><h3>{project.title || project.name}</h3><small><MapPin size={13} /> {project.location || project.city}</small></div><span className="round-arrow"><ArrowUpRight size={18} /></span></div></Link>)}</div> : <p className="empty-list">Ainda não existem projectos em destaque.</p>}</div></section>
    <section className="values-section"><div className="container values-grid"><div><span className="eyebrow eyebrow-light">04 / A NOSSA DIFERENÇA</span><h2>Rigor técnico.<br /><em>Visão humana.</em></h2><p>Excelência não é um detalhe. É o princípio que orienta cada decisão, cada traço e cada entrega.</p><Link className="button button-outline" to="/sobre">Descubra o que nos move <ArrowRight size={16} /></Link></div><div className="value-list"><div><span>01</span><div><h3>Escuta activa</h3><p>Compreendemos as suas necessidades antes de desenhar soluções.</p></div><ArrowUpRight size={18} /></div><div><span>02</span><div><h3>Precisão em cada detalhe</h3><p>Coordenação rigorosa entre arquitectura, engenharia e execução.</p></div><ArrowUpRight size={18} /></div><div><span>03</span><div><h3>Compromisso sustentável</h3><p>Projectamos com responsabilidade para as próximas gerações.</p></div><ArrowUpRight size={18} /></div></div></div></section>
    <section className="quote-band"><div className="container quote-band-inner"><span className="eyebrow">O PRÓXIMO PROJECTO PODE SER SEU</span><h2>Vamos construir<br /><em>algo extraordinário?</em></h2><Link className="button button-dark" to="/orcamento">Solicitar orçamento <ArrowRight size={16} /></Link><span className="quote-decoration">T.</span></div></section>
  </>
}

function ContentPage({ eyebrow, title, text, children }) {
  return <><section className="page-hero"><div className="container"><span className="eyebrow">{eyebrow}</span><h1>{title}</h1>{text && <p>{text}</p>}</div></section>{children}</>
}

function About() {
  return <ContentPage eyebrow="A NOSSA ESSÊNCIA" title={<>Projectamos com<br /><em>intenção e rigor.</em></>} text="Uma equipa, muitas perspectivas e um compromisso comum: criar espaços melhores para viver, trabalhar e crescer."><section className="page-content"><div className="container about-grid"><div className="about-photo" /><div><span className="eyebrow">A NOSSA HISTÓRIA</span><h2>Uma ideia clara:<br /><em>fazer melhor.</em></h2><p className="lead">A ARQCONS nasceu da vontade de aproximar arquitectura e engenharia, criatividade e precisão.</p><p>Desde o primeiro esboço até à conclusão da obra, trabalhamos lado a lado com os nossos clientes. A nossa equipa reúne competências diversas para responder a projectos de diferentes escalas com a mesma atenção ao detalhe.</p><div className="mission-grid"><div><ShieldCheck /><h3>Missão</h3><p>Criar soluções arquitectónicas e de engenharia que elevam a qualidade de vida.</p></div><div><Compass /><h3>Visão</h3><p>Ser uma referência de confiança, inovação e excelência técnica em Moçambique.</p></div></div></div></div></section></ContentPage>
}

function Services() {
  const [services, setServices] = useState([])
  const [serviceError, setServiceError] = useState('')
  const [loading, setLoading] = useState(true)
  const [reloadKey, setReloadKey] = useState(0)
  useEffect(() => {
    let active = true
    setLoading(true)
    setServiceError('')
    api.get('/services/public')
      .then(({ data }) => { if (active) { setServices(data.items || []); setServiceError('') } })
      .catch(() => { if (active) { setServices([]); setServiceError('Não foi possível carregar os serviços publicados.') } })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [reloadKey])
  const icons = [<Building2 />, <Layers3 />, <HardHat />, <ClipboardList />, <FolderKanban />, <Sparkles />]
  return <ContentPage eyebrow="COMPETÊNCIA INTEGRADA" title={<>Do conceito à obra,<br /><em>com confiança.</em></>} text="Um único parceiro para coordenar cada especialidade e transformar complexidade em clareza."><section className="page-content"><div className="container">{loading ? <BrandLoader className="page-loading-inline" label="A carregar serviços..." /> : serviceError ? <div className="notice notice-with-action error-notice" role="alert"><span>{serviceError}</span><button className="button button-quiet" type="button" onClick={() => setReloadKey(value => value + 1)}>Tentar novamente</button></div> : services.length ? <div className="detail-service-grid">{services.map((service, i) => <article key={service._id}><span className="eyebrow">{String(service.order ?? i + 1).padStart(2, '0')} / {service.category || 'SERVIÇO'}</span><div className="service-icon">{icons[i % icons.length]}</div>{service.image && <img className="service-image" src={service.image} alt="" loading="lazy" />}<h2>{service.name}</h2><p>{service.description || 'Soluções profissionais adaptadas às necessidades de cada projecto.'}</p><Link className="text-link" to="/orcamento">Solicitar orçamento <ArrowRight size={15} /></Link></article>)}</div> : <p className="empty-list">Ainda não existem serviços publicados.</p>}</div></section></ContentPage>
}

function Portfolio() {
  const [projects, setProjects] = useState([])
  const [category, setCategory] = useState('Todos')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [reloadKey, setReloadKey] = useState(0)
  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    api.get('/projects/public')
      .then(({ data }) => { if (active) setProjects(data.items || []) })
      .catch(() => { if (active) setError('Não foi possível carregar os projectos publicados.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [reloadKey])
  const categories = ['Todos', ...new Set(projects.map(p => p.category).filter(Boolean))]
  const filtered = category === 'Todos' ? projects : projects.filter(p => p.category === category)
  return <ContentPage eyebrow="PORTFÓLIO" title={<>Espaços com<br /><em>uma história.</em></>} text="Uma selecção de projectos onde visão, técnica e propósito se encontram."><section className="page-content"><div className="container"><div className="filter-row" aria-label="Filtrar projectos por categoria">{categories.map(item => <button key={item} type="button" aria-pressed={category === item} className={category === item ? 'filter-chip active' : 'filter-chip'} onClick={() => setCategory(item)}>{item}</button>)}</div>{error && <div className="notice notice-with-action error-notice" role="alert"><span>{error}</span><button className="button button-quiet" type="button" onClick={() => setReloadKey(value => value + 1)}>Tentar novamente</button></div>}{loading ? <BrandLoader className="page-loading-inline" label="A carregar projectos..." /> : error ? null : filtered.length ? <div className="portfolio-grid">{filtered.map(project => <Link to={`/projectos/${project._id}`} className="portfolio-card" key={project._id}><div className="portfolio-image" style={{ backgroundImage: project.coverImage ? `url("${project.coverImage}")` : 'linear-gradient(135deg, #d9d4c9, #edf0ef)' }}><span>{project.category}</span></div><div className="portfolio-details"><span className="eyebrow">{project.year || 'PROJECTO'} · {project.location || 'MOÇAMBIQUE'}</span><h3>{project.title || project.name}</h3><p>{project.description || 'Um projecto desenvolvido com atenção à identidade, à funcionalidade e ao contexto.'}</p><span className="portfolio-view-link">Ver projecto <ArrowUpRight size={14} /></span></div></Link>)}</div> : <p className="empty-list">{projects.length ? 'Não existem projectos nesta categoria.' : 'Ainda não existem projectos publicados.'}</p>}</div></section></ContentPage>
}

function ProjectDetails() {
  const { id } = useParams()
  const [project, setProject] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    api.get(`/projects/public/${id}`)
      .then(({ data }) => { if (active) setProject(data.item) })
      .catch(() => {
        if (active) {
          setProject(null)
          setError('Não foi possível carregar este projecto. Verifique se continua publicado.')
        }
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [id, reloadKey])

  const galleryImages = useMemo(() => {
    if (!project) return []
    return project.gallery?.length
      ? project.gallery
      : project.coverImage
        ? [{ url: project.coverImage, name: project.title || project.name }]
        : []
  }, [project])
  const presentationProject = useMemo(() => {
    if (!project) return null
    const configuredScenes = (project.showcase?.scenes || [])
      .filter(scene => scene.enabled && scene.title?.trim() && scene.imageUrl)
    if (project.showcase?.enabled && configuredScenes.length) return project

    const scenes = galleryImages
      .filter(image => image.url)
      .slice(0, 12)
      .map((image, index) => ({
        title: `Perspectiva ${String(index + 1).padStart(2, '0')}`,
        description: '',
        category: index === 0 ? 'intro' : 'details',
        imageUrl: image.url,
        order: index,
        enabled: true,
      }))

    return {
      ...project,
      showcase: {
        enabled: scenes.length > 0,
        title: project.showcase?.title?.trim() || 'Apresentação imersiva do imóvel',
        scenes,
      },
    }
  }, [galleryImages, project])
  const tourAvailable = Boolean(
    project?.tour?.initialRoomId
    && project.tour.rooms?.some(room => room.id === project.tour.initialRoomId && room.panorama?.url),
  )

  if (loading) return <BrandLoader className="project-loading" label="A carregar projecto..." />
  if (!project) return <ContentPage eyebrow="PROJECTO NÃO ENCONTRADO" title={<>Este projecto<br /><em>não está disponível.</em></>} text={error}><section className="page-content"><div className="container project-error-actions"><button className="button button-dark" type="button" onClick={() => setReloadKey(value => value + 1)}>Tentar novamente <RotateCcw size={15} /></button><Link className="text-link" to="/projectos"><ArrowLeft size={15} /> Voltar ao portfólio</Link></div></section></ContentPage>

  return <>
    <section className="project-detail-hero" style={{ backgroundImage: `linear-gradient(90deg, rgb(13 31 50 / 82%), rgb(13 31 50 / 22%)${project.coverImage ? `, url("${project.coverImage}")` : ''})` }}>
      <div className="container project-detail-hero-content"><Link className="project-back-link" to="/projectos"><ArrowLeft size={15} /> Voltar ao portfólio</Link><span className="eyebrow eyebrow-light">{project.category || 'ARQUITECTURA'} · {project.year || 'PROJECTO'}</span><h1>{project.title || project.name}</h1><p><MapPin size={15} /> {project.location || 'Moçambique'}</p></div>
    </section>
    <section className="project-detail-content">
      <div className="container">
        <div className="project-description-grid" id="project-information"><div><span className="eyebrow">CONCEITO DO PROJECTO</span><h2>Desenhado para<br /><em>ser vivido.</em></h2></div><p>{project.description || 'Explore este projecto arquitectónico e conheça as suas diferentes perspectivas.'}</p></div>
        {tourAvailable
          ? <Suspense fallback={<BrandLoader className="tour-panorama-stage tour-panorama-loading" label="A preparar o tour 360°..." inverse />}><ProjectTourViewer key={project._id} tour={project.tour} title={project.title || project.name} /></Suspense>
          : <Suspense fallback={<BrandLoader className="project-showcase" label="A preparar a apresentação imersiva..." inverse />}><ProjectShowcase project={presentationProject} /></Suspense>}
        <section className="property-gallery" aria-labelledby="property-gallery-title">
          <div className="property-gallery-heading"><div><span className="eyebrow">GALERIA DO IMÓVEL</span><h2 id="property-gallery-title">Imagens do projecto</h2></div><span>{galleryImages.length} {galleryImages.length === 1 ? 'imagem' : 'imagens'}</span></div>
          <ProjectGallery images={galleryImages} projectTitle={project.title || project.name} />
        </section>
        <div className="project-detail-cta"><div><span className="eyebrow">GOSTARIA DE CRIAR ALGO SEMELHANTE?</span><h2>Vamos desenhar o seu próximo projecto.</h2></div><Link to="/orcamento" className="button button-dark">Solicitar orçamento <ArrowRight size={15} /></Link></div>
      </div>
    </section>
  </>
}

function Contact() {
  const [notice, setNotice] = useState('')
  const [noticeType, setNoticeType] = useState('success')
  const [busy, setBusy] = useState(false)
  async function submit(event) {
    event.preventDefault()
    const formElement = event.currentTarget
    setBusy(true); setNotice('')
    const form = Object.fromEntries(new FormData(formElement).entries())
    try { await api.post('/contact', form); setNoticeType('success'); setNotice('A sua mensagem foi enviada. Entraremos em contacto em breve.'); formElement.reset() }
    catch (error) { setNoticeType('error'); setNotice(getErrorMessage(error)) }
    finally { setBusy(false) }
  }
  return <ContentPage eyebrow="ESTAMOS POR PERTO" title={<>Boas ideias começam<br /><em>com uma conversa.</em></>} text="Conte-nos o que está a planear. A nossa equipa está pronta para ouvir.">{busy && <ProcessingOverlay message="A enviar a sua mensagem..." />}<section className="page-content"><div className="container contact-grid"><div className="contact-details"><div><span className="eyebrow">VISITE-NOS</span><p><MapPin /> Av. Julius Nyerere, Maputo<br />Moçambique</p></div><div><span className="eyebrow">FALE CONNOSCO</span><a href="tel:+258840000000"><Phone /> +258 84 000 0000</a><a href="mailto:geral@arqcons.co.mz"> <Mail /> geral@arqcons.co.mz</a></div><div className="map-placeholder"><MapPin size={30} /><span>MAPUTO, MOÇAMBIQUE</span><small>Integração de mapa configurável</small></div></div><form className="form-card" onSubmit={submit}><h2>Envie uma mensagem</h2><p>Responderemos assim que possível.</p>{notice && <p className={`notice${noticeType === 'error' ? ' error-notice' : ''}`} role={noticeType === 'error' ? 'alert' : 'status'} aria-live="polite">{notice}</p>}<label>Nome completo<input name="name" autoComplete="name" required placeholder="O seu nome" /></label><label>Email<input type="email" name="email" autoComplete="email" required placeholder="nome@email.com" /></label><label>Assunto<input name="subject" required placeholder="Como podemos ajudar?" /></label><label>Mensagem<textarea name="message" rows="4" required placeholder="Conte-nos um pouco sobre o que precisa..." /></label><button className="button button-dark" disabled={busy}>{busy ? 'A enviar...' : 'Enviar mensagem'} <Send size={15} /></button></form></div></section></ContentPage>
}

const quoteSteps = ['Os seus dados', 'O projecto', 'Documentos', 'Confirmar']
function QuoteRequest() {
  const [step, setStep] = useState(0)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [reference, setReference] = useState('')
  const [services, setServices] = useState([])
  const [servicesLoading, setServicesLoading] = useState(true)
  const [servicesError, setServicesError] = useState('')
  const [values, setValues] = useState({ name: '', email: '', phone: '', location: '', service: '', constructionType: '', area: '', description: '', budget: '', privacy: false })
  const [files, setFiles] = useState([])
  const stepHeadingRef = useRef(null)
  useEffect(() => {
    let active = true
    api.get('/services/public')
      .then(({ data }) => { if (active) { setServices(data.items || []); setServicesError('') } })
      .catch(() => { if (active) setServicesError('Não foi possível carregar os serviços. Tente novamente antes de continuar.') })
      .finally(() => { if (active) setServicesLoading(false) })
    return () => { active = false }
  }, [])
  useEffect(() => { stepHeadingRef.current?.focus() }, [step])
  function update(event) { const { name, value, type, checked } = event.target; setValues(current => ({ ...current, [name]: type === 'checkbox' ? checked : value })) }
  async function retryServices() {
    setServicesLoading(true)
    setServicesError('')
    try {
      const { data } = await api.get('/services/public')
      setServices(data.items || [])
    } catch {
      setServicesError('Não foi possível carregar os serviços. Tente novamente antes de continuar.')
    } finally {
      setServicesLoading(false)
    }
  }
  function continueForm(event) {
    event.preventDefault()
    if (step === 3 && !values.privacy) { setNotice('Aceite a política de privacidade para continuar.'); return }
    setNotice('')
    setStep(value => Math.min(value + 1, 3))
  }
  async function submit(event) {
    event.preventDefault()
    if (!values.privacy) {
      setNotice('Aceite a política de privacidade antes de enviar o pedido.')
      return
    }
    setBusy(true); setNotice('')
    const body = new FormData()
    Object.entries(values).forEach(([key, value]) => body.append(key, typeof value === 'boolean' ? String(value) : value))
    body.append('privacy', String(values.privacy))
    Array.from(files).forEach(file => body.append('files', file))
    try {
      const { data } = await api.post('/quote-requests', body, { headers: { 'Content-Type': 'multipart/form-data' } })
      setReference(data.reference); setStep(4)
    } catch (error) { setNotice(getErrorMessage(error)) }
    finally { setBusy(false) }
  }
  if (step === 4) return <ContentPage eyebrow="PEDIDO RECEBIDO" title={<>Obrigado pela<br /><em>confiança.</em></>} text="A nossa equipa irá analisar o seu pedido e entrará em contacto consigo."><section className="page-content"><div className="container success-card"><span className="success-icon"><Check /></span><h2>O seu pedido foi registado.</h2><p>Guarde o número de referência para acompanhar o seu pedido.</p><strong>{reference}</strong><Link to="/" className="button button-dark">Voltar ao início <ArrowRight size={16} /></Link></div></section></ContentPage>
  return <ContentPage eyebrow="PEDIDO DE ORÇAMENTO" title={<>Vamos dar forma<br /><em>à sua ideia.</em></>} text="Partilhe alguns detalhes connosco. A nossa equipa analisará o seu pedido sem compromisso.">{busy && <ProcessingOverlay message="A enviar o seu pedido de orçamento..." />}<section className="page-content"><div className="container quote-layout"><aside className="quote-steps" aria-label="Etapas do pedido">{quoteSteps.map((label, index) => <div key={label} className={step === index ? 'quote-step current' : step > index ? 'quote-step completed' : 'quote-step'} aria-current={step === index ? 'step' : undefined}><span>{step > index ? <Check size={15} /> : `0${index + 1}`}</span><div><strong>{label}</strong><small>{['Como podemos contactá-lo', 'Ajude-nos a compreender', 'Partilhe os ficheiros úteis', 'Reveja antes de enviar'][index]}</small></div></div>)}</aside><form className="form-card quote-form" onSubmit={step < 3 ? continueForm : submit} aria-busy={busy}><div className="quote-form-heading" aria-live="polite"><span className="eyebrow">ETAPA 0{step + 1} / 04</span><h2 ref={stepHeadingRef} tabIndex="-1">{quoteSteps[step]}</h2></div>{notice && <p className="notice error-notice" role="alert" aria-live="assertive">{notice}</p>}
    {step === 0 && <div className="form-fields"><label>Nome completo<input name="name" value={values.name} onChange={update} required placeholder="O seu nome" /></label><label>Empresa <span>(opcional)</span><input name="company" value={values.company || ''} onChange={update} placeholder="Nome da empresa" /></label><label>Email<input type="email" name="email" value={values.email} onChange={update} required placeholder="nome@email.com" /></label><label>Telefone<input type="tel" name="phone" value={values.phone} onChange={update} required placeholder="+258 84 000 0000" /></label><label className="full-field">Localização<input name="location" value={values.location} onChange={update} required placeholder="Cidade, país" /></label></div>}
    {step === 1 && <>{servicesError && <p className="notice error-notice" role="alert">{servicesError}</p>}{!servicesLoading && !servicesError && services.length === 0 && <p className="notice" role="status">Não há serviços publicados neste momento. Pode seleccionar “Outro / ainda não definido” e explicar o que precisa.</p>}<div className="form-fields"><label>Serviço pretendido<select name="service" value={values.service} onChange={update} required disabled={servicesLoading || Boolean(servicesError)}><option value="">{servicesLoading ? 'A carregar serviços...' : 'Seleccione um serviço'}</option>{services.map(item => <option key={item._id} value={item.name}>{item.name}</option>)}{!servicesLoading && !servicesError && services.length === 0 && <option value="Outro / ainda não definido">Outro / ainda não definido</option>}</select></label><label>Tipo de construção<select name="constructionType" value={values.constructionType} onChange={update} required><option value="">Seleccione</option>{['Residencial', 'Comercial', 'Industrial', 'Institucional', 'Infraestrutura', 'Reabilitação'].map(item => <option key={item}>{item}</option>)}</select></label><label>Área estimada (m²)<input name="area" type="number" min="1" value={values.area} onChange={update} placeholder="Ex.: 250" /></label><label>Localização da obra<input name="location" value={values.location} onChange={update} required placeholder="Cidade, bairro" /></label><label className="full-field">Orçamento previsto <span>(opcional)</span><input name="budget" value={values.budget} onChange={update} placeholder="Ex.: 1 500 000 MZN" /></label><label className="full-field">Descreva as suas necessidades<textarea name="description" rows="4" value={values.description} onChange={update} required placeholder="Partilhe os principais objectivos e requisitos do projecto..." /></label></div></>}
    {step === 2 && <div className="upload-area"><label className="upload-box"><span className="upload-icon"><Plus /></span><strong>Seleccione documentos para anexar</strong><small>Plantas, fotografias ou documentos complementares · até 5 ficheiros, 10 MB cada</small><input type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx" onChange={event => { const selected = Array.from(event.target.files || []); if (selected.length > 5 || selected.some(file => file.size > 10 * 1024 * 1024)) { setNotice('Seleccione no máximo 5 ficheiros, com até 10 MB cada.'); setFiles([]); event.target.value = ''; return } setNotice(''); setFiles(selected) }} /></label>{files.length > 0 && <div className="file-list" aria-label="Ficheiros seleccionados">{Array.from(files).map(file => <span key={`${file.name}-${file.lastModified}`}><FileText size={15} /> {file.name}<small>{(file.size / (1024 * 1024)).toFixed(1)} MB</small></span>)}</div>}<p className="muted-copy">Pode continuar sem anexar ficheiros. Formatos aceites: PDF, JPG, PNG e Word.</p></div>}
    {step === 3 && <div className="review-box"><span className="eyebrow">DADOS DO CLIENTE</span><div className="review-grid"><span>Nome</span><strong>{values.name}</strong><span>Email</span><strong>{values.email}</strong><span>Telefone</span><strong>{values.phone}</strong><span>Localização</span><strong>{values.location}</strong></div><span className="eyebrow">PROJECTO</span><div className="review-grid"><span>Serviço</span><strong>{values.service}</strong><span>Tipo</span><strong>{values.constructionType}</strong><span>Área</span><strong>{values.area ? `${values.area} m²` : 'Não indicada'}</strong></div><label className="checkbox-label"><input type="checkbox" name="privacy" checked={values.privacy} aria-invalid={!values.privacy && notice.includes('privacidade')} onChange={update} /> Li e aceito a política de privacidade e autorizo o tratamento dos meus dados para análise deste pedido.</label></div>}
    <div className="form-actions">{step > 0 && <button className="button button-quiet" type="button" onClick={() => { setNotice(''); setStep(value => value - 1) }}><ArrowLeft size={15} /> Voltar</button>}{step < 3 ? <button className="button button-dark" type="submit" disabled={step === 1 && (servicesLoading || Boolean(servicesError))}>Continuar <ArrowRight size={15} /></button> : <button className="button button-dark" disabled={busy}>{busy ? 'A enviar...' : 'Enviar pedido'} <Send size={15} /></button>}{step === 1 && servicesError && <button className="button button-quiet" type="button" onClick={retryServices} disabled={servicesLoading}>{servicesLoading ? 'A carregar...' : 'Tentar novamente'}</button>}</div></form></div></section></ContentPage>
}

const menuItems = [
  { label: 'Visão geral', path: '/admin', icon: LayoutDashboard },
  { label: 'Clientes', path: '/admin/clientes', icon: Users, resource: 'clients' },
  { label: 'Pedidos', path: '/admin/pedidos', icon: MessageSquareText, resource: 'quote-requests' },
  { label: 'Propostas', path: '/admin/propostas', icon: FileText, resource: 'quotations' },
  { label: 'Projectos', path: '/admin/projectos', icon: FolderKanban, resource: 'projects' },
  { label: 'Serviços', path: '/admin/servicos', icon: Layers3, resource: 'services' },
  { label: 'Utilizadores', path: '/admin/utilizadores', icon: ShieldCheck, adminOnly: true },
  { label: 'Logs', path: '/admin/logs', icon: ClipboardList, adminOnly: true },
]
function AdminLayout({ user, logout, children }) {
  const [mobile, setMobile] = useState(false)
  const menuButtonRef = useRef(null)
  const sidebarRef = useRef(null)
  const visibleMenuItems = menuItems.filter(item => !item.adminOnly || user.role === 'admin')
  useEffect(() => {
    if (!mobile) return undefined
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const frame = window.requestAnimationFrame(() => sidebarRef.current?.querySelector('a')?.focus())
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault()
        setMobile(false)
        return
      }
      if (event.key !== 'Tab') return
      const focusable = [...(sidebarRef.current?.querySelectorAll('a[href], button:not(:disabled)') || [])]
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', handleKeyDown)
      window.cancelAnimationFrame(frame)
      menuButtonRef.current?.focus()
    }
  }, [mobile])
  return <div className="admin-shell">
    <a className="skip-link" href="#admin-main">Saltar para o conteúdo</a>
    {mobile && <button className="admin-sidebar-backdrop" type="button" aria-label="Fechar menu principal" onClick={() => setMobile(false)} />}
    <aside ref={sidebarRef} id="admin-sidebar" className={mobile ? 'admin-sidebar sidebar-open' : 'admin-sidebar'} aria-label="Menu do painel">
      <div className="admin-brand"><Logo light /><button type="button" onClick={() => setMobile(false)} className="icon-button sidebar-close" aria-label="Fechar menu"><X /></button></div>
      <span className="sidebar-label">MENU PRINCIPAL</span>
      <nav>{visibleMenuItems.map(({ label, path, icon: Icon }) => <NavLink key={path} to={path} end={path === '/admin'} onClick={() => setMobile(false)}><Icon size={17} />{label}</NavLink>)}</nav>
      <div className="sidebar-bottom"><Link to="/" className="site-back"><ArrowLeft size={15} /> Voltar ao website</Link><div className="admin-user"><span>{user.name?.slice(0, 1).toUpperCase() || 'A'}</span><div><strong>{user.name}</strong><small>{roleLabels[user.role] || user.role}</small></div><button type="button" className="icon-button" onClick={logout} title="Terminar sessão" aria-label="Terminar sessão"><LogOut size={16} /></button></div></div>
    </aside>
    <main className="admin-main" id="admin-main" tabIndex="-1">
      <header className="admin-topbar"><button ref={menuButtonRef} className="icon-button admin-menu-toggle" type="button" onClick={() => setMobile(true)} aria-label="Abrir menu principal" aria-expanded={mobile} aria-controls="admin-sidebar"><Menu /></button><div className="breadcrumb">ARQCONS <ChevronRight size={14} /> PAINEL</div><div className="admin-top-actions"><span className="admin-date">{new Intl.DateTimeFormat('pt-PT', { dateStyle: 'long' }).format(new Date())}</span><span className="admin-avatar" aria-label={`Utilizador ${user.name}`}>{user.name?.slice(0, 1).toUpperCase()}</span></div></header>
      <div className="admin-content">{children}</div>
    </main>
  </div>
}

function AdminLogin({ onLogin }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const navigate = useNavigate()
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError('')
    try { const { data } = await api.post('/auth/login', { email, password }); onLogin(data.user); navigate('/admin') }
    catch (reason) { setError(getErrorMessage(reason)) }
    finally { setBusy(false) }
  }
  return <div className="login-page"><a className="skip-link" href="#login-form">Saltar para o formulário</a><div className="login-side"><Logo light /><div><span className="eyebrow eyebrow-light">ACESSO RESTRITO</span><h1>Gerir cada detalhe,<br /><em>com clareza.</em></h1><p>Entre no painel da ARQCONS para acompanhar clientes, pedidos e projectos.</p></div><span className="login-side-foot">ARQ<span className="text-gold">CONS</span> · DO PROJECTO À OBRA</span></div><div className="login-main"><Link to="/" className="login-back"><ArrowLeft size={15} /> Voltar ao website</Link><form id="login-form" className="login-form" onSubmit={submit} aria-busy={busy}><span className="login-lock"><LockKeyhole /></span><span className="eyebrow">BEM-VINDO DE VOLTA</span><h2>Iniciar sessão</h2><p>Introduza as suas credenciais de acesso.</p>{error && <p className="notice error-notice" role="alert" aria-live="assertive">{error}</p>}<label>Email profissional<input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="nome@empresa.com" autoComplete="username" /></label><label>Palavra-passe<input type="password" required value={password} onChange={e => setPassword(e.target.value)} placeholder="A sua palavra-passe" autoComplete="current-password" /></label><button className="button button-dark login-submit" disabled={busy}>{busy ? 'A autenticar...' : 'Entrar no painel'} <ArrowRight size={16} /></button><small className="login-security"><ShieldCheck size={14} /> Ligação segura e protegida</small></form></div></div>
}

function Dashboard() {
  const [stats, setStats] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [selectedRequest, setSelectedRequest] = useState(null)
  const [requestError, setRequestError] = useState('')
  const [requestUpdating, setRequestUpdating] = useState(false)
  const selectedRequestDialogRef = useRef(null)
  const selectedRequestCloseRef = useRef(null)
  const selectedRequestTriggerRef = useRef(null)
  useDialogAccessibility(Boolean(selectedRequest), {
    dialogRef: selectedRequestDialogRef,
    initialFocusRef: selectedRequestCloseRef,
    triggerRef: selectedRequestTriggerRef,
    onClose: () => setSelectedRequest(null),
  })
  async function loadStats() {
    setLoading(true)
    setError('')
    try {
      const { data } = await api.get('/dashboard/stats')
      setStats(data)
      setError('')
    } catch (reason) {
      setError(getErrorMessage(reason))
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => { loadStats() }, [])
  async function updateRequestStatus(status) {
    setRequestError('')
    setRequestUpdating(true)
    try {
      await api.patch(`/quote-requests/${selectedRequest._id}/status`, { status })
      setSelectedRequest(current => ({ ...current, status }))
      await loadStats()
    } catch (reason) {
      setRequestError(getErrorMessage(reason))
    } finally {
      setRequestUpdating(false)
    }
  }
  const metrics = stats?.metrics || {}
  const cards = [['Clientes', metrics.clients ?? '—', Users], ['Pedidos recebidos', metrics.quoteRequests ?? '—', MessageSquareText], ['Propostas emitidas', metrics.quotations ?? '—', FileText], ['Projectos activos', metrics.activeProjects ?? '—', FolderKanban]]
  return <>
    <div className="admin-page-heading"><div><span className="eyebrow">PAINEL DE CONTROLO</span><h1>Bom dia, bem-vindo.</h1><p>Aqui está o resumo da actividade da sua empresa.</p></div><Link to="/admin/pedidos" className="button button-dark">Ver pedidos <ArrowRight size={16} /></Link></div>
    {error && <div className="notice notice-with-action error-notice" role="alert"><span>{error}</span><button className="button button-quiet" type="button" onClick={loadStats} disabled={loading}>Tentar novamente</button></div>}
    <div className="metric-grid">{cards.map(([label, value, Icon]) => <article className="metric-card" key={label}><div className="metric-top"><span>{label}</span><i><Icon size={17} /></i></div><strong>{value}</strong><small>{loading ? 'A carregar dados...' : 'Dados actualizados em tempo real'}</small></article>)}</div>
    <div className="dashboard-grid">
      <section className="admin-panel chart-panel"><div className="panel-heading"><div><h2>Pedidos recebidos</h2><p>Volume mensal de pedidos de orçamento</p></div><span className="chart-period">Últimos 6 meses</span></div>{loading ? <BrandLoader className="loading-state" label="A carregar dados..." compact /> : stats?.monthly?.length ? <Suspense fallback={<BrandLoader className="loading-state" label="A carregar gráfico..." compact />}><RequestChart data={stats.monthly} /></Suspense> : <div className="empty-chart"><BarChart3 /><span>Ainda não existem dados suficientes para apresentar o gráfico.</span></div>}</section>
      <section className="admin-panel recent-panel"><div className="panel-heading"><div><h2>Pedidos recentes</h2><p>Seleccione um pedido para consultar os detalhes</p></div><Link to="/admin/pedidos">Ver todos <ArrowRight size={14} /></Link></div>{loading ? <BrandLoader className="loading-state" label="A carregar pedidos..." compact /> : stats?.recentRequests?.length ? <div className="recent-list">{stats.recentRequests.map(item => <button className="recent-item recent-item-button" type="button" key={item._id} onClick={event => { setRequestError(''); selectedRequestTriggerRef.current = event.currentTarget; setSelectedRequest(item) }}><span className="recent-icon"><MessageSquareText size={16} /></span><span className="recent-item-copy"><strong>{item.name}</strong><small>{item.service || 'Pedido de orçamento'}</small></span><span className="status-pill">{item.status}</span><ArrowRight className="recent-item-arrow" size={15} /></button>)}</div> : <div className="empty-list"><ClipboardList /><strong>Sem pedidos recentes</strong><span>Os novos pedidos aparecerão aqui.</span></div>}</section>
    </div>
    {selectedRequest && <div className="request-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setSelectedRequest(null) }}>
      <section ref={selectedRequestDialogRef} className="request-detail-modal" role="dialog" aria-modal="true" aria-labelledby="request-detail-title" aria-describedby="request-detail-help">
        <div className="request-detail-heading"><div><span className="eyebrow">PEDIDO {selectedRequest.reference}</span><h2 id="request-detail-title">{selectedRequest.name}</h2><p id="request-detail-help">Detalhes do pedido. Prima Escape para fechar.</p></div><button ref={selectedRequestCloseRef} type="button" className="icon-button" onClick={() => setSelectedRequest(null)} aria-label="Fechar detalhes"><X /></button></div>
        {requestError && <p className="notice error-notice" role="alert">{requestError}</p>}
        <div className="request-detail-grid">
          <div><span>Email</span><a href={`mailto:${selectedRequest.email}`}>{selectedRequest.email}</a></div>
          <div><span>Telefone</span><a href={`tel:${selectedRequest.phone}`}>{selectedRequest.phone}</a></div>
          {selectedRequest.company && <div><span>Empresa</span><strong>{selectedRequest.company}</strong></div>}
          <div><span>Serviço pretendido</span><strong>{selectedRequest.service}</strong></div>
          <div><span>Tipo de construção</span><strong>{selectedRequest.constructionType || 'Não indicado'}</strong></div>
          <div><span>Área estimada</span><strong>{selectedRequest.area ? `${selectedRequest.area.toLocaleString('pt-PT')} m²` : 'Não indicada'}</strong></div>
          <div className="request-detail-full"><span>Localização</span><strong>{selectedRequest.location}</strong></div>
          <div className="request-detail-full"><span>Descrição das necessidades</span><p>{selectedRequest.description}</p></div>
          <div><span>Orçamento previsto</span><strong>{selectedRequest.budget || 'Não indicado'}</strong></div>
          <div><span>Estado do pedido</span><select className="status-select" aria-label="Estado do pedido" value={selectedRequest.status} disabled={requestUpdating} onChange={event => updateRequestStatus(event.target.value)}>{['Novo', 'Em análise', 'Em contacto', 'Em elaboração de proposta', 'Proposta enviada', 'Aprovado', 'Rejeitado', 'Cancelado'].map(status => <option key={status}>{status}</option>)}</select>{requestUpdating && <small role="status">A actualizar estado...</small>}</div>
          {selectedRequest.files?.length > 0 && <div className="request-detail-full"><span>Documentos anexados</span><div className="request-file-list">{selectedRequest.files.map((file, index) => <a key={`${file.publicId || file.url}-${index}`} href={file.url} target="_blank" rel="noreferrer"><FileText size={15} />{file.name || `Documento ${index + 1}`}<ArrowUpRight size={13} /></a>)}</div></div>}
        </div>
      </section>
    </div>}
  </>
}

function LogsPage() {
  const [type, setType] = useState('activity')
  const [page, setPage] = useState(1)
  const [refresh, setRefresh] = useState(0)
  const [result, setResult] = useState({ items: [], pages: 0, total: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    api.get('/admin/logs', { params: { type, page } })
      .then(({ data }) => {
        if (active) setResult(data)
      })
      .catch(reason => {
        if (active) setError(getErrorMessage(reason))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [type, page, refresh])

  function changeType(nextType) {
    setType(nextType)
    setPage(1)
  }

  const actionLabels = {
    created: 'Criou registo',
    updated: 'Actualizou registo',
    'status-updated': 'Alterou estado',
    'user-created': 'Criou utilizador',
    'user-updated': 'Actualizou utilizador',
    'user-deleted': 'Removeu utilizador',
    archived: 'Arquivou registo',
    deleted: 'Eliminou registo',
  }
  const entityLabels = {
    clients: 'Cliente',
    projects: 'Projecto',
    quotations: 'Proposta',
    'quote-requests': 'Pedido',
    services: 'Serviço',
    users: 'Utilizador',
  }

  return <>
    <div className="admin-page-heading">
      <div><span className="eyebrow">MONITORIZAÇÃO</span><h1>Logs da aplicação</h1><p>Consulte o histórico de actividade e os erros técnicos do servidor.</p></div>
      <button className="button button-dark" type="button" onClick={() => setRefresh(value => value + 1)} disabled={loading}><RotateCcw size={15} /> Actualizar</button>
    </div>
    <section className="admin-panel logs-panel">
      <div className="logs-toolbar">
        <div className="logs-tabs" aria-label="Tipo de logs">
          <button type="button" aria-pressed={type === 'activity'} className={type === 'activity' ? 'logs-tab active' : 'logs-tab'} onClick={() => changeType('activity')}>Actividade</button>
          <button type="button" aria-pressed={type === 'technical'} className={type === 'technical' ? 'logs-tab active' : 'logs-tab'} onClick={() => changeType('technical')}>Erros técnicos</button>
        </div>
        <span className="logs-count">{result.total} registos</span>
      </div>
      {error && <p className="notice error-notice" role="alert">{error} Use “Actualizar” para tentar novamente.</p>}
      {loading ? <BrandLoader className="loading-state" label="A carregar logs..." compact /> : error ? null : result.items.length ? (
        <div className="logs-list">
          {type === 'activity' ? result.items.map(item => (
            <article className="log-entry" key={item._id}>
              <span className="log-entry-icon"><ClipboardList size={16} /></span>
              <div className="log-entry-content">
                <strong>{actionLabels[item.action] || item.action}</strong>
                <span>{entityLabels[item.entity] || item.entity}{item.entityId ? ` · ${item.entityId}` : ''}{item.details ? ` · ${item.details}` : ''}</span>
              </div>
              <div className="log-entry-meta"><span>{item.actorName}</span><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString('pt-PT')}</time></div>
            </article>
          )) : result.items.map(item => (
            <article className="log-entry technical-log-entry" key={item._id}>
              <span className="log-entry-icon technical"><ShieldCheck size={16} /></span>
              <div className="log-entry-content">
                <strong>{item.name || 'Erro do servidor'} · HTTP {item.statusCode || '—'}</strong>
                <span className="log-technical-route">{item.method} {item.path}</span>
                <p>{item.message}</p>
                {item.stack && <details><summary>Detalhes técnicos</summary><pre>{item.stack}</pre></details>}
              </div>
              <time className="log-entry-time" dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString('pt-PT')}</time>
            </article>
          ))}
        </div>
      ) : <div className="empty-list"><ClipboardList /><strong>Sem logs para apresentar</strong><span>Os novos registos aparecerão aqui.</span></div>}
      {result.pages > 1 && <nav className="logs-pagination" aria-label="Paginação dos logs">
        <span>Página {page} de {result.pages}</span>
        <div>
          <button type="button" className="button button-quiet" onClick={() => setPage(value => value - 1)} disabled={page <= 1 || loading}><ChevronLeft size={15} /> Anterior</button>
          <button type="button" className="button button-quiet" onClick={() => setPage(value => value + 1)} disabled={page >= result.pages || loading}>Seguinte <ChevronRight size={15} /></button>
        </div>
      </nav>}
    </section>
  </>
}

function ResourcePage({ resource, title, description, user }) {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [showForm, setShowForm] = useState(false)
  const [projectPreview, setProjectPreview] = useState(null)
  const [editingItem, setEditingItem] = useState(null)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [projectAssets, setProjectAssets] = useState({ coverImage: null, images: [] })
  const [uploadingProject, setUploadingProject] = useState('')
  const [processingMessage, setProcessingMessage] = useState('')
  const [formDirty, setFormDirty] = useState(false)
  const [tourDirty, setTourDirty] = useState(false)
  const [form, setForm] = useState({ name: '', email: '', phone: '', company: '', title: '', category: '', description: '', location: '', service: '' })
  const formTriggerRef = useRef(null)
  const firstFormFieldRef = useRef(null)
  const previewTriggerRef = useRef(null)
  const loadRequestRef = useRef(0)
  useEffect(() => {
    if (showForm) {
      const frame = window.requestAnimationFrame(() => firstFormFieldRef.current?.focus())
      return () => window.cancelAnimationFrame(frame)
    }
    if (formTriggerRef.current) {
      formTriggerRef.current.focus()
      formTriggerRef.current = null
    }
    return undefined
  }, [showForm])
  async function load(requestId = ++loadRequestRef.current) {
    setLoading(true); setError('')
    try {
      const { data } = await api.get(`/${resource}`, { params: { search: query, status: status || undefined } })
      if (requestId === loadRequestRef.current) setItems(data.items || [])
    } catch (reason) {
      if (requestId === loadRequestRef.current) setError(getErrorMessage(reason))
    } finally {
      if (requestId === loadRequestRef.current) setLoading(false)
    }
  }
  useEffect(() => {
    const requestId = ++loadRequestRef.current
    setLoading(true)
    setError('')
    const timer = window.setTimeout(() => load(requestId), 250)
    return () => {
      window.clearTimeout(timer)
      if (loadRequestRef.current === requestId) loadRequestRef.current += 1
    }
  }, [resource, query, status, reloadKey])
  const fields = useMemo(() => ({
    clients: [['name', 'Nome completo', 'text', true], ['email', 'Email', 'email', true], ['phone', 'Telefone', 'tel'], ['company', 'Empresa', 'text']],
    'quote-requests': [['name', 'Nome do cliente', 'text', true], ['email', 'Email', 'email', true], ['service', 'Serviço pretendido', 'text', true], ['location', 'Localização', 'text']],
    quotations: [['title', 'Título da proposta', 'text', true], ['clientName', 'Cliente', 'text', true], ['amount', 'Valor (MZN)', 'number', true]],
    projects: [
      ['title', 'Nome do projecto', 'text', true],
      ['category', 'Categoria', 'text', true],
      ['location', 'Localização', 'text', true],
      ['description', 'Descrição para apresentação', 'textarea', true],
      ['year', 'Ano de apresentação', 'number'],
      ['startDate', 'Data de início', 'date'],
      ['estimatedCompletion', 'Previsão de conclusão', 'date'],
      ['status', 'Estado do projecto', 'select'],
    ],
    services: [
      ['name', 'Nome do serviço', 'text', true],
      ['category', 'Categoria', 'text'],
      ['description', 'Descrição', 'textarea'],
      ['image', 'URL da imagem', 'url'],
      ['order', 'Ordem de apresentação', 'number'],
      ['isPublished', 'Publicar no website', 'checkbox'],
    ],
  }[resource] || []), [resource])
  function startCreate() {
    setEditingItem(null)
    setProjectPreview(null)
    setForm({ name: '', email: '', phone: '', company: '', title: '', category: '', description: '', location: '', service: '', year: '', startDate: '', estimatedCompletion: '', status: 'Planeamento', isPublished: false, isFeatured: false })
    setProjectAssets({ coverImage: null, images: [] })
    setFormDirty(false)
    setTourDirty(false)
    setShowForm(true)
  }
  function startEdit(item) {
    setEditingItem(item)
    setProjectPreview(null)
    setForm({
      ...item,
      year: item.year ?? '',
      startDate: getDateInputValue(item.startDate),
      estimatedCompletion: getDateInputValue(item.estimatedCompletion),
      order: item.order ?? '',
      isPublished: Boolean(item.isPublished),
      isFeatured: Boolean(item.isFeatured),
    })
    setProjectAssets({ coverImage: null, images: [] })
    setFormDirty(false)
    setTourDirty(false)
    setShowForm(true)
  }
  function closeForm() {
    if ((formDirty || tourDirty) && !window.confirm('As alterações ainda não guardadas serão perdidas. Fechar este formulário?')) return
    setShowForm(false)
  }
  async function create(event) {
    event.preventDefault()
    const missingProjectFields = resource === 'projects'
      ? getProjectPublicationMissingFields(form, Boolean(projectAssets.coverImage))
      : []
    if (resource === 'projects' && form.isPublished && missingProjectFields.length) {
      setNotice(`Para publicar o projecto, preencha: ${missingProjectFields.join(', ')}.`)
      return
    }
    if (resource === 'projects' && [projectAssets.coverImage, ...projectAssets.images].some(image => image?.size > 10 * 1024 * 1024)) {
      setNotice('Cada imagem pode ter no máximo 10 MB.')
      return
    }
    if (resource === 'projects' && (editingItem?.gallery?.length || 0) + projectAssets.images.length > 20) {
      setNotice('Cada projecto pode ter no máximo 20 imagens na galeria.')
      return
    }
    setSaving(true); setNotice('')
    setProcessingMessage(resource === 'projects' ? 'A guardar o projecto...' : 'A guardar o registo...')
    const payload = Object.fromEntries(fields
      .filter(([name]) => !['isPublished', 'isFeatured'].includes(name) || ['projects', 'services'].includes(resource))
      .map(([name, , type]) => [
        name,
        type === 'checkbox'
          ? Boolean(form[name])
          : type === 'number' && form[name] !== '' && form[name] !== undefined && form[name] !== null
            ? Number(form[name])
            : form[name] === '' || form[name] === undefined || form[name] === null ? undefined : form[name],
      ]))
    if (resource === 'projects') {
      payload.coverImage = form.coverImage || undefined
      payload.isPublished = Boolean(form.isPublished && (!projectAssets.coverImage || form.coverImage))
      payload.isFeatured = Boolean(form.isFeatured)
    }
    if (resource === 'quotations') payload.items = [{ description: form.title, quantity: 1, unitPrice: Number(form.amount), subtotal: Number(form.amount) }]
    try {
      const { data } = editingItem
        ? await api.put(`/${resource}/${editingItem._id}`, payload)
        : await api.post(`/${resource}`, payload)
      const creatingProject = resource === 'projects' && !editingItem
      let savedProject = data.item
      let successMessage = editingItem ? 'Registo actualizado com sucesso.' : 'Registo criado com sucesso.'
      if (resource === 'projects') {
        const uploadErrors = []
        let coverUploaded = false
        if (projectAssets.coverImage) {
          setProcessingMessage('A carregar a imagem de capa...')
          const cover = new FormData()
          cover.append('coverImage', projectAssets.coverImage)
          try {
            const response = await api.post(`/projects/${data.item._id}/cover`, cover, { headers: { 'Content-Type': 'multipart/form-data' } })
            savedProject = response.data.item
            coverUploaded = true
          } catch (reason) {
            uploadErrors.push(getErrorMessage(reason))
          }
        }
        if (projectAssets.images.length) {
          setProcessingMessage('A carregar as imagens do projecto...')
          const gallery = new FormData()
          projectAssets.images.forEach(image => gallery.append('images', image))
          try {
            const response = await api.post(`/projects/${data.item._id}/gallery`, gallery, { headers: { 'Content-Type': 'multipart/form-data' } })
            savedProject = response.data.item
          } catch (reason) {
            uploadErrors.push(getErrorMessage(reason))
          }
        }
        if (form.isPublished && projectAssets.coverImage && !form.coverImage && coverUploaded) {
          try {
            const response = await api.put(`/projects/${data.item._id}`, { isPublished: true })
            savedProject = response.data.item
          } catch (reason) {
            uploadErrors.push(getErrorMessage(reason))
          }
        }
        if (uploadErrors.length) {
          successMessage = `Projecto ${editingItem ? 'actualizado' : 'criado'}, mas alguns ficheiros não foram carregados. ${uploadErrors.join(' ')}`
        }
        if (creatingProject) {
          setEditingItem(savedProject)
          setForm(current => ({ ...current, coverImage: savedProject.coverImage || current.coverImage }))
          setProjectAssets({ coverImage: null, images: [] })
          setFormDirty(false)
          setTourDirty(false)
          setNotice(`${successMessage} Continue agora a configurar o tour 360° nesta secção.`)
          await load()
          return
        }
      }
      setShowForm(false)
      setEditingItem(null)
      setForm({ name: '', email: '', phone: '', company: '', title: '', category: '', description: '', location: '', service: '' })
      setProjectAssets({ coverImage: null, images: [] })
      setFormDirty(false)
      setTourDirty(false)
      setNotice(successMessage)
      await load()
    }
    catch (reason) { setNotice(getErrorMessage(reason)) }
    finally { setSaving(false); setProcessingMessage('') }
  }
  async function setItemStatus(item, nextStatus) {
    setNotice('')
    setProcessingMessage('A actualizar o estado...')
    try { await api.patch(`/${resource}/${item._id}/status`, { status: nextStatus }); setNotice('Estado actualizado.'); await load() }
    catch (reason) { setNotice(getErrorMessage(reason)) }
    finally { setProcessingMessage('') }
  }
  async function remove(item) {
    if (!window.confirm(`Tem a certeza de que pretende remover "${item.title || item.name}" do website?`)) return
    setProcessingMessage('A remover o registo...')
    try { await api.delete(`/${resource}/${item._id}`); setNotice('Registo removido do website.'); await load() }
    catch (reason) { setNotice(getErrorMessage(reason)) }
    finally { setProcessingMessage('') }
  }
  async function uploadProjectImages(item, images) {
    if (!images.length) return
    if (images.length > 10) {
      setNotice('Seleccione no máximo 10 imagens de cada vez.')
      return
    }
    if ((item.gallery?.length || 0) + images.length > 20) {
      setNotice('Cada projecto pode ter no máximo 20 imagens na galeria.')
      return
    }
    const files = new FormData()
    images.forEach(image => files.append('images', image))
    setUploadingProject(item._id)
    setNotice('')
    setProcessingMessage('A carregar imagens do projecto...')
    try {
      await api.post(`/projects/${item._id}/gallery`, files, { headers: { 'Content-Type': 'multipart/form-data' } })
      setNotice('Imagens adicionadas à galeria do projecto.')
      await load()
    } catch (reason) {
      setNotice(getErrorMessage(reason))
    } finally {
      setUploadingProject('')
      setProcessingMessage('')
    }
  }
  const statuses = ['Novo', 'Em análise', 'Em contacto', 'Enviada', 'Em negociação', 'Aceite', 'Rejeitada', 'Planeamento', 'Em execução', 'Suspenso', 'Concluído']
  const missingProjectFields = resource === 'projects' ? getProjectPublicationMissingFields(form, Boolean(projectAssets.coverImage)) : []
  return (
    <>
      <div className="admin-page-heading">
        <div><span className="eyebrow">GESTÃO COMERCIAL</span><h1>{title}</h1><p>{description}</p></div>
        {resource !== 'quote-requests' && (
          <button className="button button-dark" type="button" disabled={saving} aria-expanded={showForm} aria-controls="resource-create-form" onClick={event => {
            if (showForm) closeForm()
            else {
              formTriggerRef.current = event.currentTarget
              startCreate()
            }
          }}>
            {showForm ? <X size={16} /> : <Plus size={16} />}
            {showForm ? 'Fechar' : `Adicionar ${title.toLowerCase().replace(/s$/, '')}`}
          </button>
        )}
      </div>
      {notice && <p className="notice" role="status" aria-live="polite">{notice}</p>}
      {showForm && resource === 'projects' && (
        <div className="project-preview-action">
          <button
            className="button button-quiet"
            type="button"
            onClick={event => {
              previewTriggerRef.current = event.currentTarget
              setProjectPreview({ project: { ...editingItem, ...form }, assets: projectAssets })
            }}
          >
            <Eye size={15} /> Pré-visualizar projecto
          </button>
        </div>
      )}
      {showForm && (
        <form id="resource-create-form" className="form-card admin-create-form" onSubmit={create} onChange={() => setFormDirty(true)} aria-busy={saving} aria-labelledby="resource-form-title">
          <h2 id="resource-form-title">{resource === 'projects' ? editingItem ? 'Editar projecto' : 'Novo projecto' : editingItem ? 'Editar registo' : 'Novo registo'}</h2>
          <div className="form-fields">
            {fields.map(([name, label, type, required], fieldIndex) => (
              <label key={name} className={type === 'checkbox' ? 'project-publish-toggle' : undefined}>
                {type === 'textarea'
                  ? <>{label}<textarea required={required} value={form[name] || ''} onChange={event => setForm(current => ({ ...current, [name]: event.target.value }))} /></>
                  : type === 'checkbox'
                    ? <><input type="checkbox" checked={Boolean(form[name])} onChange={event => setForm(current => ({ ...current, [name]: event.target.checked }))} />{label}</>
                    : type === 'select'
                      ? <>{label}<select required={required} value={form[name] || projectStatusOptions[0]} onChange={event => setForm(current => ({ ...current, [name]: event.target.value }))}>{projectStatusOptions.map(option => <option key={option} value={option}>{option}</option>)}</select></>
                    : <>{label}<input ref={fieldIndex === 0 ? firstFormFieldRef : undefined} type={type} required={required} min={type === 'number' ? name === 'year' ? '1900' : '0' : undefined} max={name === 'year' ? '2200' : undefined} value={type === 'date' ? getDateInputValue(form[name]) : form[name] ?? ''} onChange={event => setForm(current => ({ ...current, [name]: event.target.value }))} /></>}
              </label>
            ))}
          </div>
          {resource === 'projects' && (
            <div className="project-assets-form">
              <label className="project-cover-field">
                Capa do projecto
                <span>Carregue uma imagem ou indique uma URL. A imagem carregada substitui a URL.</span>
                <input
                  type="url"
                  value={form.coverImage || ''}
                  required={Boolean(form.isPublished && !projectAssets.coverImage)}
                  placeholder="https://exemplo.com/imagem.jpg"
                  onChange={event => {
                    setForm(current => ({ ...current, coverImage: event.target.value }))
                    setProjectAssets(current => ({ ...current, coverImage: null }))
                  }}
                />
                <input
                  key={projectAssets.coverImage?.name || 'no-cover-file'}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={event => {
                    const file = event.target.files?.[0] || null
                    if (file?.size > 10 * 1024 * 1024) {
                      setNotice('A imagem de capa não pode exceder 10 MB.')
                      event.target.value = ''
                      return
                    }
                    setNotice('')
                    setProjectAssets(current => ({ ...current, coverImage: file }))
                  }}
                />
                {projectAssets.coverImage && <span className="project-cover-filename">Imagem seleccionada: {projectAssets.coverImage.name}</span>}
              </label>
              <label className="project-publish-toggle">
                <input type="checkbox" checked={Boolean(form.isPublished)} onChange={event => setForm(current => ({ ...current, isPublished: event.target.checked }))} />
                Publicar projecto no portfólio
              </label>
              <label className="project-publish-toggle">
                <input type="checkbox" checked={Boolean(form.isFeatured)} onChange={event => setForm(current => ({ ...current, isFeatured: event.target.checked }))} />
                Destacar projecto no portfólio
              </label>
              <label>Galeria de imagens <span>(até 10 por envio, 20 no total; JPG, PNG ou WebP, máx. 10 MB cada)</span><input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={event => { const images = Array.from(event.target.files || []); if (images.length > 10) { setNotice('Seleccione no máximo 10 imagens de cada vez.'); event.target.value = ''; return }; if ((editingItem?.gallery?.length || 0) + images.length > 20) { setNotice('Cada projecto pode ter no máximo 20 imagens na galeria.'); event.target.value = ''; return }; setNotice(''); setProjectAssets(current => ({ ...current, images })) }} /></label>
              <section className="project-demonstration-info" aria-labelledby="project-demonstration-title">
                <span className="eyebrow">APRESENTAÇÃO DO IMÓVEL</span>
                <h3 id="project-demonstration-title">Apresentação imersiva e galeria</h3>
                <p>Na página pública, o tour 360° aparece quando está configurado. Caso contrário, a apresentação imersiva é criada a partir das imagens da galeria, que também é apresentada em separado.</p>
              </section>
            </div>
          )}
          {resource === 'projects' && <ProjectTourEditor projectId={editingItem?._id} initialTour={editingItem?.tour} onDirtyChange={setTourDirty} />}
          {resource === 'projects' && form.isPublished && missingProjectFields.length > 0 && <p className="project-preview-warning" role="status">O projecto só será apresentado no website depois de preencher: {missingProjectFields.join(', ')}.</p>}
          <div className="project-form-actions">
            <button className="button button-dark" disabled={saving}>{saving ? 'A guardar...' : editingItem ? 'Guardar alterações' : 'Guardar registo'} <Check size={15} /></button>
          </div>
        </form>
      )}
      <section className="admin-panel resource-panel">
        <div className="resource-toolbar">
          <label className="search-field"><Search size={16} /><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Pesquisar registos..." aria-label={`Pesquisar ${title.toLowerCase()}`} /></label>
          {resource !== 'clients' && <select aria-label={`Filtrar ${title.toLowerCase()} por estado`} value={status} onChange={event => setStatus(event.target.value)}><option value="">Todos os estados</option>{statuses.map(item => <option key={item}>{item}</option>)}</select>}
          {(query || status) && <button className="button button-quiet" type="button" onClick={() => { setQuery(''); setStatus('') }}>Limpar filtros</button>}
        </div>
        {error && <div className="notice notice-with-action error-notice" role="alert"><span>{error}</span><button className="button button-quiet" type="button" onClick={() => setReloadKey(value => value + 1)} disabled={loading}>Tentar novamente</button></div>}
        {loading ? <BrandLoader className="loading-state" label="A carregar registos..." compact /> : error ? null : items.length ? (
          <div className="table-scroll">
            <table>
              <thead><tr><th>Nome / Título</th><th>Contacto / Detalhe</th><th>Data</th><th>Estado</th><th></th></tr></thead>
              <tbody>{items.map(item => (
                <tr key={item._id}>
                  <td><strong>{item.name || item.title || item.clientName || '—'}</strong><small>{item.company || item.category || item.constructionType || item.service || ''}</small></td>
                  <td>{item.email || item.location || item.amount && `${item.amount.toLocaleString('pt-PT')} MZN` || '—'}</td>
                  <td>{item.createdAt ? new Date(item.createdAt).toLocaleDateString('pt-PT') : '—'}</td>
                  <td>{resource === 'clients' || resource === 'services' ? <span className="status-pill">{item.status || (item.isPublished ? 'Publicado' : 'Não publicado')}</span> : <select className="status-select" aria-label={`Alterar estado de ${item.name || item.title || item.clientName || 'registo'}`} value={item.status || ''} onChange={event => setItemStatus(item, event.target.value)}><option value="" disabled>Definir estado</option>{statuses.map(value => <option key={value}>{value}</option>)}</select>}</td>
                  <td>
                    {resource === 'projects' && <button className="icon-button" type="button" onClick={event => { previewTriggerRef.current = event.currentTarget; setProjectPreview({ project: item, assets: { coverImage: null, images: [] } }) }} title="Pré-visualizar projecto" aria-label={`Pré-visualizar ${item.title || item.name}`}><Eye size={15} /></button>}
                    {resource === 'projects' && <label className={`icon-button project-image-upload${uploadingProject === item._id ? ' uploading' : ''}`} title="Adicionar imagens do imóvel"><input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={uploadingProject === item._id} onChange={event => { uploadProjectImages(item, Array.from(event.target.files || [])); event.target.value = '' }} /><ImagePlus size={16} /><span className="sr-only">{uploadingProject === item._id ? 'A carregar imagens' : `Adicionar imagens a ${item.title || item.name}`}</span></label>}
                    {['projects', 'services'].includes(resource) && <button className="icon-button" type="button" onClick={event => { formTriggerRef.current = event.currentTarget; startEdit(item) }} title="Editar registo" aria-label={`Editar ${item.title || item.name}`}><Pencil size={15} /></button>}
                    <button className="icon-button delete-button" type="button" onClick={() => remove(item)} title="Remover do website" aria-label={`Remover ${item.title || item.name}`}><X size={15} /></button>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <div className="empty-list"><ClipboardList /><strong>{query || status ? 'Nenhum registo corresponde aos filtros.' : 'Sem registos para apresentar'}</strong><span>{query || status ? 'Altere os termos de pesquisa ou o estado seleccionado.' : 'Quando existirem registos, poderá geri-los nesta área.'}</span></div>}
      </section>
      {projectPreview && resource === 'projects' && <ProjectPreview project={projectPreview.project} assets={projectPreview.assets} triggerRef={previewTriggerRef} onClose={() => setProjectPreview(null)} />}
      {processingMessage && <ProcessingOverlay message={processingMessage} />}
    </>
  )
}

function AdminApp() {
  const [user, setUser] = useState(null)
  const [checking, setChecking] = useState(true)
  const navigate = useNavigate()
  useEffect(() => { api.get('/auth/me').then(({ data }) => setUser(data.user)).catch(() => setUser(null)).finally(() => setChecking(false)) }, [])
  async function logout() { try { await api.post('/auth/logout') } finally { setUser(null); navigate('/admin/login') } }
  if (checking) return <BrandLoader className="app-loading" label="A verificar sessão..." />
  if (!user) return <Routes><Route path="login" element={<AdminLogin onLogin={setUser} />} /><Route path="*" element={<NavigateToLogin />} /></Routes>
  return <AdminLayout user={user} logout={logout}><Routes><Route index element={<Dashboard />} /><Route path="clientes" element={<ResourcePage resource="clients" title="Clientes" description="Consulte e acompanhe a sua carteira de clientes." user={user} />} /><Route path="pedidos" element={<ResourcePage resource="quote-requests" title="Pedidos" description="Acompanhe pedidos de orçamento e actualize o seu estado." user={user} />} /><Route path="propostas" element={<ResourcePage resource="quotations" title="Propostas" description="Crie e acompanhe propostas comerciais." user={user} />} /><Route path="projectos" element={<ResourcePage resource="projects" title="Projectos" description="Acompanhe a execução dos projectos da empresa." user={user} />} /><Route path="servicos" element={<ResourcePage resource="services" title="Serviços" description="Mantenha os serviços apresentados no website." user={user} />} /><Route path="utilizadores" element={user.role === 'admin' ? <UserManagement currentUser={user} /> : <Navigate to="/admin" replace />} /><Route path="logs" element={user.role === 'admin' ? <LogsPage /> : <Navigate to="/admin" replace />} /><Route path="*" element={<Dashboard />} /></Routes></AdminLayout>
}

function NavigateToLogin() {
  const navigate = useNavigate()
  useEffect(() => navigate('/admin/login', { replace: true }), [navigate])
  return null
}

export default function App() {
  return <Routes><Route path="/admin/*" element={<AdminApp />} /><Route path="*" element={<><a className="skip-link" href="#main-content">Saltar para o conteúdo</a><Header /><main id="main-content" tabIndex="-1"><Routes><Route path="/" element={<Home />} /><Route path="/sobre" element={<About />} /><Route path="/servicos" element={<Services />} /><Route path="/projectos" element={<Portfolio />} /><Route path="/projectos/:id" element={<ProjectDetails />} /><Route path="/contactos" element={<Contact />} /><Route path="/orcamento" element={<QuoteRequest />} /><Route path="*" element={<Home />} /></Routes></main><Footer /></>} /></Routes>
}
