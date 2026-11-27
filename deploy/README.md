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

O instalador cria o usuário `retrospectivapp`, diretórios em `/opt`, o service systemd e a configuração básica do Nginx.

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

Para HTTPS, configure o DNS apontando para a VM e instale o certificado:

```bash
sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d retro.seudominio.com.br
```

## Primeiro deploy

Copie o projeto para a VM ou faça o clone em `/opt/retrospectivapp/src` e execute:

```bash
cd /caminho/do/codigo
./deploy/deploy.sh
```

O deploy:

1. cria um backup SQLite;
2. cria uma release datada;
3. executa `npm ci`;
4. gera o build;
5. executa lint e testes;
6. troca o symlink `current`;
7. reinicia o service;
8. confirma `/api/health`.

## Atualização

Depois de enviar os arquivos atualizados para a VM:

```bash
cd /caminho/do/codigo
./deploy/deploy.sh
```

Todo deploy gera automaticamente um backup antes da implantação.

## Rollback

Volta para a penúltima release:

```bash
./deploy/rollback.sh
```

Ou para uma release específica:

```bash
./deploy/rollback.sh 20261127T090000Z
```

O rollback não restaura o banco. Use restore separadamente caso uma migração ou dado precise ser revertido.

## Backup

```bash
./deploy/backup.sh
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
