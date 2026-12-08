import { NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { registerTicketOperationalError } from '@/lib/tickets/operationalErrors';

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
        setAll: (values) => values.forEach(({ name, value, options }) => cookieStore.set(name, value, options)),
      },
    });
    const { data: { user }, error: authError } = await session.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: 'Sessão expirada. Entre novamente.' }, { status: 401 });

    const body = await request.json();
    if (typeof body.ticket_id !== 'string' || !body.ticket_id.trim()) {
      return NextResponse.json({ error: 'Chamado inválido.' }, { status: 400 });
    }
    if (typeof body.action !== 'string' || typeof body.message !== 'string') {
      return NextResponse.json({ error: 'Dados do erro inválidos.' }, { status: 400 });
    }

    const admin = createClient(url, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const [{ data: profile }, { data: ticket }] = await Promise.all([
      admin.from('perfis').select('id,cargo,status').eq('user_id', user.id).maybeSingle(),
      admin.from('tickets').select('id,status,tecnico_id').eq('id', body.ticket_id).maybeSingle(),
    ]);
    if (!profile || profile.status !== 'ATIVO') return NextResponse.json({ error: 'Usuário sem perfil ativo.' }, { status: 403 });
    if (!ticket) return NextResponse.json({ error: 'Chamado não encontrado.' }, { status: 404 });

    const role = profile.cargo?.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toUpperCase();
    const isAnalyst = ['ANALISTA', 'ADMIN', 'SUPER_ADMIN'].includes(role || '');
    const isAssignedTechnician = ticket.tecnico_id === user.id || ticket.tecnico_id === profile.id;
    if (!isAnalyst && !isAssignedTechnician) {
      return NextResponse.json({ error: 'Você não participa deste chamado.' }, { status: 403 });
    }

    await registerTicketOperationalError({
      ticketId: ticket.id,
      userId: user.id,
      action: body.action,
      message: body.message,
      technicalDetails: typeof body.details === 'string' ? body.details : undefined,
      currentStatus: ticket.status,
      language: body.language === 'en' || body.language === 'es' ? body.language : 'pt',
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Erro ao registrar erro operacional:', error);
    return NextResponse.json({ error: 'Não foi possível registrar o erro.' }, { status: 500 });
  }
}
