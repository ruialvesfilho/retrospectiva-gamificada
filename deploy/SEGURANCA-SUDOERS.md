# Endurecimento do `sudo` na VM de produção

Documento de diagnóstico e desenho. **Nada foi alterado na VM.** Este arquivo registra o que foi apurado em 2026-11-28 e as duas rotas possíveis, para decisão futura.

## Status

| Item | Estado |
|---|---|
| Restrição de `sudo` aplicada | **Não** |
| Scripts de deploy movidos para caminho `root-owned` | **Não** |
| Acesso ao console serial/VNC da Cloud Magalu | **Indisponível** (confirmado pelo operador) |
| Rollback de `sudoers` sem console | **Não existe hoje** |

## Situação atual (evidências)

Levantamento feito por SSH, somente leitura.

### O caminho `/opt/retrospectivapp/deploy/` não existe

```text
/opt/retrospectivapp/
├── backups/
├── current -> releases/AAAAMMDDTHHMMSSZ
├── data/
├── releases/
└── shared/
```

O `deploy.sh` executado em produção vive em **`/tmp/retrospectivapp/deploy/deploy.sh`**:

```text
-rwxrwxr-x 1 ubuntu ubuntu  deploy/deploy.sh
-rwxrwxr-x 1 ubuntu ubuntu  deploy/backup.sh
-rw-rw-r-- 1 ubuntu ubuntu  deploy/systemd/retrospectivapp.service
```

`/tmp` é `drwxrwxrwt` (gravável por todos, sticky bit).

### `sudo` hoje é irrestrito

`/etc/sudoers.d/90-cloud-init-users`:

```sudoers
ubuntu ALL=(ALL) NOPASSWD:ALL
```

Mais `%sudo ALL=(ALL:ALL) ALL` em `/etc/sudoers` (`ubuntu` está no grupo `sudo`). `/etc/sudoers` tem `Defaults use_pty`, `env_reset`, `secure_path`.

### Não há break-glass

- `passwd -S ubuntu` → `ubuntu L` (senha travada, login por senha impossível).
- `/root/.ssh/authorized_keys` tem `command="echo 'Please login as the user \"ubuntu\"...'; sleep 10; exit 142"` → SSH como `root` é bloqueado.
- Sem console serial/VNC, **um `sudoers` inválido deixa a VM sem administração**.

### Ferramentas disponíveis para uma mudança segura

- `visudo` em `/usr/sbin/visudo` — valida sintaxe sem instalar (`visudo -c -f arquivo`).
- `systemd-run` em `/usr/bin/systemd-run` — permite criar uma unidade root temporária.

## Por que a restrição original não funcionaria

A proposta inicial era `ubuntu ALL=(root) NOPASSWD: /opt/retrospectivapp/deploy/deploy.sh`. Isso não endurece nada, por dois motivos independentes:

1. **O arquivo não existe** nesse caminho.
2. **O arquivo real é gravável por `ubuntu`.** Restringir o `sudo` a um script que o próprio usuário pode editar é teatro: edita o script, roda como root. O mesmo vale para `/tmp` ser gravável por todos.

## Modelo de ameaça real

O `deploy.sh` completo foi lido. Nem tudo nele roda como root — a maior parte roda como o usuário de serviço:

| Linha | Operação | Roda como | Vetor de root? |
|---|---|---|---|
| 29 | `"$SOURCE_DIR/deploy/backup.sh"` | **root** | **Sim — arquivo editável por `ubuntu`** |
| 33-39 | `tar -C "$SOURCE_DIR" ... \| tar -x` | root (leitura) | Baixo — vazamento, não escalada |
| 45-48 | `runuser -u retrospectivapp -- npm ci/build/lint/test` | `retrospectivapp` | Não |
| 51-52 | `ln -sfn` + `mv -Tf` em `current` | root | Não (alvo fixo) |
| 54-55 | `install .../retrospectivapp.service /etc/systemd/system/` | **root** | **Sim — unit editável vira `ExecStart` root** |
| 56-57 | `systemctl daemon-reload` / `restart` | root | Não |

O serviço roda isolado, o que limita o impacto de código malicioso vindo do app:

```ini
# retrospectivapp.service
User=retrospectivapp
Group=retrospectivapp
WorkingDirectory=/opt/retrospectivapp/current
ExecStart=/usr/bin/node server.ts
```

**Conclusão: são 2 vetores reais (linhas 29 e 54), não 3.** Ambos desaparecem se os scripts forem `root-owned`.

## Impacto no segundo site

A VM hospeda dois sites:

| Site | Código | Serviço | Usuário do serviço |
|---|---|---|---|
| RetroLabs | `/opt/retrospectivapp` | `retrospectivapp.service` | `retrospectivapp` |
| Controle Financeiro | `/var/www/controle-financeiro-pessoal` | `controle_financeiro.service` | `ubuntu` |

Nginx atende `retroapp.duckdns.org` e `controle-financeiro.duckdns.org` (`/etc/nginx/sites-enabled/`).

Teste executado na VM:

```console
$ systemctl restart controle_financeiro.service
Failed to restart controle_financeiro.service: Interactive authentication required.
```

`ubuntu` está em `adm cdrom sudo dip lxd`, mas **sem autorização polkit** para gerenciar units. Todo restart de serviço depende de `sudo`.

**Portanto: restringir o `sudo` a um único caminho do RetroLabs quebra a operação do Controle Financeiro.** Qualquer regra restrita precisa incluir explicitamente o restart desse serviço.

Ponto favorável: `controle_financeiro.service` roda com `User=ubuntu`. Reiniciá-lo **não escala privilégio**, então liberar só esse restart é seguro:

```sudoers
ubuntu ALL=(root) NOPASSWD: /usr/bin/systemctl restart controle_financeiro.service
ubuntu ALL=(root) NOPASSWD: /usr/bin/systemctl status controle_financeiro.service
```

## Opção A — Scripts `root-owned`, sem tocar no `sudoers`

**Objetivo:** fechar os 2 vetores reais. **Risco de lockout: zero.**

### Desenho

```text
/opt/retrospectivapp/deploy/          root:root 0755
├── deploy.sh                         root:root 0755
├── backup.sh                         root:root 0755
├── restore.sh                        root:root 0755
├── rollback.sh                       root:root 0755
├── status.sh                         root:root 0755
└── systemd/retrospectivapp.service   root:root 0644
```

`deploy.sh` precisa aceitar o diretório de origem como parâmetro, em vez de derivá-lo de `BASH_SOURCE`:

```bash
# linha 6, de:
SOURCE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# para:
SOURCE_DIR="${1:-${SOURCE_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}}"
```

E as linhas 29 e 54 passam a apontar para o diretório `root-owned`, não para `$SOURCE_DIR`:

```bash
"$APP_ROOT/deploy/backup.sh"
install -m 0644 "$APP_ROOT/deploy/systemd/retrospectivapp.service" \
  /etc/systemd/system/retrospectivapp.service
```

O clone em `/tmp` continua sendo a fonte do conteúdo. `script/release.sh` só precisa passar o caminho do clone como argumento.

### O que isso resolve

- `ubuntu` não pode mais editar o que roda como root. Os 2 vetores fecham.
- Nenhuma mudança em `sudoers` → **impossível travar o acesso**.
- `apt upgrade`, edição de nginx e deploy do Controle Financeiro continuam iguais.

### O que isso NÃO resolve

Quem tiver a chave SSH de `ubuntu` ainda executa `sudo bash` e vira root. É defesa contra **acidente e script corrompido**, não contra atacante com a chave.

**Risco residual documentado:** o `tar` da linha 33 roda como root lendo de um diretório gravável por `ubuntu`. Um symlink malicioso no clone poderia fazer o root ler arquivo sensível para dentro da release (vazamento), sem escalada direta. Mitigação definitiva: clone `root-owned` atualizado por timer root — mas isso exige a Opção B para o gatilho.

## Opção B — `sudoers` restrito com rollback automático

**Objetivo:** remover o root amplo de `ubuntu`. **Risco de lockout: real, mitigado por guardião.**

### Regra final

`/etc/sudoers.d/91-retrospectivapp-deploy` (`root:root 0440`):

```sudoers
# RetroLabs: apenas o wrapper root-owned
ubuntu ALL=(root) NOPASSWD: /usr/local/sbin/retrospectivapp-deploy

# Controle Financeiro: restart do serviço (roda como ubuntu, sem ganho de privilégio)
ubuntu ALL=(root) NOPASSWD: /usr/bin/systemctl restart controle_financeiro.service
ubuntu ALL=(root) NOPASSWD: /usr/bin/systemctl status controle_financeiro.service
```

Sem coringas. `systemctl *`, `bash`, `sh -c`, `tee`, `cp` reabririam o buraco inteiro.

E `90-cloud-init-users` precisa ser neutralizado — senão `NOPASSWD:ALL` continua valendo. Como o cloud-init pode regenerá-lo, a remoção deve ser acompanhada de verificação após reboot.

### Guardião com rollback automático

O ponto crítico: sem console, a mudança precisa se desfazer sozinha.

```text
/usr/local/sbin/sudoers-guard.sh      root:root 0755
/etc/systemd/system/sudoers-guard.service
/etc/systemd/system/sudoers-guard.timer   (OnUnitActiveSec=2min)
/root/sudoers-backup/90-cloud-init-users.bak
/root/sudoers-backup/applied-at           (timestamp da mudança)
/var/lib/retrospectivapp-deploy/healthy   (marcador de sucesso)
```

Lógica do guardião:

1. Se `/var/lib/retrospectivapp-deploy/healthy` for mais novo que `applied-at` → o novo caminho restrito **funcionou**; desarma o timer e encerra.
2. Se passaram mais de 15 minutos sem marcador → **restaura** `90-cloud-init-users.bak`, remove `91-retrospectivapp-deploy`, desarma o timer e registra em `/var/log/sudoers-guard.log`.

O marcador é criado pelo próprio wrapper `/usr/local/sbin/retrospectivapp-deploy` (que roda como root) ao concluir com sucesso. Ou seja: **provar que a regra nova funciona é o que desarma o rollback.** Se a regra estiver errada, o wrapper nunca roda, o marcador nunca aparece, e o `sudo` amplo volta sozinho em 15 minutos.

### Break-glass adicional (opcional, recomendado)

Uma segunda chave em `/root/.ssh/authorized_keys` com `command=` restrito a um script que **só** restaura o backup do `sudoers` e sai. Não dá shell root — apenas reverte a configuração. É o único break-glass realista sem console.

### Ordem de execução obrigatória

1. Backup de `/etc/sudoers` e `/etc/sudoers.d/` em `/root/sudoers-backup/`.
2. Instalar guardião + timer. **Testar o rollback de propósito** (simular mudança, deixar expirar, confirmar restauração).
3. Criar `/opt/retrospectivapp/deploy/` root-owned e o wrapper (Opção A).
4. Validar: `visudo -c -f /etc/sudoers.d/91-retrospectivapp-deploy`.
5. Aplicar `91-retrospectivapp-deploy` e neutralizar `90-cloud-init-users`.
6. Rodar `./script/release.sh --deploy` do diretório de desenvolvimento.
7. Se funcionar, o marcador aparece e o guardião desarma sozinho.
8. Verificar persistência: `sudo -l` e teste após reboot.

## Comparação

| Critério | Hoje | Opção A | Opção B |
|---|---|---|---|
| Scripts editáveis rodando como root | **Sim (2 vetores)** | Não | Não |
| `ubuntu` consegue root com a chave SSH | Sim | **Sim** | Não |
| Risco de perder acesso | — | **Zero** | Mitigado por guardião |
| `apt upgrade` / nginx pelo `ubuntu` | Sim | Sim | **Não** |
| Deploy do Controle Financeiro | Sim | Sim | Sim (regra explícita) |
| Complexidade operacional | Baixa | Baixa | Alta |

## Recomendação

**Opção A agora, Opção B depois — se o objetivo for defesa contra atacante.**

A Opção A entrega a maior parte do benefício (fecha os vetores reais, zero risco) e é pré-requisito da Opção B de qualquer forma. A Opção B só se justifica se a chave SSH de `ubuntu` for considerada um risco real de comprometimento; nesse caso, ela deve ser feita em duas etapas, com o guardião testado **antes** da restrição.

## Checklist de validação (para quando for executar)

```bash
# 1. Sintaxe do sudoers, sem instalar
sudo visudo -c -f /etc/sudoers.d/91-retrospectivapp-deploy

# 2. Conjunto completo
sudo visudo -c

# 3. Regras efetivas do ubuntu
sudo -l -U ubuntu

# 4. Teste do caminho restrito (não-interativo, como no release.sh)
sudo -n /usr/local/sbin/retrospectivapp-deploy /tmp/retrospectivapp

# 5. O segundo site continua reiniciável
sudo -n systemctl restart controle_financeiro.service

# 6. Negações esperadas
sudo -n bash -c 'id'          # deve FALHAR
sudo -n apt-get update        # deve FALHAR

# 7. Persistência após reboot
sudo reboot
```

## Referências

- `deploy/deploy.sh` — script de deploy (linhas 29 e 54 são os vetores)
- `deploy/README.md` — operação geral da VM
- `script/release.sh` — automação de release do diretório de desenvolvimento