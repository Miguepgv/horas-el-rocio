import { lazy, Suspense, useState } from 'react'

const AdminListaEspera = lazy(() => import('./AdminListaEspera.jsx'))
const AdminReservas = lazy(() => import('./AdminReservas.jsx'))

export default function HostessDesk({
  defaultTab = 'espera',
  hoursContent = null,
}) {
  const [tab, setTab] = useState(defaultTab)

  return (
    <section className="hostess-desk">
      <div className="tabs-bar hostess-tabs" role="tablist" aria-label="Inicio">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'espera'}
          className={tab === 'espera' ? 'tab active' : 'tab'}
          onClick={() => setTab('espera')}
        >
          Lista de espera
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'reservas'}
          className={tab === 'reservas' ? 'tab active' : 'tab'}
          onClick={() => setTab('reservas')}
        >
          Reservas
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'horas'}
          className={tab === 'horas' ? 'tab active' : 'tab'}
          onClick={() => setTab('horas')}
        >
          Horas
        </button>
      </div>

      {tab === 'horas' ? (
        <div className="hostess-hours-panel">{hoursContent}</div>
      ) : (
        <Suspense
          fallback={
            <p className="muted">
              {tab === 'reservas' ? 'Cargando reservas…' : 'Cargando lista de espera…'}
            </p>
          }
        >
          {tab === 'reservas' ? <AdminReservas /> : <AdminListaEspera />}
        </Suspense>
      )}
    </section>
  )
}
