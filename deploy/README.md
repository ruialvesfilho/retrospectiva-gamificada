# Publicação manual na VM

Este guia cobre o ambiente de produção do RetroLabs na VM Ubuntu 24.04 da Cloud Magalu. O processo Node.js 22 roda com systemd, o SQLite fica em armazenamento persistente e o Nginx existente encaminha o hostname do RetroLabs sem substituir o site financeiro.

## Checkpoint de produção

- Hostname: `retroapp.duckdns.org`
- Site existente preservado: `controle-financeiro.duckdns.org`
- Nginx atende os dois hostnames nas portas 80/443.
- RetroLabs é servido pelo systemd e escuta apenas em `127.0.0.1:3000`; não abra essa porta externamente.
- Certificado Let's Encrypt emitido pelo Certbot; a renovação automática está agendada.
- O health check local foi confirmado com HTTP 200 e `{"ok":true,"sqlite":"WAL"}`.
- O deploy validou build, lint e 8 testes automatizados; o funcionamento da aplicação em produção foi confirmado.

O nome e as credenciais de domínio/email continuam sendo configuração do operador. Nunca inclua segredos, o conteúdo do `.env` ou o token DuckDNS em commits, tickets ou mensagens.

## Layout em `/opt/retrospectivapp`

```text
/opt/retrospectivapp/
├── current -> releases/AAAAMMDDTHHMMSSZ
├── releases/
├── shared/.env
├── data/retrospective.db
└── backups/
```

O `.env` e o banco ficam fora das releases. Atualizações não apagam os dados nem os segredos.

## Primeira instalação

Na máquina virtual, como usuário com `sudo`:

```bash
sudo apt-get update
sudo apt-get install -y git
git clone URL_DO_REPOSITORIO /tmp/retrospectivapp
cd /tmp/retrospectivapp
sudo ./deploy/install.sh
```

O instalador cria o usuário `retrospectivapp`, diretórios em `/opt` e o service systemd. Ele não instala, reinicia nem altera a configuração do Nginx existente. Entretanto, ele executa `apt-get update` e instala/atualiza alguns pacotes do sistema; o Ubuntu pode reiniciar serviços que usam bibliotecas atualizadas. Execute essa etapa em uma janela adequada e confira os serviços já existentes depois.

O instalador é para provisionamento inicial. **Não o execute em cada atualização.**

Edite os parâmetros reais:

```bash
sudo nano /opt/retrospectivapp/shared/.env
```

Valores importantes:

```env
PORT=3000
APP_URL=https://retroapp.duckdns.org
ALLOWED_DOMAIN=seudominio.com.br
DEV_MOCK_AUTH=false
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
JWT_SECRET=segredo-persistente-gerado-pelo-instalador
```

Gere o segredo JWT:

```bash
openssl rand -hex 32
```

Para o ambiente atual, o hostname dedicado é `retroapp.duckdns.org`. Confirme que resolve para o IP público da VM:

```bash
getent ahostsv4 retroapp.duckdns.org
curl -4 https://api.ipify.org
```

Os IPs devem corresponder. No cliente OAuth do tipo aplicação Web no Google Cloud Console, configure:

- Origem JavaScript autorizada: `https://retroapp.duckdns.org`
- URI de redirecionamento autorizado:

```text
https://retroapp.duckdns.org/auth/callback
```

No arquivo `/opt/retrospectivapp/shared/.env`, defina os valores reais:

```env
APP_URL=https://retroapp.duckdns.org
ALLOWED_DOMAIN=dominio-corporativo.com
DEV_MOCK_AUTH=false
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
```

`ALLOWED_DOMAIN` é o domínio das contas de e-mail corporativas autorizadas, não `duckdns.org`. Preserve o `JWT_SECRET` persistente que o instalador gerou; nunca o publique nem o regenere durante deploy.

O serviço de produção escuta somente em `127.0.0.1:3000`. O arquivo `deploy/nginx/retrospectivapp.conf` é um vhost separado para `retroapp.duckdns.org`. Antes de instalá-lo, confirme que esse hostname não está definido por outro vhost. Execute a criação do symlink somente na primeira instalação:

```bash
sudo install -m 0644 deploy/nginx/retrospectivapp.conf \
  /etc/nginx/sites-available/retroapp.duckdns.org
sudo ln -s /etc/nginx/sites-available/retroapp.duckdns.org \
  /etc/nginx/sites-enabled/retroapp.duckdns.org
sudo nginx -t
sudo systemctl reload nginx
```

Se o link já existir, pule o comando `ln -s`. Confira `sudo nginx -T` e valide a sintaxe antes de recarregar. Para um ambiente novo, emita o certificado para o hostname. No ambiente atual, o certificado já foi emitido com sucesso:

```bash
sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d retroapp.duckdns.org
```

O plugin Certbot atualiza o vhost novo para HTTPS. Não edite nem substitua o vhost `controle-financeiro.duckdns.org`. Depois de mudanças, valide `sudo nginx -t` e recarregue com `sudo systemctl reload nginx` (não é necessário reiniciar o Nginx).

Mantenha no firewall da VM e nas regras de rede da Cloud Magalu somente as portas públicas necessárias (SSH, HTTP e HTTPS). Não abra a porta 3000. O firewall atual já permite SSH e o perfil Nginx; antes de alterar regras, inspecione o estado com `sudo ufw status` e evite executar `ufw enable` sem confirmar a regra de SSH para não perder acesso à VM.

## Primeiro deploy

No diretório do clone atualizado na VM (por exemplo, `/tmp/retrospectivapp`), execute:

```bash
cd /tmp/retrospectivapp/
sudo ./deploy/deploy.sh
```

O deploy:

1. cria um backup SQLite, ou informa que ele será ignorado caso seja o primeiro deploy e o banco ainda não exista;
2. cria uma release datada;
3. copia os arquivos sem incluir `.env`, banco local, `node_modules` ou build antigo;
4. executa `npm ci` como o usuário de serviço;
5. gera o build;
6. executa lint e testes;
7. troca o symlink `current`;
8. reinicia o service;
9. confirma `/api/health` e restaura a versão anterior se a nova release não iniciar.

Execute o deploy com `sudo`; o script sincroniza a unidade systemd, cujo processo roda como `retrospectivapp`. Não publique a porta 3000.

## Atualização

Para atualizar a aplicação depois de publicar mudanças na branch `main`:

```bash
cd /tmp/retrospectivapp/
git pull --ff-only origin main
sudo ./deploy/deploy.sh
```

O deploy gera automaticamente um backup antes da implantação, executa `npm ci`, build, lint e testes, sincroniza a unidade systemd e verifica o health. Se a release nova não iniciar, o script tenta restaurar a release anterior. Não execute `install.sh` novamente para atualizar o código.

Depois, confirme serviço, resposta HTTP e interface pública:

```bash
sudo systemctl status retrospectivapp --no-pager
curl -i --max-time 5 http://127.0.0.1:3000/api/health
curl -i --max-time 10 https://retroapp.duckdns.org/api/health
sudo ss -ltnp | grep ':3000'
```

O socket do Node deve aparecer como `127.0.0.1:3000`, nunca `0.0.0.0:3000` ou `[::]:3000`.

## Rollback

Volta para a penúltima release:

```bash
sudo ./deploy/rollback.sh
```

Ou para uma release específica:

```bash
sudo ./deploy/rollback.sh 20261127T090000Z
```

O rollback não restaura o banco. Use restore separadamente caso uma migração ou dado precise ser revertido.

## Backup

```bash
sudo ./deploy/backup.sh
```

Os backups ficam em `/opt/retrospectivapp/backups` e são retidos por 30 dias.

## Restauração

```bash
sudo ./deploy/restore.sh /opt/retrospectivapp/backups/retrospective-AAAA.sqlite3
```

Antes da restauração, o script para o serviço e cria uma cópia de segurança do banco atual.

## Limpeza total do banco

Apaga **todos** os registros de retrospectivas (todas as tabelas) e roda `VACUUM`. O banco **não** é recriado com sala demo: a partir desta versão, um banco vazio permanece vazio após o restart.

```bash
sudo ./deploy/clean-database.sh --dry-run   # apenas mostra a contagem por tabela
sudo ./deploy/clean-database.sh             # pede confirmação digitada (LIMPAR)
```

O script faz backup antes (`backup.sh`), para o serviço durante a limpeza, devolve posse/permissão do arquivo ao usuário `retrospectivapp`, reinicia o serviço e valida `/api/health`. Em caso de falha com o serviço parado, ele o religa automaticamente. Para desfazer, restaure o backup criado (veja a seção anterior). No desenvolvimento local, o equivalente é `python3 script/clean_database.py [--dry-run|--yes]`.

## Operação

```bash
./deploy/status.sh
sudo systemctl status retrospectivapp
sudo journalctl -u retrospectivapp -n 100 -f
sudo systemctl restart retrospectivapp
sudo nginx -t
sudo systemctl reload nginx
```

Use reload para aplicar mudanças de configuração do Nginx. Evite reiniciar o Nginx sem necessidade, pois ele também atende o site financeiro.

## TLS e renovação

O certificado atual de `retroapp.duckdns.org` foi emitido pelo Certbot e a renovação automática foi agendada. A simulação de renovação (`--dry-run`) ainda deve ser executada para validar o processo ponta a ponta:

```bash
sudo certbot certificates
sudo certbot renew --dry-run
systemctl list-timers --all | grep -i certbot
```

Após mudanças no DNS, Nginx ou Certbot, valide o endpoint público e mantenha as portas 80/443 acessíveis para a validação/renovação HTTP-01.

## APT ocupado por uma tarefa automática

Se `apt-get` informar que outro processo mantém o lock, não remova arquivos de lock. Identifique o processo com `ps`/`fuser` e aguarde ou pare o serviço responsável de forma controlada. O timer `apt-daily.timer` pode permanecer ativo mesmo depois de parar `apt-daily.service`; isso é normal. Quando o processo terminar, valide com `sudo apt-get update` antes de repetir o instalador.

Se um processo de atualização automática estiver genuinamente travado, consulte `systemctl status apt-daily.service`, `ps -fp PID` e `sudo fuser -v /var/lib/apt/lists/lock /var/lib/dpkg/lock-frontend`. Pare o serviço somente após identificar o processo; nunca apague locks nem encerre processos APT sem diagnóstico.

## Firewall na VM

Confira as regras atuais da VM e também o firewall/security group da Cloud Magalu:

```bash
sudo ufw status verbose
```

As regras devem permitir SSH e o perfil Nginx (HTTP/HTTPS), sem regra para TCP 3000. Se for necessário adicionar regras, preserve SSH antes de ativar/alterar o UFW e valide também as regras externas na Cloud Magalu.

## Endurecimento do sudo

O `sudo` de `ubuntu` é hoje irrestrito (`NOPASSWD:ALL`) e o `deploy.sh` executado em produção vive em `/tmp/retrospectivapp`, gravável pelo próprio usuário. Isso significa que os scripts que rodam como root podem ser editados por `ubuntu`.

O diagnóstico completo, o modelo de ameaça e as duas opções de correção estão em [`SEGURANCA-SUDOERS.md`](./SEGURANCA-SUDOERS.md). **Nenhuma mudança foi aplicada** — o documento é para decisão.

Ao restringir o `sudo`, lembre-se de que o `controle_financeiro.service` (o outro site da VM) também depende dele para reiniciar: qualquer regra restrita precisa incluí-lo explicitamente.

## Importante

- Não use `DEV_MOCK_AUTH=true` em produção.
- Configure um `JWT_SECRET` persistente e privado.
- Preserve `/opt/retrospectivapp/data` e `/opt/retrospectivapp/shared`.
- Faça backup antes de mudanças no schema ou restauração.
- A porta interna `3000` não precisa ser pública; o Nginx deve receber o tráfego externo.
- O login WebSocket usa tickets aleatórios, de uso único e expiração curta; o JWT de sessão não deve ser colocado em URLs.
- O callback OAuth exige `state` de uso único, validado no servidor e no navegador.
- O `state` OAuth e os tickets WebSocket são mantidos em memória; o desenho atual pressupõe um único processo. Reinícios invalidam fluxos/tickets pendentes. Se houver escala horizontal no futuro, use armazenamento compartilhado para esses estados.
