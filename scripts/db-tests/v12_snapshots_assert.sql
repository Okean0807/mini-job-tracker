-- v1.2 backup_snapshots assertions; run via v12_snapshots_run.sh on an ISOLATED PostgreSQL only.
\set ON_ERROR_STOP on
create or replace function t.env(epoch int, rev int default 1) returns jsonb language sql as $$
  select jsonb_build_object('v',1,'alg','AES-256-GCM','vault_id','vault','rev',rev,'consent_epoch',epoch,
    'iv','aXY=','ct','Y3Q=',
    'kdf',jsonb_build_object('alg','PBKDF2-HMAC-SHA256','iter',600000,'salt','c2FsdA=='),
    'wrappedDek',jsonb_build_object('alg','AES-256-GCM','iv','aXY=','ct','Y3Q='),
    'wrappedDekRecovery',jsonb_build_object('alg','AES-256-GCM','kdf','HKDF-SHA256','salt','c2FsdA==','iv','aXY=','ct','Y3Q=')) $$;
create or replace function t.state(q text) returns text language plpgsql as $$
begin execute q; return '00000'; exception when others then return sqlstate; end $$;
create or replace function t.ins(p jsonb, epoch int default 1, uid text default '11111111-1111-1111-1111-111111111111')
returns text language sql as $$ select t.state(format(
  'insert into public.backup_snapshots(user_id,reason,source_rev,payload,consent_epoch) values (%L,%L,1,%L,%s)',
  uid,'manual',p,epoch)) $$;
grant execute on all functions in schema t to public;

set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select t.ok(t.ins(t.env(1)) = '42501', 'no consent -> 42501');
select * from public.grant_cloud_consent('v', repeat('a',64), 'de');
select t.ok(t.ins(t.env(1)) = '00000', 'granted + matching epoch -> ok');
select t.ok(t.ins(t.env(2), 2) = '42501', 'stale epoch -> 42501');
select t.ok(t.ins(t.env(1), 2) = '42501', 'column epoch <> payload epoch -> 42501');
select t.ok(t.ins('{"shifts":[],"consent_epoch":1}') = '23514', 'plaintext -> 23514');
select t.ok(t.ins(t.env(1) || '{"shifts":[]}') = '23514', 'envelope + plaintext key -> 23514');
select t.ok(t.ins(t.env(1) - 'v') = '23514', 'missing v -> 23514');
select t.ok(t.ins(t.env(1) #- '{kdf,iter}') = '23514', 'missing kdf.iter -> 23514');
select t.ok(t.ins(jsonb_set(t.env(1),'{kdf,iter}','599999')) = '23514', 'iter < 600000 -> 23514');
select t.ok(t.ins(t.env(1), 1, '22222222-2222-2222-2222-222222222222') = '42501', 'foreign user_id -> 42501');
select t.ok(t.state('update public.backup_snapshots set reason = ''manual''') = '42501', 'UPDATE denied');
select t.ok(t.state(format('insert into public.backup_snapshots(user_id,reason,payload,consent_epoch,created_at) values (%L,%L,%L,1,now())',
  '11111111-1111-1111-1111-111111111111','manual',t.env(1))) = '42501', 'client created_at denied');
select t.ok(t.ins(t.env(1, i)) = '00000', 'insert ' || i) from generate_series(2, 14) i;
select t.ok(count(*) = 10, 'retention = 10') from public.backup_snapshots;
insert into public.backup_snapshots(user_id,reason,source_rev,payload,consent_epoch)
  values ('11111111-1111-1111-1111-111111111111','pre_restore',99,t.env(1,99),1);
select t.ok(count(*) = 10 and bool_or(source_rev = 99), 'newest row survives pruning') from public.backup_snapshots;

set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select t.ok(count(*) = 0, 'RLS: other user sees nothing') from public.backup_snapshots;
delete from public.backup_snapshots;
select * from public.grant_cloud_consent('v', repeat('a',64), 'de');
select t.ok(t.ins(t.env(1), 1, '22222222-2222-2222-2222-222222222222') = '00000', 'user 2 insert ok');

set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select t.ok(count(*) = 10, 'RLS: other user cannot delete') from public.backup_snapshots;
insert into public.backups(user_id, payload) values ('11111111-1111-1111-1111-111111111111', t.env(1));
select t.ok(backups_deleted = 1 and consent_epoch = 2, 'withdraw result') from public.withdraw_cloud_consent();
select t.ok(count(*) = 0, 'withdraw removes history') from public.backup_snapshots;
select t.ok(count(*) = 0, 'withdraw removes backup') from public.backups;
select t.ok(t.ins(t.env(1)) = '42501', 'insert after withdraw -> 42501');
reset role;
set role anon;
select t.ok(t.state('select * from public.backup_snapshots') = '42501', 'anon denied');
reset role;
select t.ok(count(*) = 1, 'user 2 untouched by withdraw of user 1') from public.backup_snapshots;
delete from auth.users where id = '22222222-2222-2222-2222-222222222222';
select t.ok(count(*) = 0, 'ON DELETE CASCADE') from public.backup_snapshots;
