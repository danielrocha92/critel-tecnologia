export const cancellationReasons = [
  { value: 'SOLICITACAO_DO_CLIENTE', label: 'Solicitação do cliente' },
  { value: 'CHAMADO_DUPLICADO', label: 'Chamado duplicado' },
  { value: 'ENDERECO_INCORRETO', label: 'Endereço incorreto' },
  { value: 'PROBLEMA_RESOLVIDO', label: 'Problema resolvido antes do atendimento' },
  { value: 'IMPOSSIBILIDADE_TECNICA', label: 'Impossibilidade técnica de atendimento' },
  { value: 'OUTRO', label: 'Outro motivo' },
] as const;

export type CancellationReasonCode = (typeof cancellationReasons)[number]['value'];
export type CancellationRequestStatus = 'PENDENTE' | 'APROVADO' | 'REJEITADO';

export type TicketCancellationRequest = {
  id: string;
  ticket_id: string;
  requested_by: string;
  requested_by_name?: string | null;
  reason_code: CancellationReasonCode;
  reason_detail: string;
  status: CancellationRequestStatus;
  requested_at: string;
  reviewed_by: string | null;
  reviewed_by_name?: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  protocolo_origem?: string | null;
  titulo?: string | null;
  cliente?: string | null;
};

export function getCancellationReasonLabel(reasonCode: string) {
  return cancellationReasons.find((reason) => reason.value === reasonCode)?.label || reasonCode;
}
