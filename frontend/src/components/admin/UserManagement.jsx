import { useEffect, useMemo, useState } from 'react'
import { Check, Pencil, Plus, RotateCcw, Search, ShieldCheck, Trash2, UserCheck, UserX, X } from 'lucide-react'
import api, { getErrorMessage } from '../../services/api'
import BrandLoader from '../ui/BrandLoader'

const roles = {
  admin: { label: 'Administrador', description: 'Acesso total à gestão e configurações.' },
  'commercial-manager': { label: 'Comercial', description: 'Clientes, pedidos e propostas.' },
  'project-manager': { label: 'Gestão de projectos', description: 'Projectos, imagens e tours.' },
}

const emptyForm = { name: '', email: '', password: '', role: 'commercial-manager', isActive: true }

function formatDate(value) {
  if (!value) return 'Nunca'
  return new Intl.DateTimeFormat('pt-PT', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

export default function UserManagement({ currentUser }) {
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(emptyForm)

  async function load() {
    setLoading(true)
    setError('')
    try {
      const { data } = await api.get('/admin/users', {
        params: { search: search || undefined, role: roleFilter || undefined, status: statusFilter || undefined },
      })
      setUsers(data.items || [])
    } catch (reason) {
      setError(getErrorMessage(reason))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(load, 250)
    return () => window.clearTimeout(timer)
  }, [search, roleFilter, statusFilter])

  const metrics = useMemo(() => ({
    total: users.length,
    active: users.filter(user => user.isActive).length,
    admins: users.filter(user => user.role === 'admin' && user.isActive).length,
  }), [users])

  function startCreate() {
    setEditing(null)
    setForm(emptyForm)
    setNotice('')
    setError('')
  }

  function startEdit(user) {
    setEditing(user)
    setForm({ name: user.name, email: user.email, password: '', role: user.role, isActive: user.isActive })
    setNotice('')
    setError('')
  }

  async function submit(event) {
    event.preventDefault()
    setSaving(true)
    setNotice('')
    setError('')
    try {
      const payload = {
        name: form.name.trim(),
        email: form.email.trim(),
        role: form.role,
        isActive: form.isActive,
      }
      if (form.password) payload.password = form.password
      if (editing) {
        await api.patch(`/admin/users/${editing.id}`, payload)
        setNotice('Utilizador actualizado com sucesso.')
      } else {
        await api.post('/admin/users', { ...payload, password: form.password })
        setNotice('Utilizador criado com sucesso.')
      }
      setEditing(null)
      setForm(emptyForm)
      await load()
    } catch (reason) {
      setError(getErrorMessage(reason))
    } finally {
      setSaving(false)
    }
  }

  async function remove(user) {
    if (!window.confirm(`Remover o acesso de "${user.name}"? Esta operação não pode ser anulada.`)) return
    setSaving(true)
    setNotice('')
    setError('')
    try {
      await api.delete(`/admin/users/${user.id}`)
      setNotice('Utilizador removido com sucesso.')
      await load()
    } catch (reason) {
      setError(getErrorMessage(reason))
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div className="admin-page-heading">
        <div><span className="eyebrow">SEGURANÇA E ACESSOS</span><h1>Utilizadores</h1><p>Gira quem pode aceder ao painel e as áreas disponíveis para cada utilizador.</p></div>
        <button className="button button-dark" type="button" onClick={startCreate}><Plus size={16} /> Novo utilizador</button>
      </div>

      <div className="metric-grid user-management-metrics">
        <article className="metric-card"><div className="metric-top"><span>Total</span><i><ShieldCheck size={17} /></i></div><strong>{metrics.total}</strong><small>Utilizadores registados</small></article>
        <article className="metric-card"><div className="metric-top"><span>Activos</span><i><UserCheck size={17} /></i></div><strong>{metrics.active}</strong><small>Com acesso ao painel</small></article>
        <article className="metric-card"><div className="metric-top"><span>Administradores</span><i><ShieldCheck size={17} /></i></div><strong>{metrics.admins}</strong><small>Com acesso total</small></article>
      </div>

      {error && <div className="notice notice-with-action error-notice" role="alert"><span>{error}</span><button className="button button-quiet" type="button" onClick={load}>Tentar novamente</button></div>}
      {notice && <p className="notice" role="status" aria-live="polite">{notice}</p>}

      <section className="admin-panel user-management-form" aria-labelledby="user-form-title">
        <div className="panel-heading"><div><h2 id="user-form-title">{editing ? 'Editar utilizador' : 'Adicionar utilizador'}</h2><p>{editing ? 'Altere os dados ou redefina a palavra-passe.' : 'Crie uma conta com o nível de acesso adequado.'}</p></div>{editing && <button type="button" className="icon-button" onClick={startCreate} aria-label="Cancelar edição"><X /></button>}</div>
        <form onSubmit={submit} aria-busy={saving}>
          <div className="form-fields">
            <label>Nome completo<input value={form.name} onChange={event => setForm(current => ({ ...current, name: event.target.value }))} required minLength="2" maxLength="120" autoComplete="name" /></label>
            <label>Email<input type="email" value={form.email} onChange={event => setForm(current => ({ ...current, email: event.target.value }))} required autoComplete="email" /></label>
            <label>{editing ? 'Nova palavra-passe' : 'Palavra-passe'}<span>{editing ? 'Deixe em branco para manter a actual.' : 'Mínimo de 12 caracteres.'}</span><input type="password" value={form.password} onChange={event => setForm(current => ({ ...current, password: event.target.value }))} required={!editing} minLength="12" autoComplete={editing ? 'new-password' : 'new-password'} /></label>
            <label>Papel de acesso<select value={form.role} onChange={event => setForm(current => ({ ...current, role: event.target.value }))}>{Object.entries(roles).map(([value, role]) => <option key={value} value={value}>{role.label}</option>)}</select><small>{roles[form.role].description}</small></label>
          </div>
          <label className="user-active-toggle"><input type="checkbox" checked={form.isActive} disabled={editing?.id === currentUser.id} onChange={event => setForm(current => ({ ...current, isActive: event.target.checked }))} /><span><strong>Conta activa</strong><small>Utilizadores inactivos não conseguem iniciar sessão.</small></span></label>
          <div className="form-actions"><button type="button" className="button button-quiet" onClick={startCreate}>Limpar</button><button className="button button-dark" disabled={saving}>{saving ? 'A guardar...' : editing ? 'Guardar alterações' : 'Criar utilizador'} <Check size={15} /></button></div>
        </form>
      </section>

      <section className="admin-panel resource-panel">
        <div className="resource-toolbar">
          <label className="search-field"><Search size={16} /><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Pesquisar utilizadores..." aria-label="Pesquisar utilizadores" /></label>
          <select aria-label="Filtrar por papel" value={roleFilter} onChange={event => setRoleFilter(event.target.value)}><option value="">Todos os papéis</option>{Object.entries(roles).map(([value, role]) => <option key={value} value={value}>{role.label}</option>)}</select>
          <select aria-label="Filtrar por estado" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value="">Todos os estados</option><option value="active">Activos</option><option value="inactive">Inactivos</option></select>
          {(search || roleFilter || statusFilter) && <button type="button" className="button button-quiet" onClick={() => { setSearch(''); setRoleFilter(''); setStatusFilter('') }}>Limpar filtros</button>}
          <button type="button" className="icon-button" onClick={load} disabled={loading} aria-label="Actualizar utilizadores"><RotateCcw size={16} /></button>
        </div>
        {loading ? <BrandLoader className="loading-state" label="A carregar utilizadores..." compact /> : users.length ? (
          <div className="table-scroll">
            <table>
              <thead><tr><th>Utilizador</th><th>Papel</th><th>Estado</th><th>Último acesso</th><th>Ações</th></tr></thead>
              <tbody>{users.map(user => (
                <tr key={user.id}>
                  <td><strong>{user.name}</strong><small>{user.email}</small></td>
                  <td><span className="user-role-label">{roles[user.role]?.label || user.role}</span></td>
                  <td><span className={`status-pill ${user.isActive ? 'status-active' : 'status-inactive'}`}>{user.isActive ? 'Activo' : 'Inactivo'}</span></td>
                  <td>{formatDate(user.lastLoginAt)}</td>
                  <td><div className="user-actions"><button type="button" className="icon-button" onClick={() => startEdit(user)} aria-label={`Editar ${user.name}`}><Pencil size={15} /></button><button type="button" className="icon-button delete-button" disabled={user.id === currentUser.id} onClick={() => remove(user)} aria-label={`Remover ${user.name}`}><Trash2 size={15} /></button></div></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <div className="empty-list"><UserX /><strong>Nenhum utilizador encontrado</strong><span>Altere os filtros ou crie o primeiro utilizador.</span></div>}
      </section>
    </>
  )
}
