import { NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';

export async function PATCH(request: Request) {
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
    if (typeof body.permitir_midia_analista !== 'boolean') {
      return NextResponse.json({ error: 'Preferência inválida.' }, { status: 400 });
    }

    const admin = createClient(url, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: profile, error: profileError } = await admin
      .from('perfis')
      .select('id,cargo,status')
      .eq('user_id', user.id)
      .maybeSingle();
    if (profileError) throw profileError;

    const cargo = profile?.cargo?.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toUpperCase();
    if (!profile || !['ANALISTA', 'ADMIN', 'SUPER_ADMIN'].includes(cargo || '') || profile.status !== 'ATIVO') {
      return NextResponse.json({ error: 'Apenas analistas ativos podem alterar esta configuração.' }, { status: 403 });
    }

    const { data: updated, error: updateError } = await admin
      .from('perfis')
      .update({ permitir_midia_analista: body.permitir_midia_analista })
      .eq('id', profile.id)
      .select('permitir_midia_analista')
      .single();
    if (updateError) throw updateError;

    return NextResponse.json({ permitir_midia_analista: updated.permitir_midia_analista });
  } catch (error) {
    console.error('Erro ao salvar configuração de mídia do analista:', error);
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Não foi possível salvar a configuração.' }, { status: 500 });
  }
}
