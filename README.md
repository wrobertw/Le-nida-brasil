# Leonida Brasil — conexão Supabase

## Arquivos
- `index.html`, `styles.css`, `app.js`: interface e lógica do site.
- `config.js`: URL e chave pública (publishable) do Supabase.
- `supabase-permissions.sql`: permissões adicionais, caso a API retorne erro de autorização.

## Publicação
1. Faça backup dos arquivos atuais do repositório.
2. Substitua os arquivos do site por estes arquivos (mantenha `config.js` na raiz).
3. Envie/commit no GitHub.
4. Aguarde o deploy do Cloudflare Workers/Pages.
5. Abra o site e confira o status "Supabase conectado".

## Supabase
As tabelas esperadas são `game_content` e `player_progress`.
O SQL principal de criação foi executado anteriormente. Se o catálogo apresentar erro de permissão, execute `supabase-permissions.sql` no SQL Editor.

## Autenticação
O cadastro pode exigir confirmação de e-mail conforme as configurações de Authentication > Providers > Email do projeto.
O progresso só aparece depois do login. Jogadores autenticados podem marcar e desmarcar itens do catálogo; as alterações são salvas em `player_progress` e sincronizadas pela conta.

## Segurança
A chave `sb_publishable_` é apropriada para uso no navegador. Nunca coloque `service_role`, secret key ou senha do banco em arquivos públicos.
As tabelas devem manter RLS habilitado. Não desative RLS para corrigir erros.
