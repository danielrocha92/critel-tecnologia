import { NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { cancellationReasons } from '@/lib/tickets/cancellation';

const CLOSED_STATUSES = ['RESOLVIDO', 'FECHADO', 'FINALIZADO', 'CONCLUIDO', 'CANCELADO'];
const REVIEWER_ROLES = new Set(['ANALISTA', 'ADMIN', 'SUPER_ADMIN']);

async function getClients() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anonKey || !serviceRoleKey) throw new Error('Configuração do Supabase incompleta.');

  const cookieStore = await cookies();
  const session = createServerClient(url, anonKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (values) => values.forEach(({ name, value, options }) => cookieStore.set({ name, value, ...options })),
    },
  });
  const admin = createSupabaseClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  return { session, admin };
}

export async function GET(request: Request) {
  try {
    const { session, admin } = await getClients();
    const { data: { user }, error: authError } = await session.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: 'Sessão expirada. Entre novamente.' }, { status: 401 });

    const { data: profileData, error: profileError } = await admin.from('perfis')
      .select('id, cargo, status, nome')
      .eq('user_id', user.id)
      .maybeSingle();
    if (profileError) throw profileError;
    const profile = profileData?.status === 'ATIVO' ? profileData : null;
    if (!profile) return NextResponse.json({ error: 'Perfil ativo não encontrado.' }, { status: 403 });

    const params = new URL(request.url).searchParams;
    const ticketId = params.get('ticket_id');
    const requestStatus = params.get('status');
    let query = admin.from('ticket_cancellation_requests')
      .select('id, ticket_id, requested_by, reason_code, reason_detail, status, requested_at, reviewed_by, reviewed_at, review_note')
      .order('requested_at', { ascending: false });
    if (['PENDENTE', 'APROVADO', 'REJEITADO'].includes(requestStatus || '')) {
      query = query.eq('status', requestStatus);
    }

    if (ticketId) {
      const { data: ticket, error: ticketError } = await admin.from('tickets')
        .select('id, tecnico_id, protocolo_origem')
        .eq('id', ticketId)
        .like('protocolo_origem', 'OS-%')
        .maybeSingle();
      if (ticketError) throw ticketError;
      if (!ticket) return NextResponse.json({ error: 'Ordem de serviço não encontrada.' }, { status: 404 });

      const role = profile.cargo?.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toUpperCase();
      const isAssignedTechnician = role === 'TECNICO' && (ticket.tecnico_id === user.id || ticket.tecnico_id === profile.id);
      if (!isAssignedTechnician && !REVIEWER_ROLES.has(role)) {
        return NextResponse.json({ error: 'Você não tem acesso às solicitações deste chamado.' }, { status: 403 });
      }
      query = query.eq('ticket_id', ticketId);
      const { data, error } = await query.limit(50);
      if (error) throw error;
      return NextResponse.json({
        requests: data || [],
        can_request: isAssignedTechnician,
      });
    }

    const role = profile.cargo?.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toUpperCase();
    if (!REVIEWER_ROLES.has(role)) {
      return NextResponse.json({ error: 'Somente analistas e administradores podem consultar o relatório.' }, { status: 403 });
    }

    const { data: requests, error: requestsError } = await query.limit(500);
    if (requestsError) throw requestsError;
    const rows = requests || [];
    const ticketIds = [...new Set(rows.map((item) => item.ticket_id))];
    const userIds = [...new Set(rows.flatMap((item) => [item.requested_by, item.reviewed_by]).filter((id): id is string => Boolean(id)))];
    const [ticketsResult, profilesResult] = await Promise.all([
      ticketIds.length
        ? admin.from('tickets').select('id, protocolo_origem, titulo, cliente').in('id', ticketIds)
        : Promise.resolve({ data: [], error: null }),
      userIds.length
        ? admin.from('perfis').select('user_id, nome').in('user_id', userIds)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (ticketsResult.error) throw ticketsResult.error;
    if (profilesResult.error) throw profilesResult.error;

    const ticketsById = new Map((ticketsResult.data || []).map((ticket) => [ticket.id, ticket]));
    const profilesByUserId = new Map((profilesResult.data || []).map((item) => [item.user_id, item.nome]));
    return NextResponse.json({
      requests: rows.map((item) => ({
        ...item,
        protocolo_origem: ticketsById.get(item.ticket_id)?.protocolo_origem || null,
        titulo: ticketsById.get(item.ticket_id)?.titulo || null,
        cliente: ticketsById.get(item.ticket_id)?.cliente || null,
        requested_by_name: profilesByUserId.get(item.requested_by) || 'Usuário',
        reviewed_by_name: item.reviewed_by ? profilesByUserId.get(item.reviewed_by) || 'Usuário' : null,
      })),
    });
  } catch (error) {
    console.error('Erro ao consultar solicitações de cancelamento:', error);
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Não foi possível consultar os cancelamentos.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { session, admin } = await getClients();
    const { data: { user }, error: authError } = await session.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: 'Sessão expirada. Entre novamente.' }, { status: 401 });

    const body = await request.json().catch(() => null) as {
      ticket_id?: unknown;
      reason_code?: unknown;
      reason_detail?: unknown;
    } | null;
    if (!body || typeof body.ticket_id !== 'string' || typeof body.reason_code !== 'string' || typeof body.reason_detail !== 'string') {
      return NextResponse.json({ error: 'Preencha o chamado, o motivo padrão e os detalhes da solicitação.' }, { status: 400 });
    }
    if (!cancellationReasons.some((reason) => reason.value === body.reason_code)) {
      return NextResponse.json({ error: 'Selecione um motivo padrão válido.' }, { status: 400 });
    }
    const reasonDetail = body.reason_detail.trim();
    if (reasonDetail.length < 10 || reasonDetail.length > 2000) {
      return NextResponse.json({ error: 'Descreva o motivo com pelo menos 10 e no máximo 2.000 caracteres.' }, { status: 400 });
    }

    const { data: profileData, error: profileError } = await admin.from('perfis')
      .select('id, cargo, status')
      .eq('user_id', user.id)
      .maybeSingle();
    if (profileError) throw profileError;
    const profile = profileData?.status === 'ATIVO' ? profileData : null;
    const role = profile?.cargo?.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toUpperCase();
    if (!profile || role !== 'TECNICO') return NextResponse.json({ error: 'Somente técnicos ativos podem solicitar o cancelamento.' }, { status: 403 });

    const { data: ticket, error: ticketError } = await admin.from('tickets')
      .select('id, status, tecnico_id, protocolo_origem')
      .eq('id', body.ticket_id)
      .like('protocolo_origem', 'OS-%')
      .maybeSingle();
    if (ticketError) throw ticketError;
    if (!ticket) return NextResponse.json({ error: 'Ordem de serviço não encontrada.' }, { status: 404 });
    if (ticket.tecnico_id !== user.id && ticket.tecnico_id !== profile.id) {
      return NextResponse.json({ error: 'Esta ordem de serviço não está atribuída a você.' }, { status: 403 });
    }
    if (CLOSED_STATUSES.includes(ticket.status || '')) {
      return NextResponse.json({ error: 'Chamados encerrados não aceitam solicitação de cancelamento.' }, { status: 409 });
    }

    const { data: cancellationRequest, error: insertError } = await admin.from('ticket_cancellation_requests')
      .insert({
        ticket_id: ticket.id,
        requested_by: user.id,
        reason_code: body.reason_code,
        reason_detail: reasonDetail,
      })
      .select('id, ticket_id, requested_by, reason_code, reason_detail, status, requested_at, reviewed_by, reviewed_at, review_note')
      .single();
    if (insertError?.code === '23505') {
      return NextResponse.json({ error: 'Já existe uma solicitação de cancelamento aguardando análise.' }, { status: 409 });
    }
    if (insertError) throw insertError;

    return NextResponse.json({ success: true, request: cancellationRequest }, { status: 201 });
  } catch (error) {
    console.error('Erro ao solicitar cancelamento do chamado:', error);
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Não foi possível solicitar o cancelamento.' }, { status: 500 });
  }
}
