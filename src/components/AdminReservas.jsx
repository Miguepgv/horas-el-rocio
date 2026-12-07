import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { friendlySupabaseError, isMissingTableError } from '../lib/dbErrors.js'
import { todayIsoLocal } from '../lib/feriaDayView.js'

const EMPTY_DRAFT = {
  nombre: '',
  num_mesa: '',
  num_personas: '2',
  telefono: '',
  notas: '',
}

function emptyDraft() {
  return { ...EMPTY_DRAFT }
}

function parsePersonas(v) {
  const n = Number.parseInt(String(v ?? '').trim(), 10)
  if (!Number.isFinite(n) || n < 1) return null
  if (n > 99) return 99
  return n
}

function estadoLabel(estado) {
  if (estado === 'llegado') return 'Llegado'
  if (estado === 'cancelada') return 'Cancelada'
  return 'Pendiente'
}

export default function AdminReservas() {
  const todayIso = todayIsoLocal()
  const [fecha, setFecha] = useState(todayIso)
  const [entries, setEntries] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const [draft, setDraft] = useState(() => emptyDraft())
  const [editingId, setEditingId] = useState(null)
  const [editDraft, setEditDraft] = useState(() => emptyDraft())

  const refresh = useCallback(async () => {
    setLoading(true)
    const { data, error } = await supabase
      .from('rocio_reservas')
      .select(
        'id, nombre, num_mesa, num_personas, telefono, notas, estado, fecha, created_at, updated_at',
      )
      .eq('fecha', fecha)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
    setLoading(false)
    if (error) {
      setEntries([])
      setMsg({
        type: 'error',
        text:
          friendlySupabaseError(error) +
          (isMissingTableError(error)
            ? ' · Ejecuta scripts/supabase_reservas.sql en Supabase.'
            : ''),
      })
      return
    }
    setEntries(data ?? [])
    setMsg(null)
  }, [fecha])

  useEffect(() => {
    let cancelled = false
    let channel = null

    ;(async () => {
      await refresh()
      if (cancelled) return
      try {
        channel = supabase
          .channel(`rocio_reservas_changes_${fecha}`)
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'rocio_reservas' },
            () => {
              refresh()
            },
          )
          .subscribe()
      } catch (e) {
        console.warn('reservas realtime:', e)
      }
    })()

    return () => {
      cancelled = true
      if (channel) supabase.removeChannel(channel)
    }
  }, [refresh, fecha])

  const pendientes = useMemo(
    () => entries.filter((r) => r.estado === 'pendiente'),
    [entries],
  )
  const resueltas = useMemo(
    () => entries.filter((r) => r.estado !== 'pendiente'),
    [entries],
  )

  async function addEntry(e) {
    e.preventDefault()
    setMsg(null)
    const nombre = draft.nombre.trim()
    const num_mesa = draft.num_mesa.trim()
    const telefono = draft.telefono.trim()
    const notas = draft.notas.trim()
    const num_personas = parsePersonas(draft.num_personas)
    if (!nombre) {
      setMsg({ type: 'error', text: 'Indica el nombre.' })
      return
    }
    if (num_personas == null) {
      setMsg({ type: 'error', text: 'Comensales no válidos (1–99).' })
      return
    }
    setBusy(true)
    const { error } = await supabase.from('rocio_reservas').insert({
      nombre,
      num_mesa,
      num_personas,
      telefono,
      notas,
      estado: 'pendiente',
      fecha,
    })
    setBusy(false)
    if (error) {
      setMsg({ type: 'error', text: friendlySupabaseError(error) })
      return
    }
    setDraft(emptyDraft())
    setMsg({ type: 'ok', text: 'Reserva añadida.' })
    await refresh()
  }

  async function setEstado(id, estado) {
    setMsg(null)
    setBusy(true)
    const { error } = await supabase
      .from('rocio_reservas')
      .update({ estado, updated_at: new Date().toISOString() })
      .eq('id', id)
    setBusy(false)
    if (error) {
      setMsg({ type: 'error', text: friendlySupabaseError(error) })
      return
    }
    if (editingId === id) setEditingId(null)
    setMsg({
      type: 'ok',
      text:
        estado === 'pendiente'
          ? 'Reserva vuelta a pendiente.'
          : estado === 'llegado'
            ? 'Marcada como llegado.'
            : 'Reserva cancelada.',
    })
    await refresh()
  }

  function startEdit(row) {
    setEditingId(row.id)
    setEditDraft({
      nombre: row.nombre ?? '',
      num_mesa: row.num_mesa ?? '',
      num_personas: String(row.num_personas ?? ''),
      telefono: row.telefono ?? '',
      notas: row.notas ?? '',
    })
    setMsg(null)
  }

  async function saveEdit(id) {
    setMsg(null)
    const nombre = editDraft.nombre.trim()
    const num_mesa = editDraft.num_mesa.trim()
    const telefono = editDraft.telefono.trim()
    const notas = editDraft.notas.trim()
    const num_personas = parsePersonas(editDraft.num_personas)
    if (!nombre) {
      setMsg({ type: 'error', text: 'Indica el nombre.' })
      return
    }
    if (num_personas == null) {
      setMsg({ type: 'error', text: 'Comensales no válidos (1–99).' })
      return
    }
    setBusy(true)
    const { error } = await supabase
      .from('rocio_reservas')
      .update({
        nombre,
        num_mesa,
        num_personas,
        telefono,
        notas,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
    setBusy(false)
    if (error) {
      setMsg({ type: 'error', text: friendlySupabaseError(error) })
      return
    }
    setEditingId(null)
    setMsg({ type: 'ok', text: 'Cambios guardados.' })
    await refresh()
  }

  function renderCard(row, { pending }) {
    const isEditing = editingId === row.id
    return (
      <li
        key={row.id}
        className={`lista-espera-item reserva-item${pending ? '' : ' reserva-item-done'}`}
      >
        <span
          className={`lista-espera-pos reserva-estado-badge reserva-estado-${row.estado}`}
          aria-label={estadoLabel(row.estado)}
          title={estadoLabel(row.estado)}
        >
          {pending ? '·' : row.estado === 'llegado' ? '✓' : '✕'}
        </span>
        {isEditing ? (
          <div className="lista-espera-edit-fields">
            <input
              className="table-input"
              value={editDraft.nombre}
              onChange={(e) => setEditDraft((d) => ({ ...d, nombre: e.target.value }))}
              disabled={busy}
              aria-label="Nombre"
              placeholder="Nombre"
            />
            <div className="reserva-edit-row">
              <input
                className="table-input reserva-mesa-input"
                value={editDraft.num_mesa}
                onChange={(e) => setEditDraft((d) => ({ ...d, num_mesa: e.target.value }))}
                disabled={busy}
                aria-label="Mesa"
                placeholder="Mesa"
              />
              <input
                className="table-input lista-espera-personas-input"
                type="number"
                min={1}
                max={99}
                value={editDraft.num_personas}
                onChange={(e) =>
                  setEditDraft((d) => ({ ...d, num_personas: e.target.value }))
                }
                disabled={busy}
                aria-label="Comensales"
              />
            </div>
            <input
              className="table-input"
              type="tel"
              value={editDraft.telefono}
              onChange={(e) => setEditDraft((d) => ({ ...d, telefono: e.target.value }))}
              disabled={busy}
              aria-label="Teléfono"
              placeholder="Teléfono"
            />
            <textarea
              className="table-input reserva-notas-input"
              rows={2}
              value={editDraft.notas}
              onChange={(e) => setEditDraft((d) => ({ ...d, notas: e.target.value }))}
              disabled={busy}
              aria-label="Notas"
              placeholder="Notas"
            />
            <div className="lista-espera-actions">
              <button type="button" disabled={busy} onClick={() => saveEdit(row.id)}>
                Guardar
              </button>
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => setEditingId(null)}
              >
                Cancelar
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="lista-espera-body">
              <strong className="lista-espera-nombre">{row.nombre}</strong>
              <span className="lista-espera-meta">
                {row.num_mesa ? (
                  <>
                    Mesa <strong>{row.num_mesa}</strong>
                    {' · '}
                  </>
                ) : null}
                {row.num_personas} comensal{row.num_personas === 1 ? '' : 'es'}
                {row.telefono ? (
                  <>
                    {' · '}
                    <a href={`tel:${String(row.telefono ?? '').replace(/\s/g, '')}`}>
                      {row.telefono}
                    </a>
                  </>
                ) : null}
              </span>
              {row.notas ? <p className="reserva-notas">{row.notas}</p> : null}
              {!pending ? (
                <span className="muted small reserva-estado-label">
                  {estadoLabel(row.estado)}
                </span>
              ) : null}
            </div>
            <div className="lista-espera-actions">
              {pending ? (
                <>
                  <button
                    type="button"
                    className="lista-espera-seat-btn"
                    disabled={busy}
                    onClick={() => setEstado(row.id, 'llegado')}
                  >
                    Ha llegado
                  </button>
                  <button
                    type="button"
                    className="secondary btn-xs"
                    disabled={busy}
                    onClick={() => startEdit(row)}
                  >
                    Modificar
                  </button>
                  <button
                    type="button"
                    className="secondary btn-xs danger-text"
                    disabled={busy}
                    onClick={() => setEstado(row.id, 'cancelada')}
                  >
                    Cancelar
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => setEstado(row.id, 'pendiente')}
                >
                  Volver a pendiente
                </button>
              )}
            </div>
          </>
        )}
      </li>
    )
  }

  return (
    <section className="card admin-card lista-espera-card">
      <p className="label-up">Reservas</p>
      <p className="muted small lista-espera-hint">
        Nombre, mesa, comensales, teléfono y notas. «Ha llegado» o «Cancelar» bajan la
        reserva; si te equivocas, «Volver a pendiente» la recupera.
      </p>

      <label className="reserva-fecha-label" htmlFor="res-fecha">
        Día
      </label>
      <input
        id="res-fecha"
        className="table-input reserva-fecha-input"
        type="date"
        value={fecha}
        onChange={(e) => setFecha(e.target.value || todayIso)}
        disabled={busy}
      />

      <form className="lista-espera-add-form reserva-add-form" onSubmit={addEntry}>
        <label htmlFor="res-nombre">Nombre</label>
        <input
          id="res-nombre"
          className="table-input"
          placeholder="Nombre de la reserva"
          value={draft.nombre}
          onChange={(e) => setDraft((d) => ({ ...d, nombre: e.target.value }))}
          disabled={busy}
          autoComplete="name"
        />
        <div className="reserva-add-row">
          <div>
            <label htmlFor="res-mesa">Nº mesa</label>
            <input
              id="res-mesa"
              className="table-input"
              placeholder="12"
              value={draft.num_mesa}
              onChange={(e) => setDraft((d) => ({ ...d, num_mesa: e.target.value }))}
              disabled={busy}
            />
          </div>
          <div>
            <label htmlFor="res-personas">Comensales</label>
            <input
              id="res-personas"
              className="table-input"
              type="number"
              min={1}
              max={99}
              inputMode="numeric"
              value={draft.num_personas}
              onChange={(e) => setDraft((d) => ({ ...d, num_personas: e.target.value }))}
              disabled={busy}
            />
          </div>
        </div>
        <label htmlFor="res-tel">Teléfono</label>
        <input
          id="res-tel"
          className="table-input"
          type="tel"
          placeholder="600 000 000"
          value={draft.telefono}
          onChange={(e) => setDraft((d) => ({ ...d, telefono: e.target.value }))}
          disabled={busy}
          autoComplete="tel"
        />
        <label htmlFor="res-notas">Notas</label>
        <textarea
          id="res-notas"
          className="table-input reserva-notas-input"
          rows={2}
          placeholder="Alergias, hora aproximada…"
          value={draft.notas}
          onChange={(e) => setDraft((d) => ({ ...d, notas: e.target.value }))}
          disabled={busy}
        />
        <button type="submit" className="lista-espera-add-btn" disabled={busy}>
          {busy ? 'Guardando…' : '+ Añadir reserva'}
        </button>
      </form>

      <p className="lista-espera-summary muted small">
        {loading
          ? 'Cargando reservas…'
          : pendientes.length === 0
            ? 'Ninguna reserva pendiente.'
            : `${pendientes.length} pendiente${pendientes.length === 1 ? '' : 's'}`}
      </p>

      {!loading && pendientes.length > 0 ? (
        <ul className="lista-espera-queue">{pendientes.map((row) => renderCard(row, { pending: true }))}</ul>
      ) : null}

      {!loading && resueltas.length > 0 ? (
        <div className="reserva-done-block">
          <p className="label-up">Llegados / canceladas</p>
          <p className="muted small">
            Si te equivocaste, pulsa «Volver a pendiente».
          </p>
          <ul className="lista-espera-queue">
            {resueltas.map((row) => renderCard(row, { pending: false }))}
          </ul>
        </div>
      ) : null}

      {msg ? (
        <p className={`hint ${msg.type === 'error' ? 'error' : 'ok'}`}>{msg.text}</p>
      ) : null}
    </section>
  )
}
