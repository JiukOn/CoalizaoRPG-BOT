// commands/ajuda.js
const { EmbedBuilder } = require('discord.js');
const { 
    COR_PRINCIPAL,
    todosOsItensData
} = require('../config');

// Extrai todos os tipos de item únicos do arquivo de dados para evitar "etc."
const tiposDeItens = [...new Set(todosOsItensData.map(item => 
    item.tipo.charAt(0).toUpperCase() + item.tipo.slice(1)))].join(', ');

const tiposDeListas = ['aura', 'personalidade', 'efeitosiniciais', 'classesiniciais'].join(', ');


module.exports = {
    name: 'ajuda',
    aliases: ['comandos'],
    description: 'Mostra a lista de todos os comandos do bot.',
    requiresRole: false, // Permite que qualquer pessoa use o comando de ajuda

    execute(message, args) {
        const embedAjuda = new EmbedBuilder()
            .setColor(COR_PRINCIPAL)
            .setTitle('📜 Lista de Comandos do Bot')
            .setDescription('Aqui estão todos os comandos disponíveis, com a sintaxe correta para cada um.')
            .addFields(
                { 
                    name: '🎲 Rolagens & Testes', 
                    value: '`!rolar <XdY>` ou `!r <XdY>` - Rola X dados de Y faces (padrão: `1d20`).\n' +
                           '`!teste <atr> <dif> [vantagem/desvantagem]` - Realiza um teste de atributo contra uma dificuldade. Ex: `!teste INT 15`.\n' +
                           '`!furtividade <atr> <nome_inimigo> <bônus_inimigo> [vantagem/desvantagem]` - Realiza um teste de furtividade contra um oponente.\n' +
                           '`!investigar <atr> <dificuldade>` - Realiza um teste de investigação contra uma dificuldade.', 
                    inline: false 
                },
                { 
                    name: '👤 Personagem', 
                    value: '`!minhaficha` ou `!ficha` - Mostra a sua ficha completa.\n' +
                           '`!inventario` ou `!inv` - Exibe seu inventário.\n' +
                           '`!equipamento` ou `!equip` - Mostra seus itens equipados.\n' +
                           '`!novaficha` - Inicia o processo interativo de criação de personagem.\n' +
                           '`!editarficha <campo> <valor>` - Permite editar um campo na sua própria ficha. Ex: `!editarficha historia Minha história aqui.`\n' +
                           '`!apelido <nome-do-personagem>` - Altera seu apelido no servidor para o nome do seu personagem.', 
                    inline: false 
                },
                { 
                    name: '📖 Informações', 
                    value: '`!item <nome do item | ID>` - Exibe detalhes de um item específico.\n' +
                           `\`!item list <tipo>\` - Lista todos os itens de um tipo. Tipos: **${tiposDeItens}**.\n` +
                           `\`!list <tipo>\` ou \`!lista <tipo>\` - Lista auras, personalidades, efeitos ou classes. Tipos: **${tiposDeListas}**`, 
                    inline: false 
                },
                { 
                    name: '⚔️ Iniciativa', 
                    value: '`!iniciativa` - Rola sua iniciativa e a adiciona à lista de combate.', 
                    inline: false 
                },
                { 
                    name: '🔮 Oráculo Menor', 
                    value: '`!oraculo <sua pergunta>` ou `!o <sua pergunta>` - Faz uma pergunta ao Oráculo e recebe uma resposta gerada por AI. Perfeito para buscar conselhos sobre a história ou destino de um personagem.', 
                    inline: false 
                },
                { 
                    name: '👑 Comandos do Mestre', 
                    value: '`!iniciativa <nome> <bônus>, ...` - Adiciona um ou mais personagens/monstros à lista de iniciativa.\n' +
                           '`!iniciativa reset` - Limpa a lista de iniciativa.\n' +
                           '`!editarficha <alvo> <campo> <valor>` - Permite que o mestre edite a ficha de qualquer personagem.', 
                    inline: false 
                }
            );
            
        return message.channel.send({ embeds: [embedAjuda] });
    },
};