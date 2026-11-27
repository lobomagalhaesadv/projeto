\set ON_ERROR_STOP 0
-- usuários
insert into auth.users (id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000000a','sarah.l@x','{"full_name":"Sarah Lobo"}'),
 ('00000000-0000-0000-0000-00000000000b','sarah.m@x','{"full_name":"Sarah Magalhães"}'),
 ('00000000-0000-0000-0000-00000000000c','ana@x','{"full_name":"Ana","role":"admin"}');
select full_name, role, active from profiles order by email;
update profiles set active = true, role='advogada' where id='00000000-0000-0000-0000-00000000000b';
update profiles set active = true where id='00000000-0000-0000-0000-00000000000c';

create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); perform set_config('request.jwt.claims', json_build_object('sub',u,'aal','aal1')::text, false); end $$;

set role authenticated;
-- ===== assistente (Ana)
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select my_permissions()->>'view_private_notes' as ana_priv;
insert into clients (full_name, cpf, phone, created_by) values ('Maria da Silva','12345678901','85999990000','00000000-0000-0000-0000-00000000000b');
select full_name, (created_by = '00000000-0000-0000-0000-00000000000c') as autor_forcado from clients;
select count(*) as pastas_iniciais from document_folders;
insert into clients (full_name, cpf) values ('Duplicada','12345678901'); -- deve falhar
insert into cases (client_id, kind, title, process_number) select id,'judicial','BPC/LOAS','0001234-56.2026.4.05.8100' from clients;
insert into movements (client_id, body_html, body_text, occurred_at, author_id) select id,'<p>Contato</p>','Contato telefonico com a cliente','2026-11-20 09:00-03','00000000-0000-0000-0000-00000000000b' from clients;
select (author_id='00000000-0000-0000-0000-00000000000c') as autor_ok, (select last_movement_at from clients) as last_mov from movements;
update movements set body_html='<p>Editado</p>', body_text='Editado';
select count(*) revisoes, (select edit_count from movements) from movement_revisions;
update movements set deleted_at = now(); -- assistente sem permissão: deve falhar
insert into client_notes (client_id, is_private, content_html) select id, true, 'segredo' from clients; -- deve falhar
insert into client_notes (client_id, is_private, content_html) select id, false, 'geral' from clients;
update profiles set role='admin' where id='00000000-0000-0000-0000-00000000000c'; -- deve falhar
select count(*) as audit_visivel_ana from audit_log;
select full_name from search_clients('0001234');
select full_name from search_clients('maria');
select full_name from search_clients('85999');
select dashboard_stats()->>'total_clients' total;
-- ===== advogada (Sarah M)
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into client_notes (client_id, is_private, content_html) select id, true, 'segredo' from clients;
update movements set body_html = 'hack'; -- não é autora; tem delete_movements -> pode editar (política)
update movements set deleted_at = now(), delete_reason='teste';
select count(*) as mov_visiveis_adv from movements;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select count(*) as mov_visiveis_ana, (select count(*) from client_notes) as notas_ana from movements;
select table_name, action from audit_log; -- 0 linhas para assistente
-- ===== sem login
select pg_temp.as_user('');
select count(*) as anon_clientes from clients;
-- ===== MFA obrigatório
reset role;
update office_settings set require_mfa = true;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select count(*) as admin_aal1 from clients;
select set_config('request.jwt.claims', '{"aal":"aal2"}', false);
select count(*) as admin_aal2 from clients;
select action, table_name, array_to_string(changed, ',') from audit_log order by id;
