begin;
do $test$
declare
 u uuid:=gen_random_uuid(); s uuid:=gen_random_uuid(); gift_test_id text:='verify-'||gen_random_uuid(); g public.gift_catalog; r jsonb; n integer; thumbnail text;
begin
 insert into auth.users(id,email,email_confirmed_at) values(u,u||'@example.invalid',now());
 insert into auth.sessions(id,user_id) values(s,u);
 insert into otp_private.verified_sessions(session_id,user_id) values(s,u);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'session_id',s,'role','authenticated')::text,true);
 begin
   perform public.admin_read_gift_management(null); raise exception 'Unexpected administrative access';
 exception when insufficient_privilege then null; end;
 insert into phase3.admin_access(user_id,role,assigned_by,permissions) values(u,'admin',u,array['gifts.add','gifts.edit','gifts.archive','gifts.restore','gifts.effects','gifts.audio','gifts.categories','gifts.audit','gift_prices.manage']);
 r:=public.admin_read_gift_management(null);
 select count(*) into n from public.gift_catalog;
 if jsonb_array_length(r->'gifts')<>least(n,100) or jsonb_array_length(r->'assets')=0 then raise exception 'Incomplete catalog'; end if;
 if jsonb_array_length(public.admin_read_gift_prices(null)->'gifts')<>least(n,100) then raise exception 'Legacy read failed'; end if;
 select 'https://rziaedugbdwefbefcxjt.supabase.co/storage/v1/object/public/totichat-gifts/'||name into strict thumbnail from storage.objects where bucket_id='totichat-gifts' and name like '%.png' limit 1;
 r:=public.admin_submit_gift_changes(jsonb_build_array(jsonb_build_object('action','add','id',gift_test_id,'fields',jsonb_build_object('name','اختبار معاملة','price',10,'is_draft',true,'preview_url',thumbnail))));
 select * into strict g from public.gift_catalog t where t.id=gift_test_id;
 if not g.is_draft or g.is_active then raise exception 'Draft failed'; end if;
 r:=public.admin_submit_gift_changes(jsonb_build_array(jsonb_build_object('action','edit','id',gift_test_id,'revision',g.catalog_revision,'fields',jsonb_build_object('name','اختبار النشر','is_active',true,'is_draft',false,'price',20))));
 select * into strict g from public.gift_catalog t where t.id=gift_test_id;
 if not g.is_active or g.price<>20 then raise exception 'Publish/price failed';end if;
 perform public.admin_write_gift_management('edit',gift_test_id,g.catalog_revision,'{"is_active":false}');
 select * into strict g from public.gift_catalog t where t.id=gift_test_id;
 if g.is_active then raise exception 'Pause failed';end if;
 g:=public.admin_write_gift_management('edit',gift_test_id,g.catalog_revision,'{"is_active":true}');
 g:=public.admin_write_gift_management('archive',gift_test_id,g.catalog_revision);
 if g.archived_at is null or g.is_active then raise exception 'Archive failed';end if;
 g:=public.admin_write_gift_management('restore',gift_test_id,g.catalog_revision);
 if g.archived_at is not null or not g.is_active then raise exception 'Restore failed';end if;
end;
$test$;
select 'catalog, permission denial, draft, edit, price, publish, pause, resume, archive and restore passed' as verification;
rollback;