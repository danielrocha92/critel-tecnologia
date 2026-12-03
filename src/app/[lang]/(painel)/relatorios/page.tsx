'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { TrendingUp, Users, Clock, CalendarDays, Activity } from 'lucide-react';
import { getCancellationReasonLabel, type TicketCancellationRequest } from '@/lib/tickets/cancellation';
import styles from './relatorios.module.css';

export default function RelatoriosPage() {
  const pathname = usePathname();
  const lang = pathname.split('/')[1] || 'pt';
  const [cancellationRequests, setCancellationRequests] = useState<TicketCancellationRequest[]>([]);
  const [cancellationLoading, setCancellationLoading] = useState(true);
  const [cancellationError, setCancellationError] = useState<string | null>(null);
  const kpis = [
    { title: 'Chamados no Mês', value: '1,248', trend: '+12%', colorClass: styles.kpiBgBlue, icon: Activity },
    { title: 'Tempo Médio de Resposta', value: '15 min', trend: '-2 min', colorClass: styles.kpiBgGreen, icon: Clock },
    { title: 'Ordens de Serviço (Campo)', value: '142', trend: '+5%', colorClass: styles.kpiBgOrange, icon: Users },
    { title: 'Taxa de SLA Cumprido', value: '98.5%', trend: '+0.5%', colorClass: styles.kpiBgPurple, icon: TrendingUp },
  ];

  useEffect(() => {
    let active = true;
    const loadCancellationReport = async () => {
      try {
        const response = await fetch('/api/tickets/cancelamentos');
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Não foi possível carregar o relatório de cancelamentos.');
        if (active) {
          setCancellationRequests((result.requests || []) as TicketCancellationRequest[]);
          setCancellationError(null);
        }
      } catch (error) {
        if (active) setCancellationError(error instanceof Error ? error.message : 'Não foi possível carregar o relatório de cancelamentos.');
      } finally {
        if (active) setCancellationLoading(false);
      }
    };
    void loadCancellationReport();
    return () => { active = false; };
  }, []);

  return (
    <div className={styles.pageContainer}>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Acompanhamento CRM</h1>
          <p className={styles.subtitle}>Métricas, performance da equipe e saúde dos clientes</p>
        </div>
        <div className={styles.actions}>
          <button className={styles.btnDate}>
            <CalendarDays size={18} /> Últimos 30 Dias
          </button>
          <button className={styles.btnExport}>
            Exportar PDF
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className={styles.kpiGrid}>
        {kpis.map((kpi, i) => (
          <div key={i} className={styles.kpiCard}>
            <div className={styles.kpiHeader}>
              <span className={styles.kpiTitle}>{kpi.title}</span>
              <div 
                className={`${styles.kpiIconWrapper} ${kpi.colorClass}`} 
              >
                <kpi.icon size={20} />
              </div>
            </div>
            <div className={styles.kpiValues}>
              <span className={styles.kpiValue}>{kpi.value}</span>
              <span 
                className={`${styles.kpiTrend} ${kpi.trend.startsWith('+') ? styles.trendUp : kpi.trend.startsWith('-') ? styles.trendUp : styles.trendDown}`} 
              >
                {kpi.trend}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Gráficos Mockados */}
      <div className={styles.chartsGrid}>
        <div className={styles.chartCard}>
          <h3 className={styles.chartTitle}>Volume de Chamados por Cliente</h3>
          <div className={styles.barChartArea}>
            {/* Barras Mockadas */}
            {[
              { label: 'Bacio', heightClass: styles.barTall, colorClass: styles.bgBlue },
              { label: 'Burger K.', heightClass: styles.barHigh, colorClass: styles.bgBlueLight },
              { label: 'Ofner', heightClass: styles.barLow, colorClass: styles.bgBlueLighter },
              { label: 'KFC', heightClass: styles.barMedium, colorClass: styles.bgBlueLightest },
            ].map((bar, i) => (
              <div key={i} className={styles.barColumn}>
                <div className={`${styles.bar} ${bar.heightClass} ${bar.colorClass}`} />
                <span className={styles.barLabel}>{bar.label}</span>
              </div>
            ))}
          </div>
        </div>

        <div className={styles.chartCard}>
          <h3 className={styles.chartTitle}>Categorias Mais Frequentes</h3>
          <div className={styles.categoryList}>
            <div className={styles.categoryItem}>
              <div className={`${styles.categoryDot} ${styles.bgBlue}`} />
              <div className={styles.categoryName}>Hardware / PDV</div>
              <div className={styles.categoryPercent}>45%</div>
            </div>
            <div className={styles.categoryItem}>
              <div className={`${styles.categoryDot} ${styles.bgGreen}`} />
              <div className={styles.categoryName}>Redes e Conectividade</div>
              <div className={styles.categoryPercent}>30%</div>
            </div>
            <div className={styles.categoryItem}>
              <div className={`${styles.categoryDot} ${styles.bgOrange}`} />
              <div className={styles.categoryName}>Cartão Vexpenses</div>
              <div className={styles.categoryPercent}>15%</div>
            </div>
            <div className={styles.categoryItem}>
              <div className={`${styles.categoryDot} ${styles.bgPurple}`} />
              <div className={styles.categoryName}>Outros</div>
              <div className={styles.categoryPercent}>10%</div>
            </div>
          </div>
        </div>
      </div>

      <section className={styles.cancellationReport} aria-labelledby="cancellation-report-title">
        <div className={styles.cancellationReportHeader}>
          <div>
            <h2 id="cancellation-report-title">Controle de solicitações de cancelamento</h2>
            <p>Histórico de motivos enviados pelos técnicos e decisões dos analistas.</p>
          </div>
          <strong>{cancellationRequests.length} registro(s)</strong>
        </div>
        {cancellationError ? (
          <p className={styles.cancellationReportMessage} role="alert">{cancellationError}</p>
        ) : cancellationLoading ? (
          <p className={styles.cancellationReportMessage} role="status">Carregando solicitações...</p>
        ) : cancellationRequests.length === 0 ? (
          <p className={styles.cancellationReportMessage}>Nenhuma solicitação de cancelamento registrada.</p>
        ) : (
          <div className={styles.cancellationReportTableWrap}>
            <table className={styles.cancellationReportTable}>
              <thead>
                <tr>
                  <th>Protocolo / chamado</th>
                  <th>Cliente e solicitação</th>
                  <th>Motivo solicitado</th>
                  <th>Solicitante / data</th>
                  <th>Decisão</th>
                  <th>Análise / data</th>
                </tr>
              </thead>
              <tbody>
                {cancellationRequests.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <Link href={`/${lang}/os/${encodeURIComponent(item.ticket_id)}`}>
                        {item.protocolo_origem || `#${item.ticket_id.slice(0, 8)}`}
                      </Link>
                    </td>
                    <td>{item.cliente || '—'}<small>{item.titulo || 'Chamado sem título'}</small></td>
                    <td><strong>{getCancellationReasonLabel(item.reason_code)}</strong><small>{item.reason_detail}</small></td>
                    <td>{item.requested_by_name || 'Técnico'}<small>{new Date(item.requested_at).toLocaleString('pt-BR')}</small></td>
                    <td><span className={`${styles.cancellationStatus} ${item.status === 'APROVADO' ? styles.cancellationStatusApproved : item.status === 'REJEITADO' ? styles.cancellationStatusRejected : styles.cancellationStatusPending}`}>{item.status}</span></td>
                    <td>{item.reviewed_by_name || (item.status === 'PENDENTE' ? 'Aguardando análise' : '—')}<small>{item.reviewed_at ? new Date(item.reviewed_at).toLocaleString('pt-BR') : item.review_note || ''}</small>{item.reviewed_at && item.review_note && <small>{item.review_note}</small>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
