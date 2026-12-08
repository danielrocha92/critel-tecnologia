'use client';

import { useEffect, useState } from 'react';
import { User, LogOut, Settings, Shield, Bell, Camera, MapPin } from 'lucide-react';
import { useRouter, useParams } from 'next/navigation';
import { createClient } from '@/utils/supabase/client';
import styles from './perfil.module.css';

const supabase = createClient();

export default function PerfilPage() {
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [savingCompensation, setSavingCompensation] = useState(false);
  const [compensationError, setCompensationError] = useState('');
  const [compensationMessage, setCompensationMessage] = useState('');
  const [paymentType, setPaymentType] = useState<'diaria' | 'chamado'>('chamado');
  const [paymentValue, setPaymentValue] = useState('');
  const [mediaSettingSaving, setMediaSettingSaving] = useState(false);
  const [mediaSettingMessage, setMediaSettingMessage] = useState('');
  const [mediaSettingError, setMediaSettingError] = useState('');
  const router = useRouter();
  const params = useParams();
  const lang = params.lang as string;

  const [configs, setConfigs] = useState({
    notificacoes: true,
    camera: true,
    localizacao: true,
    adicionarMidiaAnalista: true
  });

  const toggleConfig = (key: keyof typeof configs) => {
    setConfigs(prev => ({ ...prev, [key]: !prev[key] }));
  };

  useEffect(() => {
    const fetchProfile = async () => {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) {
        router.replace(`/${lang}/login`);
        return;
      }

      const { data, error } = await supabase
        .from('perfis')
        .select('*')
        .eq('user_id', userData.user.id)
        .single();

      if (error) console.error('Erro ao carregar perfil do técnico:', error);
      setProfile(data);
      if (data?.modalidade_pagamento === 'diaria' || data?.modalidade_pagamento === 'chamado') setPaymentType(data.modalidade_pagamento);
      if (typeof data?.valor_pagamento === 'number') setPaymentValue(String(data.valor_pagamento));
      setConfigs((current) => ({
        ...current,
        adicionarMidiaAnalista: data?.permitir_midia_analista !== false,
      }));
      setLoading(false);
    };

    void fetchProfile();
  }, [lang, router]);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    document.cookie = "user_cargo=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;";
    router.push(`/${lang}/login`);
  };

  const saveCompensation = async () => {
    setSavingCompensation(true);
    setCompensationError('');
    setCompensationMessage('');
    try {
      const response = await fetch('/api/tecnico/remuneracao', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: profile?.user_id, modalidade_pagamento: paymentType, valor_pagamento: Number(paymentValue.replace(',', '.')) }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Não foi possível salvar o valor.');
      setProfile((current: any) => ({ ...current, modalidade_pagamento: paymentType, valor_pagamento: Number(paymentValue.replace(',', '.')) }));
      setCompensationMessage('Valor atualizado com sucesso.');
    } catch (error) {
      setCompensationError(error instanceof Error ? error.message : 'Não foi possível salvar o valor.');
    } finally {
      setSavingCompensation(false);
    }
  };

  const saveAnalystMediaSetting = async (enabled: boolean) => {
    setMediaSettingSaving(true);
    setMediaSettingError('');
    setMediaSettingMessage('');
    setConfigs((current) => ({ ...current, adicionarMidiaAnalista: enabled }));
    try {
      const response = await fetch('/api/analista/configuracoes', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ permitir_midia_analista: enabled }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Não foi possível salvar a configuração.');
      setConfigs((current) => ({ ...current, adicionarMidiaAnalista: result.permitir_midia_analista !== false }));
      setMediaSettingMessage(enabled ? 'Adição de mídia ativada.' : 'Adição de mídia desativada.');
    } catch (error) {
      setConfigs((current) => ({ ...current, adicionarMidiaAnalista: !enabled }));
      setMediaSettingError(error instanceof Error ? error.message : 'Não foi possível salvar a configuração.');
    } finally {
      setMediaSettingSaving(false);
    }
  };

  if (loading) {
    return <div className={styles.loadingContainer}>Carregando perfil...</div>;
  }

  return (
    <div className={styles.pageContainer}>
      <h2 className={styles.pageTitle}>Meu Perfil</h2>
      
      <div className={styles.profileCard}>
        <div className={styles.avatarWrapper}>
          <User size={40} color="white" />
        </div>
        <h3 className={styles.profileName}>{profile?.nome || 'Técnico'}</h3>
        <p className={styles.profileRole}>
          <Shield size={14} /> {profile?.cargo} - {profile?.status}
        </p>
      </div>

      <section className={styles.compensationCard} aria-labelledby="compensation-title">
        <h3 id="compensation-title" className={styles.compensationTitle}>Remuneração</h3>
        <p className={styles.compensationValue}>
          {profile?.valor_pagamento != null
            ? `${profile.modalidade_pagamento === 'diaria' ? 'Diária' : 'Por chamado'}: ${Number(profile.valor_pagamento).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`
            : 'Valor ainda não cadastrado.'}
        </p>
        {['ANALISTA', 'ADMIN', 'SUPER_ADMIN'].includes(profile?.cargo?.trim().toUpperCase().replace('É', 'E')) && <div className={styles.compensationForm}>
          <label htmlFor="profile-payment-type">Modalidade de pagamento</label>
          <select id="profile-payment-type" value={paymentType} onChange={(event) => setPaymentType(event.target.value as 'diaria' | 'chamado')}>
            <option value="chamado">Por chamado</option><option value="diaria">Por diária</option>
          </select>
          <label htmlFor="profile-payment-value">Valor (R$)</label>
          <input id="profile-payment-value" type="number" min="0.01" step="0.01" value={paymentValue} onChange={(event) => setPaymentValue(event.target.value)} />
          <button type="button" onClick={saveCompensation} disabled={savingCompensation || !paymentValue || Number(paymentValue.replace(',', '.')) <= 0}>
            {savingCompensation ? 'Salvando...' : 'Salvar reajuste'}
          </button>
          {compensationError && <p role="alert">{compensationError}</p>}
          {compensationMessage && <p role="status">{compensationMessage}</p>}
        </div>}
      </section>

      <div className={styles.settingsSection}>
      <div className={styles.settingsGroup}>
        <h4 className={styles.settingsGroupTitle}>Configurações do Dispositivo</h4>
        <div className={styles.settingsList}>
          {/* Notificações */}
          <div className={`${styles.settingItem} ${styles.settingItemBorder}`}>
            <div className={styles.settingInfo}>
              <div className={styles.iconWrapperNotificacoes}>
                <Bell size={20} color="#3b82f6" />
              </div>
              <div>
                <p className={styles.settingName}>Notificações Push</p>
                <p className={styles.settingDesc}>Novos chamados e alertas</p>
              </div>
            </div>
            <div onClick={() => toggleConfig('notificacoes')} className={`${styles.toggleSwitch} ${configs.notificacoes ? styles.toggleSwitchOn : styles.toggleSwitchOff}`}>
              <div className={`${styles.toggleThumb} ${configs.notificacoes ? styles.toggleThumbOn : styles.toggleThumbOff}`} />
            </div>
          </div>
          
          {/* Câmera */}
          <div className={`${styles.settingItem} ${styles.settingItemBorder}`}>
            <div className={styles.settingInfo}>
              <div className={styles.iconWrapperCamera}>
                <Camera size={20} color="#a855f7" />
              </div>
              <div>
                <p className={styles.settingName}>Acesso à Câmera</p>
                <p className={styles.settingDesc}>Para fotos e anexos</p>
              </div>
            </div>
            <div onClick={() => toggleConfig('camera')} className={`${styles.toggleSwitch} ${configs.camera ? styles.toggleSwitchOn : styles.toggleSwitchOff}`}>
              <div className={`${styles.toggleThumb} ${configs.camera ? styles.toggleThumbOn : styles.toggleThumbOff}`} />
            </div>
          </div>

          {['ANALISTA', 'ADMIN', 'SUPER_ADMIN'].includes(profile?.cargo?.trim().toUpperCase().replace('É', 'E')) && (
            <div className={`${styles.settingItem} ${styles.settingItemBorder}`}>
              <div className={styles.settingInfo}>
                <div className={styles.iconWrapperCamera}>
                  <Camera size={20} color="#0ea5e9" />
                </div>
                <div>
                  <p className={styles.settingName}>Adicionar mídia ao chamado</p>
                  <p className={styles.settingDesc}>Permite incluir fotos ou vídeos enquanto o chamado está em andamento</p>
                </div>
              </div>
              <button
                type="button"
                disabled={mediaSettingSaving}
                aria-label="Ativar ou desativar adição de mídia em chamados"
                aria-pressed={configs.adicionarMidiaAnalista}
                onClick={() => void saveAnalystMediaSetting(!configs.adicionarMidiaAnalista)}
                className={`${styles.toggleSwitch} ${configs.adicionarMidiaAnalista ? styles.toggleSwitchOn : styles.toggleSwitchOff}`}
              >
                <div className={`${styles.toggleThumb} ${configs.adicionarMidiaAnalista ? styles.toggleThumbOn : styles.toggleThumbOff}`} />
              </button>
            </div>
          )}

          {/* Localização */}
          <div className={styles.settingItem}>
            <div className={styles.settingInfo}>
              <div className={styles.iconWrapperLocalizacao}>
                <MapPin size={20} color="#ef4444" />
              </div>
              <div>
                <p className={styles.settingName}>Localização (GPS)</p>
                <p className={styles.settingDesc}>Auditoria no check-in</p>
              </div>
            </div>
            <div onClick={() => toggleConfig('localizacao')} className={`${styles.toggleSwitch} ${configs.localizacao ? styles.toggleSwitchOn : styles.toggleSwitchOff}`}>
              <div className={`${styles.toggleThumb} ${configs.localizacao ? styles.toggleThumbOn : styles.toggleThumbOff}`} />
            </div>
          </div>
        </div>
      </div>

        {(mediaSettingError || mediaSettingMessage) && (
          <p role={mediaSettingError ? 'alert' : 'status'} className={mediaSettingError ? styles.settingError : styles.settingSuccess}>
            {mediaSettingError || mediaSettingMessage}
          </p>
        )}

        <button 
          onClick={handleLogout}
          className={styles.btnLogout}
        >
          <LogOut size={20} />
          Sair da Conta
        </button>
      </div>
    </div>
  );
}
