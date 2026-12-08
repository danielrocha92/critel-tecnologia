export type TicketStatus =
  | 'NOVO'
  | 'ABERTO'
  | 'FILA'
  | 'EM_ANDAMENTO'
  | 'PAUSADO'
  | 'PENDENTE'
  | 'RESOLVIDO'
  | 'FECHADO'
  | 'FINALIZADO'
  | 'CONCLUIDO'
  | 'CANCELADO';

export interface Ticket {
  id: string; // ID gerado pelo Firestore
  title: string;
  description: string;
  status: TicketStatus;
  requesterId: string; // Referência ao usuário que abriu
  assigneeId: string | null; // Nulo quando status === 'FILA'
  department: string;
  category: string;
  priority: string;
  createdAt: number; // Timestamp Unix para melhor compatibilidade de serialização
  updatedAt: number;
  attachments?: string[]; // URLs dos anexos (Storage)
  checkInAt?: number;
  checkInLat?: number;
  checkInLng?: number;
}

export interface ITicket {
  id: string;
  title?: string;
  description?: string;
  status: TicketStatus | string;
  requesterId?: string;
  assigneeId?: string | null;
  department?: string;
  category?: string;
  priority?: string;
  createdAt?: number;
  updatedAt?: number;
  attachments?: string[];
  anexos?: { id: string; url: string; nome_arquivo: string; tipo_arquivo?: string; tamanho_bytes?: number | null; created_at?: string }[];
  check_in_at?: number | string | null;
  check_in_lat?: number | null;
  check_in_lng?: number | null;
  check_out_at?: string | null;
  check_out_lat?: number | null;
  check_out_lng?: number | null;
  assinatura_datahora?: string | null;
  despesas_json?: Array<{ natureza?: string; valor?: number | string; valor_numerico?: number | string; anexoUrl?: string }> | null;
  checkInAt?: number | string | null;
  checkInLat?: number | null;
  checkInLng?: number | null;

  cliente?: string;
  endereco?: string | null;
  titulo?: string;
  protocolo_origem?: string;
  criado_em?: string | number | Date | null;
  atualizado_em?: string | number | Date | null;
  email_cliente?: string;
  analista_id?: string | null;
  tecnico_id?: string | null;
  pausa_atual_id?: string | null;
  sla_pausado_segundos?: number | string | null;
  modalidade_pagamento?: 'diaria' | 'chamado' | null;
  valor_pagamento?: number | string | null;
  financeiro_aprovado_em?: string | null;
  financeiro_aprovado_por?: string | null;
  departamento?: string;
  equipe_responsavel?: 'SUPORTE_TECNICO' | 'FINANCEIRO' | 'ANALISTA' | 'COMERCIAL' | string | null;
  categoria?: string;
  causa_raiz?: string | null;
  causa_raiz_detalhe?: string | null;
  prioridade?: string;
  descricao?: string;
  resolucao?: {
    causaRaiz?: string;
    causaRaizDetalhe?: string;
    horaInicio?: number;
    horaTermino?: number;
    descricaoServicos?: string;
    materiaisUtilizados?: string;
    assinaturaUrl?: string;
    assinaturaDataHora?: string;
    evidenciaAntesUrl?: string;
    evidenciaDepoisUrl?: string;
    latitude?: number;
    longitude?: number;
    despesas?: Array<{ natureza: string; valor?: number | string; valor_numerico?: number | string; anexoUrl?: string }>;
    assinatura_datahora?: string;
    assinatura_base64?: string;
  } | null;
}

export interface TicketEvidence {
  id: string;
  ticket_id: string;
  type: 'BEFORE' | 'AFTER';
  media_url: string;
  caption: string | null;
  created_by: string;
  created_at: string;
}

export interface TicketTransition {
  id: string;
  ticketId: string;
  fromStatus: TicketStatus | null; // null se for a criação
  toStatus: TicketStatus;
  changedBy: string; // ID do técnico/usuário que engatilhou a ação
  timestamp: number;
  reason?: string; // Obrigatório para 'PENDENTE' ou 'RESOLVIDO' (laudo)
}

// Mantidos por retrocompatibilidade com partes do sistema que ainda não foram refatoradas.
// Idealmente, também deverão passar por revisão de padrão de nomenclaturas (camelCase + English)
export interface IPerfil {
  id: string;
  nome: string;
  cargo: string;
  user_id: string;
  status?: string;
  permitir_midia_analista?: boolean;
}

export interface IServicoConcluido {
  id: string;
  ticket_id: string;
  tecnico_id: string;
  hora_inicio: string;
  hora_termino: string;
  descricao_servicos: string;
  materiais_utilizados?: string;
  latitude?: number;
  longitude?: number;
  assinatura_base64?: string;
  criado_em: string;
}

export interface IFinanceiro {
  id: string;
  ticket_id: string;
  tecnico_id?: string;
  servico_id?: string;
  valor_servico: number;
  valor_despesas: number;
  status_faturamento: 'PENDENTE' | 'FATURADO' | 'PAGO';
  criado_em: string;
  atualizado_em: string;
}

export interface ITicketReply {
  id: string | number;
  sender_type: 'agent' | 'customer' | 'system';
  sender: string;
  message: string;
  date: string | number;
  attachments?: { nome_arquivo: string; tamanho_bytes?: number; url: string }[];
}
