# Deploy na VM da Azure

O bot roda na VM `CoalizaoBotUS` (Ubuntu 24.04, Standard_B2ats_v2, região North Central US) como um serviço do systemd. A região fica perto dos servidores do Discord e do Google: as chamadas levam ~100 ms, contra ~330–680 ms na South Africa North usada antes.

A VM **não tem IP público** (o IP fixo Standard era o único item cobrado, ~US$ 3,6/mês). A sub-rede `snet-bot` tem a saída padrão da Azure ligada (`defaultOutboundAccess=true`), então o bot sai para a internet por um IP implícito da Microsoft, sem custo. Não há entrada: manutenção é por `az vm run-command` (veja Operação). O GitHub Actions faz quatro coisas:

| Workflow | Quando | O que faz |
|---|---|---|
| `ci.yml` | push e PR, menos os que só mexem em `vtt/` | tipos, lint, formatação, testes, dados e partida do bot com dados falsos |
| `deploy.yml` | CI aprovado na `main` (ou manual) | aponta o ramo `producao` para o commit aprovado e, se a VM estiver ligada, reinicia o bot |
| `vtt.yml` | push e PR que mexem em `vtt/`, `compartilhado/` ou nas dependências | testa o VTT, sem publicar nada |
| `sessao.yml` | manual, ou agendado como reserva | liga (`az vm start`) ou desaloca (`az vm deallocate`) a VM |

Quem cumpre o horário (liga às 14:00 e desliga às 03:00, em Brasília) é a própria Azure, com dois Logic Apps criados por `deploy/agenda-azure.json` (Passo 4).

A VM nunca recebe código empurrado: a cada início, o serviço `coalizao-atualizar` baixa o ramo `producao` do repositório público, instala as dependências numa pasta nova e troca o link `atual`. Se o download falhar, o bot sobe com a versão que já estava no disco. As últimas 3 versões ficam guardadas.

O GitHub não guarda nenhuma senha: ele entra na Azure por OIDC, com uma identidade gerenciada que só pode ver, ligar, desalocar e reiniciar essa VM. Os segredos do bot (token do Discord, credencial do Google, chave mestra e o conteúdo secreto do mestre) ficam só na VM, em `/etc/coalizao/`.

## Layout na VM

| Caminho | Dono | Conteúdo |
|---|---|---|
| `/opt/coalizao/bin/atualizar.sh` | root | script de atualização |
| `/opt/coalizao/app/releases/<commit>` | coalizao | versões baixadas |
| `/opt/coalizao/app/atual` | coalizao | link para a versão no ar |
| `/etc/coalizao/env` | root (grupo coalizao lê) | variáveis do bot |
| `/etc/coalizao/google.json` | root (grupo coalizao lê) | conta de serviço do Google |
| `/etc/coalizao/mestre/` | root (grupo coalizao lê) | conteúdo secreto do Oráculo (fora do Git) |
| `/var/lib/coalizao/coalizao.db` | coalizao | banco SQLite |

O processo do bot roda como o usuário `coalizao`, sem login, e com o sistema em modo somente leitura, exceto `/var/lib/coalizao`. Ele não consegue alterar o próprio código.

## Passo 1: identidade do GitHub na Azure (uma vez)

No portal da Azure, abra o **Cloud Shell** (ícone `>_` no topo, modo Bash) e rode, trocando o grupo de recursos pelo da VM:

```bash
RG=<grupo-de-recursos-da-vm>
VM=CoalizaoBotUS
REPO=JiukOn/CoalizaoRPG-BOT
SUB=$(az account show --query id -o tsv)

# Identidade gerenciada (gratuita) que o GitHub vai usar.
az identity create -g "$RG" -n coalizao-github -o none
az identity federated-credential create -g "$RG" --identity-name coalizao-github \
  --name github-producao \
  --issuer https://token.actions.githubusercontent.com \
  --subject "repo:$REPO:environment:producao" \
  --audiences api://AzureADTokenExchange -o none

# Papel mínimo: ver, ligar, desalocar e rodar comandos na VM.
curl -fsSL "https://raw.githubusercontent.com/$REPO/main/deploy/papel-azure.json" \
  | sed -e "s|SUBSCRIPTION_ID|$SUB|" -e "s|RESOURCE_GROUP|$RG|" > papel.json
az role definition create --role-definition @papel.json -o none

PRINCIPAL=$(az identity show -g "$RG" -n coalizao-github --query principalId -o tsv)
az role assignment create --assignee-object-id "$PRINCIPAL" --assignee-principal-type ServicePrincipal \
  --role "Coalizao operador da VM" \
  --scope "$(az vm show -g "$RG" -n "$VM" --query id -o tsv)" -o none

echo "AZURE_CLIENT_ID=$(az identity show -g "$RG" -n coalizao-github --query clientId -o tsv)"
echo "AZURE_TENANT_ID=$(az account show --query tenantId -o tsv)"
echo "AZURE_SUBSCRIPTION_ID=$SUB"
```

O `curl` só funciona depois que `deploy/papel-azure.json` estiver na `main`; antes disso, cole o conteúdo do arquivo num `papel.json` à mão. Se a criação do papel personalizado for recusada, use o papel embutido **Virtual Machine Contributor** no mesmo escopo (só a VM): funciona, mas dá mais poder que o necessário.

O papel inclui `runCommand`, que executa comandos como root na VM. É o que permite reiniciar o bot sem abrir SSH para o GitHub; quem controla o ambiente `producao` do repositório controla a VM.

## Passo 2: ambiente no GitHub (uma vez)

Em **Settings → Environments → New environment**, crie `producao`. Em **Deployment branches**, restrinja a `main`. Depois, dentro do ambiente:

- **Secrets**: `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID` (os três valores que o Cloud Shell imprimiu).
- **Variables**: `AZURE_RESOURCE_GROUP` (o grupo da VM) e `AZURE_VM_NAME` = `CoalizaoBotUS`.

Esses IDs não são senhas, mas ficam como secrets para não aparecerem nos logs públicos.

## Passo 3: preparar a VM (uma vez)

Como a VM não tem IP público, a preparação usa um IP temporário (centavos pelas poucas horas) e uma regra de SSH aberta só para o seu IP:

```bash
az network public-ip create -g "$RG" -n CoalizaoBotUS-ip-temp -l northcentralus --sku Standard -o none
az network nic ip-config update -g "$RG" --nic-name CoalizaoBotUSVMNic -n ipconfigCoalizaoBotUS --public-ip-address CoalizaoBotUS-ip-temp -o none
az network nsg rule create -g "$RG" --nsg-name CoalizaoBotUS-nsg -n SSH-temporario --priority 300 \
  --access Allow --protocol Tcp --destination-port-ranges 22 --source-address-prefixes <seu-ip>/32 -o none
```

Do seu computador (PowerShell, na pasta do repositório):

```powershell
scp -i "$env:USERPROFILE\.ssh\CoalizaoBot_key.pem" -r deploy root\google.json knowledge\mestre jiuk@<ip-temporario>:~
ssh -i "$env:USERPROFILE\.ssh\CoalizaoBot_key.pem" jiuk@<ip-temporario>
```

Na VM (o Node 26 vai em `/usr/local` pelo tarball oficial e precisa do `libatomic1`):

```bash
sudo apt-get install -y git sqlite3 xz-utils libatomic1
curl -fsSLO https://nodejs.org/dist/v26.15.0/node-v26.15.0-linux-x64.tar.xz
sudo tar -xJf node-v26.15.0-linux-x64.tar.xz -C /usr/local --strip-components=1
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo "/swapfile none swap sw 0 0" | sudo tee -a /etc/fstab
sudo install -d -m 750 -o root -g root /etc/coalizao
sudo mv ~/google.json /etc/coalizao/google.json
rm -f ~/mestre/LEIAME.md && sudo mv ~/mestre /etc/coalizao/mestre   # conteúdo secreto do Oráculo
sudo bash ~/deploy/instalar.sh     # cria usuário, pastas e serviços
sudo nano /etc/coalizao/env        # preencha token, IDs, planilha e chave mestra
sudo bash ~/deploy/instalar.sh     # agora inicia o bot
journalctl -u coalizao -u coalizao-atualizar -f
```

Com o bot online, tire o IP e a regra (a VM continua saindo para a internet pela saída padrão):

```bash
az network nic ip-config update -g "$RG" --nic-name CoalizaoBotUSVMNic -n ipconfigCoalizaoBotUS --remove publicIpAddress -o none
az network public-ip delete -g "$RG" -n CoalizaoBotUS-ip-temp -o none
az network nsg rule delete -g "$RG" --nsg-name CoalizaoBotUS-nsg -n SSH-temporario -o none
```

Guarde uma cópia da `ORACULO_CHAVE_MESTRA` fora da VM (num gerenciador de senhas): se ela se perder, as chaves de IA dos servidores precisam ser configuradas de novo.

Na primeira execução o ramo `producao` ainda não existe. Ele é criado pelo `deploy.yml` no primeiro push à `main` com o CI verde, ou rodando **Actions → Deploy → Run workflow**.

**Atenção:** se o bot antigo (tag `legado-v1`) ainda estiver ligado em algum lugar com o mesmo token, os dois respondem ao mesmo tempo. Desligue-o antes de subir o novo.

## Passo 4: horário na Azure (uma vez)

No **Cloud Shell** (modo Bash), cole:

```bash
RG=$(az vm list --query "[?name=='CoalizaoBotUS'].resourceGroup | [0]" -o tsv)
az provider register -n Microsoft.Logic --wait
az deployment group create -g "$RG" -n agenda-coalizao \
  --template-uri https://raw.githubusercontent.com/JiukOn/CoalizaoRPG-BOT/main/deploy/agenda-azure.json \
  --query properties.provisioningState -o tsv
```

O resultado esperado é `Succeeded`. O comando cria os Logic Apps `coalizao-ligar` e `coalizao-desligar`, cada um com uma identidade própria que recebe o papel embutido **Desktop Virtualization Power On Off Contributor** só nesta VM. Nenhuma senha é criada. São duas execuções por dia, bem abaixo das 4.000 ações gratuitas por mês do plano Consumption; o histórico das execuções ocupa um armazenamento mínimo, que é cobrado à parte.

Para testar na hora, abra `coalizao-ligar` no portal e use **Executar**. O histórico na mesma tela mostra se cada execução deu certo.

Para mudar o horário, rode o comando de novo com `--parameters horaLigar=15 horaDesligar=2` (horas cheias, em Brasília) e ajuste `HORA_LIGAR`, `HORA_DESLIGAR` e os `cron` em `sessao.yml`. Para voltar atrás, apague os dois Logic Apps no portal.

## Manutenção sem SSH

Use **Executar comando → RunShellScript** no portal, ou no Cloud Shell:

```bash
az vm run-command invoke -g "$RG" -n CoalizaoBotUS --command-id RunShellScript \
  --scripts "journalctl -u coalizao -n 50 --no-pager"
```

Para algo mais longo (copiar arquivos, por exemplo), repita o IP temporário do passo 3 e tire-o no fim.

## Alerta de gasto (recomendado)

No portal: **Gerenciamento de Custos → Orçamentos → Adicionar**, escopo da assinatura Azure for Students, valor anual de US$ 100 e alertas em 50%, 80% e 100% para o seu e-mail. O alerta não desliga nada; só avisa antes de o crédito acabar.

## Operação

| Tarefa | Como |
|---|---|
| Sessão extra fora do horário | Actions → Sessão → Run workflow → `ligar` |
| Ver logs | `journalctl -u coalizao -n 100` via run-command |
| Reiniciar | `sudo systemctl restart coalizao` (também busca versão nova) |
| Voltar uma versão | `git push --force origin <commit-bom>:producao` e reinicie o bot |
| Mudar uma variável | edite `/etc/coalizao/env` e reinicie |
| Atualizar o conteúdo do mestre | copie os `.md` para `/etc/coalizao/mestre`, rode `sudo bash deploy/instalar.sh` (acerta as permissões) e reinicie |
| Atualizar os arquivos de `deploy/` na VM | copie a pasta de novo e rode `sudo bash deploy/instalar.sh` |
| Restaurar o banco | pare o bot, copie `/var/lib/coalizao/backups/coalizao-AAAA-MM-DD.db` para `/var/lib/coalizao/coalizao.db`, apague os arquivos `-wal` e `-shm` ao lado, acerte o dono com `chown coalizao:coalizao` e inicie |
| Backup manual do banco | `sudo sqlite3 /var/lib/coalizao/coalizao.db ".backup /tmp/coalizao.db"` (ou copie com o bot parado) |

O bot copia o próprio banco uma vez por dia em `/var/lib/coalizao/backups` e guarda as 14 cópias mais recentes. Elas protegem contra erro ou dado corrompido, mas ficam no mesmo disco: para se proteger da perda da VM, guarde uma cópia fora dela de vez em quando.

Com a mesa do VTT aberta, o bot também copia a campanha para `/var/lib/coalizao/campanhas/<servidor>`: uma por dia, até 5 por campanha e 10 por servidor. Só o mestre as vê, com `/mesa copias`. O bot não copia se restar menos de 1 GB livre no disco.

Para ver a saúde do bot sem entrar na VM, rode o workflow Sessão com `diagnostico`: ele conta os avisos e erros das últimas 24 horas. O registro do GitHub é público, então só aparecem as mensagens fixas do código, sem nomes, textos nem identificadores.

Quando a VM é ligada pelo workflow Sessão, ele confere se o bot ficou no ar. Se não ficou, a execução falha e o GitHub avisa por e-mail.

O agendamento do GitHub atrasa horas (em dezembro de 2026, de 3 a 20 horas) e é pausado se o repositório ficar 60 dias sem atividade. Por isso ele é só a reserva: cada execução olha o relógio e deixa a VM ligada das 14:00 às 03:00 e desligada fora disso, sem derrubar uma sessão por chegar atrasada. Uma sessão extra fora do horário pode ser encerrada por uma dessas execuções; se acontecer, ligue de novo.
