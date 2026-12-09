# Instalar em um servidor

::: warning Acesso restrito por enquanto
O bot ainda está em testes com o grupo original. Ele sai sozinho de servidores que não estão na lista de permitidos. Se quiser usar na sua mesa, [abra uma issue no GitHub](https://github.com/JiukOn/CoalizaoRPG-BOT/issues) pedindo acesso.
:::

## 1. Adicione o bot

Use o botão **Adicionar ao servidor** da [página inicial](/). É preciso ter a permissão **Gerenciar servidor**. O bot não pede nenhuma permissão de canal: ele só responde aos slash commands e não lê as mensagens do servidor.

## 2. Prepare a planilha de fichas

As fichas ficam numa planilha do Google Sheets da sua mesa.

1. Faça uma cópia da planilha modelo do Coalizão (peça o link na issue de acesso). Ela precisa ter a aba **`Base`**, que é copiada para cada ficha nova, e uma aba por personagem no mesmo layout.
2. No Discord, rode `/configurar ver` e copie o e-mail da **conta de serviço** que aparece lá.
3. Na planilha, clique em **Compartilhar** e adicione esse e-mail como **Editor**. Não precisa tornar a planilha pública.
4. Rode `/configurar planilha` com o link da planilha. O bot confere as abas e avisa se alguma estiver fora do layout.

## 3. Defina os cargos

`/configurar cargos` escolhe:

- **Cargo de mestre:** quem gera os códigos de acesso das fichas, aprova vínculos, assume personagens e edita qualquer ficha. Sem ele, o mestre é quem pode gerenciar o servidor.
- **Cargo de jogador:** quem pode usar os comandos de jogo. Sem ele, todos podem.

## 4. Ligue o Oráculo (opcional)

O Oráculo usa chaves de IA do próprio servidor: uma de cada provedor que quiser (Gemini, Claude e/ou Azure). Veja [Oráculo e chaves de IA](/ia) para gerar a chave e depois rode `/configurar ia chave`. Com `/configurar oraculo` você restringe as perguntas a um canal.

## 5. Avise os jogadores

Mande o [Guia do jogador](/jogador): cada um vincula ou cria o próprio personagem e já pode rolar com os atributos da ficha.

## Remover o bot

Expulse o bot do servidor pelo Discord. Os dados do servidor (vínculos, configuração e chave de IA cifrada) ficam guardados caso ele tenha sido removido por engano; para apagá-los de vez, veja [Privacidade](/privacidade#apagar-dados).
