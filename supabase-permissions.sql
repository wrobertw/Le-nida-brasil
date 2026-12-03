-- Execute no SQL Editor se o catálogo retornar erro de permissão.
-- Não remove nem substitui as políticas RLS criadas anteriormente.
grant select on table public.game_content to anon, authenticated;
grant select, insert, update, delete on table public.player_progress to authenticated;

-- Garante que usuários autenticados só possam alterar as próprias linhas.
-- As políticas RLS existentes continuam sendo aplicadas.
