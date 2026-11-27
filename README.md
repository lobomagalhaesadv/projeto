# Lobo & Magalhães Advocacia — Sistema de Gestão Jurídica

Sistema interno, em português, para o escritório: pasta digital de cada cliente, linha do tempo de andamentos, anotações, processos/requerimentos, documentos, equipe e permissões.

**Stack:** Next.js 15 (App Router) · TypeScript · Tailwind CSS 4 · Supabase (PostgreSQL, Auth, Storage, RLS).
Datas DD/MM/AAAA, moeda em reais, fuso America/Fortaleza.

---

## O que está pronto (Etapa 1)

| Módulo | Funcionalidades |
|---|---|
| **Autenticação** | Login individual, redefinição de senha por e-mail, convite de integrantes, **2FA (TOTP)** opcional ou obrigatório para toda a equipe, encerramento automático por inatividade |
| **Painel** | Indicadores clicáveis (total, ativos, novos no mês, processos judiciais/administrativos, aguardando documentação/protocolo, benefícios concedidos, finalizados, clientes parados), últimos andamentos, atalhos |
| **Clientes** | Todos os campos pedidos, foto, etiquetas, busca de CEP, **aviso e bloqueio de CPF duplicado** (no banco), busca por nome/CPF/telefone/nº do processo/NB/protocolo/representante, filtros combinados, paginação, **visão em tabela e Kanban** (arrastar altera a situação), identificação de clientes sem atualização |
| **Pasta do cliente** | Cabeçalho com situação editável, responsável, etiquetas, último andamento, botões de WhatsApp/andamento/tarefa/anexo; abas Andamentos · Anotações · Processos · Documentos · Dados · Histórico de alterações |
| **Andamentos** | Data e hora (inclusive retroativas), categoria, título, texto formatado sem limite, anexos, vínculo a processo, **fixar no topo**, ordenação, busca, filtros por período/categoria/responsável/processo, **edição com versões anteriores preservadas**, exclusão com motivo (lógica e restaurável), **exportação em PDF** |
| **Anotações** | Bloco da equipe + bloco **privado** (só quem tem permissão), formatação, salvamento automático, data e autor da última alteração |
| **Processos** | Vários por cliente, todos os campos (nº, NB, protocolo, DER, tribunal, vara, órgão, valor etc.), histórico individual por demanda, listagem geral |
| **Documentos** | Upload múltiplo (arrastar e soltar), 9 pastas iniciais + pastas e subpastas, visualização de PDF/imagem no sistema, download individual ou em .zip, renomear, mover, vincular a processo, autor e data |
| **Equipe** | Perfis Administradora/sócia, Advogada e Assistente, **permissões individuais**, ativação/desativação, registro de acessos |
| **Configurações** | Nome, logomarca, cor principal, modo claro/escuro, tempo de inatividade, 2FA obrigatório, e todas as listas editáveis (situações, categorias de andamento, áreas, tipos de demanda, pastas iniciais) |
| **LGPD** | Exportação de todos os dados de um titular (JSON), auditoria completa, exclusão lógica com retenção, registro de acessos (visualização de pasta, downloads, impressões, exportações) |

As Etapas 2 e 3 (tarefas, agenda, notificações, financeiro, indicações, relatórios) já têm lugar no menu e serão construídas sobre a mesma base.

## Segurança — como foi feita

Toda regra é aplicada **no banco de dados**, não só na tela (`supabase/migrations/20261126000001_etapa1.sql`):

- **RLS em todas as tabelas.** Sem login, nada é retornado. Usuário desativado não vê nada.
- **2FA obrigatório aplicado no banco**: com a opção ligada, uma sessão sem o segundo fator não lê nenhum dado.
- **Autoria definida pelo servidor**: o “registrado por” vem de `auth.uid()` e não pode ser alterado pelo navegador.
- **Sem exclusão física** de clientes, andamentos e documentos; a exclusão lógica exige permissão específica.
- **Auditoria automática por triggers** de toda inclusão, alteração, exclusão e restauração (o conteúdo de anotações privadas não vai para a auditoria geral).
- **Documentos em bucket privado**, acessados apenas por links temporários (5 min). Arquivos não podem ser sobrescritos nem apagados pela aplicação.
- **Novos usuários nascem inativos**; só a administração libera. Assim, mesmo um cadastro público habilitado por engano não dá acesso a nada.
- Criptografia em trânsito (HTTPS) e em repouso (padrão do Supabase, AES-256).

Testes do banco: `supabase/tests/rls_test.sql` (assistente não vê anotação privada, não exclui, não se promove a admin; CPF duplicado é bloqueado; MFA é aplicado etc.).

---

## Como colocar no ar (≈ 30 minutos)

### 1. Supabase (banco, login e arquivos)
1. Crie uma conta em <https://supabase.com> e um projeto novo. **Região: São Paulo (sa-east-1)**, para manter os dados no Brasil.
2. Em **SQL Editor**, cole e execute todo o conteúdo de `supabase/migrations/20261126000001_etapa1.sql`.
3. Em **Authentication → Sign In / Providers**: desative **“Allow new users to sign up”** (cadastro público).
4. Em **Authentication → Multi-Factor**: habilite **TOTP**.
5. Em **Authentication → URL Configuration**: em *Site URL* coloque o endereço final do sistema (ex.: `https://gestao.lobomagalhaes.adv.br`) e em *Redirect URLs* adicione `https://SEU-ENDERECO/**`.
6. Em **Authentication → Users → Add user**, crie **o seu** usuário (com “Auto confirm”). O primeiro usuário vira automaticamente Administradora ativa.
7. Em **Project Settings → API**, copie `Project URL`, a chave `anon` e a chave `service_role`.

### 2. Vercel (hospedagem)
1. Envie esta pasta para um repositório **privado** no GitHub.
2. Em <https://vercel.com>, importe o repositório.
3. Em *Environment Variables*, cadastre:
   - `NEXT_PUBLIC_SUPABASE_URL` = Project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = chave anon
   - `SUPABASE_SERVICE_ROLE_KEY` = chave service_role (**nunca** compartilhe; só o servidor a usa, para enviar convites)
   - `NEXT_PUBLIC_SITE_URL` = endereço final do sistema
4. Deploy. Entre com seu usuário, configure o 2FA em **Minha conta** e convide sua sócia e a assistente em **Equipe**.

### 3. Antes de inserir dados reais de clientes
- [ ] **Backups:** no plano Free do Supabase **não há backup automático utilizável**. Para dados protegidos por sigilo, use o plano **Pro** (backups diários; PITR opcional) e faça um teste de restauração.
- [ ] Configure um **SMTP próprio** (Authentication → Emails → SMTP), pois o envio padrão do Supabase tem limite baixo e é só para testes.
- [ ] Faça o 2FA de todas e depois ligue **“Exigir 2FA”** em Configurações.
- [ ] Teste com cada perfil (sócia, advogada, assistente) se cada uma vê só o que deve.
- [ ] Revise o contrato/DPA do Supabase e da Vercel e registre-os como operadores no seu inventário LGPD.

## Desenvolvimento local

```bash
npm install
npx supabase start      # requer Docker; aplica a migração automaticamente
cp .env.example .env.local   # preencha com os valores exibidos pelo comando acima
npm run dev
```

## Observações
- A busca de CEP usa o serviço público ViaCEP (envia apenas o CEP).
- A contagem automática de prazos processuais **não** foi implementada, como pedido: será feita somente com regras validadas.
- Exclusão definitiva (eliminação a pedido do titular, após o prazo de guarda) deve ser feita pela administradora no painel do Supabase, depois de exportar os dados; uma rotina própria de retenção pode entrar numa próxima etapa.
