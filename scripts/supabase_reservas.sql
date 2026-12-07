-- Ejecutar UNA VEZ en Supabase: Dashboard → SQL → New query → Run
-- Reservas (hostess) — Inicio → pestaña Reservas
-- Estados: pendiente | llegado | cancelada (nunca se borran al sentar/cancelar)

CREATE TABLE IF NOT EXISTS public.rocio_reservas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre text NOT NULL DEFAULT '',
  num_mesa text NOT NULL DEFAULT '',
  num_personas integer NOT NULL DEFAULT 2 CHECK (num_personas > 0 AND num_personas <= 99),
  telefono text NOT NULL DEFAULT '',
  notas text NOT NULL DEFAULT '',
  estado text NOT NULL DEFAULT 'pendiente'
    CHECK (estado IN ('pendiente', 'llegado', 'cancelada')),
  fecha date NOT NULL DEFAULT (CURRENT_DATE),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS rocio_reservas_fecha_estado_idx
  ON public.rocio_reservas (fecha DESC, estado, created_at ASC);

ALTER TABLE public.rocio_reservas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "rocio_reservas_auth_rw" ON public.rocio_reservas;
CREATE POLICY "rocio_reservas_auth_rw"
  ON public.rocio_reservas
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

GRANT ALL ON TABLE public.rocio_reservas TO authenticated, service_role;

-- Login solo-correo (VITE_INSECURE_EMAIL_LOGIN=true)
ALTER TABLE public.rocio_reservas DISABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rocio_reservas TO anon;

NOTIFY pgrst, 'reload schema';
