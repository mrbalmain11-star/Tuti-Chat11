-- Preserve rejected management attempts without committing part of a batch.
create function public.admin_submit_gift_changes(p_items jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  reason text;
  state text;
  op jsonb;
begin
  perform phase3.actor();
  begin
    perform public.admin_apply_gift_changes(p_items);
    return jsonb_build_object('ok',true);
  exception when others then
    get stacked diagnostics reason=message_text,state=returned_sqlstate;
  end;
  if jsonb_typeof(p_items)='array' and jsonb_array_length(p_items) between 1 and 500 then
    for op in select value from jsonb_array_elements(p_items) loop
      perform phase3.append_gift_audit(left(coalesce(op->>'id','?'),150),'rejected',null,
        jsonb_build_object('operation',left(op->>'action',20),'result',state,'reason',left(reason,180)));
    end loop;
  end if;
  return jsonb_build_object('ok',false,'code',state,'message',reason);
end;
$$;
revoke all on function public.admin_apply_gift_changes(jsonb) from authenticated;
revoke all on function public.admin_submit_gift_changes(jsonb) from public,anon;
grant execute on function public.admin_submit_gift_changes(jsonb) to authenticated;
notify pgrst,'reload schema';