import { getSupabaseAdmin } from '@/lib/auditoria';

export type TicketOperationalError = {
  ticketId: string;
  userId: string;
  action: string;
  message: string;
  technicalDetails?: string;
  currentStatus?: string | null;
  language?: 'pt' | 'en' | 'es';
};

function normalizeMessage(value: string) {
  const normalized = value.replace(/\s+/g, ' ').trim();
  return normalized.length > 500 ? `${normalized.slice(0, 497)}...` : normalized;
}

export async function registerTicketOperationalError({
  ticketId,
  userId,
  action,
  message,
  technicalDetails,
  currentStatus,
  language = 'pt',
}: TicketOperationalError) {
  const admin = getSupabaseAdmin();
  const safeMessage = normalizeMessage(message || 'Erro inesperado durante o atendimento.');
  const safeAction = normalizeMessage(action || 'Operação no chamado');
  const safeDetails = technicalDetails ? normalizeMessage(technicalDetails) : '';
  const reason = `[ERRO] ${safeAction}: ${safeMessage}${safeDetails ? ` | Detalhe técnico: ${safeDetails}` : ''}`;
  const { data: actorProfile } = await admin
    .from('perfis')
    .select('nome,cargo')
    .eq('user_id', userId)
    .maybeSingle();
  const actorName = actorProfile?.nome?.trim() || 'Usuário responsável';
  const actorRole = actorProfile?.cargo?.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toUpperCase() || 'USUARIO';

  const { error: transitionError } = await admin.from('ticket_transitions').insert({
    ticket_id: ticketId,
    from_status: currentStatus || null,
    to_status: 'ERRO_OPERACIONAL',
    changed_by: userId,
    changed_by_name: actorName,
    changed_by_role: actorRole,
    reason: `${reason} | Responsável: ${actorName} (${actorRole})`,
  });
  if (transitionError) {
    console.error('Não foi possível registrar o erro operacional no chamado:', transitionError.message);
  }

  const { data: ticket } = await admin
    .from('tickets')
    .select('id, protocolo_origem, cliente, titulo')
    .eq('id', ticketId)
    .maybeSingle();

  const { data: profiles } = await admin
    .from('perfis')
    .select('user_id,cargo')
    .eq('status', 'ATIVO')
    .not('user_id', 'is', null);
  const recipients = (profiles || []).filter((item) => {
    const role = item.cargo?.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toUpperCase();
    return ['ANALISTA', 'ADMIN', 'SUPER_ADMIN'].includes(role || '') && Boolean(item.user_id);
  });

  if (recipients.length) {
    const protocol = ticket?.protocolo_origem || ticketId.slice(0, 8);
    const { error: notificationError } = await admin.from('notificacoes').insert(
      recipients.map((recipient) => ({
        user_id: recipient.user_id,
        titulo: 'Erro em chamado',
        mensagem: `#${protocol} · ${ticket?.cliente || 'Cliente'} · ${safeAction}: ${safeMessage}`,
        tipo: 'sistema',
        href: `/${language}/os/${ticketId}`,
      })),
    );
    if (notificationError) {
      console.error('Não foi possível notificar os analistas sobre o erro operacional:', notificationError.message);
    }
  }

  return { transitionError, reason };
}
