// =====================================================
//   licenseManager.js — ZStore
//   Sistema de licença com expiração de 30 dias.
//
//   Estrutura de cada chave em licencas.json:
//   {
//     usada:       boolean,
//     guildId:     string | null,
//     activatedAt: ISO string | null,
//     expiresAt:   ISO string | null
//   }
// =====================================================

'use strict';

const fs   = require('fs');
const path = require('path');

const LICENCAS_FILE  = path.join(__dirname, 'licencas.json');
const EXPIRACAO_DIAS = 30;
const MS_POR_DIA     = 24 * 60 * 60 * 1000;
const INTERVALO_HORAS = 1;

// ── Leitura / Escrita segura ──────────────────────────────────────────────────

/**
 * Lê licencas.json do disco.
 * Sempre lê do disco (nunca do cache) para evitar conflitos entre servidores.
 */
function lerLicencas() {
    try {
        if (!fs.existsSync(LICENCAS_FILE)) {
            fs.writeFileSync(LICENCAS_FILE, JSON.stringify({}, null, 2));
            return {};
        }
        const txt = fs.readFileSync(LICENCAS_FILE, 'utf-8').trim();
        if (!txt) return {};
        return JSON.parse(txt);
    } catch (e) {
        console.error('[LICENÇA] Erro ao ler licencas.json:', e.message);
        return {};
    }
}

/**
 * Salva APENAS a chave informada, lendo o arquivo antes de escrever.
 * Isso garante que chaves de outros servidores nunca sejam sobrescritas.
 */
function salvarLicenca(chave, dados) {
    try {
        const licencas = lerLicencas();
        licencas[chave.toUpperCase()] = dados;
        fs.writeFileSync(LICENCAS_FILE, JSON.stringify(licencas, null, 2));
    } catch (e) {
        console.error('[LICENÇA] Erro ao salvar licencas.json:', e.message);
    }
}

// ── Lógica de expiração ───────────────────────────────────────────────────────

/**
 * Retorna true se a licença já expirou.
 * @param {object} license — entrada do licencas.json
 */
function isLicenseExpired(license) {
    if (!license?.expiresAt) return false;
    return Date.now() > new Date(license.expiresAt).getTime();
}

/**
 * Formata uma data ISO em dd/mm/aaaa (pt-BR).
 */
function formatarData(isoString) {
    if (!isoString) return '—';
    return new Date(isoString).toLocaleDateString('pt-BR', {
        day: '2-digit', month: '2-digit', year: 'numeric'
    });
}

// ── Operações de licença ──────────────────────────────────────────────────────

/**
 * Valida uma chave para um guild.
 * Retorna:
 *   { ok: true }
 *   { ok: false, erro: 'invalida' | 'expirada' | 'em_uso' | 'ja_ativa' }
 */
function validarLicenca(chave, guildId) {
    const licencas = lerLicencas();
    const chaveUp  = chave.toUpperCase();
    const entrada  = licencas[chaveUp];

    // Chave não existe
    if (!entrada) return { ok: false, erro: 'invalida' };

    // Chave usada e expirada → libera para reuso
    if (entrada.usada && isLicenseExpired(entrada)) {
        revogarLicenca(chaveUp, entrada.guildId);
        return { ok: true };   // pode ser reativada
    }

    // Chave em uso em OUTRO servidor
    if (entrada.usada && entrada.guildId !== guildId) return { ok: false, erro: 'em_uso' };

    // Chave já ativa NESTE servidor
    if (entrada.usada && entrada.guildId === guildId) return { ok: false, erro: 'ja_ativa' };

    return { ok: true };
}

/**
 * Registra a chave como ativa para o guild, com datas de ativação e expiração.
 */
function registrarLicenca(chave, guildId) {
    const agora     = Date.now();
    const expiresAt = new Date(agora + EXPIRACAO_DIAS * MS_POR_DIA).toISOString();
    salvarLicenca(chave.toUpperCase(), {
        usada:       true,
        guildId:     guildId,
        activatedAt: new Date(agora).toISOString(),
        expiresAt:   expiresAt
    });
    return expiresAt;
}

/**
 * Revoga uma licença — reseta para disponível, pronta para novo uso.
 * Chamada pela expiração automática ou manualmente.
 * @param {string} chave      — chave em maiúsculo
 * @param {string|null} guildId — guild que estava usando (para log)
 */
function revogarLicenca(chave, guildId) {
    salvarLicenca(chave.toUpperCase(), {
        usada:       false,
        guildId:     null,
        activatedAt: null,
        expiresAt:   null
    });
    console.log(`[LICENÇA] Chave ${chave} revogada (expirada). Guild anterior: ${guildId || '?'}`);
}

/**
 * Verifica se o servidor tem licença ativa e não expirada.
 * Lê do config do servidor (para obter a chave) e confirma em licencas.json.
 *
 * @param {string} guildId
 * @param {object} cfg      — config.json do servidor (já lido)
 * @returns {true | false | 'expirada'}
 */
function servidorLicenciado(guildId, cfg) {
    if (!cfg?.licenca_chave) return false;

    const chaveUp  = cfg.licenca_chave.toUpperCase();
    const licencas = lerLicencas();
    const entrada  = licencas[chaveUp];

    // Não existe ou não pertence mais a este servidor
    if (!entrada || !entrada.usada || entrada.guildId !== guildId) return false;

    // Expirou?
    if (isLicenseExpired(entrada)) return 'expirada';

    return true;
}

// ── Verificação automática (a cada INTERVALO_HORAS horas) ────────────────────

/**
 * Inicia o loop de verificação automática de licenças expiradas.
 * Quando uma licença expira:
 *   1. Revoga a chave em licencas.json (usada → false)
 *   2. Limpa licenca_chave no config do servidor
 *
 * @param {function} getConfigFn    — função getConfig(guildId) do index.js
 * @param {function} salvarConfigFn — função salvarConfig(guildId, data) do index.js
 */
function iniciarVerificacaoAutomatica(getConfigFn, salvarConfigFn) {
    const INTERVALO_MS = INTERVALO_HORAS * 60 * 60 * 1000;

    function verificar() {
        try {
            const licencas  = lerLicencas();
            const agora     = Date.now();
            let   alteracoes = 0;

            for (const [chave, entrada] of Object.entries(licencas)) {
                if (!entrada.usada || !entrada.expiresAt) continue;
                if (agora <= new Date(entrada.expiresAt).getTime()) continue;

                // Licença expirada — revoga
                const guildId = entrada.guildId;
                revogarLicenca(chave, guildId);

                // Limpa o config do servidor correspondente
                if (guildId) {
                    try {
                        const cfg = getConfigFn(guildId);
                        if (cfg.licenca_chave?.toUpperCase() === chave) {
                            cfg.licenca_chave = null;
                            salvarConfigFn(guildId, cfg);
                            console.log(`[LICENÇA] Config do servidor ${guildId} limpo após expiração.`);
                        }
                    } catch (err) {
                        console.error(`[LICENÇA] Erro ao limpar config de ${guildId}:`, err.message);
                    }
                }

                alteracoes++;
            }

            if (alteracoes > 0)
                console.log(`[LICENÇA] Verificação automática: ${alteracoes} licença(s) expirada(s) revogada(s).`);

        } catch (err) {
            console.error('[LICENÇA] Erro na verificação automática:', err.message);
        }
    }

    // Roda imediatamente ao iniciar e depois a cada hora
    verificar();
    setInterval(verificar, INTERVALO_MS);
    console.log(`[LICENÇA] Verificação automática iniciada (a cada ${INTERVALO_HORAS}h).`);
}

// ── Exportações ───────────────────────────────────────────────────────────────

module.exports = {
    EXPIRACAO_DIAS,
    lerLicencas,
    salvarLicenca,
    isLicenseExpired,
    formatarData,
    validarLicenca,
    registrarLicenca,
    revogarLicenca,
    servidorLicenciado,
    iniciarVerificacaoAutomatica
};
