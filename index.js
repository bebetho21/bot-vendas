// =====================================================
//   BOT DE LOJA — discord.js v14 | Prefixo: !
//   BOT DE LOJA — Multi-servidor | Licença 30 dias
// =====================================================

const {
    Client,
    GatewayIntentBits,
    Partials,
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    StringSelectMenuBuilder,
    ChannelSelectMenuBuilder,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
    ChannelType,
    PermissionsBitField
} = require('discord.js');
const fs             = require('fs');
const path           = require('path');
const licenseManager = require('./licenseManager');
require('dotenv').config();

// =====================================================
//   CLIENT
// =====================================================

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMembers
    ],
    partials: [Partials.Message, Partials.Channel]
});

// =====================================================
//   SISTEMA DE ARQUIVOS — POR SERVIDOR
//
//   Cada servidor tem sua pasta isolada:
//   /data/guilds/<guildId>/config.json
//   /data/guilds/<guildId>/produtos.json
//   /data/guilds/<guildId>/estoque.json
//
//   Arquivo global de licenças: /licencas.json
//   Gerenciado pelo módulo licenseManager.js
// =====================================================

/** Retorna o caminho absoluto da pasta do servidor, criando-a se necessário. */
function getGuildDir(guildId) {
    const dir = path.join(__dirname, 'data', 'guilds', guildId);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return dir;
}

/** Lê um JSON de forma segura. Cria o arquivo com o padrão se não existir. */
function lerJSON(caminho, padrao) {
    try {
        if (!fs.existsSync(caminho)) {
            fs.writeFileSync(caminho, JSON.stringify(padrao, null, 2));
            return padrao;
        }
        const txt = fs.readFileSync(caminho, 'utf-8').trim();
        if (!txt) return padrao;
        return JSON.parse(txt);
    } catch (e) {
        console.error(`[ERRO] Falha ao ler ${caminho}:`, e.message);
        return padrao;
    }
}

/** Salva um objeto como JSON de forma segura. */
function salvarJSON(caminho, data) {
    try {
        fs.writeFileSync(caminho, JSON.stringify(data, null, 2));
    } catch (e) {
        console.error(`[ERRO] Falha ao salvar ${caminho}:`, e.message);
    }
}

// ── Funções de acesso por guild ───────────────────────────────────────────────

const CONFIG_PADRAO = {
    chave_pix:       'SUA_CHAVE_PIX_AQUI',
    nome_dono:       'BOT DE LOJA',
    cargo_staff:     null,
    cargo_cliente:   null,
    canal_feedbacks: null,
    canal_vendas:    null,
    canal_logs:      null,
    licenca_chave:   null
};

function getConfig(guildId) {
    return lerJSON(path.join(getGuildDir(guildId), 'config.json'), { ...CONFIG_PADRAO });
}
function salvarConfig(guildId, data) {
    salvarJSON(path.join(getGuildDir(guildId), 'config.json'), data);
}

function getProdutos(guildId) {
    return lerJSON(path.join(getGuildDir(guildId), 'produtos.json'), {});
}
function salvarProdutos(guildId, data) {
    salvarJSON(path.join(getGuildDir(guildId), 'produtos.json'), data);
}

function getEstoque(guildId) {
    return lerJSON(path.join(getGuildDir(guildId), 'estoque.json'), {});
}
function salvarEstoque(guildId, data) {
    salvarJSON(path.join(getGuildDir(guildId), 'estoque.json'), data);
}

// =====================================================
//   SISTEMA DE LICENÇA — via licenseManager.js
//   (30 dias, revogação automática a cada 1h)
// =====================================================

// Aliases locais para legibilidade
const validarLicenca     = (c, g) => licenseManager.validarLicenca(c, g);
const registrarLicenca   = (c, g) => licenseManager.registrarLicenca(c, g);
const servidorLicenciado = (g, cfg) => licenseManager.servidorLicenciado(g, cfg);

// ── Embeds do sistema de licença ─────────────────────────────────────────────

function embedSemLicenca() {
    return new EmbedBuilder()
        .setTitle('🔒 Licença Não Ativada')
        .setDescription('Este servidor ainda não possui uma licença ativa.\nUse o comando abaixo para ativar:')
        .addFields({ name: '📋 Comando', value: '`!ativar <sua-chave>`' })
        .setColor('Red')
        .setFooter({ text: 'BOT DE LOJA • Sistema de Licença' });
}

function embedLicencaExpirada() {
    return new EmbedBuilder()
        .setTitle('⏰ Licença Expirada')
        .setDescription(`❌ Sua licença expirou após **${licenseManager.EXPIRACAO_DIAS} dias**.\nRenove ativando uma nova chave:`)
        .addFields({ name: '📋 Comando', value: '`!ativar <nova-chave>`' })
        .setColor('Orange')
        .setFooter({ text: 'BOT DE LOJA • Sistema de Licença' });
}

function embedLicencaOk(chave, expiresAt) {
    return new EmbedBuilder()
        .setTitle('✅ Licença Ativada com Sucesso!')
        .setDescription(`Seu servidor agora tem acesso completo ao **BOT DE LOJA Bot** por **${licenseManager.EXPIRACAO_DIAS} dias**.`)
        .addFields(
            { name: '🔑 Chave',     value: `\`${chave}\``,                              inline: true },
            { name: '📅 Expira em', value: licenseManager.formatarData(expiresAt),       inline: true }
        )
        .setColor('Green')
        .setTimestamp()
        .setFooter({ text: 'BOT DE LOJA • Sistema de Licença' });
}

function embedLicencaErro(tipo) {
    const msgs = {
        invalida: { titulo: '❌ Chave Inválida',   desc: 'A chave informada não existe. Verifique e tente novamente.' },
        em_uso:   { titulo: '⛔ Licença em Uso',   desc: 'Esta licença já está em uso em outro servidor.' },
        ja_ativa: { titulo: '⚠️ Licença Já Ativa', desc: 'Esta chave já está ativa neste servidor.' }
    };
    const { titulo, desc } = msgs[tipo] || { titulo: '❌ Erro', desc: 'Erro desconhecido.' };
    return new EmbedBuilder()
        .setTitle(titulo)
        .setDescription(desc)
        .setColor('Red')
        .setFooter({ text: 'BOT DE LOJA • Sistema de Licença' });
}

// =====================================================
//   ESTADO EM MEMÓRIA
//
//   tickets[canalId]   — canal ID é único no Discord, sem conflito entre guilds
//                        mas armazenamos guildId para buscar dados do servidor certo
//   painelState        — chave "guildId:userId" para isolar por servidor
//   ultimoProduto      — Map<guildId, produtoId>
// =====================================================

const tickets       = {};           // canalId → { guildId, produtoId, variacao, userId, entregue, avaliou }
const painelState   = {};           // "guildId:userId" → { produtoId }
const ultimoProduto = new Map();    // guildId → produtoId

// =====================================================
//   UTILITÁRIOS GERAIS
// =====================================================

const isAdmin = m => m.permissions.has(PermissionsBitField.Flags.Administrator);

/** isStaff recebe o config do servidor específico para usar o cargo correto. */
function isStaff(member, cfg) {
    return isAdmin(member) || !!(cfg?.cargo_staff && member.roles.cache.has(cfg.cargo_staff));
}

const gerarId = () => Date.now().toString(36).toUpperCase();

function resolverCanal(guild, idSalvo, nomeFallback) {
    if (idSalvo) {
        const c = guild.channels.cache.get(idSalvo);
        if (c && c.type === ChannelType.GuildText) return c;
    }
    return guild.channels.cache.find(c =>
        c.type === ChannelType.GuildText &&
        c.name.toLowerCase().includes(nomeFallback.toLowerCase())
    ) || null;
}

function embedProduto(p, cfg, estoque) {
    const qtd = (estoque[p.id] || []).length;
    const embed = new EmbedBuilder()
        .setTitle(`🛒 ${p.nome}`)
        .setDescription(p.descricao || '\u200B')
        .addFields(
            { name: '💰 Preço',   value: `R$ ${p.preco}`,     inline: true },
            { name: '📦 Estoque', value: `${qtd} unidade(s)`, inline: true }
        )
        .setColor('Gold')
        .setFooter({ text: `${cfg.nome_dono} • Pagamento via PIX` });
    if (p.imagem) embed.setImage(p.imagem);
    return embed;
}

function componentesProduto(p) {
    const rows = [];
    if (Array.isArray(p.variacoes) && p.variacoes.length > 1) {
        rows.push(new ActionRowBuilder().addComponents(
            new StringSelectMenuBuilder()
                .setCustomId(`var_${p.id}`)
                .setPlaceholder('Selecione uma variação...')
                .addOptions(p.variacoes.map((v, i) => ({ label: v, value: String(i) })))
        ));
    }
    rows.push(new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`comprar_${p.id}`).setLabel('🛒 Comprar').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`info_${p.id}`).setLabel('ℹ️ Informações').setStyle(ButtonStyle.Secondary)
    ));
    return rows;
}

function buildAvaliacaoModal(canalId) {
    return new ModalBuilder()
        .setCustomId(`avaliacao_modal_${canalId}`)
        .setTitle('⭐ Avalie sua Compra — BOT DE LOJA')
        .addComponents(
            new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                    .setCustomId('nota')
                    .setLabel('Nota de 1 a 5 (ex: 5)')
                    .setStyle(TextInputStyle.Short)
                    .setPlaceholder('5')
                    .setMinLength(1).setMaxLength(1).setRequired(true)
            ),
            new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                    .setCustomId('comentario')
                    .setLabel('Comentário sobre sua compra')
                    .setStyle(TextInputStyle.Paragraph)
                    .setPlaceholder('Conte como foi sua experiência...')
                    .setMinLength(5).setMaxLength(500).setRequired(true)
            )
        );
}

// =====================================================
//   READY
// =====================================================

client.on('ready', () => {
    console.log(`✅ ${client.user.tag} online!`);
    licenseManager.iniciarVerificacaoAutomatica(getConfig, salvarConfig);
});

// =====================================================
//   COMANDOS DE TEXTO
// =====================================================

client.on('messageCreate', async (message) => {
    if (message.author.bot || !message.content.startsWith('!') || !message.guild) return;

    const guildId = message.guild.id;
    const args    = message.content.slice(1).trim().split(/ +/);
    const cmd     = args.shift().toLowerCase();

    const filterUser = m => m.author.id === message.author.id && m.channel.id === message.channel.id;

    async function perguntar(texto, timeout = 60000) {
        await message.channel.send(texto);
        const col = await message.channel
            .awaitMessages({ filter: filterUser, max: 1, time: timeout })
            .catch(() => null);
        return col?.first()?.content ?? null;
    }

    // Comandos que funcionam sem licença
    const cmdsSemLicenca = ['helpbot', 'ativar'];

    if (!cmdsSemLicenca.includes(cmd)) {
        const statusLicenca = servidorLicenciado(guildId, getConfig(guildId));
        if (statusLicenca === 'expirada')
            return message.reply({ embeds: [embedLicencaExpirada()] });
        if (!statusLicenca)
            return message.reply({ embeds: [embedSemLicenca()] });
    }

    // Carrega dados isolados DESTE servidor
    const config   = getConfig(guildId);
    const produtos = getProdutos(guildId);
    const estoque  = getEstoque(guildId);

    try {

    // -------------------------------------------------------
    //   !helpbot
    // -------------------------------------------------------
    if (cmd === 'helpbot') {
        const cfgHelp         = getConfig(guildId);
        const statusLicHelp   = servidorLicenciado(guildId, cfgHelp);
        let statusTexto;
        if (statusLicHelp === true) {
            const entrada = cfgHelp.licenca_chave
                ? licenseManager.lerLicencas()[cfgHelp.licenca_chave.toUpperCase()]
                : null;
            const expiraEm = entrada?.expiresAt
                ? licenseManager.formatarData(entrada.expiresAt)
                : '—';
            statusTexto = `✅ Ativa • Expira: ${expiraEm}`;
        } else if (statusLicHelp === 'expirada') {
            statusTexto = '⏰ Expirada — use !ativar <nova-chave>';
        } else {
            statusTexto = '❌ Sem Licença — use !ativar <chave>';
        }

        const embed = new EmbedBuilder()
            .setTitle('📖 Comandos — BOT DE LOJA')
            .setColor('Gold')
            .setThumbnail(client.user.displayAvatarURL())
            .addFields(
                { name: '🔑 Licença',          value: '`!ativar <chave>` — Ativa a licença do servidor', inline: false },
                { name: '🛒 Loja',              value: '`!painelloja` — Anuncia produto em um canal\n`!enviaranuncio` — Reenvia o último produto criado', inline: false },
                { name: '📦 Produtos (Staff)',  value: '`!criarproduto` — Cria produto\n`!editarproduto` — Edita produto\n`!removerproduto` — Remove produto\n`!listarprodutos` — Lista produtos', inline: false },
                { name: '📦 Estoque (Staff)',   value: '`!adicionarestoque` — Adiciona item\n`!verestoque` — Ver estoque', inline: false },
                { name: '🛠️ Moderação (Staff)', value: '`!clear <qtd>` — Apaga mensagens', inline: false },
                { name: '⚙️ Config (Admin)',    value: '`!setpix <chave>` — Chave PIX\n`!setstaff @cargo` — Cargo staff\n`!setcliente @cargo` — Cargo após compra\n`!setnome <nome>` — Nome da loja\n`!setfeedbacks <#canal>` — Canal avaliações\n`!setvendas <#canal>` — Canal vendas\n`!setlogs <#canal>` — Canal logs', inline: false }
            )
            .setFooter({ text: `BOT DE LOJA • ${statusTexto}` });
        return message.channel.send({ embeds: [embed] });
    }

    // -------------------------------------------------------
    //   !ativar <chave>
    // -------------------------------------------------------
    if (cmd === 'ativar') {
        if (!isAdmin(message.member))
            return message.reply('❌ Apenas administradores podem ativar a licença.');

        const chave = args[0];
        if (!chave)
            return message.reply('❌ Informe a chave. Exemplo: `!ativar BOT DE LOJA-DEMO-2024`');

        const resultado = validarLicenca(chave, guildId);
        if (!resultado.ok)
            return message.reply({ embeds: [embedLicencaErro(resultado.erro)] });

        const expiresAt = registrarLicenca(chave, guildId);

        // Salva a chave no config DESTE servidor
        const cfg = getConfig(guildId);
        cfg.licenca_chave = chave.toUpperCase();
        salvarConfig(guildId, cfg);

        return message.reply({ embeds: [embedLicencaOk(chave.toUpperCase(), expiresAt)] });
    }

    // -------------------------------------------------------
    //   !clear <quantidade>
    // -------------------------------------------------------
    if (cmd === 'clear') {
        if (!isStaff(message.member, config)) return message.reply('❌ Sem permissão.');

        const quantidade = parseInt(args[0]);
        if (isNaN(quantidade) || quantidade < 1 || quantidade > 100)
            return message.reply('❌ Informe uma quantidade entre **1** e **100**. Ex: `!clear 10`');

        await message.delete().catch(() => {});
        const deletadas = await message.channel.bulkDelete(quantidade, true).catch(() => null);
        if (!deletadas)
            return message.channel.send('❌ Não foi possível apagar. Mensagens com mais de 14 dias não podem ser apagadas em massa.');

        const aviso = await message.channel.send(`🗑️ **${deletadas.size}** mensagem(ns) apagada(s).`);
        setTimeout(() => aviso.delete().catch(() => {}), 3000);
        return;
    }

    // -------------------------------------------------------
    //   !painelloja
    // -------------------------------------------------------
    if (cmd === 'painelloja') {
        if (!isStaff(message.member, config)) return message.reply('❌ Sem permissão.');
        const lista = Object.values(produtos);
        if (lista.length === 0)
            return message.reply('❌ Nenhum produto cadastrado. Use `!criarproduto` primeiro.');

        const pKey = `${guildId}:${message.author.id}`;

        if (lista.length === 1) {
            painelState[pKey] = { produtoId: lista[0].id };
            return message.reply({
                content: `📦 **${lista[0].nome}** selecionado! Escolha o canal:`,
                components: [new ActionRowBuilder().addComponents(
                    new ChannelSelectMenuBuilder()
                        .setCustomId('painel_canal')
                        .setPlaceholder('Selecione o canal...')
                        .addChannelTypes(ChannelType.GuildText)
                )]
            });
        }

        return message.reply({
            content: '📋 Escolha o produto para anunciar:',
            components: [new ActionRowBuilder().addComponents(
                new StringSelectMenuBuilder()
                    .setCustomId('painel_produto')
                    .setPlaceholder('Selecione o produto...')
                    .addOptions(lista.slice(0, 25).map(p => ({
                        label: p.nome,
                        description: `R$ ${p.preco}`,
                        value: p.id,
                        emoji: '📦'
                    })))
            )]
        });
    }

    // -------------------------------------------------------
    //   !enviaranuncio
    // -------------------------------------------------------
    if (cmd === 'enviaranuncio') {
        if (!isStaff(message.member, config)) return message.reply('❌ Sem permissão.');
        const ultimo = ultimoProduto.get(guildId);
        if (!ultimo || !produtos[ultimo])
            return message.reply('❌ Nenhum produto criado ainda. Use `!criarproduto`.');

        const pKey = `${guildId}:${message.author.id}`;
        painelState[pKey] = { produtoId: ultimo };
        return message.reply({
            content: `📢 Enviando **${produtos[ultimo].nome}**. Escolha o canal:`,
            components: [new ActionRowBuilder().addComponents(
                new ChannelSelectMenuBuilder()
                    .setCustomId('painel_canal')
                    .setPlaceholder('Selecione o canal...')
                    .addChannelTypes(ChannelType.GuildText)
            )]
        });
    }

    // -------------------------------------------------------
    //   !criarproduto
    // -------------------------------------------------------
    if (cmd === 'criarproduto') {
        if (!isStaff(message.member, config)) return message.reply('❌ Sem permissão.');

        const nome = await perguntar('📦 **Nome do produto:**');
        if (!nome) return message.channel.send('⏰ Tempo esgotado.');

        const preco = await perguntar('💰 **Preço** (ex: 9,99):');
        if (!preco) return message.channel.send('⏰ Tempo esgotado.');

        const descricao = await perguntar('📝 **Descrição do produto:**');
        if (!descricao) return message.channel.send('⏰ Tempo esgotado.');

        const imgResp = await perguntar('🖼️ **URL da foto** (ou `pular`):');
        if (!imgResp) return message.channel.send('⏰ Tempo esgotado.');
        const imagem = (imgResp.toLowerCase() === 'pular' || !imgResp.startsWith('http'))
            ? null : imgResp.trim();

        const varResp = await perguntar('🎛️ **Variações** separadas por vírgula (ex: `Azul, Vermelho`)\nDigite `pular` se não houver:');
        if (!varResp) return message.channel.send('⏰ Tempo esgotado.');
        const variacoes = varResp.toLowerCase() === 'pular'
            ? [] : varResp.split(',').map(v => v.trim()).filter(Boolean);

        const id = gerarId();
        produtos[id] = { id, nome, preco, descricao, imagem, variacoes };
        salvarProdutos(guildId, produtos);
        ultimoProduto.set(guildId, id);

        const embed = new EmbedBuilder()
            .setTitle('✅ Produto Criado!')
            .setColor('Green')
            .addFields(
                { name: 'Nome',          value: nome,                                     inline: true },
                { name: 'Preço',         value: `R$ ${preco}`,                            inline: true },
                { name: 'ID',            value: id,                                       inline: true },
                { name: 'Descrição',     value: descricao },
                { name: '🖼️ Foto',       value: imagem ? '✅ Definida' : '❌ Sem foto',  inline: true },
                { name: '🎛️ Variações',  value: variacoes.length ? variacoes.join(', ') : 'Nenhuma', inline: true }
            );
        if (imagem) embed.setImage(imagem);
        return message.channel.send({ embeds: [embed] });
    }

    // -------------------------------------------------------
    //   !editarproduto
    // -------------------------------------------------------
    if (cmd === 'editarproduto') {
        if (!isStaff(message.member, config)) return message.reply('❌ Sem permissão.');
        const lista = Object.values(produtos);
        if (lista.length === 0) return message.reply('❌ Nenhum produto cadastrado.');

        const txt   = lista.map(p => `**${p.id}** — ${p.nome}`).join('\n');
        const idEsc = await perguntar(`📋 Produtos:\n${txt}\n\nDigite o **ID** do produto:`);
        if (!idEsc) return message.channel.send('⏰ Tempo esgotado.');

        const produto = produtos[idEsc.trim().toUpperCase()];
        if (!produto) return message.channel.send('❌ Produto não encontrado.');

        const campo = await perguntar('Campo a editar: `nome` / `preco` / `descricao` / `imagem` / `variacoes`');
        if (!campo) return message.channel.send('⏰ Tempo esgotado.');

        const c = campo.toLowerCase().trim();
        if (!['nome','preco','descricao','imagem','variacoes'].includes(c))
            return message.channel.send('❌ Campo inválido.');

        const novoVal = await perguntar(`✏️ Novo valor para **${c}** (ou "pular" para limpar):`);
        if (!novoVal) return message.channel.send('⏰ Tempo esgotado.');

        if (c === 'imagem') {
            produto.imagem = novoVal.toLowerCase() === 'pular' ? null : novoVal.trim();
        } else if (c === 'variacoes') {
            produto.variacoes = novoVal.toLowerCase() === 'pular'
                ? [] : novoVal.split(',').map(v => v.trim()).filter(Boolean);
        } else {
            produto[c] = novoVal;
        }
        salvarProdutos(guildId, produtos);
        return message.channel.send(`✅ Produto **${produto.nome}** atualizado!`);
    }

    // -------------------------------------------------------
    //   !removerproduto
    // -------------------------------------------------------
    if (cmd === 'removerproduto') {
        if (!isStaff(message.member, config)) return message.reply('❌ Sem permissão.');
        const lista = Object.values(produtos);
        if (lista.length === 0) return message.reply('❌ Nenhum produto cadastrado.');

        const txt   = lista.map(p => `**${p.id}** — ${p.nome}`).join('\n');
        const idEsc = await perguntar(`🗑️ Produtos:\n${txt}\n\nDigite o **ID** a remover:`);
        if (!idEsc) return message.channel.send('⏰ Tempo esgotado.');

        const id = idEsc.trim().toUpperCase();
        if (!produtos[id]) return message.channel.send('❌ Produto não encontrado.');
        const nome = produtos[id].nome;
        delete produtos[id];
        delete estoque[id];
        salvarProdutos(guildId, produtos);
        salvarEstoque(guildId, estoque);
        return message.channel.send(`✅ Produto **${nome}** removido!`);
    }

    // -------------------------------------------------------
    //   !listarprodutos
    // -------------------------------------------------------
    if (cmd === 'listarprodutos') {
        if (!isStaff(message.member, config)) return message.reply('❌ Sem permissão.');
        const lista = Object.values(produtos);
        if (lista.length === 0) return message.reply('❌ Nenhum produto cadastrado.');

        const embed = new EmbedBuilder().setTitle('📋 Produtos Cadastrados').setColor('Blue');
        lista.forEach(p => {
            const qtd = (estoque[p.id] || []).length;
            embed.addFields({
                name:  `📦 ${p.nome} (ID: ${p.id})`,
                value: `💰 R$ ${p.preco} | 📦 ${qtd} unid.\n${p.imagem ? '🖼️ Com foto' : '🚫 Sem foto'} | 🎛️ ${p.variacoes?.length ? p.variacoes.join(', ') : 'Sem variações'}\n${p.descricao}`,
                inline: false
            });
        });
        return message.channel.send({ embeds: [embed] });
    }

    // -------------------------------------------------------
    //   !adicionarestoque
    // -------------------------------------------------------
    if (cmd === 'adicionarestoque') {
        if (!isStaff(message.member, config)) return message.reply('❌ Sem permissão.');
        const lista = Object.values(produtos);
        if (lista.length === 0) return message.reply('❌ Nenhum produto cadastrado.');

        const txt   = lista.map(p => `**${p.id}** — ${p.nome}`).join('\n');
        const idEsc = await perguntar(`📦 Produtos:\n${txt}\n\nDigite o **ID**:`);
        if (!idEsc) return message.channel.send('⏰ Tempo esgotado.');

        const id = idEsc.trim().toUpperCase();
        if (!produtos[id]) return message.channel.send('❌ Produto não encontrado.');

        const item = await perguntar('📝 Digite o item (código, link, senha, etc):');
        if (!item) return message.channel.send('⏰ Tempo esgotado.');

        if (!estoque[id]) estoque[id] = [];
        estoque[id].push(item.trim());
        salvarEstoque(guildId, estoque);
        return message.channel.send(`✅ Item adicionado em **${produtos[id].nome}**! Total: ${estoque[id].length}`);
    }

    // -------------------------------------------------------
    //   !verestoque
    // -------------------------------------------------------
    if (cmd === 'verestoque') {
        if (!isStaff(message.member, config)) return message.reply('❌ Sem permissão.');
        const lista = Object.values(produtos);
        if (lista.length === 0) return message.reply('❌ Nenhum produto cadastrado.');

        const embed = new EmbedBuilder().setTitle('📦 Estoque Atual').setColor('Blue');
        lista.forEach(p => embed.addFields({
            name:   p.nome,
            value:  `${(estoque[p.id] || []).length} unidade(s)`,
            inline: true
        }));
        return message.channel.send({ embeds: [embed] });
    }

    // -------------------------------------------------------
    //   CONFIG (Admin)
    // -------------------------------------------------------
    if (cmd === 'setpix') {
        if (!isAdmin(message.member)) return message.reply('❌ Apenas administradores.');
        config.chave_pix = args.join(' ');
        salvarConfig(guildId, config);
        return message.reply(`✅ Chave PIX: \`${config.chave_pix}\``);
    }
    if (cmd === 'setstaff') {
        if (!isAdmin(message.member)) return message.reply('❌ Apenas administradores.');
        const role = message.mentions.roles.first() || message.guild.roles.cache.get(args[0]);
        if (!role?.id) return message.reply('❌ Mencione o cargo ou forneça o ID.');
        config.cargo_staff = role.id;
        salvarConfig(guildId, config);
        return message.reply(`✅ Cargo de staff: <@&${config.cargo_staff}>`);
    }
    if (cmd === 'setcliente') {
        if (!isAdmin(message.member)) return message.reply('❌ Apenas administradores.');
        const role = message.mentions.roles.first() || message.guild.roles.cache.get(args[0]);
        if (!role?.id) return message.reply('❌ Mencione o cargo ou forneça o ID.');
        config.cargo_cliente = role.id;
        salvarConfig(guildId, config);
        return message.reply(`✅ Cargo de cliente: <@&${config.cargo_cliente}>`);
    }
    if (cmd === 'setnome') {
        if (!isAdmin(message.member)) return message.reply('❌ Apenas administradores.');
        config.nome_dono = args.join(' ');
        salvarConfig(guildId, config);
        return message.reply(`✅ Nome da loja: **${config.nome_dono}**`);
    }
    if (cmd === 'setfeedbacks') {
        if (!isAdmin(message.member)) return message.reply('❌ Apenas administradores.');
        const canal = message.mentions.channels.first() || message.guild.channels.cache.get(args[0]);
        if (!canal) return message.reply('❌ Mencione o canal ou forneça o ID.');
        config.canal_feedbacks = canal.id;
        salvarConfig(guildId, config);
        return message.reply(`✅ Canal de feedbacks: ${canal}`);
    }
    if (cmd === 'setvendas') {
        if (!isAdmin(message.member)) return message.reply('❌ Apenas administradores.');
        const canal = message.mentions.channels.first() || message.guild.channels.cache.get(args[0]);
        if (!canal) return message.reply('❌ Mencione o canal ou forneça o ID.');
        config.canal_vendas = canal.id;
        salvarConfig(guildId, config);
        return message.reply(`✅ Canal de vendas: ${canal}`);
    }
    if (cmd === 'setlogs') {
        if (!isAdmin(message.member)) return message.reply('❌ Apenas administradores.');
        const canal = message.mentions.channels.first() || message.guild.channels.cache.get(args[0]);
        if (!canal) return message.reply('❌ Mencione o canal ou forneça o ID.');
        config.canal_logs = canal.id;
        salvarConfig(guildId, config);
        return message.reply(`✅ Canal de logs: ${canal}`);
    }

    } catch (err) {
        console.error(`[ERRO cmd !${cmd}]`, err);
        message.reply('❌ Ocorreu um erro inesperado ao executar o comando.').catch(() => {});
    }
});

// =====================================================
//   INTERAÇÕES (Botões + Menus + Modais)
// =====================================================

client.on('interactionCreate', async (interaction) => {
    if (!interaction.guild) return;

    try {

    const guildId = interaction.guild.id;

    // ---------------------------------------------------
    //   SELECT: painel_produto
    // ---------------------------------------------------
    if (interaction.isStringSelectMenu() && interaction.customId === 'painel_produto') {
        const config = getConfig(guildId);
        if (!isStaff(interaction.member, config))
            return interaction.reply({ content: '❌ Sem permissão.', ephemeral: true });

        const pKey = `${guildId}:${interaction.user.id}`;
        painelState[pKey] = { produtoId: interaction.values[0] };
        return interaction.update({
            content: '📺 Produto selecionado! Agora escolha o canal:',
            components: [new ActionRowBuilder().addComponents(
                new ChannelSelectMenuBuilder()
                    .setCustomId('painel_canal')
                    .setPlaceholder('Selecione o canal...')
                    .addChannelTypes(ChannelType.GuildText)
            )]
        });
    }

    // ---------------------------------------------------
    //   CHANNEL SELECT: painel_canal
    // ---------------------------------------------------
    if (interaction.isChannelSelectMenu() && interaction.customId === 'painel_canal') {
        const config = getConfig(guildId);
        if (!isStaff(interaction.member, config))
            return interaction.reply({ content: '❌ Sem permissão.', ephemeral: true });

        const pKey = `${guildId}:${interaction.user.id}`;
        const state = painelState[pKey];
        if (!state?.produtoId)
            return interaction.reply({ content: '❌ Estado expirado. Rode o comando novamente.', ephemeral: true });

        const produtos = getProdutos(guildId);
        const estoque  = getEstoque(guildId);
        const produto  = produtos[state.produtoId];
        if (!produto)
            return interaction.reply({ content: '❌ Produto não encontrado.', ephemeral: true });

        const canal = interaction.guild.channels.cache.get(interaction.values[0]);
        if (!canal)
            return interaction.reply({ content: '❌ Canal não encontrado.', ephemeral: true });

        await canal.send({ embeds: [embedProduto(produto, config, estoque)], components: componentesProduto(produto) });
        delete painelState[pKey];
        return interaction.update({ content: `✅ Produto **${produto.nome}** enviado para ${canal}!`, components: [] });
    }

    // ---------------------------------------------------
    //   SELECT: var_<id> — variação do produto
    // ---------------------------------------------------
    if (interaction.isStringSelectMenu() && interaction.customId.startsWith('var_')) {
        await interaction.deferUpdate();
        const produtoId = interaction.customId.replace('var_', '');
        const pKey = `${guildId}:${interaction.user.id}`;
        if (!painelState[pKey]) painelState[pKey] = {};
        painelState[pKey].variacaoIdx     = interaction.values[0];
        painelState[pKey].produtoIdCompra = produtoId;
        return;
    }

    // ---------------------------------------------------
    //   BOTÃO: info_<id>
    // ---------------------------------------------------
    if (interaction.isButton() && interaction.customId.startsWith('info_')) {
        const produtos = getProdutos(guildId);
        const estoque  = getEstoque(guildId);
        const produto  = produtos[interaction.customId.replace('info_', '')];
        if (!produto)
            return interaction.reply({ content: '❌ Produto não encontrado.', ephemeral: true });

        const qtd = (estoque[produto.id] || []).length;
        const embed = new EmbedBuilder()
            .setTitle(`ℹ️ ${produto.nome}`)
            .setDescription(produto.descricao)
            .addFields(
                { name: '💰 Preço',   value: `R$ ${produto.preco}`, inline: true },
                { name: '📦 Estoque', value: `${qtd} unidade(s)`,  inline: true }
            )
            .setColor('Blue');
        if (produto.imagem) embed.setImage(produto.imagem);
        if (produto.variacoes?.length)
            embed.addFields({ name: '🎛️ Variações', value: produto.variacoes.join('\n') });
        return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    // ---------------------------------------------------
    //   BOTÃO: comprar_<id>
    // ---------------------------------------------------
    if (interaction.isButton() && interaction.customId.startsWith('comprar_')) {
        const config   = getConfig(guildId);
        const produtos = getProdutos(guildId);
        const estoque  = getEstoque(guildId);

        const produtoId = interaction.customId.replace('comprar_', '');
        const produto   = produtos[produtoId];
        if (!produto)
            return interaction.reply({ content: '❌ Produto não encontrado.', ephemeral: true });

        if ((estoque[produtoId] || []).length === 0)
            return interaction.reply({ content: '❌ Este produto está sem estoque no momento.', ephemeral: true });

        const pKey = `${guildId}:${interaction.user.id}`;
        const state = painelState[pKey] || {};
        let variacaoTexto = null;
        if (Array.isArray(produto.variacoes) && produto.variacoes.length > 1) {
            if (state.produtoIdCompra !== produtoId || state.variacaoIdx === undefined)
                return interaction.reply({ content: '⚠️ Selecione uma variação no menu acima antes de comprar!', ephemeral: true });
            variacaoTexto = produto.variacoes[parseInt(state.variacaoIdx)];
        } else if (Array.isArray(produto.variacoes) && produto.variacoes.length === 1) {
            variacaoTexto = produto.variacoes[0];
        }

        await interaction.deferReply({ ephemeral: true });

        const guild     = interaction.guild;
        const nomeCanal = `compra-${interaction.user.username.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20)}`;

        const existente = guild.channels.cache.find(c => c.name === nomeCanal && tickets[c.id]);
        if (existente)
            return interaction.editReply(`❌ Você já tem um ticket aberto: ${existente}`);

        const canal = await guild.channels.create({
            name: nomeCanal,
            type: ChannelType.GuildText,
            permissionOverwrites: [
                { id: guild.id,            deny:  [PermissionsBitField.Flags.ViewChannel] },
                { id: interaction.user.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages] },
                { id: client.user.id,      allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages] },
                ...(config.cargo_staff ? [{ id: config.cargo_staff, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages] }] : [])
            ]
        });

        tickets[canal.id] = {
            guildId,
            produtoId,
            variacao:  variacaoTexto,
            userId:    interaction.user.id,
            entregue:  false,
            avaliou:   false
        };

        if (painelState[pKey]) {
            delete painelState[pKey].variacaoIdx;
            delete painelState[pKey].produtoIdCompra;
        }

        const embedTicket = new EmbedBuilder()
            .setTitle('🛒 Pedido de Compra — BOT DE LOJA')
            .setDescription(`Olá ${interaction.user}! Realize o pagamento via **PIX** e clique em **✅ Confirmar PIX**.`)
            .addFields(
                { name: '📦 Produto',   value: produto.nome,          inline: true },
                { name: '💰 Valor',     value: `R$ ${produto.preco}`, inline: true },
                ...(variacaoTexto ? [{ name: '🎛️ Variação', value: variacaoTexto, inline: true }] : []),
                { name: '💳 Chave PIX', value: `\`\`\`${config.chave_pix}\`\`\`` },
                { name: '⚠️ Importante', value: '> Após pagar clique em **✅ Confirmar PIX**.\n> Não chame membros da equipe no privado.' }
            )
            .setColor('Yellow')
            .setFooter({ text: 'BOT DE LOJA • Pagamento PIX' });
        if (produto.imagem) embedTicket.setThumbnail(produto.imagem);

        await canal.send({
            content: `${interaction.user}`,
            embeds:  [embedTicket],
            components: [new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId(`confirmar_pix_${canal.id}`).setLabel('✅ Confirmar PIX').setStyle(ButtonStyle.Success),
                new ButtonBuilder().setCustomId(`fechar_ticket_${canal.id}`).setLabel('🔒 Fechar Ticket').setStyle(ButtonStyle.Secondary),
                new ButtonBuilder().setCustomId(`cancelar_ticket_${canal.id}`).setLabel('❌ Cancelar').setStyle(ButtonStyle.Danger)
            )]
        });

        await interaction.editReply(`✅ Ticket criado! Acesse: ${canal}`);

        const canalLogs = resolverCanal(guild, config.canal_logs, 'logs-tickets');
        if (canalLogs) {
            const embedLog = new EmbedBuilder()
                .setTitle('📞 Novo Ticket Criado — BOT DE LOJA')
                .addFields(
                    { name: '👤 Comprador', value: `<@${interaction.user.id}>`, inline: true },
                    { name: '📦 Produto',   value: produto.nome,                inline: true },
                    { name: '💰 Valor',     value: `R$ ${produto.preco}`,       inline: true },
                    ...(variacaoTexto ? [{ name: '🎛️ Variação', value: variacaoTexto, inline: true }] : []),
                    { name: '🎫 Ticket',   value: `${canal}` }
                )
                .setColor('Blue')
                .setTimestamp()
                .setFooter({ text: 'BOT DE LOJA • Logs de Tickets' });
            await canalLogs.send({ embeds: [embedLog] })
                .catch(e => console.error('[ERRO logs]', e.message));
        }
        return;
    }

    // ---------------------------------------------------
    //   BOTÃO: confirmar_pix_<canalId>
    // ---------------------------------------------------
    if (interaction.isButton() && interaction.customId.startsWith('confirmar_pix_')) {
        const canalId = interaction.customId.replace('confirmar_pix_', '');
        const dados   = tickets[canalId];
        if (!dados)
            return interaction.reply({ content: '❌ Ticket não encontrado.', ephemeral: true });
        if (interaction.user.id !== dados.userId)
            return interaction.reply({ content: '❌ Apenas o dono do ticket pode confirmar.', ephemeral: true });

        await interaction.reply({ content: '⏳ PIX enviado para análise! Aguarde a confirmação da equipe...', ephemeral: true });

        await interaction.message.edit({
            components: [new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId(`confirmar_pix_${canalId}`).setLabel('⏳ Aguardando confirmação...').setStyle(ButtonStyle.Success).setDisabled(true),
                new ButtonBuilder().setCustomId(`fechar_ticket_${canalId}`).setLabel('🔒 Fechar Ticket').setStyle(ButtonStyle.Secondary),
                new ButtonBuilder().setCustomId(`cancelar_ticket_${canalId}`).setLabel('❌ Cancelar').setStyle(ButtonStyle.Danger).setDisabled(true)
            )]
        }).catch(() => {});

        const tGuildId = dados.guildId;
        const config   = getConfig(tGuildId);
        const produtos = getProdutos(tGuildId);
        const produto  = produtos[dados.produtoId];
        const usuario  = await interaction.guild.members.fetch(dados.userId).catch(() => null);

        const canalPix = resolverCanal(interaction.guild, null, 'confirmar-pix');
        if (!canalPix)
            return interaction.followUp({ content: '❌ Canal `confirmar-pix` não encontrado! Crie um canal com esse nome.', ephemeral: true });

        const embedPix = new EmbedBuilder()
            .setTitle('💳 Novo PIX para Confirmar — BOT DE LOJA')
            .addFields(
                { name: '👤 Comprador', value: usuario ? `${usuario}` : `<@${dados.userId}>`, inline: true },
                { name: '📦 Produto',   value: produto?.nome  || '?',                         inline: true },
                { name: '💰 Valor',     value: `R$ ${produto?.preco || '?'}`,                 inline: true },
                ...(dados.variacao ? [{ name: '🎛️ Variação', value: dados.variacao, inline: true }] : []),
                { name: '🎫 Ticket',   value: `<#${canalId}>` }
            )
            .setColor('Orange')
            .setTimestamp();
        if (produto?.imagem) embedPix.setThumbnail(produto.imagem);

        await canalPix.send({
            embeds: [embedPix],
            components: [new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId(`pix_ok_${canalId}`).setLabel('✅ PIX Confirmado').setStyle(ButtonStyle.Success),
                new ButtonBuilder().setCustomId(`pix_nao_${canalId}`).setLabel('❌ PIX Não Confirmado').setStyle(ButtonStyle.Danger)
            )]
        });
        return;
    }

    // ---------------------------------------------------
    //   BOTÃO: pix_ok_<canalId>
    // ---------------------------------------------------
    if (interaction.isButton() && interaction.customId.startsWith('pix_ok_')) {
        const canalId  = interaction.customId.replace('pix_ok_', '');
        const dados    = tickets[canalId];

        if (!dados)
            return interaction.reply({ content: '❌ Ticket não encontrado ou já processado.', ephemeral: true });

        const tGuildId = dados.guildId;
        const config   = getConfig(tGuildId);

        if (!isStaff(interaction.member, config))
            return interaction.reply({ content: '❌ Apenas Staff.', ephemeral: true });

        const estoque = getEstoque(tGuildId);
        const itens   = estoque[dados.produtoId] || [];
        if (itens.length === 0)
            return interaction.reply({ content: '❌ Sem estoque! Use `!adicionarestoque`.', ephemeral: true });

        const item = itens.shift();
        estoque[dados.produtoId] = itens;
        salvarEstoque(tGuildId, estoque);
        dados.entregue = true;

        await interaction.update({ components: [] });

        if (config.cargo_cliente) {
            const membro = await interaction.guild.members.fetch(dados.userId).catch(() => null);
            if (membro) await membro.roles.add(config.cargo_cliente).catch(e => console.error('[ERRO cargo_cliente]', e.message));
        }

        const produtos    = getProdutos(tGuildId);
        const produto     = produtos[dados.produtoId];
        const ticketCanal = interaction.guild.channels.cache.get(canalId);

        if (ticketCanal) {
            const embedEntrega = new EmbedBuilder()
                .setTitle('✅ Produto Entregue! — BOT DE LOJA')
                .setDescription(`<@${dados.userId}>, sua compra foi confirmada!`)
                .addFields(
                    { name: '📦 Produto', value: produto?.nome || '?' },
                    ...(dados.variacao ? [{ name: '🎛️ Variação', value: dados.variacao }] : []),
                    { name: '🎁 Seu Item', value: `\`\`\`${item}\`\`\`` }
                )
                .setColor('Green')
                .setFooter({ text: 'BOT DE LOJA • Agradecemos a preferência!' })
                .setTimestamp();
            if (produto?.imagem) embedEntrega.setThumbnail(produto.imagem);

            await ticketCanal.send({
                content: `<@${dados.userId}>`,
                embeds:  [embedEntrega],
                components: [new ActionRowBuilder().addComponents(
                    new ButtonBuilder().setCustomId(`fechar_ticket_${canalId}`).setLabel('🔒 Fechar Ticket').setStyle(ButtonStyle.Secondary)
                )]
            });
        }

        const canalVendas = resolverCanal(interaction.guild, config.canal_vendas, 'vendas');
        if (canalVendas) {
            const embedVenda = new EmbedBuilder()
                .setTitle('💵 Nova Venda Realizada! — BOT DE LOJA')
                .addFields(
                    { name: '👤 Comprador', value: `<@${dados.userId}>`,          inline: true },
                    { name: '📦 Produto',   value: produto?.nome  || '?',         inline: true },
                    { name: '💰 Valor',     value: `R$ ${produto?.preco || '?'}`, inline: true },
                    ...(dados.variacao ? [{ name: '🎛️ Variação', value: dados.variacao, inline: true }] : [])
                )
                .setColor('Green')
                .setTimestamp()
                .setFooter({ text: 'BOT DE LOJA • Controle de Vendas' });
            if (produto?.imagem) embedVenda.setThumbnail(produto.imagem);
            await canalVendas.send({ embeds: [embedVenda] })
                .catch(e => console.error('[ERRO canal vendas]', e.message));
        }
        return;
    }

    // ---------------------------------------------------
    //   BOTÃO: pix_nao_<canalId>
    // ---------------------------------------------------
    if (interaction.isButton() && interaction.customId.startsWith('pix_nao_')) {
        const canalId  = interaction.customId.replace('pix_nao_', '');
        const dados    = tickets[canalId];
        const tGuildId = dados?.guildId || guildId;
        const config   = getConfig(tGuildId);

        if (!isStaff(interaction.member, config))
            return interaction.reply({ content: '❌ Apenas Staff.', ephemeral: true });

        await interaction.update({ components: [] });

        const canal = interaction.guild.channels.cache.get(canalId);
        if (canal)
            await canal.send(`<@${dados?.userId}> ❌ **Pagamento não confirmado.** Verifique o valor e tente novamente.`);
        return;
    }

    // ---------------------------------------------------
    //   BOTÃO: cancelar_ticket_<canalId>
    // ---------------------------------------------------
    if (interaction.isButton() && interaction.customId.startsWith('cancelar_ticket_')) {
        const dados      = tickets[interaction.channel.id];
        const tGuildId   = dados?.guildId || guildId;
        const config     = getConfig(tGuildId);
        const podeFechar = isStaff(interaction.member, config) || interaction.user.id === dados?.userId;

        if (!podeFechar)
            return interaction.reply({ content: '❌ Sem permissão.', ephemeral: true });

        await interaction.reply('🔒 Cancelando ticket em 3 segundos...');
        delete tickets[interaction.channel.id];
        setTimeout(() => interaction.channel.delete().catch(() => {}), 3000);
        return;
    }

    // ---------------------------------------------------
    //   BOTÃO: fechar_ticket_<canalId>
    // ---------------------------------------------------
    if (interaction.isButton() && interaction.customId.startsWith('fechar_ticket_')) {
        const dados      = tickets[interaction.channel.id];
        const tGuildId   = dados?.guildId || guildId;
        const config     = getConfig(tGuildId);
        const podeFechar = isStaff(interaction.member, config) || interaction.user.id === dados?.userId;

        if (!podeFechar)
            return interaction.reply({ content: '❌ Sem permissão para fechar este ticket.', ephemeral: true });

        if (dados && dados.entregue && !dados.avaliou && interaction.user.id === dados.userId)
            return interaction.showModal(buildAvaliacaoModal(interaction.channel.id));

        await interaction.reply('🔒 Ticket sendo fechado em 5 segundos...');
        delete tickets[interaction.channel.id];
        setTimeout(() => interaction.channel.delete().catch(() => {}), 5000);
        return;
    }

    // ---------------------------------------------------
    //   MODAL: avaliacao_modal_<canalId>
    // ---------------------------------------------------
    if (interaction.isModalSubmit() && interaction.customId.startsWith('avaliacao_modal_')) {
        const canalId  = interaction.customId.replace('avaliacao_modal_', '');
        const dados    = tickets[canalId] || tickets[interaction.channel.id];
        const tGuildId = dados?.guildId || guildId;
        const config   = getConfig(tGuildId);

        const notaRaw = interaction.fields.getTextInputValue('nota').trim();
        const nota    = parseInt(notaRaw);

        if (isNaN(nota) || nota < 1 || nota > 5)
            return interaction.reply({ content: '❌ Nota inválida. Digite um número entre **1** e **5**.', ephemeral: true });

        const comentario = interaction.fields.getTextInputValue('comentario').trim();
        const estrelas   = '⭐'.repeat(nota);

        if (dados) dados.avaliou = true;

        await interaction.reply({ content: '✅ Avaliação enviada com sucesso! O ticket será fechado em 5 segundos.', ephemeral: true });

        const produtos   = getProdutos(tGuildId);
        const nomeProduto = dados?.produtoId
            ? (produtos[dados.produtoId]?.nome || 'Desconhecido')
            : 'Desconhecido';

        const embedFeed = new EmbedBuilder()
            .setTitle('💖 Nova Avaliação — BOT DE LOJA')
            .setDescription(`> ${comentario}`)
            .addFields(
                { name: '👤 Cliente', value: `<@${interaction.user.id}>`, inline: true },
                { name: '⭐ Nota',    value: estrelas,                    inline: true },
                { name: '📦 Produto', value: nomeProduto,                 inline: true }
            )
            .setColor('Pink')
            .setThumbnail(interaction.user.displayAvatarURL())
            .setTimestamp()
            .setFooter({ text: 'BOT DE LOJA • Sistema de Avaliação' });

        const canalFeedback = resolverCanal(interaction.guild, config.canal_feedbacks, 'feedbacks');
        if (canalFeedback) {
            await canalFeedback.send({ content: `<@${interaction.user.id}>`, embeds: [embedFeed] })
                .catch(e => console.error('[ERRO feedbacks]', e.message));
        } else {
            console.warn('[AVISO] Canal de feedbacks não configurado. Use !setfeedbacks #canal');
        }

        delete tickets[interaction.channel.id];
        setTimeout(() => interaction.channel.delete().catch(() => {}), 5000);
        return;
    }

    } catch (err) {
        console.error('[ERRO interação]', err);
        try {
            if (!interaction.replied && !interaction.deferred)
                await interaction.reply({ content: '❌ Ocorreu um erro inesperado. Tente novamente.', ephemeral: true });
            else if (interaction.deferred)
                await interaction.editReply({ content: '❌ Ocorreu um erro inesperado. Tente novamente.' });
        } catch (_) {}
    }
});

// =====================================================
//   LOGIN
// =====================================================
client.login(process.env.TOKEN);
