ALTER TABLE public.ticket_transitions
  ADD COLUMN IF NOT EXISTS changed_by_name VARCHAR(200),
  ADD COLUMN IF NOT EXISTS changed_by_role VARCHAR(50);

UPDATE public.ticket_transitions AS transition
SET
  changed_by_name = COALESCE(NULLIF(profile.nome, ''), transition.changed_by_name),
  changed_by_role = COALESCE(NULLIF(profile.cargo, ''), transition.changed_by_role)
FROM public.perfis AS profile
WHERE transition.changed_by IS NOT NULL
  AND profile.user_id = transition.changed_by;

UPDATE public.ticket_transitions AS transition
SET reason = CASE
  WHEN transition.to_status = 'FECHADO'
    THEN 'OS validada e encerrada por ' || COALESCE(NULLIF(transition.changed_by_name, ''), 'usuário responsável') || ' (' || COALESCE(NULLIF(transition.changed_by_role, ''), 'responsável') || ').'
  ELSE transition.reason
END
WHERE transition.to_status = 'FECHADO'
  AND COALESCE(NULLIF(transition.changed_by_name, ''), '') <> '';

NOTIFY pgrst, 'reload schema';
