CREATE TABLE IF NOT EXISTS public.ticket_cancellation_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id UUID NOT NULL REFERENCES public.tickets(id) ON DELETE CASCADE,
  requested_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  reason_code TEXT NOT NULL CHECK (reason_code IN (
    'SOLICITACAO_DO_CLIENTE',
    'CHAMADO_DUPLICADO',
    'ENDERECO_INCORRETO',
    'PROBLEMA_RESOLVIDO',
    'IMPOSSIBILIDADE_TECNICA',
    'OUTRO'
  )),
  reason_detail TEXT NOT NULL CHECK (length(trim(reason_detail)) BETWEEN 10 AND 2000),
  status TEXT NOT NULL DEFAULT 'PENDENTE' CHECK (status IN ('PENDENTE', 'APROVADO', 'REJEITADO')),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  review_note TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS ticket_cancellation_one_pending_per_ticket_idx
  ON public.ticket_cancellation_requests (ticket_id)
  WHERE status = 'PENDENTE';

CREATE INDEX IF NOT EXISTS ticket_cancellation_requests_ticket_created_idx
  ON public.ticket_cancellation_requests (ticket_id, requested_at DESC);

CREATE INDEX IF NOT EXISTS ticket_cancellation_requests_status_created_idx
  ON public.ticket_cancellation_requests (status, requested_at DESC);

ALTER TABLE public.ticket_cancellation_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ticket_cancellation_requests FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.ticket_cancellation_requests TO service_role;

CREATE OR REPLACE FUNCTION public.review_ticket_cancellation_request(
  p_request_id UUID,
  p_reviewer_id UUID,
  p_decision TEXT,
  p_review_note TEXT DEFAULT NULL
)
RETURNS TABLE(request_id UUID, ticket_id UUID, request_status TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_request public.ticket_cancellation_requests%ROWTYPE;
  v_ticket RECORD;
  v_pause_started_at TIMESTAMPTZ;
  v_now TIMESTAMPTZ := NOW();
  v_paused_seconds INTEGER := 0;
BEGIN
  IF p_decision NOT IN ('APROVADO', 'REJEITADO') THEN
    RAISE EXCEPTION 'Decisão de cancelamento inválida.';
  END IF;

  IF p_decision = 'REJEITADO' AND length(trim(COALESCE(p_review_note, ''))) < 5 THEN
    RAISE EXCEPTION 'Informe o motivo da rejeição.';
  END IF;

  SELECT * INTO v_request
  FROM public.ticket_cancellation_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND OR v_request.status <> 'PENDENTE' THEN
    RAISE EXCEPTION 'Esta solicitação já foi analisada ou não existe.';
  END IF;

  SELECT status, pausa_atual_id, sla_pausado_segundos
  INTO v_ticket
  FROM public.tickets
  WHERE id = v_request.ticket_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'O chamado desta solicitação não existe.';
  END IF;

  IF p_decision = 'APROVADO' THEN
    IF v_ticket.status IN ('RESOLVIDO', 'FECHADO', 'FINALIZADO', 'CONCLUIDO', 'CANCELADO') THEN
      RAISE EXCEPTION 'O chamado já foi encerrado e não pode ser cancelado.';
    END IF;

    IF v_ticket.status = 'PAUSADO' AND v_ticket.pausa_atual_id IS NOT NULL THEN
      SELECT started_at INTO v_pause_started_at
      FROM public.ticket_pauses
      WHERE id = v_ticket.pausa_atual_id
        AND ticket_id = v_request.ticket_id
        AND resumed_at IS NULL
      FOR UPDATE;

      IF FOUND THEN
        v_paused_seconds := GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (v_now - v_pause_started_at)))::INTEGER);
        UPDATE public.ticket_pauses
        SET resumed_at = v_now
        WHERE id = v_ticket.pausa_atual_id
          AND resumed_at IS NULL;
      END IF;
    END IF;

    UPDATE public.tickets
    SET status = 'CANCELADO',
        pausa_atual_id = NULL,
        sla_pausado_segundos = COALESCE(v_ticket.sla_pausado_segundos, 0) + v_paused_seconds,
        atualizado_em = v_now
    WHERE id = v_request.ticket_id;

    INSERT INTO public.ticket_transitions (ticket_id, from_status, to_status, changed_by, reason)
    VALUES (
      v_request.ticket_id,
      v_ticket.status,
      'CANCELADO',
      p_reviewer_id,
      'Cancelamento aprovado (' || v_request.reason_code || '): ' || v_request.reason_detail
    );
  END IF;

  UPDATE public.ticket_cancellation_requests
  SET status = p_decision,
      reviewed_by = p_reviewer_id,
      reviewed_at = v_now,
      review_note = NULLIF(trim(COALESCE(p_review_note, '')), '')
  WHERE id = v_request.id;

  RETURN QUERY SELECT v_request.id, v_request.ticket_id, p_decision;
END;
$$;

REVOKE ALL ON FUNCTION public.review_ticket_cancellation_request(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.review_ticket_cancellation_request(UUID, UUID, TEXT, TEXT) TO service_role;

NOTIFY pgrst, 'reload schema';
