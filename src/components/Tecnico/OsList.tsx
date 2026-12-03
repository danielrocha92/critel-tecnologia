'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { MapPin, Clock, FileText, CheckCircle, Search, ClipboardList, Activity, Sparkles, Pause, XCircle } from 'lucide-react';
import { createClient } from '@/utils/supabase/client';
import SectionPageHeader from '@/components/Dashboard/SectionPageHeader';
import styles from './OsList.module.css';

import ResumoFinanceiro from '@/components/Tecnico/ResumoFinanceiro';
import { getTicketAddress } from '@/utils/tickets/description';
import UnassignedTicketsFeed from '@/components/Tecnico/UnassignedTicketsFeed';
import type { ITicket } from '@/types/ticket';
import { cancellationReasons, type CancellationRequestStatus } from '@/lib/tickets/cancellation';

const supabase = createClient();
const finalizedStatuses = ['RESOLVIDO', 'FECHADO', 'FINALIZADO', 'CONCLUIDO'];
const closedStatuses = [...finalizedStatuses, 'CANCELADO'];
type TicketGroup = 'ATIVOS' | 'NOVO' | 'EM_ANDAMENTO' | 'PAUSADO' | 'FINALIZADOS' | 'CANCELADOS';

export default function OsList({ lang }: { lang: string }) {
  const [userId, setUserId] = useState<string | null>(null);
  const [tickets, setTickets] = useState<ITicket[]>([]);
  const [selectedGroup, setSelectedGroup] = useState<TicketGroup>('ATIVOS');
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [clientFilter, setClientFilter] = useState('');
  const [cancellationFormTicketId, setCancellationFormTicketId] = useState<string | null>(null);
  const [cancellationReason, setCancellationReason] = useState('');
  const [cancellationDetails, setCancellationDetails] = useState('');
  const [cancellationStatusByTicket, setCancellationStatusByTicket] = useState<Record<string, CancellationRequestStatus>>({});
  const [cancellationSubmitting, setCancellationSubmitting] = useState(false);
  const [cancellationError, setCancellationError] = useState<string | null>(null);
  const router = useRouter();

  const submitCancellationRequest = async (ticketId: string) => {
    setCancellationSubmitting(true);
    setCancellationError(null);
    try {
      const response = await fetch('/api/tickets/cancelamentos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ticket_id: ticketId,
          reason_code: cancellationReason,
          reason_detail: cancellationDetails,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Não foi possível solicitar o cancelamento.');
      setCancellationStatusByTicket((current) => ({ ...current, [ticketId]: 'PENDENTE' }));
      setCancellationFormTicketId(null);
      setCancellationReason('');
      setCancellationDetails('');
    } catch (error) {
      setCancellationError(error instanceof Error ? error.message : 'Não foi possível solicitar o cancelamento.');
    } finally {
      setCancellationSubmitting(false);
    }
  };

  const handleNavigate = (endereco: string) => {
    if (!endereco || endereco === 'Endereço não informado') return;
    let pref = localStorage.getItem('navAppPref');
    if (!pref) {
      const choice = window.confirm('Deseja usar o Waze? (Clique "OK" para Waze ou "Cancelar" para Google Maps)');
      pref = choice ? 'waze' : 'maps';
      localStorage.setItem('navAppPref', pref);
    }
    const query = encodeURIComponent(endereco);
    if (pref === 'waze') {
      window.open(`https://waze.com/ul?q=${query}`, '_blank');
    } else {
      window.open(`https://www.google.com/maps/search/?api=1&query=${query}`, '_blank');
    }
  };

  useEffect(() => {
    const fetchTickets = async () => {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) {
        router.push('/pt/login');
        return;
      }
      setUserId(userData.user.id);

      const { data: perfilData } = await supabase
        .from('perfis')
        .select('cargo, status')
        .eq('user_id', userData.user.id)
        .single();

      const normalizedCargo = perfilData?.cargo
        ?.normalize('NFD')
        .replace(/\p{Diacritic}/gu, '')
        .trim()
        .toUpperCase();
      const isTecnico = normalizedCargo === 'TECNICO';

      if (!perfilData || !isTecnico || perfilData.status !== 'ATIVO') {
        router.push('/pt/login');
        return;
      }

      // A lista pessoal deve conter somente chamados vinculados ao técnico atual.
      let query = supabase
        .from('tickets')
        .select('*')
        .like('protocolo_origem', 'OS-%')
        .eq('tecnico_id', userData.user.id)
        .order('criado_em', { ascending: false });

      if (clientFilter) {
        query = query.eq('cliente', clientFilter);
      }

      if (dateFilter) {
        const nextDay = new Date(dateFilter);
        nextDay.setDate(nextDay.getDate() + 1);
        query = query.gte('criado_em', `${dateFilter}T00:00:00.000Z`)
                     .lt('criado_em', nextDay.toISOString());
      }

      const { data, error } = await query;
      if (error) {
        console.error('Erro ao carregar chamados do técnico:', error);
      }
      setTickets(((data || []) as ITicket[]).filter((ticket) => !ticket.equipe_responsavel || ticket.equipe_responsavel === 'SUPORTE_TECNICO'));
      setLoading(false);
    };

    fetchTickets();
  }, [router, dateFilter, clientFilter]);

  if (loading) {
    return <div className={styles.loadingContainer}>Carregando seus serviços...</div>;
  }

  const activeTickets = tickets.filter((ticket) => !closedStatuses.includes(ticket.status));
  const newTicketsCount = tickets.filter((ticket) => ticket.status === 'NOVO').length;
  const inProgressCount = tickets.filter((ticket) => ticket.status === 'EM_ANDAMENTO').length;
  const pausedCount = tickets.filter((ticket) => ticket.status === 'PAUSADO').length;
  const finalizedCount = tickets.filter((ticket) => finalizedStatuses.includes(ticket.status)).length;
  const canceledCount = tickets.filter((ticket) => ticket.status === 'CANCELADO').length;

  const filteredTickets = tickets.filter(t => {
    const matchesGroup = selectedGroup === 'ATIVOS'
      ? !closedStatuses.includes(t.status)
      : selectedGroup === 'FINALIZADOS'
        ? finalizedStatuses.includes(t.status)
        : selectedGroup === 'CANCELADOS'
          ? t.status === 'CANCELADO'
          : t.status === selectedGroup;
    if (!matchesGroup) return false;

    const term = searchTerm.toLowerCase();
    const address = getTicketAddress(t);
    return (
      (t.titulo && t.titulo.toLowerCase().includes(term)) ||
      (t.cliente && t.cliente.toLowerCase().includes(term)) ||
      (t.protocolo_origem && t.protocolo_origem.toLowerCase().includes(term)) ||
      address.toLowerCase().includes(term)
    );
  });

  const selectGroup = (group: TicketGroup) => {
    setSelectedGroup(group);
    document.getElementById('ticket-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const groupCopy: Record<TicketGroup, { title: string; subtitle: string }> = {
    ATIVOS: { title: 'Chamados ativos', subtitle: 'Serviços que ainda precisam de atendimento.' },
    NOVO: { title: 'Chamados novos', subtitle: 'Serviços aguardando início do atendimento.' },
    EM_ANDAMENTO: { title: 'Chamados em andamento', subtitle: 'Serviços que já estão sendo executados.' },
    PAUSADO: { title: 'Chamados pausados', subtitle: 'Serviços aguardando a remoção de um impedimento.' },
    FINALIZADOS: { title: 'Chamados finalizados', subtitle: 'Serviços concluídos. Abra uma OS para ver o laudo e as evidências.' },
    CANCELADOS: { title: 'Chamados cancelados', subtitle: 'Solicitações de cancelamento aprovadas por um analista.' },
  };

  return (
    <div className={styles.pageContainer}>
      <SectionPageHeader
        eyebrow="GESTÃO OPERACIONAL"
        title="Painel de serviços"
        description="Acompanhe e organize suas ordens de serviço."
        action={(
          <Link href={`/${lang}/tecnico/historico`} className={styles.historyLink}>
            <ClipboardList size={17} />
            Histórico
          </Link>
        )}
      />

      <section className={styles.metricsGrid} aria-label="Filtrar chamados por situação">
        <button type="button" aria-pressed={selectedGroup === 'ATIVOS'} onClick={() => selectGroup('ATIVOS')} className={`${styles.metricCard} ${selectedGroup === 'ATIVOS' ? styles.metricCardSelected : ''}`}>
          <span className={`${styles.metricIcon} ${styles.metricIconBlue}`}><ClipboardList size={18} /></span>
          <div>
            <span className={styles.metricLabel}>Chamados ativos</span>
            <strong className={styles.metricValue}>{activeTickets.length}</strong>
          </div>
        </button>
        <button type="button" aria-pressed={selectedGroup === 'NOVO'} onClick={() => selectGroup('NOVO')} className={`${styles.metricCard} ${selectedGroup === 'NOVO' ? styles.metricCardSelected : ''}`}>
          <span className={`${styles.metricIcon} ${styles.metricIconAmber}`}><Sparkles size={18} /></span>
          <div>
            <span className={styles.metricLabel}>Novos</span>
            <strong className={styles.metricValue}>{newTicketsCount}</strong>
          </div>
        </button>
        <button type="button" aria-pressed={selectedGroup === 'EM_ANDAMENTO'} onClick={() => selectGroup('EM_ANDAMENTO')} className={`${styles.metricCard} ${selectedGroup === 'EM_ANDAMENTO' ? styles.metricCardSelected : ''}`}>
          <span className={`${styles.metricIcon} ${styles.metricIconGreen}`}><Activity size={18} /></span>
          <div>
            <span className={styles.metricLabel}>Em andamento</span>
            <strong className={styles.metricValue}>{inProgressCount}</strong>
          </div>
        </button>
        <button type="button" aria-pressed={selectedGroup === 'PAUSADO'} onClick={() => selectGroup('PAUSADO')} className={`${styles.metricCard} ${selectedGroup === 'PAUSADO' ? styles.metricCardSelected : ''}`}>
          <span className={`${styles.metricIcon} ${styles.metricIconAmber}`}><Pause size={18} /></span>
          <div>
            <span className={styles.metricLabel}>Pausados</span>
            <strong className={styles.metricValue}>{pausedCount}</strong>
          </div>
        </button>
        <button type="button" aria-pressed={selectedGroup === 'FINALIZADOS'} onClick={() => selectGroup('FINALIZADOS')} className={`${styles.metricCard} ${selectedGroup === 'FINALIZADOS' ? styles.metricCardSelected : ''}`}>
          <span className={`${styles.metricIcon} ${styles.metricIconGreen}`}><CheckCircle size={18} /></span>
          <span>
            <span className={styles.metricLabel}>Finalizados</span>
            <strong className={styles.metricValue}>{finalizedCount}</strong>
          </span>
        </button>
        <button type="button" aria-pressed={selectedGroup === 'CANCELADOS'} onClick={() => selectGroup('CANCELADOS')} className={`${styles.metricCard} ${selectedGroup === 'CANCELADOS' ? styles.metricCardSelected : ''}`}>
          <span className={`${styles.metricIcon} ${styles.metricIconAmber}`}><XCircle size={18} /></span>
          <span>
            <span className={styles.metricLabel}>Cancelados</span>
            <strong className={styles.metricValue}>{canceledCount}</strong>
          </span>
        </button>
      </section>

      {userId && <ResumoFinanceiro userId={userId} />}

      {userId && (
        <UnassignedTicketsFeed
          onAccepted={(ticket) => {
            setTickets((current) => [ticket, ...current.filter((item) => item.id !== ticket.id)]);
          }}
        />
      )}

      <section className={styles.listSection} id="ticket-list" aria-labelledby="active-tickets-title">
        <div className={styles.sectionHeader}>
          <div>
            <h3 id="active-tickets-title" className={styles.sectionTitle}>{groupCopy[selectedGroup].title}</h3>
            <p className={styles.sectionSubtitle}>{groupCopy[selectedGroup].subtitle}</p>
          </div>
          <span className={styles.resultCount}>{filteredTickets.length}</span>
        </div>

      <div className={styles.filtersContainer} aria-label="Filtros dos chamados">
        <div className={styles.searchWrapper}>
          <Search size={18} className={styles.searchIcon} />
          <input
            type="text"
            placeholder="Buscar chamado..."
            aria-label="Buscar chamado por cliente, endereço ou protocolo"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className={styles.searchInput}
          />
        </div>
        <div>
          <select
            value={clientFilter}
            onChange={e => setClientFilter(e.target.value)}
            className={styles.filterSelect}
            aria-label="Filtrar chamados por cliente"
          >
            <option value="">Todos os Clientes</option>
            <option value="Bacio di Latte">Bacio di Latte</option>
            <option value="Ofner">Ofner</option>
            <option value="KFC Brasil">KFC Brasil</option>
            <option value="Burger King">Burger King</option>
            <option value="Pizza Hut">Pizza Hut</option>
          </select>
        </div>
        <div>
          <input
            type="date"
            value={dateFilter}
            onChange={e => setDateFilter(e.target.value)}
            className={styles.dateInput}
            aria-label="Filtrar chamados pela data de abertura"
          />
        </div>
      </div>

      {filteredTickets.length === 0 ? (
        <div className={styles.emptyState}>
          <span className={styles.emptyStateIcon}><CheckCircle size={25} /></span>
          <h3 className={styles.emptyStateTitle}>{tickets.length ? 'Nenhum chamado encontrado' : selectedGroup === 'FINALIZADOS' ? 'Nenhum chamado finalizado' : selectedGroup === 'CANCELADOS' ? 'Nenhum chamado cancelado' : 'Tudo em dia!'}</h3>
          <p className={styles.emptyStateDesc}>
            {tickets.length
              ? 'Tente ajustar a busca ou os filtros selecionados.'
              : 'Você não tem serviços pendentes no momento.'}
          </p>
          {!tickets.length && selectedGroup !== 'FINALIZADOS' && (
            <Link href={`/${lang}/tecnico/historico`} className={styles.emptyHistoryLink}>
              Consultar chamados finalizados
            </Link>
          )}
        </div>
      ) : (
        <div className={styles.ticketsList}>
          {filteredTickets.map(ticket => {
            const endereco = getTicketAddress(ticket);
            return (
              <article key={ticket.id} className={styles.ticketCard}>
                <div className={styles.ticketHeader}>
                  <div className={styles.ticketIdentity}>
                    <strong className={styles.ticketClient}>{ticket.cliente}</strong>
                    <span className={styles.ticketProtocol}>OS #{ticket.protocolo_origem}</span>
                  </div>
                  <span className={`${styles.statusBadge} ${closedStatuses.includes(ticket.status) ? styles.statusDone : ticket.status === 'EM_ANDAMENTO' ? styles.statusInProgress : styles.statusNew}`}>
                    {ticket.status === 'PAUSADO' ? 'Pausado' : ticket.status === 'EM_ANDAMENTO' ? 'Em andamento' : ticket.status === 'NOVO' ? 'Novo' : ticket.status === 'FECHADO' ? 'Encerrado' : ticket.status === 'CANCELADO' ? 'Cancelado' : finalizedStatuses.includes(ticket.status) ? 'Finalizado' : ticket.status}
                  </span>
                </div>
                <h3 className={styles.ticketTitle}>
                  {ticket.titulo}
                </h3>
                {finalizedStatuses.includes(ticket.status) && ticket.resolucao?.descricaoServicos && (
                  <p className={styles.resolutionPreview}>{ticket.resolucao.descricaoServicos}</p>
                )}

                <div className={styles.ticketDetails}>
                  <button
                    type="button"
                    onClick={() => handleNavigate(endereco)}
                    disabled={!endereco}
                    className={endereco ? styles.addressLink : styles.addressUnavailable}
                  >
                    <MapPin size={16} className={styles.addressIcon} />
                    <span>{endereco || 'Endereço não informado'}</span>
                  </button>
                  <span className={styles.priorityDetail}>
                    <Clock size={14} /> Prioridade: {ticket.prioridade || 'Normal'}
                  </span>
                </div>

                <Link
                  href={`/${lang}/tecnico/os/?ticket_id=${ticket.id}`}
                  className={styles.actionButton}>
                  <FileText size={18} /> Abrir ordem de serviço
                </Link>
                {!closedStatuses.includes(ticket.status) && (
                  <>
                    {cancellationStatusByTicket[ticket.id] === 'PENDENTE' ? (
                      <p className={styles.cancellationPendingNotice} role="status">
                        <XCircle size={17} /> Solicitação de cancelamento aguardando aprovação do analista.
                      </p>
                    ) : (
                      <button
                        type="button"
                        className={styles.cancellationActionButton}
                        aria-expanded={cancellationFormTicketId === ticket.id}
                        onClick={() => {
                          setCancellationError(null);
                          if (cancellationFormTicketId !== ticket.id) {
                            setCancellationReason('');
                            setCancellationDetails('');
                          }
                          setCancellationFormTicketId((current) => current === ticket.id ? null : ticket.id);
                        }}
                      >
                        <XCircle size={17} /> Solicitar cancelamento
                      </button>
                    )}
                    {cancellationFormTicketId === ticket.id && (
                      <form
                        className={styles.cancellationRequestForm}
                        onSubmit={(event) => {
                          event.preventDefault();
                          void submitCancellationRequest(ticket.id);
                        }}
                      >
                        <label>
                          Motivo padrão
                          <select required value={cancellationReason} onChange={(event) => setCancellationReason(event.target.value)}>
                            <option value="">Selecione o motivo</option>
                            {cancellationReasons.map((reason) => <option key={reason.value} value={reason.value}>{reason.label}</option>)}
                          </select>
                        </label>
                        <label>
                          Motivo manual
                          <textarea
                            required
                            minLength={10}
                            maxLength={2000}
                            rows={3}
                            value={cancellationDetails}
                            onChange={(event) => setCancellationDetails(event.target.value)}
                            placeholder="Descreva o motivo (mínimo de 10 caracteres)."
                          />
                        </label>
                        {cancellationError && <p className={styles.cancellationFormError} role="alert">{cancellationError}</p>}
                        <button type="submit" className={styles.submitCancellationButton} disabled={cancellationSubmitting || !cancellationReason || cancellationDetails.trim().length < 10}>
                          {cancellationSubmitting ? 'Enviando...' : 'Enviar para aprovação'}
                        </button>
                      </form>
                    )}
                  </>
                )}
              </article>
            );
          })}
        </div>
      )}
      </section>
    </div>
  );
}
