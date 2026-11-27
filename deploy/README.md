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

Quando definir um domínio para o RetroLabs, configure o DNS apontando para a VM e integre o proxy ao Nginx existente. O arquivo `deploy/nginx/retrospectivapp.conf` é apenas um exemplo: substitua `retro.example.com`, revise os vhosts atuais e teste com `sudo nginx -t` antes de recarregar o Nginx.

Para HTTPS, instale o certificado para o domínio escolhido:

```bash
sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d retro.seudominio.com.br
```

Não habilite um novo vhost nem altere o site atual antes de escolher o domínio e revisar a configuração do Nginx na VM.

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

Execute o deploy com `sudo`; os diretórios de releases, backups e o service pertencem ao usuário `retrospectivapp`.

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
