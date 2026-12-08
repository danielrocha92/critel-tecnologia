ALTER TABLE public.perfis
  ADD COLUMN IF NOT EXISTS permitir_midia_analista BOOLEAN NOT NULL DEFAULT TRUE;

NOTIFY pgrst, 'reload schema';
