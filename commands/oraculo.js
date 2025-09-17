// commands/oraculo.js
const { GoogleGenerativeAI } = require('@google/generative-ai');
const { EmbedBuilder } = require('discord.js');
const { COR_PRINCIPAL, ORACULO_PROMPT_BASE } = require('../config');
const { fetch } = require('undici'); // Usando fetch do undici, já presente no discord.js

// Acessa as variáveis de ambiente
const GOOGLE_CLOUD_PROJECT_ID = process.env.GOOGLE_CLOUD_PROJECT_ID;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

// Inicializa o cliente da API do Gemini
const genAI = new GoogleGenerativeAI(GEMINI_API_KEY);

module.exports = {
    name: 'oraculo',
    description: 'Faz uma pergunta ao Oráculo (AI) e recebe uma resposta.',
    aliases: ['o'],
    requiresRole: false,
    
    async execute(message, args) {
        if (args.length === 0 && message.attachments.size === 0) {
            return message.reply('🔮 Você deve fazer uma pergunta para o Oráculo. Ex: `!oraculo Qual é o destino do meu personagem?`');
        }

        const pergunta = args.join(' ');
        const thinkingMessage = await message.reply('🔮 O Oráculo está consultando o destino...');
        let imagePart = null;

        try {
            if (message.attachments.size > 0) {
                const attachment = message.attachments.first();
                const imageBuffer = await fetch(attachment.url).then(res => res.arrayBuffer()).then(arrayBuffer => Buffer.from(arrayBuffer));
                
                const base64Image = imageBuffer.toString('base64');
                
                imagePart = {
                    inlineData: {
                        data: base64Image,
                        mimeType: attachment.contentType
                    }
                };
            }

            const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });

            const contents = [
                { role: 'user', parts: [{ text: ORACULO_PROMPT_BASE }] },
                { role: 'model', parts: [{ text: "Estou pronto para guiar. O que você deseja saber?" }] },
                { 
                    role: 'user', 
                    parts: [
                        { text: pergunta },
                        ...(imagePart ? [imagePart] : [])
                    ]
                }
            ];

            const result = await model.generateContent({ contents });
            const response = await result.response;
            const text = response.text();

            const MAX_LENGTH = 4096;
            const textParts = text.match(new RegExp(`.{1,${MAX_LENGTH}}`, 'g'));

            if (textParts) {
                for (let i = 0; i < textParts.length; i++) {
                    const embed = new EmbedBuilder()
                        .setColor(COR_PRINCIPAL)
                        .setDescription(textParts[i]);

                    if (i === 0) {
                        embed.setTitle('🔮 Resposta do Oráculo');
                        embed.setFooter({ text: `Pergunta de ${message.author.username}` });
                        await thinkingMessage.edit({ content: '', embeds: [embed] });
                    } else {
                        await message.channel.send({ embeds: [embed] });
                    }
                }
            }

        } catch (error) {
            console.error('Erro ao chamar a API do Gemini:', error);
            await thinkingMessage.edit('❌ O Oráculo falhou em sua consulta. O serviço da IA está sobrecarregado. Por favor, tente novamente em alguns instantes.');
        }
    },
};