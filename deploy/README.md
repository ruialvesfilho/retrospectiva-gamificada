# Publicação manual na VM

Esta estrutura instala o RetroLabs com Node.js 22, systemd, Nginx, SQLite persistente e releases versionadas.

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

O instalador cria o usuário `retrospectivapp`, diretórios em `/opt` e o service systemd. Ele não instala, reinicia nem altera o Nginx existente, para evitar impacto nos sites já publicados.

Edite os parâmetros reais:

```bash
sudo nano /opt/retrospectivapp/shared/.env
```

Valores importantes:

```env
PORT=3000
APP_URL=https://retro.seudominio.com.br
ALLOWED_DOMAIN=seudominio.com.br
DEV_MOCK_AUTH=false
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
JWT_SECRET=gere-uma-chave-aleatoria-forte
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

Os IPs devem corresponder. Configure o Google OAuth com este URI de redirecionamento exato:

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

O serviço de produção escuta somente em `127.0.0.1:3000`. Para adicionar um vhost independente ao Nginx existente:

```bash
sudo install -m 0644 deploy/nginx/retrospectivapp.conf \
  /etc/nginx/sites-available/retroapp.duckdns.org
sudo ln -s /etc/nginx/sites-available/retroapp.duckdns.org \
  /etc/nginx/sites-enabled/retroapp.duckdns.org
sudo nginx -t
sudo systemctl reload nginx
```

Se o link já existir, não o recrie. Antes de habilitar, confira `nginx -T` e certifique-se de que nenhum vhost atual usa `retroapp.duckdns.org`. Em seguida emita o certificado sem modificar manualmente o vhost financeiro:

```bash
sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d retroapp.duckdns.org
```

O plugin Certbot atualiza o vhost novo para HTTPS. Depois, valide `sudo nginx -t`, `sudo systemctl status retrospectivapp --no-pager` e `curl -fsS https://retroapp.duckdns.org/api/health`.

Mantenha no firewall da VM e da Cloud Magalu somente as portas públicas necessárias (SSH, HTTP e HTTPS). Não abra a porta 3000.

## Primeiro deploy

Copie o projeto para a VM ou faça o clone em `/opt/retrospectivapp/src` e execute:

```bash
cd /caminho/do/codigo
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

Depois de enviar os arquivos atualizados para a VM:

```bash
cd /caminho/do/codigo
sudo ./deploy/deploy.sh
```

Todo deploy gera automaticamente um backup antes da implantação.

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

## Operação

```bash
./deploy/status.sh
sudo systemctl status retrospectivapp
sudo journalctl -u retrospectivapp -n 100 -f
sudo systemctl restart nginx
sudo systemctl restart retrospectivapp
```

## APT ocupado por uma tarefa automática

Se `apt-get` informar que outro processo mantém o lock, não remova arquivos de lock. Identifique o processo com `ps`/`fuser` e aguarde ou pare o serviço responsável de forma controlada. O timer `apt-daily.timer` pode permanecer ativo mesmo depois de parar `apt-daily.service`; isso é normal. Quando o processo terminar, valide com `sudo apt-get update` antes de repetir o instalador.

## Firewall na VM

Libere pelo menos HTTP/HTTPS e SSH:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

## Importante

- Não use `DEV_MOCK_AUTH=true` em produção.
- Configure um `JWT_SECRET` persistente e privado.
- Preserve `/opt/retrospectivapp/data` e `/opt/retrospectivapp/shared`.
- Faça backup antes de mudanças no schema ou restauração.
- A porta interna `3000` não precisa ser pública; o Nginx deve receber o tráfego externo.
- O login WebSocket usa tickets aleatórios, de uso único e expiração curta; o JWT de sessão não deve ser colocado em URLs.
- O callback OAuth exige `state` de uso único, validado no servidor e no navegador.
