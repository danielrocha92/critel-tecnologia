import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Search, Eye, Filter } from 'lucide-react';
import { SkeletonRow } from './SkeletonTicket';
import styles from '../../app/[lang]/(painel)/atendimento/atendimento.module.css';
import { ITicket, IPerfil } from '../../types/ticket';

interface DashboardTicketsProps {
  tickets: ITicket[];
  perfis: IPerfil[];
  operadorAtual: IPerfil | null;
  searchTerm: string;
  setSearchTerm: (term: string) => void;
  activeFilter?: string;
  isMeus?: boolean;
  onSelectTicket: (ticket: ITicket) => void;
  loading?: boolean;
  hasMoreTickets: boolean;
  loadingMoreTickets: boolean;
  onLoadMoreTickets: () => void;
}

export function DashboardTickets({ tickets, perfis, operadorAtual, searchTerm, setSearchTerm, activeFilter = 'todos', isMeus = false, onSelectTicket, loading, hasMoreTickets, loadingMoreTickets, onLoadMoreTickets }: DashboardTicketsProps) {
  const safeDate = (value?: string | number | Date | null) => {
    if (value === undefined || value === null || value === '') return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  };

  const [openSections, setOpenSections] = useState({
    reminder: true,
    escalated: true,
    new: true,
    my: true,
    departments: true
  });

  // Limite de itens por seção
  const [limits, setLimits] = useState<Record<string, number>>({
    escalated: 50,
    new: 50,
    my: 50
  });

  const toggleSection = (section: keyof typeof openSections) => {
    setOpenSections(prev => ({ ...prev, [section]: !prev[section] }));
  };

  const loadMore = (section: string) => {
    setLimits(prev => ({ ...prev, [section]: (prev[section] || 50) + 50 }));
  };

  const renderBadge = (priority?: string) => {
    const p = String(priority ?? '').toLowerCase();
    if (p === 'alta' || p === '1' || p === 'urgente') return <span className={styles.badgePrioHigh}>Alta</span>;
    if (p === 'media' || p === '2' || p === 'normal') return <span className={styles.badgePrioMedium}>Média</span>;
    if (p === 'baixa' || p === '3' || p === 'low') return <span className={styles.badgePrioLow}>Baixa</span>;
    return <span className={styles.badgePrioLow}>Normal</span>;
  };

  const searchedTickets = tickets.filter(t => {
    const termo = searchTerm.toLowerCase();
    if (!termo) return true;
    return (
      String(t.titulo || '').toLowerCase().includes(termo) ||
      String(t.cliente || '').toLowerCase().includes(termo) ||
      String(t.protocolo_origem || '').toLowerCase().includes(termo)
    );
  });

  let filteredTickets = searchedTickets;

  if (isMeus && operadorAtual) {
    filteredTickets = filteredTickets.filter(t => String(t.analista_id) === String(operadorAtual.id) || String(t.analista_id) === String(operadorAtual.user_id) || String(t.tecnico_id) === String(operadorAtual.id) || String(t.tecnico_id) === String(operadorAtual.user_id));
  } else if (isMeus && !operadorAtual) {
    // Prevent showing all tickets before operator is loaded
    filteredTickets = [];
  }

  if (activeFilter === 'abertos') {
    filteredTickets = filteredTickets.filter(t => !['FECHADO', 'RESOLVIDO', 'FINALIZADO', 'CONCLUIDO', 'CANCELADO'].includes(t.status));
  } else if (activeFilter === 'finalizados') {
    filteredTickets = filteredTickets.filter(t => ['FECHADO', 'RESOLVIDO', 'FINALIZADO', 'CONCLUIDO'].includes(t.status));
  } else if (activeFilter === 'cancelados') {
    filteredTickets = filteredTickets.filter(t => t.status === 'CANCELADO');
  }

  let title = 'Chamados';
  if (isMeus) {
    if (activeFilter === 'todos') title = 'Meus Chamados (Todos)';
    else if (activeFilter === 'abertos') title = 'Meus Chamados (Abertos)';
    else if (activeFilter === 'finalizados') title = 'Meus Chamados (Finalizados)';
  } else {
    if (activeFilter === 'todos') title = 'Todos os Chamados';
    else if (activeFilter === 'abertos') title = 'Todos os Chamados Abertos';
    else if (activeFilter === 'finalizados') title = 'Todos os Chamados Finalizados';
    else if (activeFilter === 'cancelados') title = 'Todos os Chamados Cancelados';
  }

  const renderTable = (data: ITicket[], sectionTitle: string, sectionKey: keyof typeof openSections) => {
    const isOpen = openSections[sectionKey];
    const visibleLimit = limits[sectionKey] || 50;
    const hasMoreLoaded = data.length > visibleLimit;

    return (
      <div className={styles.accordionContainer}>
        <div className={styles.accordionHeader} onClick={() => toggleSection(sectionKey)}>
          {isOpen ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
          <h3>{sectionTitle} ({data.length} Registros)</h3>
          <div className={styles.accordionActions}>
            <Filter size={16} />
          </div>
        </div>

        {isOpen && (
          <div className={styles.accordionContent}>
            {data.length === 0 ? (
              <div className={styles.textCenterGray}>Nenhum ticket encontrado.</div>
            ) : (
              <table className={styles.otrsTable}>
                <thead>
                  <tr>
                    <th>Protocolo</th>
                    <th>Título</th>
                    <th>Departamento</th>
                    <th>Prioridade</th>
                    <th>Status</th>
                    <th>Cliente</th>
                    <th>Data/Hora</th>
                    <th>Última Situação</th>
                    <th>Atendente</th>
                    <th>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    Array.from({ length: 10 }).map((_, i) => <SkeletonRow key={i} />)
                  ) : (
                    data.slice(0, limits[sectionKey] || 50).map(ticket => (
                      <tr key={ticket.id} onClick={() => onSelectTicket(ticket)}>
                        <td>#{ticket.protocolo_origem || ticket.id?.slice(0, 8) || 'N/A'}</td>
                        <td className={styles.textMedium}>{ticket.titulo}</td>
                        <td>{ticket.departamento || '-'}</td>
                        <td>{renderBadge(ticket.prioridade)}</td>
                        <td>{ticket.status}</td>
                        <td>{ticket.cliente}</td>
                        <td className={styles.textSmallDate}>
                          {safeDate(ticket.criado_em)?.toLocaleDateString() || '-'}<br/>
                          {safeDate(ticket.criado_em)?.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) || ''}
                        </td>
                        <td className={styles.textSmallDate}>
                          {safeDate(ticket.atualizado_em)?.toLocaleDateString() || '-'}<br/>
                          {safeDate(ticket.atualizado_em)?.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) || ''}
                        </td>
                        <td className={styles.textGray}>
                          {(ticket.analista_id || ticket.tecnico_id)
                            ? (perfis?.find(p => String(p.id) === String(ticket.analista_id || ticket.tecnico_id) || String(p.user_id) === String(ticket.analista_id || ticket.tecnico_id))?.nome || 'Alocado')
                            : 'Sem Atendente'}
                        </td>
                        <td>
                          <button className={styles.iconBtn}><Eye size={16} /></button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {/* Load More Button */}
            {(hasMoreLoaded || hasMoreTickets) && (
              <div className={styles.loadMoreContainer}>
                <button
                  type="button"
                  disabled={loadingMoreTickets}
                  onClick={() => {
                    if (hasMoreLoaded) loadMore(sectionKey);
                    else onLoadMoreTickets();
                  }}
                  className={styles.btnLoadMore}
                >
                  {loadingMoreTickets ? 'Carregando...' : hasMoreLoaded ? 'Carregar Mais 50' : 'Carregar mais solicitações'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };




  return (
    <div className={styles.dashboardWrapper}>
      <div className={styles.dashboardToolbar}>
        <div className={styles.searchBox}>
          <Search size={16} />
          <input
            type="text"
            aria-label="Buscar chamados"
            placeholder="Buscar chamado..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
      </div>

      <div className={styles.dashboardSections}>
        {renderTable(filteredTickets, title, 'my')}
      </div>
    </div>
  );
}
