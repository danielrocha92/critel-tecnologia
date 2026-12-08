import { NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';

const REVIEWER_ROLES = new Set(['ANALISTA', 'ADMIN', 'SUPER_ADMIN']);

export async function POST(request: Request) {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !anonKey || !serviceRoleKey) {
      return NextResponse.json({ error: 'Configuração do Supabase incompleta.' }, { status: 500 });
    }

    const cookieStore = await cookies();
    const session = createServerClient(url, anonKey, {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (values) => values.forEach(({ name, value, options }) => cookieStore.set({ name, value, ...options })),
      },
    });
    const { data: { user }, error: authError } = await session.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: 'Sessão expirada. Entre novamente.' }, { status: 401 });

    const admin = createSupabaseClient(url, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: profile, error: profileError } = await admin.from('perfis')
      .select('nome,cargo,status')
      .eq('user_id', user.id)
      .maybeSingle();
    if (profileError) throw profileError;
    const role = profile?.cargo.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toUpperCase();
    if (!profile || profile.status !== 'ATIVO' || !REVIEWER_ROLES.has(role || '')) {
      return NextResponse.json({ error: 'Somente analistas e administradores ativos podem analisar solicitações.' }, { status: 403 });
    }

    const body = await request.json().catch(() => null) as {
      request_id?: unknown;
      decision?: unknown;
      review_note?: unknown;
    } | null;
    if (
      !body ||
      typeof body.request_id !== 'string' ||
      (body.decision !== 'APROVADO' && body.decision !== 'REJEITADO') ||
      (body.review_note !== undefined && typeof body.review_note !== 'string')
    ) {
      return NextResponse.json({ error: 'Informe uma solicitação e uma decisão válida.' }, { status: 400 });
    }
    const reviewNote = typeof body.review_note === 'string' ? body.review_note.trim() : '';
    if (body.decision === 'REJEITADO' && reviewNote.length < 5) {
      return NextResponse.json({ error: 'Informe o motivo da rejeição com pelo menos 5 caracteres.' }, { status: 400 });
    }
    if (reviewNote.length > 2000) {
      return NextResponse.json({ error: 'O comentário da análise deve ter no máximo 2.000 caracteres.' }, { status: 400 });
    }

    const { data, error } = await admin.rpc('review_ticket_cancellation_request', {
      p_request_id: body.request_id,
      p_reviewer_id: user.id,
      p_decision: body.decision,
      p_review_note: reviewNote || null,
    });
    if (error) {
      const conflictMessages = ['já foi analisada', 'não pode ser cancelado', 'não existe'];
      if (conflictMessages.some((message) => error.message.toLocaleLowerCase('pt-BR').includes(message))) {
        return NextResponse.json({ error: error.message }, { status: 409 });
      }
      throw error;
    }
    const result = data?.[0] as { ticket_id?: string } | undefined;
    if (result?.ticket_id) {
      const { data: latestTransition } = await admin
        .from('ticket_transitions')
        .select('id')
        .eq('ticket_id', result.ticket_id)
        .in('to_status', ['CANCELADO', 'CANCELAMENTO'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (latestTransition?.id) {
        await admin.from('ticket_transitions').update({
          changed_by_name: profile?.nome?.trim() || 'Usuário responsável',
          changed_by_role: role || 'ANALISTA',
          reason: `Solicitação de cancelamento ${body.decision === 'APROVADO' ? 'aprovada' : 'rejeitada'} por ${profile?.nome?.trim() || 'analista responsável'} (${role || 'ANALISTA'})${reviewNote ? `: ${reviewNote}` : '.'}`,
        }).eq('id', latestTransition.id);
      }
    }

    return NextResponse.json({ success: true, result });
  } catch (error) {
    console.error('Erro ao analisar solicitação de cancelamento:', error);
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Não foi possível analisar a solicitação.' }, { status: 500 });
  }
}
